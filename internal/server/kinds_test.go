package server

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/zalando/go-keyring"

	"github.com/aralde/operatorlm/internal/config"
	"github.com/aralde/operatorlm/internal/providers"
)

func kindsServer(t *testing.T, upstreamStatus int) (*config.Config, string, *[]string) {
	t.Helper()
	keyring.MockInit()
	if err := config.SetSecret("operatorlm:test-or", "k"); err != nil {
		t.Fatal(err)
	}
	var paths []string
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		paths = append(paths, r.URL.Path)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(upstreamStatus)
		io.WriteString(w, `{}`)
	}))
	t.Cleanup(up.Close)
	t.Setenv("HOME", t.TempDir())
	t.Setenv("USERPROFILE", t.TempDir())
	cfg, err := config.Load()
	if err != nil {
		t.Fatal(err)
	}
	cfg.Reliability.MaxRetries = 0
	cfg.Reliability.BackoffBaseMs = 1
	cfg.Providers = []config.Provider{{
		Name: "or", Type: "openrouter", BaseURL: up.URL, Prefix: "or/", APIKeyRef: "operatorlm:test-or",
		Models:     []string{"chatty", "decider"},
		ModelKinds: map[string]string{"decider": config.KindDecision},
	}}
	cfg.Aliases = []config.Alias{
		{Name: "chats", Kind: config.KindChat, Targets: []config.AliasTarget{{Provider: "or", UpstreamModel: "chatty"}}},
		{Name: "deciders", Kind: config.KindDecision, Targets: []config.AliasTarget{{Provider: "or", UpstreamModel: "decider"}}},
	}
	ts := httptest.NewServer(New(cfg, providers.NewRegistry(cfg), nil, nil).Handler())
	t.Cleanup(ts.Close)
	return cfg, ts.URL, &paths
}

func postAdmin(t *testing.T, url, body string) (int, string) {
	t.Helper()
	req, _ := http.NewRequest(http.MethodPost, url, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-OperatorLM-Admin", "1")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, string(b)
}

func TestWrongEndpointForKind(t *testing.T) {
	cfg, base, paths := kindsServer(t, 200)
	cfg.Reliability.DefaultFallbackAlias = "chats"

	for _, tc := range []struct{ path, model, want string }{
		{"/v1/chat/completions", "or/decider", "use POST /v1/decisions"},
		{"/v1/chat/completions", "deciders", "use POST /v1/decisions"},
		{"/v1/decisions", "chats", "routes to chat models"},
	} {
		status, body := postAdmin(t, base+tc.path, `{"model":"`+tc.model+`"}`)
		if status != 400 || !strings.Contains(body, tc.want) {
			t.Errorf("%s %s: %d %s", tc.path, tc.model, status, body)
		}
	}
	if len(*paths) != 0 {
		t.Fatalf("upstream should not be called: %v", *paths)
	}

	for _, tc := range []struct{ path, model string }{
		{"/v1/decisions", "or/decider"},
		{"/v1/decisions", "deciders"},
		{"/v1/chat/completions", "or/chatty"},
		{"/v1/chat/completions", "chats"},
	} {
		if status, body := postAdmin(t, base+tc.path, `{"model":"`+tc.model+`"}`); status != 200 {
			t.Errorf("%s %s: %d %s", tc.path, tc.model, status, body)
		}
	}
}

func TestFailedDecisionDoesNotFallBackToChat(t *testing.T) {
	cfg, base, paths := kindsServer(t, 503)
	cfg.Reliability.DefaultFallbackAlias = "chats"

	postAdmin(t, base+"/v1/decisions", `{"model":"or/decider"}`)
	if len(*paths) == 0 {
		t.Fatal("upstream was never called")
	}
	calls := len(*paths)

	cfg.Reliability.DefaultFallbackAlias = "deciders"
	postAdmin(t, base+"/v1/decisions", `{"model":"or/decider"}`)
	if got := len(*paths) - calls; got <= calls {
		t.Fatalf("decision fallback alias was not used: %d calls, then %d", calls, got)
	}
}

func TestAliasKindValidation(t *testing.T) {
	cfg, base, _ := kindsServer(t, 200)
	target := func(m string) string { return `{"provider":"or","upstream_model":"` + m + `"}` }

	for _, tc := range []struct {
		name, body string
		status     int
		kind       string
	}{
		{"inferred", `"targets":[` + target("decider") + `]`, 200, config.KindDecision},
		{"legacy", `"targets":[` + target("chatty") + `]`, 200, ""},
		{"mixed", `"targets":[` + target("chatty") + `,` + target("decider") + `]`, 400, ""},
		{"wrong", `"kind":"decision","targets":[` + target("chatty") + `]`, 400, ""},
		{"unknown", `"kind":"nope","targets":[` + target("chatty") + `]`, 400, ""},
	} {
		status, body := postAdmin(t, base+"/admin/aliases", `{"name":"`+tc.name+`",`+tc.body+`}`)
		if status != tc.status {
			t.Errorf("%s: %d %s", tc.name, status, body)
		}
		if a, ok := cfg.FindAlias(tc.name); ok != (tc.status == 200) || a.Kind != tc.kind {
			t.Errorf("%s: stored=%v kind=%q", tc.name, ok, a.Kind)
		}
	}
}

func TestSavingShadowedPrefixWarns(t *testing.T) {
	_, base, _ := kindsServer(t, 200)
	status, body := postAdmin(t, base+"/admin/providers", `{"name":"dup","type":"openrouter","prefix":"or/","models":["x"]}`)
	if status != 200 || !strings.Contains(body, `already taken by provider`) {
		t.Fatalf("%d %s", status, body)
	}
}
