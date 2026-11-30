package catalog

import "testing"

func TestExampleCatalogLoads(t *testing.T) {
	c, err := Load("../../config/catalog.example.json")
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"pilates", "bodypump"} {
		cr, ok := c.Course(id)
		if !ok || cr.ChannelID == 0 || cr.PayURL == "" {
			t.Fatalf("course %s incomplete: %+v", id, cr)
		}
		if got, ok := c.CourseByChannel(cr.ChannelID); !ok || got.ID != id {
			t.Fatalf("CourseByChannel(%d) = %v", cr.ChannelID, got.ID)
		}
	}
}
