// Package catalog holds the editable bot content: courses, schedule, texts.
//
// Every text field is a Text: in JSON it is either a plain string (one
// language) or an object keyed by language code, e.g.
//
//	"title": {"uk": "Пілатес", "en": "Pilates"}
//
// Missing translations fall back to the default language.
package catalog

import (
	"encoding/json"
	"fmt"
	"os"
	"sort"
)

// Text is a localized string: language code -> text. Key "" holds a value
// given as a plain JSON string.
type Text map[string]string

func (t *Text) UnmarshalJSON(b []byte) error {
	var s string
	if err := json.Unmarshal(b, &s); err == nil {
		*t = Text{"": s}
		return nil
	}
	var m map[string]string
	if err := json.Unmarshal(b, &m); err != nil {
		return fmt.Errorf("text must be a string or {\"lang\": \"text\"}: %w", err)
	}
	*t = m
	return nil
}

// In returns the text for lang, falling back to def, then to any value.
func (t Text) In(lang, def string) string {
	for _, k := range []string{lang, def, ""} {
		if v, ok := t[k]; ok {
			return v
		}
	}
	keys := make([]string, 0, len(t))
	for k := range t {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	if len(keys) > 0 {
		return t[keys[0]]
	}
	return ""
}

type Course struct {
	ID          string `json:"id"`          // used in deep links: t.me/<bot>?start=<id>
	Title       Text   `json:"title"`       // button + card title
	Description Text   `json:"description"` // HTML allowed (Telegram subset)
	Price       Text   `json:"price"`       // display text, e.g. "990 грн"
	AmountUAH   int    `json:"amount_uah"`  // charged via acquiring; 0 = not sold through the bot
	PayURL      string `json:"pay_url"`     // manual mode: external payment page / DM link
	PreviewURL  string `json:"preview_url"` // public preview channel
	ChannelID   int64  `json:"channel_id"`  // private channel with the videos
	Waitlist    bool   `json:"waitlist"`    // not on sale yet: card offers the waitlist
}

type Catalog struct {
	DefaultLang    string   `json:"default_lang"` // e.g. "uk"
	Welcome        Text     `json:"welcome"`
	Groups         Text     `json:"groups"`           // schedule text
	Personal       Text     `json:"personal"`         // personal / online coaching text
	PersonalURL    string   `json:"personal_url"`     // where to write Liza directly
	FreeChannelURL string   `json:"free_channel_url"` // free public channel
	SiteURL        string   `json:"site_url"`
	Waitlist       Text     `json:"waitlist"`       // reply after joining a waitlist
	PaidThanks     Text     `json:"paid_thanks"`    // after "I paid" (manual mode)
	AccessGranted  Text     `json:"access_granted"` // sent together with the invite link
	Courses        []Course `json:"courses"`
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
	if c.DefaultLang == "" {
		c.DefaultLang = "uk"
	}
	seen := map[string]bool{}
	for _, cr := range c.Courses {
		if cr.ID == "" || seen[cr.ID] {
			return nil, fmt.Errorf("catalog: empty or duplicate course id %q", cr.ID)
		}
		seen[cr.ID] = true
		if !cr.Waitlist && cr.ChannelID == 0 {
			return nil, fmt.Errorf("catalog: course %q needs channel_id (or waitlist: true)", cr.ID)
		}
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
		if cr.ChannelID != 0 && cr.ChannelID == chatID {
			return cr, true
		}
	}
	return Course{}, false
}
