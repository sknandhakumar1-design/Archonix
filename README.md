# Archonix

**Understand. Visualize. Architect.**

AI-powered software intelligence platform that analyzes GitHub repositories, maps dependencies, visualizes architecture and generates actionable engineering insights.

---

## Overview

Archonix points at any public HTTPS Git repository, performs a bounded shallow clone, extracts real source-code imports and manifest dependencies, classifies multi-folder project structures, and streams analysis progress in real time to a modern React workspace with interactive Mermaid diagrams.

When Azure OpenAI or standard OpenAI credentials are configured on the backend, Archonix generates AI-powered diagrams, overviews, insights, and recommendations grounded in the extracted repository data. When no LLM key is configured, Archonix runs cleanly in **structural fallback mode** using measured static analysis output.

---

## Key Capabilities

- **Real Dependency Extraction:** Parses Python AST (including relative imports), JavaScript/TypeScript/React (ESM, CommonJS, dynamic imports, scoped packages), Go (single & block imports), Java, C/C++, C#, Rust, PHP, and Ruby.
- **Manifest Parsing:** Reads `package.json`, `requirements.txt`, `pyproject.toml`, `pom.xml`, `Cargo.toml`, `go.mod`, `composer.json`, and `Gemfile`.
- **Multi-Folder Classification & Matrix:** Classifies top-level folders using tokenized naming and file heuristics, and computes resolved cross-folder dependency matrices.
- **Real-Time SSE Streaming:** Streams 11 live backend lifecycle states over `POST /analyze/stream` (consumed via `fetch()` + `ReadableStream` with `AbortController` cancellation).
- **Interactive Architecture Explorer:** Locally bundled Mermaid.js v11 (`securityLevel: "strict"`) with `svg-pan-zoom` zoom, pan, fit, reset, lock/unlock, fullscreen mode, code viewer, clipboard copy, SVG export, and 2× PNG export.
- **Dual AI Provider Support + Honest Fallbacks:** Auto-detects Azure OpenAI (primary) or OpenAI (fallback); transparently labels every output as AI-generated or structural fallback.
- **Dark & Light Themes:** Synchronized across the application shell, cards, markdown panels, and Mermaid diagrams.
- **Client-Side History:** Saves recent runs in browser `localStorage` so results can be reopened locally without requiring a backend database.
- **Security Guardrails:** Public HTTPS allowlist, DNS private-IP SSRF blocking (including IPv4-mapped IPv6), disabled Git HTTP redirects, shallow clone timeouts, size/file caps, and automatic temp directory cleanup.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend (`web/`)** | React 19, TypeScript 5.7, Vite 6, Tailwind CSS 3.4, Radix UI, Lucide React, `react-markdown`, `remark-gfm`, Mermaid.js v11 (bundled locally), `svg-pan-zoom` |
| **Backend (`Backend/`)** | FastAPI, Uvicorn, Pydantic v2, `python-dotenv`, OpenAI SDK v1 (optional at runtime for fallback mode) |
| **Repository Analysis** | Shallow `git` CLI subprocesses, Python `ast`, multi-language regex, manifest parsers |
| **Deployment** | Docker (multi-stage Node → Nginx for `web`, `python:3.11-slim` for `Backend`), Docker Compose |

---

## Architecture Overview

