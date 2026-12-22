package server

import (
	"context"
	"net/http"
	"runtime"

	"github.com/aralde/operatorlm/internal/update"
	"github.com/aralde/operatorlm/internal/version"
)

type aboutInfo struct {
	Name        string        `json:"name"`
	Version     string        `json:"version"`
	DevBuild    bool          `json:"dev_build"`
	OS          string        `json:"os"`
	Arch        string        `json:"arch"`
	Variant     string        `json:"variant,omitempty"`
	GoVersion   string        `json:"go_version"`
	ReleasesURL string        `json:"releases_url"`
	Update      *update.State `json:"update,omitempty"`
}

func (s *Server) handleAbout(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	info := aboutInfo{
		Name:        "OperatorLM",
		Version:     version.Version,
		DevBuild:    version.Version == "",
		OS:          runtime.GOOS,
		Arch:        runtime.GOARCH,
		GoVersion:   runtime.Version(),
		ReleasesURL: update.ReleasesURL(),
	}
	if s.upd != nil {
		st := s.upd.Snapshot()
		info.Update = &st
		info.Variant = s.upd.Variant()
	}
	writeJSON(w, http.StatusOK, info)
}

// handleUpdateLookup checks GitHub for a newer release without installing it.
// It blocks until the check finishes so the caller gets the outcome directly.
func (s *Server) handleUpdateLookup(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if r.Header.Get("X-OperatorLM-Admin") != "1" {
		http.Error(w, "forbidden: missing X-OperatorLM-Admin header", http.StatusForbidden)
		return
	}
	if s.upd == nil {
		http.Error(w, "updater disabled", http.StatusServiceUnavailable)
		return
	}
	s.upd.Check(context.WithoutCancel(r.Context()))
	writeJSON(w, http.StatusOK, s.upd.Snapshot())
}
