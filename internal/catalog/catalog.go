// Package catalog holds the editable bot content: courses, schedule, texts.
package catalog

import (
	"encoding/json"
	"fmt"
	"os"
)

type Course struct {
	ID          string `json:"id"`          // used in deep links: t.me/<bot>?start=<id>
	Title       string `json:"title"`       // button + card title
	Description string `json:"description"` // HTML allowed (Telegram subset)
	Price       string `json:"price"`       // display text, e.g. "990 грн"
	PayURL      string `json:"pay_url"`     // payment page (site / acquiring link)
	ChannelID   int64  `json:"channel_id"`  // private channel with the videos
}

type Catalog struct {
	Welcome       string   `json:"welcome"`
	Groups        string   `json:"groups"`         // schedule text
	Personal      string   `json:"personal"`       // personal / online coaching text
	PersonalURL   string   `json:"personal_url"`   // where to write Liza directly
	Waitlist      string   `json:"waitlist"`       // Core challenge text
	PaidThanks    string   `json:"paid_thanks"`    // after "I paid"
	AccessGranted string   `json:"access_granted"` // sent together with the invite link
	Courses       []Course `json:"courses"`
}

func Load(path string) (*Catalog, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var c Catalog
	if err := json.Unmarshal(b, &c); err != nil {
		return nil, fmt.Errorf("catalog %s: %w", path, err)
	}
	seen := map[string]bool{}
	for _, cr := range c.Courses {
		if cr.ID == "" || seen[cr.ID] {
			return nil, fmt.Errorf("catalog: empty or duplicate course id %q", cr.ID)
		}
		seen[cr.ID] = true
	}
	return &c, nil
}

func (c *Catalog) Course(id string) (Course, bool) {
	for _, cr := range c.Courses {
		if cr.ID == id {
			return cr, true
		}
	}
	return Course{}, false
}

func (c *Catalog) CourseByChannel(chatID int64) (Course, bool) {
	for _, cr := range c.Courses {
		if cr.ChannelID == chatID {
			return cr, true
		}
	}
	return Course{}, false
}
