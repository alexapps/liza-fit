package payment

import (
	"context"
	"crypto/subtle"
	"fmt"
	"html"
	"net/http"
	"net/url"
	"strconv"
)

// Sandbox is a fake acquirer for local testing: no bank, no money.
// Its "payment page" is served by our own server at /pay/sandbox/checkout and
// has buttons that fire the webhook with success or failure.
type Sandbox struct {
	BaseURL string // public base of our server, e.g. http://localhost:8080
	Secret  string // shared secret so random requests can't fake payments
}

func (s *Sandbox) Name() string { return "sandbox" }

func (s *Sandbox) CreateInvoice(_ context.Context, o Order) (Invoice, error) {
	q := url.Values{"order": {o.ID}, "amount": {strconv.FormatInt(o.AmountKop, 10)}, "desc": {o.Description}}
	return Invoice{URL: s.BaseURL + "/pay/sandbox/checkout?" + q.Encode(), Ref: "sbx-" + o.ID}, nil
}

func (s *Sandbox) ParseWebhook(r *http.Request) (Event, error) {
	if err := r.ParseForm(); err != nil {
		return Event{}, err
	}
	if subtle.ConstantTimeCompare([]byte(r.PostForm.Get("secret")), []byte(s.Secret)) != 1 {
		return Event{}, ErrBadSignature
	}
	amount, _ := strconv.ParseInt(r.PostForm.Get("amount"), 10, 64)
	st := StatusFailed
	if r.PostForm.Get("result") == "success" {
		st = StatusPaid
	}
	id := r.PostForm.Get("order")
	return Event{OrderID: id, Ref: "sbx-" + id, Status: st, AmountKop: amount}, nil
}

// CheckoutPage renders the fake payment page.
func (s *Sandbox) CheckoutPage(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	amount, _ := strconv.ParseInt(q.Get("amount"), 10, 64)
	esc := html.EscapeString
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	fmt.Fprintf(w, `<!doctype html><meta name="viewport" content="width=device-width">
<body style="font-family:sans-serif;max-width:420px;margin:40px auto;padding:0 16px">
<h2>🧪 Sandbox payment</h2><p>%s</p><p><b>%d.%02d грн</b></p>
<form method="post" action="/pay/sandbox/webhook">
<input type="hidden" name="order" value="%s"><input type="hidden" name="amount" value="%d">
<input type="hidden" name="secret" value="%s">
<button name="result" value="success" style="font-size:18px;padding:12px 20px">✅ Pay</button>
<button name="result" value="failure" style="font-size:18px;padding:12px 20px">❌ Fail</button>
</form></body>`, esc(q.Get("desc")), amount/100, amount%100, esc(q.Get("order")), amount, esc(s.Secret))
}
