package server

import (
	"fmt"

	"github.com/aralde/operatorlm/internal/config"
	"github.com/aralde/operatorlm/internal/providers"
)

// kindMismatch explains why model cannot be served on the requested endpoint,
// or returns "" when it can. Unmarked models are let through to
// /v1/decisions: configs written before kinds existed don't mark them.
func (s *Server) kindMismatch(kind providers.Kind, model string) string {
	if a, ok := s.cfg.FindAlias(model); ok {
		switch {
		case kind != providers.KindDecisions && a.Kind == config.KindDecision:
			return fmt.Sprintf("alias %q routes to decision models: use POST /v1/decisions", model)
		case kind == providers.KindDecisions && a.Kind == config.KindChat:
			return fmt.Sprintf("alias %q routes to chat models and cannot be used on /v1/decisions", model)
		}
		return ""
	}
	attempts, err := s.rt.Resolve(model)
	if err != nil || len(attempts) == 0 {
		return ""
	}
	return targetMismatch(kind, attempts[0].Provider, attempts[0].UpstreamModel)
}

func targetMismatch(kind providers.Kind, p config.Provider, model string) string {
	if kind != providers.KindDecisions && p.ModelKind(model) == config.KindDecision {
		return fmt.Sprintf("model %q is a decision model: use POST /v1/decisions", model)
	}
	return ""
}

// canFallBackTo reports whether the default fallback alias serves the same
// kind of request as the one that failed.
func (s *Server) canFallBackTo(alias string, kind providers.Kind) bool {
	a, _ := s.cfg.FindAlias(alias)
	return (a.Kind == config.KindDecision) == (kind == providers.KindDecisions)
}
