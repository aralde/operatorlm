package config

import "strings"

const (
	KindChat     = "chat"
	KindDecision = "decision"
)

func ValidKind(kind string) bool {
	return kind == KindChat || kind == KindDecision
}

// ModelKind returns the kind of one of the provider's models. Models without
// a mark are chat models.
func (p Provider) ModelKind(model string) string {
	if k := p.ModelKinds[model]; k != "" {
		return k
	}
	return KindChat
}

// pruneModelKinds drops redundant chat marks and marks for models that are no
// longer exposed. An empty model list exposes everything, so all marks stay.
func pruneModelKinds(kinds map[string]string, models []string) map[string]string {
	exposed := make(map[string]bool, len(models))
	for _, m := range models {
		exposed[m] = true
	}
	out := map[string]string{}
	for m, k := range kinds {
		if k != KindChat && (len(models) == 0 || exposed[m]) {
			out[m] = k
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

// PrefixShadowedBy returns the enabled provider that captures every
// "<prefix><model>" request meant for the named provider, or "" if none does.
// Prefix routing stops at the first match, so the earlier provider wins.
func (c *Config) PrefixShadowedBy(name string) string {
	providers := c.Snapshot()
	for i, p := range providers {
		if p.Name != name {
			continue
		}
		if p.Disabled || p.Prefix == "" {
			return ""
		}
		for _, earlier := range providers[:i] {
			if !earlier.Disabled && earlier.Prefix != "" && strings.HasPrefix(p.Prefix, earlier.Prefix) {
				return earlier.Name
			}
		}
		return ""
	}
	return ""
}
