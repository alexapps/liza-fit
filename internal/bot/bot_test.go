package bot

import (
	"context"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/alexapps/liza-fit/internal/catalog"
	"github.com/alexapps/liza-fit/internal/store"
	tg "github.com/alexapps/liza-fit/internal/telegram"
)

type sent struct {
	chat int64
	text string
	kb   *tg.InlineKeyboard
}

type fakeAPI struct {
	msgs     []sent
	invites  []int64
	approved []int64
	removed  []int64
}

func (f *fakeAPI) SendMessage(_ context.Context, chatID int64, text string, kb *tg.InlineKeyboard) error {
	f.msgs = append(f.msgs, sent{chatID, text, kb})
	return nil
}
func (f *fakeAPI) AnswerCallback(context.Context, string, string) error { return nil }
func (f *fakeAPI) CreatePersonalInvite(_ context.Context, chatID int64, _ string, _ time.Duration) (string, error) {
	f.invites = append(f.invites, chatID)
	return "https://t.me/+invite", nil
}
func (f *fakeAPI) ApproveJoinRequest(_ context.Context, _ int64, userID int64) error {
	f.approved = append(f.approved, userID)
	return nil
}
func (f *fakeAPI) RemoveMember(_ context.Context, _ int64, userID int64) error {
	f.removed = append(f.removed, userID)
	return nil
}

func (f *fakeAPI) last() sent { return f.msgs[len(f.msgs)-1] }

func (f *fakeAPI) to(chat int64) []sent {
	var out []sent
	for _, m := range f.msgs {
		if m.chat == chat {
			out = append(out, m)
		}
	}
	return out
}

const (
	admin    = int64(1)
	customer = int64(42)
	pilatesC = int64(-100111)
)

func setup(t *testing.T) (*Bot, *fakeAPI, *store.Store) {
	t.Helper()
	cat := &catalog.Catalog{
		Welcome: "hi", PaidThanks: "thanks", AccessGranted: "granted", Waitlist: "wait",
		Courses: []catalog.Course{{ID: "pilates", Title: "Pilates", Price: "100 грн", PayURL: "https://pay", ChannelID: pilatesC}},
	}
	st, err := store.Open(filepath.Join(t.TempDir(), "c.json"))
	if err != nil {
		t.Fatal(err)
	}
	api := &fakeAPI{}
	return New(api, cat, st, []int64{admin}), api, st
}

func msg(from int64, text string) tg.Update {
	return tg.Update{Message: &tg.Message{From: &tg.User{ID: from, FirstName: "Olha"}, Chat: tg.Chat{ID: from}, Text: text}}
}

func cb(from int64, data string) tg.Update {
	return tg.Update{CallbackQuery: &tg.CallbackQuery{ID: "q", From: tg.User{ID: from, FirstName: "Olha"},
		Message: &tg.Message{Chat: tg.Chat{ID: from}}, Data: data}}
}

func TestDeepLinkOpensCourseCard(t *testing.T) {
	b, api, _ := setup(t)
	b.Handle(context.Background(), msg(customer, "/start pilates"))
	m := api.last()
	if !strings.Contains(m.text, "100 грн") {
		t.Fatalf("expected course card with price, got %q", m.text)
	}
	if m.kb.Rows[0][0].URL != "https://pay" {
		t.Fatalf("first button should be the payment link: %+v", m.kb.Rows[0])
	}
}

func TestPaidClaimThenAdminApproveSendsInvite(t *testing.T) {
	b, api, st := setup(t)
	ctx := context.Background()

	b.Handle(ctx, cb(customer, "paid:pilates"))
	if got := api.to(customer); len(got) != 1 || got[0].text != "thanks" {
		t.Fatalf("customer should get thanks, got %+v", got)
	}
	adminMsgs := api.to(admin)
	if len(adminMsgs) != 1 || adminMsgs[0].kb.Rows[0][0].CallbackData != "ok:42:pilates" {
		t.Fatalf("admin should get approve buttons, got %+v", adminMsgs)
	}
	if st.HasAccess(customer, "pilates") {
		t.Fatal("claim must not grant access by itself")
	}

	// a non-admin cannot approve
	b.Handle(ctx, cb(customer, "ok:42:pilates"))
	if st.HasAccess(customer, "pilates") {
		t.Fatal("non-admin approved access")
	}

	b.Handle(ctx, cb(admin, "ok:42:pilates"))
	if !st.HasAccess(customer, "pilates") {
		t.Fatal("admin approve should grant access")
	}
	if len(api.invites) != 1 || api.invites[0] != pilatesC {
		t.Fatalf("expected one invite for the pilates channel, got %v", api.invites)
	}
	if c, _ := st.Customer(customer); len(c.Claimed) != 0 {
		t.Fatal("claim should be cleared after grant")
	}
}

func TestJoinRequestApprovesOnlyPaidUsers(t *testing.T) {
	b, api, st := setup(t)
	ctx := context.Background()
	req := tg.Update{ChatJoinRequest: &tg.ChatJoinRequest{Chat: tg.Chat{ID: pilatesC}, From: tg.User{ID: customer}, UserChatID: customer}}

	b.Handle(ctx, req)
	if len(api.approved) != 0 {
		t.Fatal("unpaid user must not be approved")
	}
	if !strings.Contains(api.last().text, "закритий канал") {
		t.Fatalf("unpaid user should get the offer, got %q", api.last().text)
	}

	if err := st.Grant(customer, "pilates"); err != nil {
		t.Fatal(err)
	}
	b.Handle(ctx, req)
	if len(api.approved) != 1 || api.approved[0] != customer {
		t.Fatalf("paid user should be approved, got %v", api.approved)
	}
}

func TestAdminGrantAndRevokeCommands(t *testing.T) {
	b, api, st := setup(t)
	ctx := context.Background()

	b.Handle(ctx, msg(customer, "/grant 42 pilates")) // not an admin: treated as normal text
	if st.HasAccess(customer, "pilates") {
		t.Fatal("non-admin /grant worked")
	}

	b.Handle(ctx, msg(admin, "/grant 42 pilates"))
	if !st.HasAccess(customer, "pilates") {
		t.Fatal("/grant did not grant")
	}
	b.Handle(ctx, msg(admin, "/revoke 42 pilates"))
	if st.HasAccess(customer, "pilates") {
		t.Fatal("/revoke did not revoke")
	}
	if len(api.removed) != 1 || api.removed[0] != customer {
		t.Fatalf("revoke should remove from channel, got %v", api.removed)
	}
}

func TestWaitlistNotifiesAdminOnce(t *testing.T) {
	b, api, _ := setup(t)
	ctx := context.Background()
	b.Handle(ctx, msg(customer, "/start core"))
	b.Handle(ctx, cb(customer, "wait"))
	if n := len(api.to(admin)); n != 1 {
		t.Fatalf("admin should be notified once, got %d", n)
	}
}
