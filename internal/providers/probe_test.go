package providers

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"
)

func TestProbeOpenRouterIncludesDecisionModels(t *testing.T) {
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("output_modalities") == "decisions" {
			io.WriteString(w, `{"data":[{"id":"perplexity/pplx-decider-v1.3:free"}]}`)
			return
		}
		io.WriteString(w, `{"data":[{"id":"openai/gpt-4o"}]}`)
	}))
	t.Cleanup(up.Close)

	got, err := ProbeModels(context.Background(), "openrouter", up.URL, "k", ProbeOptions{})
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"openai/gpt-4o", "perplexity/pplx-decider-v1.3:free"}
	if !reflect.DeepEqual(got.Models, want) {
		t.Fatalf("got %v, want %v", got.Models, want)
	}
	wantKinds := map[string]string{"perplexity/pplx-decider-v1.3:free": "decision"}
	if !reflect.DeepEqual(got.Kinds, wantKinds) {
		t.Fatalf("kinds: got %v, want %v", got.Kinds, wantKinds)
	}
}
