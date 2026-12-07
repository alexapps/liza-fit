package catalog

import (
	"encoding/json"
	"testing"
)

func TestExampleCatalogLoads(t *testing.T) {
	c, err := Load("../../config/catalog.example.json")
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"pilates", "bodypump"} {
		cr, ok := c.Course(id)
		if !ok || cr.ChannelID == 0 || cr.PayURL == "" || cr.PreviewURL == "" || cr.AmountUAH == 0 {
			t.Fatalf("course %s incomplete: %+v", id, cr)
		}
		if got, ok := c.CourseByChannel(cr.ChannelID); !ok || got.ID != id {
			t.Fatalf("CourseByChannel(%d) = %v", cr.ChannelID, got.ID)
		}
		for _, l := range []string{"uk", "en"} {
			if cr.Description[l] == "" || cr.Title[l] == "" {
				t.Errorf("course %s: missing %s text", id, l)
			}
		}
	}
	if core, ok := c.Course("core"); !ok || !core.Waitlist {
		t.Fatal("core should be a waitlist course")
	}
}

func TestTextFallback(t *testing.T) {
	var v struct{ A, B Text }
	if err := json.Unmarshal([]byte(`{"A":"plain","B":{"uk":"укр","en":"eng"}}`), &v); err != nil {
		t.Fatal(err)
	}
	if v.A.In("en", "uk") != "plain" || v.B.In("en", "uk") != "eng" || v.B.In("de", "uk") != "укр" {
		t.Fatalf("fallback wrong: %+v", v)
	}
}
