# Archonix — Architecture Documentation

**Understand. Visualize. Architect.**

## System Overview

```mermaid
flowchart TD
    Browser["React + TypeScript SPA (web/)"]
    Nginx["Nginx Reverse Proxy (/api → backend:8000)"]
    FastAPI["FastAPI Backend (Backend/app/main.py)"]
    Router["Analyze Router (routers/analyze.py)"]
    Security["Security Module (utils/security.py)"]
    GitSvc["EnhancedGitAnalyzer (services/enhanced_git_service.py)"]
    DepSvc["DependencyAnalyzer (services/dependency_analyzer.py)"]
    AISvc["AIService (services/ai_service.py)"]
    LLM["Azure OpenAI / OpenAI (optional)"]

    Browser -->|"HTTP / POST SSE"| Nginx
    Nginx --> FastAPI
    FastAPI --> Router
    Router --> Security
    Router --> GitSvc
    GitSvc --> DepSvc
    DepSvc --> AISvc
    AISvc -.->|"when configured"| LLM
```

## Backend Components (`Backend/app/`)

### `core/config.py`
Centralized environment configuration loaded via `python-dotenv` with typed parsing helpers. Holds AI provider settings, CORS origins, allowed Git hosts, clone timeouts, repository size/file caps, concurrency limits, and AI timeout/retry settings.

### `utils/security.py`
- `validate_repository_url()` — validates `https://` scheme, owner/repo path shape, no embedded credentials, allowed hostname list, and DNS resolution blocking private, loopback, link-local, multicast, reserved, unspecified, and IPv4-mapped IPv6 addresses.
- `sanitize_mermaid_label()` / `sanitize_mermaid_id()` — strips HTML tags, directives, quotes, and bracket characters before building Mermaid graphs.
- `sanitize_error_message()` — maps internal failures to safe client-facing strings without leaking paths or tokens.
- `safe_rmtree()` — removes temporary clone directories cleanly, including read-only `.git` packfiles on Windows.

### `services/enhanced_git_service.py`
- Performs shallow, non-interactive `git clone --depth 1 --single-branch --no-tags` with `GIT_TERMINAL_PROMPT=0`, `GIT_ALLOW_PROTOCOL=https`, `GIT_LFS_SKIP_SMUDGE=1`, `-c http.followRedirects=false`, `-c protocol.file.allow=never`, `-c core.symlinks=false`, and an OS-level timeout inside `asyncio.to_thread()`.
- Single-pass `os.walk` with directory pruning, `fnmatch` file exclusions, size/file caps, tokenized folder classification, manifest parsing (`package.json`, `requirements.txt`, `pyproject.toml`, `pom.xml`, `Cargo.toml`, `go.mod`, `composer.json`, `Gemfile`), root README excerpt capture, and bounded in-memory `_file_contents` cache (stripped before serialization).

### `services/dependency_analyzer.py`
- Extracts real imports across Python (AST + relative imports), JS/TS/React (ESM, CJS, dynamic imports, scoped packages), Go, Java, C/C++, C#, Rust, PHP, and Ruby.
- Classifies imports as `internal`, `stdlib`, or `external` via `_resolve_import()` and `_is_external_dependency()`.
- Honors `analysis_type` (`dependencies`, `structure`, `full`), `include_tests`, and `max_depth`.
- Produces deduplicated graph edges, top external package counts, resolved cross-folder import links, and a folder dependency matrix.

### `services/ai_service.py`
- Auto-detects Azure OpenAI (primary), standard OpenAI (fallback), or structural fallback mode without crashing when keys are absent or the SDK is unavailable.
- Unifies all five output generators (`generate_mermaid_diagram`, `generate_business_flow_diagram`, `generate_repository_overview`, `generate_ai_analysis_insight`, `generate_ai_recommendations`) on `_build_repo_context()`.
- Exposes async wrappers (`asyncio.to_thread()`) so Uvicorn remains responsive during LLM calls.
- Classifies errors (`not_configured`, `quota_exceeded`, `rate_limit`, `authentication_error`, `timeout`, `api_error`) and produces honest structural fallbacks based solely on measured repository facts.

### `routers/analyze.py`
- Validates requests via Pydantic (`Literal["dependencies", "structure", "full"]`, `max_depth` `1..10`, `custom_instructions` `max_length=1000`).
- Enforces concurrency via `asyncio.Semaphore`.
- Emits compact folder summaries in SSE `complete` payloads (omitting nested raw file arrays).
- Returns standard HTTP status codes (`400`, `422`, `502`, `504`, `500`) on `POST /analyze/repository`.

## Frontend Components (`web/src/`)

- **Design system:** CSS custom property tokens for dark (default) and light themes in `index.css`, wired into `tailwind.config.js`.
- **Shell:** `AppShell`, collapsible `Sidebar` (5 active routes + mobile drawer), and `TopBar` (breadcrumbs, backend health pill, theme toggle).
- **Pages:** `OverviewPage`, `NewAnalysisPage`, `ArchitecturePage`, `ResultsPage`, and `SettingsPage`.
- **Core client (`lib/api.ts`):** Consumes `POST /analyze/stream` using `fetch()` + `ReadableStream` + `AbortController` (flushes trailing buffer on EOF, cancels reader on abort, skips malformed JSON lines).
- **Diagrams (`components/diagrams/DiagramViewer.tsx`):** Locally bundled Mermaid v11 (`securityLevel: "strict"`, `htmlLabels: false`) + `svg-pan-zoom` + `ResizeObserver` + fullscreen + source drawer + real clipboard copy + SVG and 2× PNG export.
- **Local storage (`lib/storage.ts`):** Persists theme/API preferences (`archonix.preferences.v1`) and recent browser-side history (`archonix.history.v1`).

## SSE Lifecycle Contract (`POST /analyze/stream`)

1. `started` → Step 1: Initialize
2. `cloning` → Step 2: Clone repository
3. `cloned` → Step 3: Scan workspace
4. `analyzing` → Step 4: Parse dependencies
5. `dependencies_found` → Step 5: Build graph
6. `generating` → Step 6: Dependency diagram
7. `generating_business` → Step 7: Workflow diagram
8. `generating_overview` → Step 8: Repository overview
9. `generating_insight` → Step 9: Analysis insights
10. `generating_recommendations` → Step 10: Recommendations
11. `complete` → Marks all 10 steps complete and delivers results (or `error` marks the active step failed)
