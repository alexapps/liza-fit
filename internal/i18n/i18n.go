// Package i18n holds the bot's interface strings (buttons, system replies).
// Course content lives in the catalog; this package covers everything else.
//
// To add a language, drop locales/<code>.json with the same keys as uk.json.
// Missing keys fall back to the default language.
package i18n

import (
	"embed"
	"encoding/json"
	"fmt"
	"path"
	"sort"
	"strings"
)

//go:embed locales/*.json
var files embed.FS

type Bundle struct {
	def  string
	msgs map[string]map[string]string
}

// Load reads the embedded locales; def is the fallback language.
func Load(def string) (*Bundle, error) {
	b := &Bundle{def: def, msgs: map[string]map[string]string{}}
	entries, err := files.ReadDir("locales")
	if err != nil {
		return nil, err
	}
	for _, e := range entries {
		raw, err := files.ReadFile(path.Join("locales", e.Name()))
		if err != nil {
			return nil, err
		}
		var m map[string]string
		if err := json.Unmarshal(raw, &m); err != nil {
			return nil, fmt.Errorf("locale %s: %w", e.Name(), err)
		}
		b.msgs[strings.TrimSuffix(e.Name(), ".json")] = m
	}
	if _, ok := b.msgs[def]; !ok {
		return nil, fmt.Errorf("default locale %q not found", def)
	}
	return b, nil
}

func (b *Bundle) Default() string { return b.def }

// Langs lists available language codes, default first.
func (b *Bundle) Langs() []string {
	out := []string{b.def}
	var rest []string
	for k := range b.msgs {
		if k != b.def {
			rest = append(rest, k)
		}
	}
	sort.Strings(rest)
	return append(out, rest...)
}

func (b *Bundle) Has(lang string) bool { _, ok := b.msgs[lang]; return ok }

// Match maps a Telegram language_code ("uk", "en-US", ...) to a supported
// language, or the default.
func (b *Bundle) Match(code string) string {
	code = strings.ToLower(code)
	if i := strings.IndexAny(code, "-_"); i > 0 {
		code = code[:i]
	}
	if b.Has(code) {
		return code
	}
	return b.def
}

// T returns the message for key in lang; args are applied with fmt.Sprintf.
func (b *Bundle) T(lang, key string, args ...any) string {
	s, ok := b.msgs[lang][key]
	if !ok {
		if s, ok = b.msgs[b.def][key]; !ok {
			return key
		}
	}
	if len(args) > 0 {
		return fmt.Sprintf(s, args...)
	}
	return s
}

// Keys returns all keys of a language (used in tests to check completeness).
func (b *Bundle) Keys(lang string) []string {
	var out []string
	for k := range b.msgs[lang] {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}
