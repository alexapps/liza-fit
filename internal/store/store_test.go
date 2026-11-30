package store

import (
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
	if _, err := s.JoinWaitlist(8, "Ira", ""); err != nil {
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
	if st.Users != 2 || st.Pending["pilates"] != 1 || st.Granted["bodypump"] != 1 || len(st.Waitlist) != 1 {
		t.Fatalf("unexpected stats: %+v", st)
	}
	if c, _ := s2.Customer(7); c.Name != "Olha" || c.Username != "olha" {
		t.Fatalf("name not kept: %+v", c)
	}
}
