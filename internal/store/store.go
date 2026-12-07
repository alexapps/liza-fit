// Package store keeps customers (purchases, payment claims, waitlist,
// language) and acquiring orders in a single JSON file. Enough for hundreds of
// customers; swap for SQLite / a hosted DB later.
package store

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"time"
)

type Customer struct {
	UserID   int64                `json:"user_id"`
	Name     string               `json:"name"`
	Username string               `json:"username,omitempty"`
	Granted  map[string]time.Time `json:"granted,omitempty"`  // course id -> when access was granted
	Claimed  map[string]time.Time `json:"claimed,omitempty"`  // course id -> "I paid" pressed, not yet confirmed
	Waitlist bool                 `json:"waitlist,omitempty"` // legacy: Core waitlist
	Waits    map[string]time.Time `json:"waits,omitempty"`    // course id -> joined waitlist
	Lang     string               `json:"lang,omitempty"`     // chosen interface language
}

// Order is one acquiring payment attempt.
type Order struct {
	ID        string    `json:"id"`
	UserID    int64     `json:"user_id"`
	CourseID  string    `json:"course_id"`
	AmountKop int64     `json:"amount_kop"`
	Provider  string    `json:"provider"`
	Ref       string    `json:"ref,omitempty"` // provider invoice id
	Status    string    `json:"status"`        // pending / paid / failed / refunded
	Created   time.Time `json:"created"`
	Updated   time.Time `json:"updated"`
}

type file struct {
	Customers []*Customer `json:"customers"`
	Orders    []*Order    `json:"orders"`
}

type Store struct {
	mu     sync.Mutex
	path   string
	data   map[int64]*Customer
	orders map[string]*Order
}

func Open(path string) (*Store, error) {
	s := &Store{path: path, data: map[int64]*Customer{}, orders: map[string]*Order{}}
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return s, nil
	}
	if err != nil {
		return nil, err
	}
	var f file
	if t := bytes.TrimSpace(b); len(t) > 0 && t[0] == '[' {
		err = json.Unmarshal(b, &f.Customers) // old format: plain customer list
	} else {
		err = json.Unmarshal(b, &f)
	}
	if err != nil {
		return nil, err
	}
	for _, c := range f.Customers {
		if c.Waitlist { // migrate legacy flag
			if c.Waits == nil {
				c.Waits = map[string]time.Time{}
			}
			if _, ok := c.Waits["core"]; !ok {
				c.Waits["core"] = time.Time{}
			}
			c.Waitlist = false
		}
		s.data[c.UserID] = c
	}
	for _, o := range f.Orders {
		s.orders[o.ID] = o
	}
	return s, nil
}

// save writes atomically (temp file + rename). Caller holds the lock.
func (s *Store) save() error {
	f := file{Customers: make([]*Customer, 0, len(s.data)), Orders: make([]*Order, 0, len(s.orders))}
	for _, c := range s.data {
		f.Customers = append(f.Customers, c)
	}
	for _, o := range s.orders {
		f.Orders = append(f.Orders, o)
	}
	sort.Slice(f.Customers, func(i, j int) bool { return f.Customers[i].UserID < f.Customers[j].UserID })
	sort.Slice(f.Orders, func(i, j int) bool { return f.Orders[i].Created.Before(f.Orders[j].Created) })
	b, err := json.MarshalIndent(f, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(s.path), 0o755); err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}

func (s *Store) get(userID int64, name, username string) *Customer {
	c, ok := s.data[userID]
	if !ok {
		c = &Customer{UserID: userID}
		s.data[userID] = c
	}
	if name != "" {
		c.Name = name
	}
	if username != "" {
		c.Username = username
	}
	if c.Granted == nil {
		c.Granted = map[string]time.Time{}
	}
	if c.Claimed == nil {
		c.Claimed = map[string]time.Time{}
	}
	if c.Waits == nil {
		c.Waits = map[string]time.Time{}
	}
	return c
}

