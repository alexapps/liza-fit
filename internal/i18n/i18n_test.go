package i18n

import (
	"slices"
	"testing"
)

func TestLocalesHaveSameKeys(t *testing.T) {
	b, err := Load("uk")
	if err != nil {
		t.Fatal(err)
	}
	want := b.Keys("uk")
	for _, l := range b.Langs() {
		if got := b.Keys(l); !slices.Equal(got, want) {
			t.Errorf("locale %s keys differ from uk:\n got %v\nwant %v", l, got, want)
		}
	}
}

func TestMatchAndFallback(t *testing.T) {
	b, _ := Load("uk")
	for code, want := range map[string]string{"en-US": "en", "uk": "uk", "de": "uk", "": "uk"} {
		if got := b.Match(code); got != want {
			t.Errorf("Match(%q) = %q, want %q", code, got, want)
		}
	}
	if b.T("de", "btn.menu") != b.T("uk", "btn.menu") {
		t.Error("unknown language should fall back to default")
	}
	if got := b.T("en", "btn.buy", "990 UAH"); got != "💳 Buy the course · 990 UAH" {
		t.Errorf("T with args = %q", got)
	}
}
