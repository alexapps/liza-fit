package store

import (
	"os"
	"path/filepath"
	"testing"
)

func TestPersistsAcrossReopen(t *testing.T) {
	p := filepath.Join(t.TempDir(), "sub", "c.json")
	s, err := Open(p)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.Claim(7, "Olha", "olha", "pilates"); err != nil {
		t.Fatal(err)
	}
	if err := s.Grant(7, "bodypump"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.JoinWaitlist(8, "Ira", "", "core"); err != nil {
		t.Fatal(err)
	}
	if err := s.SetLang(7, "en"); err != nil {
		t.Fatal(err)
	}
	o, err := s.NewOrder(7, "pilates", 99000, "sandbox")
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := s.SetOrderStatus(o.ID, "paid"); err != nil {
		t.Fatal(err)
	}

	s2, err := Open(p)
	if err != nil {
		t.Fatal(err)
	}
	if !s2.HasAccess(7, "bodypump") || s2.HasAccess(7, "pilates") {
		t.Fatal("access not persisted correctly")
	}
	st := s2.Stats()
	if st.Users != 2 || st.Pending["pilates"] != 1 || st.Granted["bodypump"] != 1 || st.Waitlist["core"] != 1 || st.Paid != 1 {
		t.Fatalf("unexpected stats: %+v", st)
	}
	if c, _ := s2.Customer(7); c.Name != "Olha" || c.Username != "olha" || c.Lang != "en" {
		t.Fatalf("customer not kept: %+v", c)
	}
	if got, ok := s2.Order(o.ID); !ok || got.Status != "paid" || got.AmountKop != 99000 {
		t.Fatalf("order not kept: %+v", got)
	}
}

func TestOrderStatusIsIdempotent(t *testing.T) {
	s, _ := Open(filepath.Join(t.TempDir(), "c.json"))
	o, _ := s.NewOrder(1, "pilates", 100, "sandbox")
	if _, changed, _ := s.SetOrderStatus(o.ID, "paid"); !changed {
		t.Fatal("first paid should change")
	}
	if _, changed, _ := s.SetOrderStatus(o.ID, "paid"); changed {
		t.Fatal("repeated webhook must not change again")
	}
	if _, changed, _ := s.SetOrderStatus(o.ID, "failed"); changed {
		t.Fatal("paid order must not become failed")
	}
	if _, changed, _ := s.SetOrderStatus(o.ID, "refunded"); !changed {
		t.Fatal("paid -> refunded should change")
	}
}

func TestReadsOldFormat(t *testing.T) {
	p := filepath.Join(t.TempDir(), "c.json")
	old := `[{"user_id":5,"name":"A","granted":{"pilates":"2026-01-01T00:00:00Z"},"waitlist":true}]`
	if err := os.WriteFile(p, []byte(old), 0o600); err != nil {
		t.Fatal(err)
	}
	s, err := Open(p)
	if err != nil {
		t.Fatal(err)
	}
	if !s.HasAccess(5, "pilates") || s.Stats().Waitlist["core"] != 1 {
		t.Fatalf("old format not migrated: %+v", s.Stats())
	}
}