// Touch records/updates a user's display name without changing anything else.
func (s *Store) Touch(userID int64, name, username string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.get(userID, name, username)
	return s.save()
}

func (s *Store) Claim(userID int64, name, username, course string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.get(userID, name, username).Claimed[course] = time.Now()
	return s.save()
}

func (s *Store) Grant(userID int64, course string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	c := s.get(userID, "", "")
	c.Granted[course] = time.Now()
	delete(c.Claimed, course)
	return s.save()
}

func (s *Store) Reject(userID int64, course string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.get(userID, "", "").Claimed, course)
	return s.save()
}

func (s *Store) Revoke(userID int64, course string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.get(userID, "", "").Granted, course)
	return s.save()
}

func (s *Store) HasAccess(userID int64, course string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	c, ok := s.data[userID]
	if !ok {
		return false
	}
	_, ok = c.Granted[course]
	return ok
}

func (s *Store) JoinWaitlist(userID int64, name, username, course string) (already bool, err error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	c := s.get(userID, name, username)
	if _, already = c.Waits[course]; already {
		return true, nil
	}
	c.Waits[course] = time.Now()
	return false, s.save()
}

// Lang returns the user's chosen language ("" if never chosen).
func (s *Store) Lang(userID int64) string {
	s.mu.Lock()
	defer s.mu.Unlock()
	if c, ok := s.data[userID]; ok {
		return c.Lang
	}
	return ""
}

func (s *Store) SetLang(userID int64, lang string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.get(userID, "", "").Lang = lang
	return s.save()
}

func newID() string {
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// NewOrder creates a pending order. The id is used as the provider reference.
func (s *Store) NewOrder(userID int64, course string, amountKop int64, provider string) (Order, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now()
	o := &Order{ID: course + "-" + newID(), UserID: userID, CourseID: course, AmountKop: amountKop,
		Provider: provider, Status: "pending", Created: now, Updated: now}
	s.orders[o.ID] = o
	return *o, s.save()
}

func (s *Store) SetOrderRef(id, ref string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	o, ok := s.orders[id]
	if !ok {
		return errors.New("store: unknown order " + id)
	}
	o.Ref = ref
	return s.save()
}

func (s *Store) Order(id string) (Order, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	o, ok := s.orders[id]
	if !ok {
		return Order{}, false
	}
	return *o, true
}

// SetOrderStatus updates an order and reports whether the status changed, so
// repeated webhooks are handled once. A paid order only moves to "refunded".
func (s *Store) SetOrderStatus(id, status string) (Order, bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	o, ok := s.orders[id]
	if !ok {
		return Order{}, false, errors.New("store: unknown order " + id)
	}
	if o.Status == status || (o.Status == "paid" && status != "refunded") || o.Status == "refunded" {
		return *o, false, nil
	}
	o.Status = status
	o.Updated = time.Now()
	return *o, true, s.save()
}

func (s *Store) Customer(userID int64) (Customer, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	c, ok := s.data[userID]
	if !ok {
		return Customer{}, false
	}
	return *c, true
}

type Stats struct {
	Users    int
	Granted  map[string]int
	Pending  map[string]int
	Waitlist map[string]int // course id -> people waiting
	Paid     int            // acquiring orders paid
}

func (s *Store) Stats() Stats {
	s.mu.Lock()
	defer s.mu.Unlock()
	st := Stats{Users: len(s.data), Granted: map[string]int{}, Pending: map[string]int{}, Waitlist: map[string]int{}}
	for _, c := range s.data {
		for k := range c.Granted {
			st.Granted[k]++
		}
		for k := range c.Claimed {
			st.Pending[k]++
		}
		for k := range c.Waits {
			st.Waitlist[k]++
		}
	}
	for _, o := range s.orders {
		if o.Status == "paid" {
			st.Paid++
		}
	}
	return st
}