```mermaid
flowchart LR
    UI["React + TypeScript SPA (web/)"] -->|"REST + POST SSE"| API["FastAPI API (Backend/)"]
    API --> SEC["Security & SSRF Guard"]
    API --> GIT["EnhancedGitAnalyzer (shallow git clone)"]
    GIT --> DEP["DependencyAnalyzer (AST + regex + manifests)"]
    DEP --> AI["AIService (Azure OpenAI / OpenAI / Fallback)"]
    AI -->|"JSON or SSE events"| UI
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for module responsibilities, data flow, and SSE event contracts.

---

## Project Structure

```text
Archonix/
├── Backend/
│   ├── app/
│   │   ├── core/config.py              # Environment settings & guardrails
│   │   ├── routers/analyze.py          # /analyze/repository, /analyze/stream, /analyze/languages
│   │   ├── services/
│   │   │   ├── ai_service.py           # Dual AI provider & structural fallback generators
│   │   │   ├── dependency_analyzer.py  # Multi-language import extraction & graph builder
│   │   │   └── enhanced_git_service.py # Shallow git clone, scan & manifest parsing
│   │   ├── utils/
│   │   │   ├── helpers.py              # Shared formatting utilities
│   │   │   └── security.py             # URL/SSRF validation, Mermaid & error sanitization
│   │   └── main.py                     # FastAPI app, CORS, exception handling, /health
│   ├── tests/
│   │   └── test_backend.py             # Pytest unit, security, API & SSE suite
│   ├── Dockerfile
│   └── requirements.txt
├── web/
│   ├── src/
│   │   ├── components/                 # Layout shell, analysis form, SSE timeline, DiagramViewer, UI primitives
│   │   ├── lib/                        # Typed API client, storage, export & formatting helpers
│   │   ├── pages/                      # Overview, New Analysis, Architecture Explorer, Results, Settings
│   │   ├── types/                      # TypeScript API & SSE contracts
│   │   ├── App.tsx
│   │   ├── index.css
│   │   └── main.tsx
│   ├── Dockerfile
│   ├── nginx.conf
│   ├── package.json
│   ├── package-lock.json
│   ├── tsconfig.json
│   └── vite.config.ts
├── .env.example
├── .gitignore
├── docker-compose.yml
├── ARCHITECTURE.md
└── README.md
```

---

## Prerequisites

- **Local development:** Python 3.11+, Git CLI, Node.js 20+, npm.
- **Containerized deployment:** Docker & Docker Compose.
- **Optional AI features:** Azure OpenAI or OpenAI API credentials (not required for static/structural analysis).

---

## Installation & Configuration

```bash
git clone https://github.com/sknandhakumar1-design/Archonix.git
cd Archonix
cp .env.example .env
```

Edit `.env` to configure optional AI credentials and limits:

| Variable | Default | Purpose |
|---|---|---|
| `AZURE_OPENAI_API_KEY` | empty | Azure OpenAI key (primary provider) |
| `AZURE_OPENAI_ENDPOINT` | empty | Azure OpenAI resource URL |
| `OPENAI_API_VERSION` | `2024-02-15-preview` | Azure OpenAI API version |
| `AZURE_OPENAI_DEPLOYMENT` | `gpt-4o` | Azure OpenAI deployment name |
| `OPENAI_API_KEY` | empty | Standard OpenAI key (fallback provider) |
| `OPENAI_MODEL` | `gpt-4o` | Standard OpenAI model name |
| `ALLOWED_ORIGINS` | localhost dev origins | Comma-separated CORS allowlist |
| `ALLOWED_GIT_HOSTS` | `github.com,gitlab.com,bitbucket.org,codeberg.org` | Allowed repository hostnames |
| `ALLOW_PRIVATE_GIT_HOSTS` | `false` | Keep `false` in production (SSRF protection) |
| `GIT_CLONE_TIMEOUT_SECONDS` | `90` | Timeout per shallow clone |
| `MAX_REPO_SIZE_MB` | `250` | Maximum scanned repository size |
| `MAX_FILES_TO_ANALYZE` | `5000` | Maximum scanned file count |
| `MAX_CONCURRENT_ANALYSES` | `3` | Concurrent analysis semaphore limit |
| `AI_REQUEST_TIMEOUT_SECONDS` | `60` | Timeout per LLM request |
| `AI_MAX_RETRIES` | `2` | LLM retry count |

Never commit `.env` or expose backend API keys to frontend variables.

---

## Running Locally

### 1. Start the Backend (`Backend/`)

```bash
cd Backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

- API Health: `http://localhost:8000/health`
- OpenAPI Docs: `http://localhost:8000/docs`

### 2. Start the Frontend (`web/`)

```bash
cd web
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:5173`. Set `VITE_API_BASE_URL` in `web/.env.local` (or update it inside **Settings**) if the backend runs on another host or port.

---

## Docker Deployment

```bash
cp .env.example .env
docker compose up --build
```

- **Web UI:** `http://localhost:5173` (Nginx proxies `/api/*` → `http://backend:8000/*` with SSE buffering disabled)
- **Backend API:** `http://localhost:8000`

---

## How to Analyze a Repository

1. Open **New Analysis** (or enter a URL on **Overview**).
2. Enter a public HTTPS repository URL (or click one of the example repository buttons).
3. Choose an analysis mode: `dependencies`, `structure`, or `full`.
4. Adjust **Maximum Depth** (1–10), **Include Test Files**, and optional **Custom Instructions**.
5. Click **Start Analysis** and follow the live 10-step SSE pipeline timeline (cancelable at any time).
6. Review the generated outputs inside **Analysis Results** and explore graphs full-screen in **Architecture Explorer**.

### Diagram Explorer Controls

- Scroll wheel zoom, click-and-drag pan, double-click to fit.
- Toolbar actions: Zoom In/Out, Fit to Screen, Reset Zoom, Lock/Unlock, Fullscreen, Mermaid Source viewer, Clipboard Copy, SVG export, and 2× PNG export.

---

## API Overview

| Method | Route | Description |
|---|---|---|
| `GET` | `/` | API welcome banner & version |
| `GET` | `/health` | Service health, active AI provider mode, and Git CLI availability |
| `GET` | `/analyze/languages` | Programming languages recognized by the analyzer |
| `POST` | `/analyze/repository` | Synchronous analysis returning full `AnalyzeResponse` JSON |
| `POST` | `/analyze/stream` | Streaming analysis emitting 11 SSE lifecycle states (`started` → `complete` / `error`) |

Example request payload:

```json
{
  "repository_url": "https://github.com/pallets/flask",
  "analysis_type": "full",
  "include_tests": false,
  "max_depth": 3,
  "custom_instructions": null
}
```

---

## Testing

### Backend Test Suite

```bash
pytest Backend/tests/test_backend.py -v
```

Covers URL/SSRF validation (including IPv4-mapped IPv6), Git redirect & protocol flags, read-only Windows cleanup, CORS policy, error sanitization, multi-language import extraction, `AIService` schema alignment & fallback mode, API validation, all 11 SSE states, and Python 3.11 syntax compatibility.

### Frontend Type Check & Production Build

```bash
cd web
npm run typecheck
npm run build
```

---

## Known Limitations

- **Stateless backend:** No database or user accounts are included; analysis history is stored locally in the browser (`localStorage`).
- **Public HTTPS repositories only:** Private repositories and authenticated Git clones are not supported by default.
- **No built-in auth or rate limiting:** Add authentication, rate limiting, and network-level egress filtering before exposing the API to untrusted public traffic.
- **Docker & live LLM verification:** Configure valid `.env` credentials to test live Azure OpenAI/OpenAI output, and run `docker compose up --build` in your target Docker environment before production deployment.
