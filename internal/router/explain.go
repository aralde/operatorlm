package router

import (
	"fmt"
	"time"

	"github.com/aralde/operatorlm/internal/config"
)

// Verdicts reported by Explain for each target.
const (
	VerdictTry   = "try"   // dispatch would call this target
	VerdictProbe = "probe" // cooldown elapsed: dispatch would send a half-open probe
	VerdictSkip  = "skip"  // dispatch would pass over this target
)

// TargetExplanation describes how dispatch would treat one alias target now.
type TargetExplanation struct {
	Position            int     `json:"position"`
	TargetIndex         int     `json:"target_index"`
	ID                  string  `json:"id"`
	Provider            string  `json:"provider"`
	Key                 string  `json:"key"`
	UpstreamModel       string  `json:"upstream_model"`
	State               string  `json:"state"`
	ConsecutiveFails    int     `json:"consecutive_failures"`
	CooldownRemainingMs int64   `json:"cooldown_remaining_ms"`
	CooldownEndsAt      *string `json:"cooldown_ends_at,omitempty"`
	LastError           string  `json:"last_error,omitempty"`
	LastClass           string  `json:"last_class,omitempty"`
	RPM                 int     `json:"rpm"`
	RPMUsed             int     `json:"rpm_used"`
	RPMRemaining        *int    `json:"rpm_remaining,omitempty"`
	Verdict             string  `json:"verdict"`
	Reason              string  `json:"reason"`
}

// Explanation is a dry run of alias resolution: the targets in the order
// dispatch would try them, with the live state that decides each one.
type Explanation struct {
	Alias         string              `json:"alias"`
	Strategy      string              `json:"strategy"`
	Disabled      bool                `json:"disabled"`
	FallbackAlias string              `json:"fallback_alias,omitempty"`
	Error         string              `json:"error,omitempty"`
	Targets       []TargetExplanation `json:"targets"`
}

// Explain resolves an alias the way dispatch would and reports each target's
// breaker and rate-limit state. It changes no state and sends no request.
// A target that fails to resolve is reported in Error rather than returned.
func (r *Router) Explain(name string, now time.Time) (Explanation, bool) {
	a, ok := r.cfg.FindAlias(name)
	if !ok {
		return Explanation{}, false
	}
	strategy := a.Strategy
	if strategy == "" || strategy == "fallback" {
		strategy = "order"
	}
	ex := Explanation{
		Alias:         a.Name,
		Strategy:      strategy,
		Disabled:      a.Disabled,
		FallbackAlias: r.cfg.GetReliability().DefaultFallbackAlias,
		Targets:       []TargetExplanation{},
	}
	fb, _ := r.cfg.FindAlias(ex.FallbackAlias)
	if ex.FallbackAlias == a.Name || (fb.Kind == config.KindDecision) != (a.Kind == config.KindDecision) {
		ex.FallbackAlias = ""
	}
	attempts, err := r.resolveAlias(a)
	if err != nil {
		ex.Error = err.Error()
		return ex, true
	}
	for i, att := range attempts {
		id := att.ID()
		v := r.breaker.Peek(id, now)
		t := TargetExplanation{
			Position:            i + 1,
			TargetIndex:         att.TargetIdx,
			ID:                  id,
			Provider:            att.Provider.Name,
			Key:                 att.KeyName,
			UpstreamModel:       att.UpstreamModel,
			State:               v.State.String(),
			ConsecutiveFails:    v.ConsecutiveFails,
			CooldownRemainingMs: v.CooldownRemaining.Milliseconds(),
			LastError:           v.LastError,
			RPM:                 att.RPM,
			RPMUsed:             r.rl.Count(id, now),
		}
		if v.LastClass != ClassOK {
			t.LastClass = v.LastClass.String()
		}
		if !v.CooldownEndsAt.IsZero() {
			s := v.CooldownEndsAt.UTC().Format(time.RFC3339)
			t.CooldownEndsAt = &s
		}
		if att.RPM > 0 {
			rem := max(att.RPM-t.RPMUsed, 0)
			t.RPMRemaining = &rem
		}
		if a.Disabled {
			t.Verdict, t.Reason = VerdictSkip, "alias disabled"
		} else {
			t.Verdict, t.Reason = verdict(v, t)
		}
		ex.Targets = append(ex.Targets, t)
	}
	return ex, true
}

func verdict(v TargetView, t TargetExplanation) (string, string) {
	switch {
	case v.State == StateOpen && v.CooldownRemaining > 0:
		return VerdictSkip, fmt.Sprintf("breaker open, cooldown %s left", v.CooldownRemaining.Round(time.Second))
	case v.State == StateHalfOpen && v.ProbeInFlight:
		return VerdictSkip, "breaker half-open, a probe is already in flight"
	case t.RPMRemaining != nil && *t.RPMRemaining == 0:
		return VerdictSkip, fmt.Sprintf("rate limit reached (%d/%d requests in the last 60s)", t.RPMUsed, t.RPM)
	case v.State == StateOpen || v.State == StateHalfOpen:
		return VerdictProbe, "cooldown elapsed, the next request is a half-open probe"
	}
	return VerdictTry, "breaker closed"
}
