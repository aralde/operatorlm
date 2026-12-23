package config

import (
	"reflect"
	"testing"
)

func TestModelKindsSurviveSaveAndLoad(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("USERPROFILE", t.TempDir())
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	cfg.UpsertProvider(Provider{
		Name: "or", Type: "openrouter", Prefix: "or/", APIKeyRef: "x",
		Models:     []string{"a/chat", "b/decider:free"},
		ModelKinds: map[string]string{"b/decider:free": KindDecision, "a/chat": KindChat, "c/gone": KindDecision},
		Keys:       []KeySlot{{Name: "second", APIKeyRef: "y"}},
	})
	cfg.UpsertAlias(Alias{Name: "d", Strategy: "order", Kind: KindDecision})
	if err := cfg.Save(); err != nil {
		t.Fatal(err)
	}
	cfg, err = Load()
	if err != nil {
		t.Fatal(err)
	}
	p, _ := cfg.FindProvider("or")
	if want := map[string]string{"b/decider:free": KindDecision}; !reflect.DeepEqual(p.ModelKinds, want) {
		t.Fatalf("got %v, want %v", p.ModelKinds, want)
	}
	if len(p.Keys) != 1 {
		t.Fatalf("keys: %+v", p.Keys)
	}
	if a, _ := cfg.FindAlias("d"); a.Kind != KindDecision {
		t.Fatalf("alias kind %q", a.Kind)
	}

	p.ModelKinds = nil
	cfg.UpsertProvider(p)
	if p, _ = cfg.FindProvider("or"); p.ModelKind("b/decider:free") != KindDecision {
		t.Fatal("omitting model_kinds should keep the stored marks")
	}
}

func TestPrefixShadowedBy(t *testing.T) {
	cfg := &Config{Providers: []Provider{
		{Name: "first", Prefix: "or/"},
		{Name: "second", Prefix: "or/"},
		{Name: "other", Prefix: "x/"},
	}}
	for name, want := range map[string]string{"first": "", "second": "first", "other": ""} {
		if got := cfg.PrefixShadowedBy(name); got != want {
			t.Errorf("%s: got %q, want %q", name, got, want)
		}
	}
	cfg.Providers[0].Disabled = true
	if got := cfg.PrefixShadowedBy("second"); got != "" {
		t.Errorf("a disabled provider should not shadow, got %q", got)
	}
}
