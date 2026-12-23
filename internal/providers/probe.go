package providers

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/aralde/operatorlm/internal/config"
)

// ProbeOptions carries provider-type-specific knobs for ProbeModels.
// ProbeOptions carries provider-type-specific knobs for ProbeModels.
type ProbeOptions struct {
	// ApiVersion is required for azure-openai.
	ApiVersion string
	ModelsDir  string
}

// ProbeResult is what an upstream reports about its models. Kinds holds only
// the models known not to be chat models.
type ProbeResult struct {
	Models []string
	Kinds  map[string]string
}

// ProbeModels fetches the list of available models from the upstream
// using the given credentials. It serves as both API-key validation and
// model discovery. Model IDs come back sorted and deduped.
func ProbeModels(ctx context.Context, providerType, baseURL, apiKey string, opts ProbeOptions) (ProbeResult, error) {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()

	if providerType == "openrouter" {
		return probeOpenRouter(ctx, baseURL, apiKey)
	}
	models, err := probeModelIDs(ctx, providerType, baseURL, apiKey, opts)
	return ProbeResult{Models: models}, err
}

func probeModelIDs(ctx context.Context, providerType, baseURL, apiKey string, opts ProbeOptions) ([]string, error) {
	switch providerType {
	case "openai", "groq", "opencode-zen", "nvidia-nim", "mistral", "bedrock", "custom":
		return probeOpenAILike(ctx, baseURL, apiKey)
	case "azure-openai":
		return probeAzureOpenAI(ctx, baseURL, apiKey, opts.ApiVersion)
	case "gemini":
		return probeGemini(ctx, baseURL, apiKey)
	case "antigravity":
		return []string{"default", "pro", "flash", "flash-lite", "flash_lite", "lite", "gpt-oss", "gpt-oss-120b", "openai/gpt-oss-120b", "openai/gpt-oss-120b:free"}, nil
	default:
		return nil, fmt.Errorf("unsupported provider type: %s", providerType)
	}
}

// probeOpenRouter lists chat models plus decision models, which OpenRouter
// only returns when asked for the "decisions" output modality.
func probeOpenRouter(ctx context.Context, baseURL, apiKey string) (ProbeResult, error) {
	models, err := probeOpenAILike(ctx, baseURL, apiKey)
	if err != nil {
		return ProbeResult{}, err
	}
	decisions, err := fetchOpenAIModelIDs(ctx, strings.TrimRight(baseURL, "/")+"/models?output_modalities=decisions", apiKey)
	if err != nil {
		return ProbeResult{Models: models}, nil
	}
	chat := make(map[string]bool, len(models))
	for _, m := range models {
		chat[m] = true
	}
	kinds := map[string]string{}
	for _, m := range decisions {
		if !chat[m] {
			kinds[m] = config.KindDecision
		}
	}
	return ProbeResult{Models: dedupeSorted(append(models, decisions...)), Kinds: kinds}, nil
}

func probeOpenAILike(ctx context.Context, baseURL, apiKey string) ([]string, error) {
	return fetchOpenAIModelIDs(ctx, strings.TrimRight(baseURL, "/")+"/models", apiKey)
}

func fetchOpenAIModelIDs(ctx context.Context, url, apiKey string) ([]string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	if apiKey != "" {
		req.Header.Set("Authorization", "Bearer "+apiKey)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("status %d: %s", resp.StatusCode, truncate(string(body), 300))
	}
	var parsed struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil, fmt.Errorf("parse: %w", err)
	}
	out := make([]string, 0, len(parsed.Data))
	for _, m := range parsed.Data {
		if m.ID != "" {
			out = append(out, m.ID)
		}
	}
	return dedupeSorted(out), nil
}

func probeAzureOpenAI(ctx context.Context, baseURL, apiKey, apiVersion string) ([]string, error) {
	if apiVersion == "" {
		apiVersion = defaultAzureApiVersion
	}
	// Lists deployments (what users care about — model is bound to deployment).
	url := strings.TrimRight(baseURL, "/") + "/openai/deployments?api-version=" + apiVersion
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("api-key", apiKey)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("status %d: %s", resp.StatusCode, truncate(string(body), 300))
	}
	var parsed struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil, fmt.Errorf("parse: %w", err)
	}
	out := make([]string, 0, len(parsed.Data))
	for _, m := range parsed.Data {
		if m.ID != "" {
			out = append(out, m.ID)
		}
	}
	return dedupeSorted(out), nil
}

func probeGemini(ctx context.Context, baseURL, apiKey string) ([]string, error) {
	url := strings.TrimRight(baseURL, "/") + "/models?key=" + apiKey
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("status %d: %s", resp.StatusCode, truncate(string(body), 300))
	}
	var parsed struct {
		Models []struct {
			Name                       string   `json:"name"`
			SupportedGenerationMethods []string `json:"supportedGenerationMethods"`
		} `json:"models"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil, fmt.Errorf("parse: %w", err)
	}
	out := make([]string, 0, len(parsed.Models))
	for _, m := range parsed.Models {
		if !supportsGenerate(m.SupportedGenerationMethods) {
			continue
		}
		id := strings.TrimPrefix(m.Name, "models/")
		if id != "" {
			out = append(out, id)
		}
	}
	return dedupeSorted(out), nil
}

func supportsGenerate(methods []string) bool {
	for _, m := range methods {
		if m == "generateContent" {
			return true
		}
	}
	return len(methods) == 0
}

func dedupeSorted(in []string) []string {
	seen := make(map[string]struct{}, len(in))
	out := in[:0]
	for _, s := range in {
		if _, ok := seen[s]; ok {
			continue
		}
		seen[s] = struct{}{}
		out = append(out, s)
	}
	sort.Strings(out)
	return out
}

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n] + "…"
}
