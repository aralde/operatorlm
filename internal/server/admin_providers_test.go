package server

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/aralde/operatorlm/internal/config"
)

func listProviders(t *testing.T, base string) []config.Provider {
	t.Helper()
	resp, err := http.Get(base + "/admin/providers")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	var out []config.Provider
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		t.Fatal(err)
	}
	return out
}

func TestProviderListIncludesStoredSettings(t *testing.T) {
	cfg, base, _ := kindsServer(t, 200)
	cfg.UpsertProvider(config.Provider{
		Name: "ollama", Type: "custom", BaseURL: "http://127.0.0.1:1/v1", Prefix: "ollama/", APIKeyRef: "ref",
		Keys: []config.KeySlot{{Name: "second", APIKeyRef: "ref2"}}, Disabled: true,
	})

	got := listProviders(t, base)
	if len(got) != 2 || got[0].Name != "or" || got[1].Name != "ollama" {
		t.Fatalf("want or, ollama in config order, got %+v", got)
	}
	if p := got[1]; p.BaseURL != "http://127.0.0.1:1/v1" || !p.Disabled || len(p.Keys) != 1 {
		t.Fatalf("stored settings missing: %+v", p)
	}
}

func TestEditingProviderKeepsOmittedSettings(t *testing.T) {
	cfg, base, _ := kindsServer(t, 200)
	cfg.UpsertProvider(config.Provider{
		Name: "az", Type: "azure-openai", BaseURL: "https://me.example", Prefix: "az/", APIKeyRef: "custom-ref", ApiVersion: "2025-01-01",
	})

	if status, body := postAdmin(t, base+"/admin/providers", `{"name":"az","type":"azure-openai","prefix":"az/","models":["m"]}`); status != 200 {
		t.Fatalf("%d %s", status, body)
	}
	p, _ := cfg.FindProvider("az")
	if p.BaseURL != "https://me.example" || p.APIKeyRef != "custom-ref" || p.ApiVersion != "2025-01-01" || len(p.Models) != 1 {
		t.Fatalf("got %+v", p)
	}
}

func TestEditingAliasKeepsItDisabled(t *testing.T) {
	cfg, base, _ := kindsServer(t, 200)
	cfg.SetAliasDisabled("chats", true)
	postAdmin(t, base+"/admin/aliases", `{"name":"chats","kind":"chat","targets":[{"provider":"or","upstream_model":"chatty"}]}`)
	if a, _ := cfg.FindAlias("chats"); !a.Disabled {
		t.Fatal("editing re-enabled the alias")
	}
}
