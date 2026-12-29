package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/aralde/operatorlm/internal/config"
	"github.com/aralde/operatorlm/internal/providers"
	"github.com/aralde/operatorlm/internal/router"
)

func explainServer(t *testing.T) (*Server, string, *[]string) {
	t.Helper()
	cfg, _, paths := kindsServer(t, 200)
	cfg.Aliases = append(cfg.Aliases, config.Alias{Name: "multi", Targets: []config.AliasTarget{
		{Provider: "or", UpstreamModel: "chatty", Order: 2, RPM: 2},
		{Provider: "or", UpstreamModel: "chatty", Order: 1},
	}})
	cfg.Reliability.DefaultFallbackAlias = "chats"
	srv := New(cfg, providers.NewRegistry(cfg), nil, nil)
	ts := httptest.NewServer(srv.Handler())
	t.Cleanup(ts.Close)
	return srv, ts.URL, paths
}

func getExplain(t *testing.T, base, name string) (int, router.Explanation) {
	t.Helper()
	resp, err := http.Get(base + "/admin/aliases/" + name + "/explain")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	var ex router.Explanation
	if resp.StatusCode == http.StatusOK {
		if err := json.NewDecoder(resp.Body).Decode(&ex); err != nil {
			t.Fatal(err)
		}
	}
	return resp.StatusCode, ex
}

func TestExplainAliasOrderAndState(t *testing.T) {
	srv, base, paths := explainServer(t)
	rl := srv.rt.RateLimiter()
	rl.Record("alias:multi/#0")
	rl.Record("alias:multi/#0")
	srv.rt.Breaker().MarkCooldownFor("alias:multi/#1", router.ClassServer, time.Minute)

	status, ex := getExplain(t, base, "multi")
	if status != 200 {
		t.Fatalf("status %d", status)
	}
	if ex.FallbackAlias != "chats" || len(ex.Targets) != 2 {
		t.Fatalf("got %+v", ex)
	}
	first, second := ex.Targets[0], ex.Targets[1]
	if first.TargetIndex != 1 || first.State != "open" || first.Verdict != router.VerdictSkip || first.CooldownRemainingMs <= 0 {
		t.Fatalf("first target: %+v", first)
	}
	if second.TargetIndex != 0 || second.RPMUsed != 2 || second.RPMRemaining == nil || *second.RPMRemaining != 0 || second.Verdict != router.VerdictSkip {
		t.Fatalf("second target: %+v", second)
	}
	if len(*paths) != 0 {
		t.Fatalf("explain sent upstream requests: %v", *paths)
	}
	if !srv.rt.Breaker().Allow("alias:multi/#0") {
		t.Fatal("explain changed breaker state")
	}
}

func TestExplainProbeAfterCooldown(t *testing.T) {
	srv, base, _ := explainServer(t)
	srv.rt.Breaker().MarkCooldownFor("alias:chats/#0", router.ClassRateLimit, time.Nanosecond)
	time.Sleep(time.Millisecond)

	_, ex := getExplain(t, base, "chats")
	if got := ex.Targets[0]; got.Verdict != router.VerdictProbe || got.CooldownRemainingMs != 0 {
		t.Fatalf("got %+v", got)
	}
	if !srv.rt.Breaker().Allow("alias:chats/#0") {
		t.Fatal("explain took the half-open probe slot")
	}
}

func TestExplainUnknownAlias(t *testing.T) {
	_, base, _ := explainServer(t)
	if status, _ := getExplain(t, base, "nope"); status != http.StatusNotFound {
		t.Fatalf("status %d", status)
	}
}

func TestExplainDisabledAlias(t *testing.T) {
	srv, base, _ := explainServer(t)
	srv.cfg.SetAliasDisabled("multi", true)

	_, ex := getExplain(t, base, "multi")
	if !ex.Disabled || len(ex.Targets) != 2 {
		t.Fatalf("got %+v", ex)
	}
	for _, tg := range ex.Targets {
		if tg.Verdict != router.VerdictSkip || tg.Reason != "alias disabled" || tg.State != "closed" {
			t.Fatalf("target: %+v", tg)
		}
	}
	if ex.Targets[1].RPM != 2 {
		t.Fatalf("RPM not reported: %+v", ex.Targets[1])
	}
}

func TestExplainFallbackKindMismatch(t *testing.T) {
	_, base, _ := explainServer(t)
	if _, ex := getExplain(t, base, "deciders"); ex.FallbackAlias != "" {
		t.Fatalf("decision alias reported chat fallback %q", ex.FallbackAlias)
	}
}
