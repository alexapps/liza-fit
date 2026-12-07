package payment

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"io"
	"net/http"
	"sync"
	"time"
)

// Monobank implements monobank acquiring ("Плата від monobank").
// Docs: https://api.monobank.ua/docs/acquiring.html
//
// Not yet verified against a live merchant account: test with a test token
// from https://api.monobank.ua/ before going live.
type Monobank struct {
	Token       string // X-Token from the merchant cabinet (keep in env, never in git)
	WebhookURL  string // public URL of /pay/monobank/webhook
	RedirectURL string // where the customer returns after paying, e.g. https://t.me/coach_liz_bot
	BaseURL     string // default https://api.monobank.ua
	HTTP        *http.Client

	mu     sync.Mutex
	pubKey *ecdsa.PublicKey
}

func (m *Monobank) Name() string { return "monobank" }

func (m *Monobank) base() string {
	if m.BaseURL != "" {
		return m.BaseURL
	}
	return "https://api.monobank.ua"
}

func (m *Monobank) client() *http.Client {
	if m.HTTP != nil {
		return m.HTTP
	}
	return &http.Client{Timeout: 20 * time.Second}
}

func (m *Monobank) do(ctx context.Context, method, path string, body, out any) error {
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return err
		}
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, m.base()+path, rd)
	if err != nil {
		return err
	}
	req.Header.Set("X-Token", m.Token)
	req.Header.Set("Content-Type", "application/json")
	resp, err := m.client().Do(req)
	if err != nil {
		return fmt.Errorf("monobank %s: %w", path, err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("monobank %s: HTTP %d: %s", path, resp.StatusCode, raw)
	}
	return json.Unmarshal(raw, out)
}

func (m *Monobank) CreateInvoice(ctx context.Context, o Order) (Invoice, error) {
	req := map[string]any{
		"amount": o.AmountKop,
		"ccy":    980, // UAH
		"merchantPaymInfo": map[string]any{
			"reference":   o.ID,
			"destination": o.Description,
		},
		"redirectUrl": m.RedirectURL,
		"webHookUrl":  m.WebhookURL,
		"validity":    24 * 3600,
	}
	var resp struct {
		InvoiceID string `json:"invoiceId"`
		PageURL   string `json:"pageUrl"`
	}
	if err := m.do(ctx, http.MethodPost, "/api/merchant/invoice/create", req, &resp); err != nil {
		return Invoice{}, err
	}
	return Invoice{URL: resp.PageURL, Ref: resp.InvoiceID}, nil
}

// key fetches (and caches) monobank's public key used to sign webhooks.
func (m *Monobank) key(ctx context.Context, refresh bool) (*ecdsa.PublicKey, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.pubKey != nil && !refresh {
		return m.pubKey, nil
	}
	var resp struct {
		Key string `json:"key"`
	}
	if err := m.do(ctx, http.MethodGet, "/api/merchant/pubkey", nil, &resp); err != nil {
		return nil, err
	}
	k, err := parseMonoKey(resp.Key)
	if err != nil {
		return nil, err
	}
	m.pubKey = k
	return k, nil
}

// parseMonoKey decodes base64(PEM(PKIX ECDSA public key)).
func parseMonoKey(b64 string) (*ecdsa.PublicKey, error) {
	pemBytes, err := base64.StdEncoding.DecodeString(b64)
	if err != nil {
		return nil, fmt.Errorf("monobank pubkey: %w", err)
	}
	blk, _ := pem.Decode(pemBytes)
	if blk == nil {
		return nil, fmt.Errorf("monobank pubkey: no PEM block")
	}
	pub, err := x509.ParsePKIXPublicKey(blk.Bytes)
	if err != nil {
		return nil, fmt.Errorf("monobank pubkey: %w", err)
	}
	k, ok := pub.(*ecdsa.PublicKey)
	if !ok {
		return nil, fmt.Errorf("monobank pubkey: not ECDSA")
	}
	return k, nil
}

func (m *Monobank) ParseWebhook(r *http.Request) (Event, error) {
	body, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		return Event{}, err
	}
	sig, err := base64.StdEncoding.DecodeString(r.Header.Get("X-Sign"))
	if err != nil || len(sig) == 0 {
		return Event{}, ErrBadSignature
	}
	sum := sha256.Sum256(body)
	k, err := m.key(r.Context(), false)
	if err != nil {
		return Event{}, err
	}
	if !ecdsa.VerifyASN1(k, sum[:], sig) {
		// monobank may rotate the key: refetch once.
		if k, err = m.key(r.Context(), true); err != nil || !ecdsa.VerifyASN1(k, sum[:], sig) {
			return Event{}, ErrBadSignature
		}
	}
	var p struct {
		InvoiceID string `json:"invoiceId"`
		Status    string `json:"status"`
		Amount    int64  `json:"amount"`
		Reference string `json:"reference"`
	}
	if err := json.Unmarshal(body, &p); err != nil {
		return Event{}, fmt.Errorf("monobank webhook: %w", err)
	}
	ev := Event{OrderID: p.Reference, Ref: p.InvoiceID, AmountKop: p.Amount}
	switch p.Status {
	case "success":
		ev.Status = StatusPaid
	case "failure", "expired":
		ev.Status = StatusFailed
	case "reversed":
		ev.Status = StatusRefunded
	default: // created, processing, hold
		ev.Status = StatusPending
	}
	return ev, nil
}
