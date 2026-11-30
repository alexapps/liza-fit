// Package store keeps purchases, pending payment claims and the waitlist
// in a single JSON file. Enough for hundreds of customers; swap for SQLite later.
package store

import (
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
	Granted  map[string]time.Time `json:"granted,omitempty"` // course id -> when access was granted
	Claimed  map[string]time.Time `json:"claimed,omitempty"` // course id -> "I paid" pressed, not yet confirmed
	Waitlist bool                 `json:"waitlist,omitempty"`
}

type Store struct {
	mu   sync.Mutex
	path string
	data map[int64]*Customer
}

func Open(path string) (*Store, error) {
	s := &Store{path: path, data: map[int64]*Customer{}}
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return s, nil
	}
	if err != nil {
		return nil, err
	}
	var list []*Customer
	if err := json.Unmarshal(b, &list); err != nil {
		return nil, err
	}
	for _, c := range list {
		s.data[c.UserID] = c
	}
	return s, nil
}

// save writes atomically (temp file + rename). Caller holds the lock.
func (s *Store) save() error {
	list := make([]*Customer, 0, len(s.data))
	for _, c := range s.data {
		list = append(list, c)
	}
	sort.Slice(list, func(i, j int) bool { return list[i].UserID < list[j].UserID })
	b, err := json.MarshalIndent(list, "", "  ")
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

func (s *Store) JoinWaitlist(userID int64, name, username string) (already bool, err error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	c := s.get(userID, name, username)
	already = c.Waitlist
	c.Waitlist = true
	return already, s.save()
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
	Waitlist []Customer
}

func (s *Store) Stats() Stats {
	s.mu.Lock()
	defer s.mu.Unlock()
	st := Stats{Users: len(s.data), Granted: map[string]int{}, Pending: map[string]int{}}
	for _, c := range s.data {
		for k := range c.Granted {
			st.Granted[k]++
		}
		for k := range c.Claimed {
			st.Pending[k]++
		}
		if c.Waitlist {
			st.Waitlist = append(st.Waitlist, *c)
		}
	}
	sort.Slice(st.Waitlist, func(i, j int) bool { return st.Waitlist[i].UserID < st.Waitlist[j].UserID })
	return st
}
