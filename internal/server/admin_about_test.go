package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"runtime"
	"testing"

	"github.com/aralde/operatorlm/internal/update"
)

func TestAboutReportsBuildAndUpdateState(t *testing.T) {
	s := &Server{upd: update.NewManager("v1.2.3")}
	rec := httptest.NewRecorder()
	s.handleAbout(rec, httptest.NewRequest(http.MethodGet, "/admin/about", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d", rec.Code)
	}
	var got aboutInfo
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if got.OS != runtime.GOOS || got.Arch != runtime.GOARCH || got.Variant == "" || got.ReleasesURL == "" {
		t.Fatalf("unexpected about info: %+v", got)
	}
	if got.Update == nil || got.Update.Status != "idle" || got.Update.Current != "v1.2.3" {
		t.Fatalf("unexpected update state: %+v", got.Update)
	}
}

func TestUpdateLookupRequiresAdminHeader(t *testing.T) {
	s := &Server{upd: update.NewManager("")}
	rec := httptest.NewRecorder()
	s.handleUpdateLookup(rec, httptest.NewRequest(http.MethodPost, "/admin/update/lookup", nil))
	if rec.Code != http.StatusForbidden {
		t.Fatalf("status %d, want 403", rec.Code)
	}

	rec = httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/admin/update/lookup", nil)
	req.Header.Set("X-OperatorLM-Admin", "1")
	s.handleUpdateLookup(rec, req)
	var st update.State
	if err := json.Unmarshal(rec.Body.Bytes(), &st); err != nil {
		t.Fatal(err)
	}
	if rec.Code != http.StatusOK || st.Status != "devbuild" {
		t.Fatalf("status %d state %+v, want devbuild", rec.Code, st)
	}
}
