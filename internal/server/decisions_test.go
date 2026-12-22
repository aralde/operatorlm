package server

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/aralde/operatorlm/internal/config"
	"github.com/aralde/operatorlm/internal/providers"
	"github.com/aralde/operatorlm/internal/router"
)

const decisionsReq = `{"model":"or/nvidia/nemotron-3.5-decision-8b:free","state":"Server is down, fix ASAP","questions":{"urgent":{"type":"noul","criteria":{"true":"time-sensitive","false":"not urgent"}}}}`

func decisionsServer(t *testing.T, provType string) (string, *string, *string) {
	t.Helper()
	var gotPath, gotModel string
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath = r.URL.Path
		var body struct {
			Model string `json:"model"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		gotModel = body.Model
		w.Header().Set("Content-Type", "application/json")
		io.WriteString(w, `{"model":"nvidia/nemotron-3.5-decision-8b:free","answers":{"urgent":{"type":"noul","noul":0.97,"confidence":0.97}},"usage":{"input_tokens":30,"output_tokens":0}}`)
	}))
	t.Cleanup(up.Close)

	t.Setenv("HOME", t.TempDir())
	t.Setenv("USERPROFILE", t.TempDir())
	cfg, err := config.Load()
	if err != nil {
		t.Fatal(err)
	}
	cfg.Providers = []config.Provider{{Name: "or", Type: provType, BaseURL: up.URL + "/api/v1", Prefix: "or/"}}
	ts := httptest.NewServer(New(cfg, providers.NewRegistry(cfg), nil, nil).Handler())
	t.Cleanup(ts.Close)
	return ts.URL, &gotPath, &gotModel
}

func postDecisions(t *testing.T, base string) (int, string) {
	t.Helper()
	resp, err := http.Post(base+"/v1/decisions", "application/json", strings.NewReader(decisionsReq))
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, string(b)
}

func TestDecisionsForwardedToOpenRouter(t *testing.T) {
	base, gotPath, gotModel := decisionsServer(t, "openrouter")

	status, body := postDecisions(t, base)
	if status != 200 || !strings.Contains(body, `"noul":0.97`) {
		t.Fatalf("%d %s", status, body)
	}
	if *gotPath != "/api/v1/decisions" || *gotModel != "nvidia/nemotron-3.5-decision-8b:free" {
		t.Fatalf("upstream got path=%q model=%q", *gotPath, *gotModel)
	}

	resp, err := http.Get(base + "/admin/usage")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	var snap router.UsageSnapshot
	if err := json.NewDecoder(resp.Body).Decode(&snap); err != nil {
		t.Fatal(err)
	}
	if len(snap.Aliases) != 1 || snap.Aliases[0].PromptTokens != 30 {
		t.Fatalf("usage: %+v", snap.Aliases)
	}
}

func TestDecisionsRejectedByOtherProviders(t *testing.T) {
	base, gotPath, _ := decisionsServer(t, "openai")

	status, body := postDecisions(t, base)
	if status != http.StatusBadRequest || !strings.Contains(body, "does not support") {
		t.Fatalf("%d %s", status, body)
	}
	if *gotPath != "" {
		t.Fatalf("upstream should not be called, got %q", *gotPath)
	}
}
