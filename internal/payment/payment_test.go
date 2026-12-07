package payment

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

func fakeMono(t *testing.T, priv *ecdsa.PrivateKey, gotInvoice *map[string]any) *httptest.Server {
	der, _ := x509.MarshalPKIXPublicKey(&priv.PublicKey)
	key := base64.StdEncoding.EncodeToString(pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der}))
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Token") != "TOKEN" {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		switch r.URL.Path {
		case "/api/merchant/pubkey":
			_ = json.NewEncoder(w).Encode(map[string]string{"key": key})
		case "/api/merchant/invoice/create":
			_ = json.NewDecoder(r.Body).Decode(gotInvoice)
			_, _ = w.Write([]byte(`{"invoiceId":"inv1","pageUrl":"https://pay.mbnk.biz/inv1"}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
}

func TestMonobankInvoiceAndWebhook(t *testing.T) {
	priv, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	var inv map[string]any
	srv := fakeMono(t, priv, &inv)
	defer srv.Close()
	m := &Monobank{Token: "TOKEN", BaseURL: srv.URL, WebhookURL: "https://x/pay/monobank/webhook"}

	got, err := m.CreateInvoice(context.Background(), Order{ID: "o1", AmountKop: 99000, Description: "Pilates"})
	if err != nil {
		t.Fatal(err)
	}
	if got.URL != "https://pay.mbnk.biz/inv1" || got.Ref != "inv1" {
		t.Fatalf("invoice = %+v", got)
	}
	if inv["amount"].(float64) != 99000 || inv["ccy"].(float64) != 980 ||
		inv["merchantPaymInfo"].(map[string]any)["reference"] != "o1" {
		t.Fatalf("bad invoice request: %v", inv)
	}

	body := `{"invoiceId":"inv1","status":"success","amount":99000,"ccy":980,"reference":"o1"}`
	sum := sha256.Sum256([]byte(body))
	sig, _ := ecdsa.SignASN1(rand.Reader, priv, sum[:])
	req := httptest.NewRequest(http.MethodPost, "/pay/monobank/webhook", strings.NewReader(body))
	req.Header.Set("X-Sign", base64.StdEncoding.EncodeToString(sig))
	ev, err := m.ParseWebhook(req)
	if err != nil {
		t.Fatal(err)
	}
	if ev != (Event{OrderID: "o1", Ref: "inv1", Status: StatusPaid, AmountKop: 99000}) {
		t.Fatalf("event = %+v", ev)
	}

	// tampered body must be rejected
	req = httptest.NewRequest(http.MethodPost, "/", strings.NewReader(strings.Replace(body, "99000", "1", 1)))
	req.Header.Set("X-Sign", base64.StdEncoding.EncodeToString(sig))
	if _, err := m.ParseWebhook(req); err != ErrBadSignature {
		t.Fatalf("tampered webhook: err = %v", err)
	}
}

func TestSandboxRequiresSecret(t *testing.T) {
	s := &Sandbox{BaseURL: "http://localhost:8080", Secret: "s3"}
	inv, _ := s.CreateInvoice(context.Background(), Order{ID: "o2", AmountKop: 79000})
	if !strings.HasPrefix(inv.URL, "http://localhost:8080/pay/sandbox/checkout?") {
		t.Fatalf("url = %s", inv.URL)
	}
	post := func(secret string) (Event, error) {
		f := url.Values{"order": {"o2"}, "amount": {"79000"}, "result": {"success"}, "secret": {secret}}
		r := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(f.Encode()))
		r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		return s.ParseWebhook(r)
	}
	if _, err := post("wrong"); err != ErrBadSignature {
		t.Fatalf("wrong secret accepted: %v", err)
	}
	ev, err := post("s3")
	if err != nil || ev.Status != StatusPaid || ev.OrderID != "o2" {
		t.Fatalf("ev=%+v err=%v", ev, err)
	}
}
