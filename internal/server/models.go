package server

import (
	"encoding/json"
	"net/http"
	"time"

	"github.com/aralde/operatorlm/internal/config"
)

type modelInfo struct {
	ID      string `json:"id"`
	Object  string `json:"object"`
	Created int64  `json:"created"`
	OwnedBy string `json:"owned_by"`
	// Kind is only set for models that are not chat models.
	Kind string `json:"kind,omitempty"`
}

func (s *Server) handleModels(w http.ResponseWriter, r *http.Request) {
	now := time.Now().Unix()
	var data []modelInfo

	for _, p := range s.reg.All() {
		stored, _ := s.cfg.FindProvider(p.Name())
		for _, m := range p.Models() {
			data = append(data, modelInfo{
				ID:      p.Prefix() + m,
				Object:  "model",
				Created: now,
				OwnedBy: p.Name(),
				Kind:    stored.ModelKinds[m],
			})
		}
	}
	for _, a := range s.cfg.AliasSnapshot() {
		if a.Disabled {
			continue
		}
		kind := a.Kind
		if kind == config.KindChat {
			kind = ""
		}
		data = append(data, modelInfo{
			ID:      a.Name,
			Object:  "model",
			Created: now,
			OwnedBy: "alias",
			Kind:    kind,
		})
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"object": "list",
		"data":   data,
	})
}
