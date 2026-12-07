package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/alexapps/liza-fit/internal/bot"
	"github.com/alexapps/liza-fit/internal/catalog"
	"github.com/alexapps/liza-fit/internal/i18n"
	"github.com/alexapps/liza-fit/internal/payment"
	"github.com/alexapps/liza-fit/internal/store"
	tg "github.com/alexapps/liza-fit/internal/telegram"
)

type recAPI struct {
	urls    []string
	invites int
}

func (a *recAPI) SendMessage(_ context.Context, _ int64, _ string, kb *tg.InlineKeyboard) error {
	if kb != nil {
		for _, r := range kb.Rows {
			for _, b := range r {
				if b.URL != "" {
					a.urls = append(a.urls, b.URL)
				}
			}
		}
	}
	return nil
}
func (*recAPI) AnswerCallback(context.Context, string, string) error { return nil }
func (a *recAPI) CreatePersonalInvite(context.Context, int64, string, time.Duration) (string, error) {
	a.invites++
	return "https://t.me/+x", nil
}
func (*recAPI) ApproveJoinRequest(context.Context, int64, int64) error { return nil }
func (*recAPI) RemoveMember(context.Context, int64, int64) error       { return nil }

func postForm(h http.Handler, path string, v url.Values) *httptest.ResponseRecorder {
	r := httptest.NewRequest(http.MethodPost, path, strings.NewReader(v.Encode()))
	r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	return rec
}

// End to end: buy button -> sandbox checkout page -> webhook -> access granted.
func TestSandboxPaymentFlow(t *testing.T) {
	cat, err := catalog.Load("../../config/catalog.example.json")
	if err != nil {
		t.Fatal(err)
	}
	tr, _ := i18n.Load("uk")
	st, _ := store.Open(filepath.Join(t.TempDir(), "c.json"))
	api := &recAPI{}
	sb := &payment.Sandbox{BaseURL: "http://local", Secret: "s"}
	b := bot.New(api, cat, st, tr, []int64{1}).WithPayments(sb)
	h := routes(b, sb, sb, "tgsecret", "https://t.me/coach_liz_bot")

	b.Handle(context.Background(), tg.Update{CallbackQuery: &tg.CallbackQuery{ID: "q",
		From: tg.User{ID: 42}, Message: &tg.Message{Chat: tg.Chat{ID: 42}}, Data: "buy:bodypump"}})
	if len(api.urls) == 0 {
		t.Fatal("no payment link sent")
	}
	payURL, _ := url.Parse(api.urls[0])
	if payURL.Path != "/pay/sandbox/checkout" || payURL.Query().Get("amount") != "79000" {
		t.Fatalf("pay link = %s", payURL)
	}

	// checkout page renders
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, payURL.RequestURI(), nil))
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), "790.00") {
		t.Fatalf("checkout page: %d %s", rec.Code, rec.Body.String())
	}

	order := payURL.Query().Get("order")
	form := url.Values{"order": {order}, "amount": {"79000"}, "result": {"success"}}

	form.Set("secret", "wrong")
	if rec := postForm(h, "/pay/sandbox/webhook", form); rec.Code != http.StatusUnauthorized || st.HasAccess(42, "bodypump") {
		t.Fatalf("forged webhook accepted: %d", rec.Code)
	}
	form.Set("secret", "s")
	if rec := postForm(h, "/pay/sandbox/webhook", form); rec.Code != 200 {
		t.Fatalf("webhook: %d %s", rec.Code, rec.Body.String())
	}
	if !st.HasAccess(42, "bodypump") || api.invites != 1 {
		t.Fatalf("access not granted: invites=%d", api.invites)
	}

	// Telegram webhook rejects requests without the secret header
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/tg/webhook", strings.NewReader(`{}`)))
	if rec.Code != http.StatusForbidden {
		t.Fatalf("tg webhook without secret: %d", rec.Code)
	}
}
