# OperatorLM

[English](README.md) | [Español](README.es.md) | [Português](README.pt.md) | [简体中文](README.zh.md)

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)
[![Go](https://img.shields.io/badge/Go-1.22%2B-00ADD8?logo=go&logoColor=white)](https://go.dev/)
[![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux-blue)](#build-from-source)
[![Single binary](https://img.shields.io/badge/binary-~11MB-success)](#)
[![No Docker](https://img.shields.io/badge/no%20Docker-required-brightgreen)](#)
[![Keys: OS Keyring](https://img.shields.io/badge/keys-OS%20keyring-informational)](#configuration--secrets)

> **A local, OpenAI-compatible proxy with real failover, multi-account aliasing, and zero secrets on disk.**
> One tiny binary sits between your IDE/SDK and every LLM provider you use — OpenAI, OpenRouter, Groq, Google Gemini, Azure OpenAI, Anthropic, and even your **ChatGPT Plus/Pro** subscription. It also runs **fully local** GGUF models, embeddings, and speech (STT/TTS) with no cloud at all — an Ollama replacement *and* a cloud router in the same binary.

![OperatorLM presentation](assets/operatorlm-demo.gif)

![OperatorLM Banner](images/banner.png)

> [!IMPORTANT]
> OperatorLM listens on `127.0.0.1:11434` by default — the same port as Ollama. Any tool already pointing at Ollama works out of the box. If you run both, change one in `~/.operatorlm/config.toml`.

## Quick Start

**Just want to run it?** Grab the latest binary — no Go toolchain, no Docker.

### 1. Download

Head to the [Releases page](https://github.com/aralde/operatorlm/releases/latest) and download the asset for your OS:

| OS                    | Asset                              |
| --------------------- | ---------------------------------- |
| Windows (x64)         | `OperatorLM-windows-amd64.exe`     |
| macOS (Apple silicon) | `OperatorLM-darwin-arm64`          |
| macOS (Intel)         | `OperatorLM-darwin-amd64`          |
| Linux (x64)           | `OperatorLM-linux-amd64`           |
| Linux (x64, headless) | `OperatorLM-linux-amd64-headless`  |

> [!NOTE]
> On macOS/Linux, mark the binary executable: `chmod +x OperatorLM-*`.

### 2. Run

- **Windows**: double-click `OperatorLM-windows-amd64.exe`. A tray icon appears (no console window). On first launch, SmartScreen may show *"Windows protected your PC"* → click **More info → Run anyway** (the binary is unsigned).
- **macOS desktop**: `./OperatorLM-darwin-*` — tray icon appears. On first launch, Gatekeeper will block it → right-click the binary in Finder → **Open** → **Open** again in the dialog (only needed once).
- **Linux desktop**: `./OperatorLM-linux-amd64` — tray icon appears.
- **Linux headless**: `./OperatorLM-linux-amd64-headless`. Static binary with no tray, so it needs no GTK or AppIndicator libraries. The regular binary also runs headless with `OPERATORLM_NO_TRAY=1`, but still needs those libraries installed.

### 3. Open the admin UI

Browse to **<http://127.0.0.1:11434/>** → add a provider → paste an API key → send a test request from the **Try It** tab.

### 4. Point your tools at it

Any OpenAI-compatible client works — set the base URL to `http://127.0.0.1:11434/v1` and any non-empty `api_key` (OperatorLM injects the real one). Copy-paste samples for `curl` / Python / JavaScript live in [Use it from anything that speaks OpenAI](#4-use-it-from-anything-that-speaks-openai) below.

> Prefer to build from source? See [Build from source](#build-from-source).

---

## Demo

![OperatorLM Demo](images/demo.gif)

## Table of Contents

- [Quick Start](#quick-start)
- [Why this project?](#why-this-project)
- [Use Cases](#use-cases)
- [How it works](#how-it-works)
- [The killer feature: multi-account aliases](#-the-killer-feature-multi-account-aliases)
- [Failover that actually fails over](#%EF%B8%8F-failover-that-actually-fails-over)
- [Run models locally (chat, vision, embeddings, speech)](#-run-models-locally-chat-vision-embeddings-speech)
- [Anthropic-compatible API](#-anthropic-compatible-api)
- [ChatGPT Plus/Pro as a backend (experimental)](#-chatgpt-pluspro-as-a-backend-experimental)
- [Keeping it updated](#-keeping-it-updated)
- [How OperatorLM compares](#how-operatorlm-compares)
- [Build from source](#build-from-source)
- [Supported endpoints](#supported-endpoints)
- [Supported providers](#supported-providers)
- [Configuration & secrets](#configuration--secrets)
- [Security model](#security-model)
- [Repository layout](#repository-layout)
- [Status & contributing](#status--contributing)

## Why this project?

- 🔀 **Multi-account aliasing** — Stack 3 OpenAI keys, 2 OpenRouter accounts, and a free Groq backup behind a single model name. OperatorLM walks the list until one succeeds.
- 🛡️ **Production-grade failover** — Per-target **circuit breaker** (3-state), retries with exponential backoff + jitter, sliding-window **RPM limiter**. Different cooldowns for 429 / 5xx / network errors.
- 🔐 **Zero secrets on disk** — API keys live in **Windows Credential Manager / macOS Keychain / Linux Secret Service**. The TOML file only holds *references*, never the keys themselves.
- 🖥️ **Embedded live admin UI** — Manage providers, keys, aliases, reliability settings, and watch the audit log stream — all from `http://127.0.0.1:11434/`. Zero install: it's `go:embed`ded in the binary.
- 🧪 **Audit log as JSONL** — Every request: model, attempt, upstream URL, status, duration. Authorization headers redacted by default. Non-blocking writer.
- 🔎 **Export or open in ThreadlineLM** — From the Audit tab, export the whole log or one session as NDJSON, or open it in [ThreadlineLM](https://github.com/aralde/threadlinelm) in one click (app binary on `PATH`/default install location, else the OS file association).
- 🤖 **ChatGPT Plus/Pro as a backend** — Sign in once via OAuth (PKCE), get your Plus/Pro quota wired into the same OpenAI-compatible API your tools already speak. *(Experimental — see disclaimer below.)*
- 🖥️ **Run models locally (built-in llama.cpp)** — Point it at a folder of `*.gguf` files and OperatorLM spawns `llama-server` on demand, no separate daemon. One-click **catalog** downloads curated chat, vision, and embedding models. A true Ollama replacement that *also* routes to the cloud.
- 🧬 **Local embeddings** — `/v1/embeddings` served by a local GGUF model (Qwen3-Embedding, EmbeddingGemma) on a dedicated sidecar — great for offline RAG / semantic search. Cloud embeddings (OpenAI, Azure, Gemini) work through the same endpoint.
- 🎙️ **Local speech (STT + TTS)** — Transcribe with **Whisper** (`/v1/audio/transcriptions`), synthesize with **Piper** (`/v1/audio/speech`), or stream **chat-to-speech in realtime** (`/v1/audio/speech/realtime`). Voice catalog with one-click downloads.
- 🟣 **Anthropic-compatible** — A native `/v1/messages` endpoint plus an `anthropic` provider with bidirectional OpenAI↔Anthropic translation, so tools that speak the Claude API (like Claude Code) can point at OperatorLM too.
- ⬆️ **OTA self-update** — The admin UI's **About** tab shows the running version with an **Update** button when a newer release is out, and "Check for updates" in the tray does the same. Either one downloads the matching release asset, verifies its SHA-256, swaps the binary in place, and re-execs.
- 🪶 **One tiny binary, low RAM at idle** — Native Go. No `node_modules`, no Python, no Docker. Starts in milliseconds.
- 🛰️ **Headless build** — `OperatorLM-linux-amd64-headless` is a static binary with no tray and no GTK, made for servers and containers. The tray build can also skip the tray with `OPERATORLM_NO_TRAY=1`.
- 🪟 **No console flash on Windows** — Built with `-H=windowsgui`. It's a real tray app.

---

## Use Cases

- **Stretch free / cheap tiers** — chain Groq → OpenRouter → OpenAI behind one alias. Day-to-day coding hits the free tier, and only spills to paid when the free tier is rate-limited.
- **Multiple personal/work accounts under one model name** — keep `openai_personal`, `openai_work`, and `openai_side` keys separate in the OS keyring, expose them to Cursor/Continue as a single `gpt-4o` model, and let the router walk them on 429s.
- **ChatGPT Plus/Pro instead of API credits** — sign in once via OAuth and route Codex-class GPT-5.x calls through your existing Plus/Pro quota, no API billing involved *(experimental — see [disclaimer](#-chatgpt-pluspro-as-a-backend-experimental))*.
- **Drop-in Ollama replacement** — OperatorLM binds on `127.0.0.1:11434`, so anything already pointed at Ollama (Continue, Cline, Open WebUI, Zed, …) keeps working unchanged but now reaches OpenAI / OpenRouter / Gemini / Azure / Bedrock / etc.
- **Fully offline / air-gapped** — run local GGUF models for chat, vision, embeddings, and speech with no cloud provider configured at all; the same binary later fans out to the cloud the moment you add a key.
- **Local RAG / semantic search** — serve embeddings from a local model (Qwen3-Embedding / EmbeddingGemma) over `/v1/embeddings`, keeping your documents on-device.
- **Auditable LLM traffic on a dev box or shared workstation** — every request lands in redacted JSONL, keys stay in the OS keyring (never on disk), and the admin UI is loopback-only with host-header validation and an optional local API key.
- **Headless self-hosted gateway** — run the headless binary on a Linux VM / NAS / home server, reach `127.0.0.1:11434` over WireGuard or Tailscale from your laptop, and centralize your keys and audit log in one place.

---

## How it works

![OperatorLM request flow](images/flow.png)

1. **Receive** an OpenAI-format request on `127.0.0.1:11434`.
2. **Resolve** the `model` field → either a prefix match (`openai/gpt-4o`, `groq/llama-3.3-70b-versatile`) or a user-defined **alias** that fans out across multiple accounts/providers.
3. **Inject** the right API key from the OS keyring per attempt.
4. **Try, retry, and break** — exponential backoff between attempts; circuit-break the target on repeated failures; honor `Retry-After`.
5. **Audit** every attempt to a redacted JSONL log.

---

## ✨ The killer feature: multi-account aliases

Most local proxies route one model name to one upstream. OperatorLM lets one model name fan out to **N upstreams in priority order**, with per-target rate limits and automatic failover.

### Example: three OpenAI accounts behind one model name

```toml
# ~/.operatorlm/config.toml

[[providers]]
name        = "openai"
type        = "openai"
base_url    = "https://api.openai.com/v1"
prefix      = "openai/"
api_key_ref = "operatorlm:openai_personal"   # default key

  [[providers.keys]]
  name        = "work"
  api_key_ref = "operatorlm:openai_work"

  [[providers.keys]]
  name        = "side-project"
  api_key_ref = "operatorlm:openai_side"

[[aliases]]
name     = "gpt-4o"
strategy = "order"

  [[aliases.targets]]
  provider       = "openai"
  key            = "default"          # personal key first
  upstream_model = "gpt-4o"
  order          = 1
  rpm            = 60

  [[aliases.targets]]
  provider       = "openai"
  key            = "work"             # fall back to work key on failure / 429
  upstream_model = "gpt-4o"
  order          = 2
  rpm            = 60

  [[aliases.targets]]
  provider       = "openai"
  key            = "side-project"     # last resort
  upstream_model = "gpt-4o"
  order          = 3
```

Now your IDE just says `model: "gpt-4o"` and OperatorLM walks the keys until one succeeds. Hit the 429 wall on key #1? It's circuit-broken for 15 s and key #2 takes over immediately.

### Example: cross-provider fallback (cost optimization)

```toml
[[aliases]]
name     = "fast-llama"
strategy = "order"

  [[aliases.targets]]
  provider       = "groq"             # free + fastest, try first
  upstream_model = "llama-3.3-70b-versatile"
  order          = 1
  rpm            = 30                  # respect Groq's free-tier RPM

  [[aliases.targets]]
  provider       = "openrouter"       # paid fallback if Groq is rate-limited
  upstream_model = "meta-llama/llama-3.3-70b-instruct"
  order          = 2
```

Send `model: "fast-llama"` — get Groq when available, OpenRouter when it isn't. **No client-side changes ever.**

---

## 🛡️ Failover that actually fails over

| Mechanism            | What it does                                                                                  | Default              |
| -------------------- | --------------------------------------------------------------------------------------------- | -------------------- |
| Retry + jitter       | Per-target retries with exponential backoff, full jitter, honors `Retry-After`                | 2 retries, 500 ms base, 10 s cap |
| Circuit breaker      | Trips per target after N consecutive failures; closed → open → half-open                      | 3 failures           |
| 429 cooldown         | Cooldown when upstream rate-limits                                                            | 15 s                 |
| 5xx cooldown         | Cooldown on upstream server errors                                                            | 60 s                 |
| Network cooldown     | Cooldown on DNS / TCP / timeout failures                                                      | 90 s                 |
| RPM limiter          | Sliding 60-second window per target — skip rather than block                                  | configurable per target |
| Per-attempt timeout  | Hard cap per upstream call                                                                    | 60 s (180 s total)   |
| Stream idle timeout  | Aborts a dead SSE stream                                                                      | 30 s                 |

All of these are tunable live from the **Reliability** tab in the admin UI — no restart needed.

The same tab shows **token usage** per alias and per target: prompt and completion tokens read from the `usage` block of chat, messages and responses replies (including the final stream chunk). The counters live in memory only and reset on restart; `GET /admin/usage` returns them as JSON.

To see where a request to an alias would go right now, press **Explain** next to it on the **Aliases** tab (or call `GET /admin/aliases/{name}/explain`). It lists the targets in the order they would be tried, each with its breaker state, cooldown remaining, RPM headroom and key slot, and says whether that target would be tried, probed or skipped. Targets of a disabled alias are all skipped. The default fallback alias is shown only when dispatch would actually use it, which means it has the same decision or non-decision kind as the explained alias. It sends nothing upstream and changes no state.

---

## 🖥️ Run models locally (chat, vision, embeddings, speech)

OperatorLM has a **built-in llama.cpp engine** — no separate Ollama daemon. Point it at a folder of `*.gguf` files (in the admin UI's **Local models** tab) and it exposes each one as `local/<model>`, spawning `llama-server` on demand and swapping models automatically. Everything runs on `127.0.0.1`, offline.

| Capability            | Endpoint                          | Engine        | Notes                                                            |
| --------------------- | --------------------------------- | ------------- | --------------------------------------------------------------- |
| Local chat            | `/v1/chat/completions`            | llama.cpp     | Any GGUF; on-demand load, auto model swap, GPU offload (`-ngl`) |
| Local vision          | `/v1/chat/completions`            | llama.cpp     | Multimodal models with an `mmproj` projector (image inputs)     |
| Local embeddings      | `/v1/embeddings`                  | llama.cpp     | Dedicated sidecar; coexists with the chat model                 |
| Speech-to-text        | `/v1/audio/transcriptions`, `/v1/audio/translations` | whisper.cpp | Local Whisper transcription/translation             |
| Text-to-speech        | `/v1/audio/speech`                | Piper         | Local voices; per-voice sample rate; PCM streaming              |
| Realtime chat→speech  | `/v1/audio/speech/realtime`       | llama.cpp + Piper | SSE: model tokens are synthesized to audio as they stream   |

### One-click model catalog

The **Local models** tab ships a curated catalog — pick a model and OperatorLM downloads it (and its vision projector or voice config when applicable) into your models folder with sensible defaults:

- **Chat / vision / agentic**: Qwen2.5-VL 3B, Gemma 3 4B, Qwen2.5 3B, Llama 3.2 3B, Phi-4 Mini, SmallThinker 3B, Gemma 4 E2B.
- **Embeddings**: **Qwen3-Embedding 0.6B** (best-in-class multilingual for its size, 100+ languages) and **EmbeddingGemma 300M** (Google's lightweight on-device model). Both run on CPU by default so they don't compete with the chat model for VRAM.
- **Speech**: Whisper Base and Small (STT), and the full Piper voice catalog (TTS).

> [!NOTE]
> You don't need to install anything by hand. In the **Local models** tab, each capability (text to speech, speech to text, embeddings, chat) is one card: pick a voice or model and click **Turn on**. OperatorLM downloads the engine (`piper`, `whisper-server` or `llama-server`) and the model for your platform (Windows, Linux, macOS), checks the engine starts, and switches the capability on. Paths, ports and engine flags live in **Advanced settings**. whisper.cpp has no prebuilt macOS binary: install it with `brew install whisper-cpp`.

Because it binds on the Ollama port and speaks the OpenAI API, any local-first tool (Continue, Cline, Zed, Open WebUI…) reaches your local models unchanged — while the *same* proxy can fail over to the cloud.

---

## 🟣 Anthropic-compatible API

OperatorLM speaks the **Anthropic Messages API** natively at `POST /v1/messages`, and the `anthropic` provider translates bidirectionally between the OpenAI and Anthropic schemas. Two consequences:

- Tools built for the **Claude API** (including **Claude Code**) can point their base URL at OperatorLM and route through all your failover, aliasing, and audit machinery.
- You can mix ecosystems freely: call an Anthropic model over `/v1/chat/completions`, or call an OpenAI/local model over `/v1/messages` — OperatorLM converts as needed.

---

## 🤖 ChatGPT Plus/Pro as a backend (experimental)

<details>
<summary><strong>⚠️ Read this disclaimer before enabling the <code>chatgpt-codex</code> provider</strong></summary>

> [!WARNING]
> The `chatgpt-codex` provider is unofficial and not endorsed by OpenAI. It reuses the public OAuth client ID from OpenAI's official Codex CLI (`app_EMoamEEZ73f0CkXaXp7hrann`).
>
> - OpenAI can rotate or revoke the ID at any time, breaking this provider.
> - Usage may violate OpenAI's Terms of Service.
> - Only `/v1/responses` is supported (no chat/completions, no images).
> - **Use at your own risk.** For a supported path, use the `openai` provider with your own API key.

</details>

If you accept the risks: open the admin UI, add a `chatgpt-codex` provider, click **Login with ChatGPT** — a browser opens, you sign in, and tokens are stored in your OS keyring with automatic refresh. From then on, Codex-class GPT-5.x models are reachable through the same `/v1/responses` endpoint as any other provider.

---

## ⬆️ Keeping it updated

OperatorLM self-updates from GitHub Releases. Pick **Check for updates** from the tray menu (or `POST /admin/update/check`): it fetches the latest release, downloads the asset matching your OS/arch and variant (tray or headless) plus `checksums.txt`, **verifies the SHA-256**, swaps the running binary in place, and re-execs into the new version. Dev builds (no embedded version) are skipped.

The **About** tab of the admin UI shows the running version, platform and variant, checks for a newer release when the UI loads, and offers an **Update** button when one is published. The page reloads once the new version is up. `GET /admin/about` returns the same build info, and `POST /admin/update/lookup` checks for a newer release without installing it.

The update works the same on a desktop and on a headless server. On Linux and macOS the new binary replaces the running process in place and keeps its PID, so a systemd service keeps running without a restart policy. On Windows a new process starts once the old one has released the port. The user running OperatorLM needs write access to the binary's directory.

---

## How OperatorLM compares

| Feature                                  | OperatorLM | LiteLLM proxy | OmniRoute |
| ---------------------------------------- | :--------: | :-----------: | :-------: |
| Single binary, no runtime                | ✅         | ❌ (Python)    | ❌        |
| Multi-account / key rotation per provider| ✅         | ✅             | ✅        |
| Circuit breaker + retry + RPM limiter    | ✅         | partial        | partial   |
| Keys in OS keyring (no plaintext)        | ✅         | ❌             | ❌        |
| Embedded admin UI                        | ✅         | ✅             | ✅        |
| Native tray app                          | ✅         | ❌             | ❌        |
| Audit log (JSONL, redacted)              | ✅         | ✅             | ✅        |
| Built-in local inference (GGUF/llama.cpp)| ✅         | ❌             | ❌        |
| Local embeddings + speech (STT/TTS)      | ✅         | ❌             | ❌        |
| Anthropic `/v1/messages` compatibility   | ✅         | ✅             | partial   |
| ChatGPT Plus/Pro subscription as backend | ✅ (exp.)  | ❌             | ❌        |

**Pick OperatorLM if** you want a desktop-first, single-binary proxy that handles failover and multi-account routing like a production service — without running a Python service or sending your keys through someone else's cloud.

---

## Build from source

### 1. Build

```powershell
# Windows
.\build.ps1
```

```bash
# Linux / macOS
./build.sh
```

> [!NOTE]
> CGO is required for the system tray. Headless builds (`NOTRAY=1`) don't need it.
> **Linux**: install `gcc libgtk-3-dev libayatana-appindicator3-dev` (Debian/Ubuntu) or the Fedora/RHEL equivalents listed in `build.sh`.

### 2. Run

```bash
# Windows
.\OperatorLM.exe

# Linux / macOS (desktop)
./OperatorLM

# Linux (headless server, no tray, no CGO/GTK)
NOTRAY=1 ./build.sh
./operatorlm
```

A tray icon appears. The admin UI is at **<http://127.0.0.1:11434/>**.

### 3. Configure (admin UI)

1. Open the admin UI.
2. **Providers** → add a provider, pick its type (`openai`, `openrouter`, `groq`, `gemini`, `azure-openai`, `anthropic`, `chatgpt-codex`, `custom`, …).
3. **Keys** → paste your API key. It's written to the OS keyring; the TOML file only stores the reference.
4. **Aliases** *(optional)* → set up multi-account / multi-provider failover.
5. **Local models** *(optional)* → point at a `*.gguf` folder (or one-click a catalog model) to run chat / embeddings / speech locally.
6. **Try It** → fire a request inline to verify.

### 4. Use it from anything that speaks OpenAI

```bash
curl http://127.0.0.1:11434/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"groq/llama-3.3-70b-versatile","messages":[{"role":"user","content":"hi"}]}'
```

```python
from openai import OpenAI

client = OpenAI(
    base_url="http://127.0.0.1:11434/v1",
    api_key="not-needed",          # OperatorLM injects the real key
)
print(client.chat.completions.create(
    model="groq/llama-3.3-70b-versatile",
    messages=[{"role": "user", "content": "hi"}],
).choices[0].message.content)
```

```javascript
import OpenAI from "openai";

const openai = new OpenAI({
  baseURL: "http://127.0.0.1:11434/v1",
  apiKey: "not-needed",
});

const chat = await openai.chat.completions.create({
  model: "groq/llama-3.3-70b-versatile",
  messages: [{ role: "user", content: "hi" }],
});
console.log(chat.choices[0].message.content);
```

Point Cursor / Continue / any OpenAI-compatible client at `http://127.0.0.1:11434/v1` and you're done.

---

## Supported endpoints

| Endpoint                          | Status                                        |
| --------------------------------- | --------------------------------------------- |
| `POST /v1/chat/completions`       | ✅ Full, streaming                             |
| `POST /v1/messages`               | ✅ Anthropic Messages API (OpenAI↔Anthropic)   |
| `POST /v1/responses`              | ✅ (used by `chatgpt-codex`)                   |
| `POST /v1/embeddings`             | ✅ Cloud (OpenAI/Azure/Gemini) + local GGUF    |
| `POST /v1/decisions`              | ✅ OpenRouter decision models (no streaming)   |
| `POST /v1/images/generations`     | ✅ (no streaming)                              |
| `POST /v1/audio/transcriptions`   | ✅ Whisper (local) + provider STT              |
| `POST /v1/audio/translations`     | ✅ Whisper (local)                             |
| `POST /v1/audio/speech`           | ✅ Piper (local) + provider TTS                |
| `POST /v1/audio/speech/realtime`  | ✅ Streaming chat→speech (SSE)                 |
| `GET  /v1/models`                 | ✅ Aggregated across configured providers      |
| `GET  /health`                    | ✅ Public liveness check                        |

`/v1/decisions` forwards OpenRouter's [Decisions API](https://openrouter.ai/docs/guides/features/decisions) unchanged: decision models such as `nvidia/nemotron-3.5-decision-8b:free` or `perplexity/pplx-decider-v1.3:free` take a `state` and a map of typed `questions`, and return structured `answers` instead of chat text. Address them with the provider prefix or an alias like any other model; only `openrouter` providers serve this endpoint, and other alias targets are skipped. Probing an `openrouter` provider also lists its decision models and marks them as such.

The mark is stored in the provider's `model_kinds`, and aliases carry a matching `kind`. A decision alias only accepts decision models, and calling a decision model on another endpoint returns a 400 that points to `/v1/decisions`. If you exposed decision models before this existed, open the provider, click **Fetch models** and save to mark them.

The **Try it** tab has a Decisions card for these models: write the state, edit the questions in a form or as JSON, and see each answer with its probabilities.

```toml
[[providers]]
name = "openrouter"
models = ["openai/gpt-4o", "perplexity/pplx-decider-v1.3:free"]
model_kinds = { "perplexity/pplx-decider-v1.3:free" = "decision" }

[[aliases]]
name = "decider"
strategy = "order"
kind = "decision"

  [[aliases.targets]]
  provider = "openrouter"
  upstream_model = "perplexity/pplx-decider-v1.3:free"
  order = 1
```

```bash
curl http://127.0.0.1:11434/v1/decisions -H "Content-Type: application/json" -d '{
  "model": "openrouter/nvidia/nemotron-3.5-decision-8b:free",
  "state": "The checkout page has been down for 20 minutes.",
  "questions": {
    "urgent": {"type": "noul", "criteria": {"true": "Time-sensitive", "false": "Not urgent"}}
  }
}'
```

## Supported providers

**Cloud / API:** `openai` · `openrouter` · `groq` · `gemini` · `azure-openai` · `anthropic` · `mistral` · `nvidia-nim` · `bedrock` · `opencode-zen` · `custom` (any OpenAI-compatible upstream).

**Local (no cloud):** built-in `llama.cpp` engine (chat + vision + embeddings), `whisper.cpp` (STT), `piper` (TTS).

**Experimental:** `chatgpt-codex` (ChatGPT Plus/Pro via OAuth) · `antigravity` (Gemini via a local Antigravity session).

---

## Configuration & secrets

### File locations

- **Config**: `~/.operatorlm/config.toml`
- **Logs**: `~/.operatorlm/operatorlm.log`
- **Audit Log**: `~/.operatorlm/audit.log` (JSONL, redacted)

### Where your API keys actually live

| OS          | Backend                    | Where to inspect                                  |
| ----------- | -------------------------- | ------------------------------------------------- |
| **Windows** | Credential Manager         | *Control Panel → Credential Manager*              |
| **macOS**   | Keychain                   | *Keychain Access app*                             |
| **Linux**   | Secret Service (D-Bus)     | `seahorse` (GNOME) or `kwalletmanager` (KDE)      |

The TOML file references keys by name (`operatorlm:openai_work`) — never the secret itself.

> [!NOTE]
> **Linux headless**: requires a running Secret Service daemon (e.g. `gnome-keyring-daemon --components=secrets`) and a valid D-Bus session.

---

## Security model

- **Loopback only** — binds to `127.0.0.1` by default.
- **Host-header validation** on the admin API (defends against DNS rebinding).
- **Custom header gate** on mutating admin endpoints (`X-OperatorLM-Admin`).
- **No CORS** by default.
- **Optional local auth** — turn on a local API key from the admin UI to restrict access on shared machines.
- **Audit redaction** — `Authorization` and other sensitive headers are always redacted before being written to the audit log.

---

## Repository layout

```
internal/
  config/      # TOML + OS keyring integration
  providers/   # cloud providers (openai · anthropic · gemini · azure · …) +
               #   built-in local engine (llama.cpp · whisper · piper) + catalog/downloader
  router/      # alias resolver · retry · circuit breaker · rate limiter
  server/      # HTTP handlers + embedded admin UI (web/)
  audit/       # non-blocking JSONL audit logger
  update/      # OTA self-update from GitHub Releases (SHA-256 verified)
  tray/        # cross-platform system tray
main.go        # entrypoint
```

Codebase is small enough to audit in an afternoon. That's the point.

---

## Status & contributing

Personal project, released as-is — but actively used and maintained.

If OperatorLM saves you time or helps your setup, **a ⭐ on GitHub is the kindest thank-you** and helps other developers find it.

Bug reports, pull requests, and provider integrations are very welcome.

**License**: [Apache 2.0](LICENSE)
