package telegram

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestCreatePersonalInviteRequest(t *testing.T) {
	var got map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/botTOKEN/createChatInviteLink" {
			t.Errorf("unexpected path %s", r.URL.Path)
		}
		_ = json.NewDecoder(r.Body).Decode(&got)
		_, _ = w.Write([]byte(`{"ok":true,"result":{"invite_link":"https://t.me/+abc"}}`))
	}))
	defer srv.Close()

	c := New("TOKEN").WithBaseURL(srv.URL)
	link, err := c.CreatePersonalInvite(context.Background(), -100123, "u1-pilates", time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	if link != "https://t.me/+abc" {
		t.Fatalf("link = %q", link)
	}
	if got["member_limit"].(float64) != 1 || got["chat_id"].(float64) != -100123 {
		t.Fatalf("bad params: %v", got)
	}
}

func TestAPIErrorIsReturned(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"ok":false,"description":"Bad Request: chat not found"}`))
	}))
	defer srv.Close()
	err := New("T").WithBaseURL(srv.URL).SendMessage(context.Background(), 1, "x", nil)
	if err == nil || err.Error() != "sendMessage: Bad Request: chat not found" {
		t.Fatalf("err = %v", err)
	}
}
