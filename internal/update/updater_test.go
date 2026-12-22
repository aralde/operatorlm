package update

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"runtime"
	"testing"
)

func TestPickAssetsExactVariant(t *testing.T) {
	ext := ""
	if runtime.GOOS == "windows" {
		ext = ".exe"
	}
	base := "OperatorLM-" + runtime.GOOS + "-" + runtime.GOARCH
	rel := &releaseInfo{Assets: []releaseAsset{
		{Name: base + ext},
		{Name: base + "-headless" + ext},
		{Name: "checksums.txt"},
	}}
	bin, sums, err := pickAssets(rel)
	if err != nil {
		t.Fatal(err)
	}
	if want := base + variantSuffix + ext; bin.Name != want {
		t.Fatalf("picked %s, want %s", bin.Name, want)
	}
	if sums.Name != "checksums.txt" {
		t.Fatalf("checksums asset %s", sums.Name)
	}
}

func TestCheckReportsWithoutInstalling(t *testing.T) {
	cases := []struct {
		current, latest, want string
	}{
		{"v0.2.2", "v0.3.0", "available"},
		{"v0.3.0", "v0.3.0", "uptodate"},
		{"v0.4.0", "v0.3.0", "uptodate"},
		{"", "v0.3.0", "devbuild"},
	}
	for _, c := range cases {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			fmt.Fprintf(w, `{"tag_name":%q,"assets":[]}`, c.latest)
		}))
		m := NewManager(c.current)
		m.latestURL = srv.URL
		m.Check(context.Background())
		srv.Close()
		st := m.Snapshot()
		if st.Status != c.want {
			t.Fatalf("current=%q latest=%q: status %q, want %q", c.current, c.latest, st.Status, c.want)
		}
		if c.want == "available" && st.Latest != c.latest {
			t.Fatalf("latest %q, want %q", st.Latest, c.latest)
		}
	}
}

func TestCheckReportsHTTPError(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "rate limited", http.StatusForbidden)
	}))
	defer srv.Close()
	m := NewManager("v0.2.2")
	m.latestURL = srv.URL
	m.Check(context.Background())
	if st := m.Snapshot(); st.Status != "error" || st.Error == "" {
		t.Fatalf("got %+v, want error state", st)
	}
}
