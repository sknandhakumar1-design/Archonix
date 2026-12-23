import asyncio
import json
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app
from app.services.ai_service import AIService
from app.services.dependency_analyzer import DependencyAnalyzer
from app.services.enhanced_git_service import EnhancedGitAnalyzer
from app.utils.security import (
    RepoValidationError,
    safe_rmtree,
    sanitize_mermaid_label,
    validate_repository_url,
)


def _create_sample_repo(root: Path) -> None:
    """Create a realistic multi-folder repository fixture on disk."""
    (root / "README.md").write_text("# SampleApp\nA full-stack demo platform for testing Archonix.\n", encoding="utf-8")

    # Backend folder
    be = root / "backend"
    (be / "app").mkdir(parents=True)
    (be / "requirements.txt").write_text("fastapi==0.115.0\npydantic>=2.0\n# comment\n", encoding="utf-8")
    (be / "app" / "__init__.py").write_text("", encoding="utf-8")
    (be / "app" / "helpers.py").write_text("import os\nimport json\n\ndef greet():\n    return 'hi'\n", encoding="utf-8")
    (be / "app" / "main.py").write_text(
        "from fastapi import FastAPI\n"
        "from .helpers import greet\n"
        "import requests\n\n"
        "app = FastAPI()\n",
        encoding="utf-8",
    )
    (be / "app" / "test_main.py").write_text("import pytest\ndef test_ok():\n    assert True\n", encoding="utf-8")
    (be / "app" / "compiled.pyc").write_bytes(b"\x00\x01\x02")

    # Frontend folder
    fe = root / "frontend"
    (fe / "src").mkdir(parents=True)
    (fe / "package.json").write_text(
        json.dumps({"dependencies": {"react": "^19.0.0", "@radix-ui/react-slot": "^1.0.0"}}),
        encoding="utf-8",
    )
    (fe / "src" / "utils.ts").write_text("export const fmt = (s: string) => s;\n", encoding="utf-8")
    (fe / "src" / "App.tsx").write_text(
        "import React from 'react';\n"
        "import { Slot } from '@radix-ui/react-slot';\n"
        "import { fmt } from './utils';\n"
        "import path from 'node:path';\n",
        encoding="utf-8",
    )

    # Shared folder + cross-folder import
    shared = root / "shared"
    shared.mkdir()
    (shared / "types.ts").write_text("export interface Repo { name: string }\n", encoding="utf-8")
    (fe / "src" / "api.ts").write_text("import { Repo } from '../../shared/types';\n", encoding="utf-8")

    # Folders that previously triggered false-positive substring classification
    for tricky in ("features", "beta", "docker"):
        d = root / tricky
        d.mkdir()
        (d / "notes.txt").write_text("hello", encoding="utf-8")


# ---------------------------------------------------------------------------
# Security & URL Validation
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "bad_url",
    [
        "",
        "http://github.com/org/repo",
        "file:///etc/passwd",
        "ext::sh -c id",
        "https://user:pass@github.com/org/repo",
        "https://127.0.0.1/org/repo",
        "https://169.254.169.254/latest/meta-data",
        "https://evil.example.com/org/repo",
        "https://github.com/onlyowner",
        "https://github.com/org/repo:8080",
        "https://github.com/../etc",
        "https://0.0.0.0/org/repo",
        "https://[::1]/org/repo",
        "https://[::ffff:127.0.0.1]/org/repo",
        "https://[::ffff:169.254.169.254]/org/repo",
        "https://[fc00::1]/org/repo",
        "https://[fe80::1]/org/repo",
    ],
)
def test_validate_repository_url_rejects_unsafe(bad_url):
    with pytest.raises(RepoValidationError):
        validate_repository_url(
            bad_url,
            allowed_hosts=["github.com", "gitlab.com"],
            allow_private=False,
        )


def test_git_clone_enforces_safe_flags_and_no_redirects():
    analyzer = EnhancedGitAnalyzer()
    captured = {}

    def fake_run(cmd, **kwargs):
        captured["cmd"] = cmd
        captured["env"] = kwargs.get("env", {})
        captured["timeout"] = kwargs.get("timeout")
        return SimpleNamespace(returncode=0, stdout="", stderr="")

    tmp = Path(tempfile.mkdtemp(prefix="archonix_flagtest_"))
    try:
        with patch("app.services.enhanced_git_service.subprocess.run", side_effect=fake_run):
            analyzer._clone_repository("https://github.com/octocat/Hello-World", str(tmp), None)
        cmd = captured["cmd"]
        assert "http.followRedirects=false" in cmd
        assert "protocol.file.allow=never" in cmd
        assert "core.symlinks=false" in cmd
        assert "--depth" in cmd and "1" in cmd
        assert "--" in cmd
        assert captured["env"].get("GIT_TERMINAL_PROMPT") == "0"
        assert captured["env"].get("GIT_ALLOW_PROTOCOL") == "https"
        assert captured["timeout"] > 0
    finally:
        safe_rmtree(tmp)


def test_safe_rmtree_cleans_readonly_files():
    import os
    import stat

    tmp = Path(tempfile.mkdtemp(prefix="archonix_ro_"))
    ro_file = tmp / "readonly.dat"
    ro_file.write_text("locked", encoding="utf-8")
    os.chmod(ro_file, stat.S_IREAD)
    safe_rmtree(tmp)
    assert not tmp.exists()


def test_cors_allows_configured_origin_and_blocks_unknown():
    client = TestClient(app)
    r_ok = client.options(
        "/health",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert r_ok.headers.get("access-control-allow-origin") == "http://localhost:5173"

    r_bad = client.options(
        "/health",
        headers={
            "Origin": "https://evil.example.com",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert r_bad.headers.get("access-control-allow-origin") is None


def test_ai_service_error_classification_and_no_secret_leak():
    from app.utils.security import sanitize_error_message

    msg = sanitize_error_message(RuntimeError("internal /home/secret/path sk-1234567890"))
    assert "sk-" not in msg
    assert "/home/secret" not in msg

    service = AIService()
    assert service._classify_ai_error(RuntimeError("not_configured"))[0] == "not_configured"
    assert service._classify_ai_error(RuntimeError("429 rate limit exceeded"))[0] == "rate_limit"
    assert service._classify_ai_error(RuntimeError("insufficient_quota"))[0] == "quota_exceeded"
    assert service._classify_ai_error(RuntimeError("401 unauthorized"))[0] == "authentication_error"
    assert service._classify_ai_error(RuntimeError("request timed out"))[0] == "timeout"


def test_validate_repository_url_accepts_public_github():
    with patch("app.utils.security.socket.getaddrinfo") as mock_dns:
        mock_dns.return_value = [(None, None, None, None, ("140.82.121.4", 443))]
        result = validate_repository_url(
            "https://github.com/fastapi/fastapi/",
            allowed_hosts=["github.com"],
            allow_private=False,
        )
    assert result == "https://github.com/fastapi/fastapi"


def test_validate_repository_url_blocks_dns_rebinding_private_ip():
    with patch("app.utils.security.socket.getaddrinfo") as mock_dns:
        mock_dns.return_value = [(None, None, None, None, ("10.0.0.5", 443))]
        with pytest.raises(RepoValidationError, match="private or internal IP"):
            validate_repository_url("https://github.com/org/repo", allowed_hosts=["github.com"])


def test_sanitize_mermaid_label_strips_html_and_syntax():
    dirty = '<script>alert(1)</script> "repo" [test] {x} | %%init%%'
    cleaned = sanitize_mermaid_label(dirty)
    assert "<script>" not in cleaned
    assert '"' not in cleaned
    assert "[" not in cleaned and "]" not in cleaned
    assert "%%" not in cleaned


# ---------------------------------------------------------------------------
# EnhancedGitAnalyzer scan & classification
# ---------------------------------------------------------------------------


def test_git_analyzer_scan_extracts_structure_manifests_and_excludes_pyc():
    tmp = Path(tempfile.mkdtemp(prefix="archonix_test_"))
    try:
        _create_sample_repo(tmp)
        analyzer = EnhancedGitAnalyzer()
        main_folders, all_files, source_contents, readme, dep_summary = analyzer._scan_repository(tmp)

        names = {f["name"] for f in all_files}
        assert "compiled.pyc" not in names  # fnmatch exclude works
        assert "main.py" in names
        assert "App.tsx" in names
        assert "SampleApp" in readme
        assert "fastapi" in dep_summary.get("pip", [])
        assert "react" in dep_summary.get("npm", [])
        assert "@radix-ui/react-slot" in dep_summary.get("npm", [])
        assert "backend/app/main.py" in source_contents

        folder_types = {f["name"]: f["type"] for f in main_folders}
        assert folder_types["backend"] == "backend"
        assert folder_types["frontend"] == "frontend"
        assert folder_types["shared"] == "component"
        # Previously misclassified by substring matching:
        assert folder_types["features"] == "general"
        assert folder_types["beta"] == "general"
        assert folder_types["docker"] == "general"
    finally:
        safe_rmtree(tmp)


# ---------------------------------------------------------------------------
# DependencyAnalyzer real extraction
# ---------------------------------------------------------------------------


def test_dependency_analyzer_extracts_real_internal_external_and_interfolder():
    tmp = Path(tempfile.mkdtemp(prefix="archonix_test_"))
    try:
        _create_sample_repo(tmp)
        git_analyzer = EnhancedGitAnalyzer()
        main_folders, all_files, source_contents, readme, dep_summary = git_analyzer._scan_repository(tmp)
        repo_data = {
            "url": "https://github.com/demo/sampleapp",
            "repository_info": {"name": "sampleapp", "owner": "demo", "branch": "main"},
            "main_folders": main_folders,
            "files": all_files,
            "languages": git_analyzer._detect_languages(all_files),
            "total_files": len(all_files),
            "dependencies_summary": dep_summary,
            "readme_summary": readme,
            "_file_contents": source_contents,
        }

        dep_analyzer = DependencyAnalyzer()
        assert dep_analyzer._is_external_dependency("fastapi", "Python") is True
        assert dep_analyzer._is_external_dependency("os", "Python") is False
        assert dep_analyzer._is_external_dependency("@radix-ui/react-slot", "React") is True
        assert dep_analyzer._is_external_dependency("./utils", "React") is False

        result = asyncio.run(
            dep_analyzer.analyze_dependencies(repo_data, analysis_type="full", include_tests=False, max_depth=4)
        )
        ext_names = {n["label"] for n in result["external_dependencies"]}
        assert "fastapi" in ext_names
        assert "requests" in ext_names
        assert "react" in ext_names
        assert "@radix-ui/react-slot" in ext_names
        assert "os" not in ext_names  # stdlib excluded
        assert "path" not in ext_names  # node:path stdlib excluded
        assert "pytest" not in ext_names  # test file excluded

        assert result["internal_edges_count"] >= 2
        assert any(
            d["from_folder"] == "frontend" and d["to_folder"] == "shared"
            for d in result["inter_folder_dependencies"]
        )
    finally:
        safe_rmtree(tmp)


def test_dependency_analyzer_supports_go_java_cpp_rust():
    da = DependencyAnalyzer()
    assert set(da._extract_file_dependencies({"language": "Go"}, 'import (\n"fmt"\n"github.com/gin-gonic/gin"\n)')) == {
        "fmt",
        "github.com/gin-gonic/gin",
    }
    assert da._extract_file_dependencies({"language": "Java"}, "package com.foo;\nimport java.util.List;\n") == [
        "java.util.List"
    ]
    assert da._extract_file_dependencies({"language": "C++"}, '#include <vector>\n#include "myheader.h"\n') == [
        "vector",
        "myheader.h",
    ]
    assert "serde::Deserialize" in da._extract_file_dependencies(
        {"language": "Rust"}, "use serde::Deserialize;\n"
    )


# ---------------------------------------------------------------------------
# AIService schema alignment & fallback mode
# ---------------------------------------------------------------------------


def _sample_repo_data_and_deps():
    repo_data = {
        "url": "https://github.com/demo/sampleapp",
        "repository_info": {"name": "sampleapp", "owner": "demo", "branch": "main", "last_commit": "abc123def456"},
        "main_folders": [
            {
                "name": "backend",
                "path": "backend",
                "type": "backend",
                "file_count": 3,
                "languages": {"Python": 3},
                "entry_points": ["backend/app/main.py"],
                "dependencies": {"external": {"pip": ["fastapi"]}, "package_files": ["requirements.txt"]},
            },
            {
                "name": "frontend",
                "path": "frontend",
                "type": "frontend",
                "file_count": 2,
                "languages": {"React": 2},
                "entry_points": ["frontend/src/App.tsx"],
                "dependencies": {"external": {"npm": ["react"]}, "package_files": ["package.json"]},
            },
        ],
        "files": [
            {"path": "README.md", "name": "README.md", "language": "Markdown", "depth": 0, "is_test": False, "is_config": False},
            {"path": "backend/app/main.py", "name": "main.py", "language": "Python", "depth": 2, "is_test": False, "is_config": False},
        ],
        "languages": {"Python": 3, "React": 2},
        "total_files": 5,
        "dependencies_summary": {"pip": ["fastapi"], "npm": ["react"]},
        "readme_summary": "# SampleApp\nDemo architecture.",
    }
    deps = {
        "nodes": [
            {"id": "folder_backend", "type": "folder", "label": "backend"},
            {"id": "ext_fastapi", "type": "external", "label": "fastapi"},
        ],
        "edges": [{"from": "folder_backend", "to": "ext_fastapi", "type": "imports"}],
        "internal_edges_count": 2,
        "external_dependencies": [{"id": "ext_fastapi", "type": "external", "label": "fastapi"}],
        "top_external_packages": [{"name": "fastapi", "count": 2}],
        "inter_folder_dependencies": [
            {"from_folder": "frontend", "to_folder": "backend", "target_file": "backend/app/main.py"}
        ],
    }
    return repo_data, deps


def test_ai_service_fallback_never_crashes_and_uses_real_data():
    repo_data, deps = _sample_repo_data_and_deps()
    with patch("app.services.ai_service.settings") as mock_settings:
        mock_settings.is_azure_configured = False
        mock_settings.OPENAI_API_KEY = ""
        mock_settings.OPENAI_MODEL = "gpt-4o"
        service = AIService()

    assert service.configured is False
    mermaid = service.generate_mermaid_diagram(deps, repo_data)
    assert "flowchart TD" in mermaid
    assert "backend" in mermaid
    assert "frontend" in mermaid
    assert "fastapi" in mermaid

    biz = service.generate_business_flow_diagram(repo_data, deps)
    assert biz["metadata"]["is_fallback"] is True
    assert "demo/sampleapp" in biz["mermaid_code"]

    overview = service.generate_repository_overview(repo_data, deps)
    assert overview["metadata"]["is_fallback"] is True
    assert "fastapi" in overview["overview_content"]
    assert "Python" in overview["overview_content"]

    insight = service.generate_ai_analysis_insight(repo_data, deps)
    assert "5" in insight["analysis_content"]
    assert "2" in insight["analysis_content"]

    recs = service.generate_ai_recommendations(repo_data, deps)
    assert "No test files" in recs["recommendations_content"]


def test_ai_service_prompt_receives_aligned_schema_with_mocked_llm():
    repo_data, deps = _sample_repo_data_and_deps()
    service = AIService()
    service.configured = True
    service.provider_label = "OpenAI"
    service.deployment_name = "gpt-4o"
    captured_prompts = []

    def fake_create(**kwargs):
        captured_prompts.append(kwargs["messages"][1]["content"])
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="flowchart TD\n    A-->B"))])

    service.client = MagicMock()
    service.client.chat.completions.create.side_effect = fake_create

    service.generate_mermaid_diagram(deps, repo_data)
    service.generate_repository_overview(repo_data, deps)
    service.generate_ai_analysis_insight(repo_data, deps)
    assert all("backend" in p and "fastapi" in p for p in captured_prompts)
    assert "demo/sampleapp" in captured_prompts[1]


def test_ai_service_clean_mermaid_strips_script_tags():
    service = AIService()
    cleaned = service._clean_mermaid_code("```mermaid\nflowchart TD\n    A[hi]<script>alert(1)</script>\n```")
    assert "<script>" not in cleaned
    assert "```" not in cleaned
    assert cleaned.startswith("flowchart TD")


# ---------------------------------------------------------------------------
# FastAPI Endpoint & SSE Lifecycle Tests
# ---------------------------------------------------------------------------


def test_health_root_and_languages():
    client = TestClient(app)
    r = client.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "healthy"
    assert "ai_provider" in body
    assert "git_available" in body

    r_root = client.get("/")
    assert r_root.status_code == 200

    r_lang = client.get("/analyze/languages")
    assert r_lang.status_code == 200
    langs = r_lang.json()["languages"]
    assert "Python" in langs and "TypeScript" in langs and "Rust" in langs


def test_analyze_repository_validation_and_ssrf_rejection():
    client = TestClient(app)
    # Bad analysis_type
    r1 = client.post(
        "/analyze/repository",
        json={"repository_url": "https://github.com/org/repo", "analysis_type": "invalid"},
    )
    assert r1.status_code == 422

    # Bad max_depth
    r2 = client.post(
        "/analyze/repository",
        json={"repository_url": "https://github.com/org/repo", "max_depth": 99},
    )
    assert r2.status_code == 422

    # SSRF loopback rejected with HTTP 400
    r3 = client.post(
        "/analyze/repository",
        json={"repository_url": "http://127.0.0.1:8000/org/repo"},
    )
    assert r3.status_code == 400


def test_analyze_stream_emits_all_11_sse_states():
    repo_data, _ = _sample_repo_data_and_deps()
    repo_data["_file_contents"] = {"backend/app/main.py": "from fastapi import FastAPI\n"}

    async def fake_analyze(self, url, branch=None):
        return dict(repo_data)

    client = TestClient(app)
    with patch.object(EnhancedGitAnalyzer, "analyze_repository", fake_analyze):
        with client.stream(
            "POST",
            "/analyze/stream",
            json={
                "repository_url": "https://github.com/demo/sampleapp",
                "analysis_type": "full",
                "include_tests": False,
                "max_depth": 3,
            },
        ) as resp:
            assert resp.status_code == 200
            assert "text/event-stream" in resp.headers["content-type"]
            events = []
            for line in resp.iter_lines():
                if line and line.startswith("data: "):
                    events.append(json.loads(line[6:]))

    statuses = [e["status"] for e in events]
    assert statuses == [
        "started",
        "cloning",
        "cloned",
        "analyzing",
        "dependencies_found",
        "generating",
        "generating_business",
        "generating_overview",
        "generating_insight",
        "generating_recommendations",
        "complete",
    ]
    complete = events[-1]
    assert complete["analysis_summary"]["total_files"] == 5
    assert "main_folders" in complete["analysis_summary"]
    # Ensure nested raw file arrays were stripped from slim SSE payload
    for folder in complete["analysis_summary"]["main_folders"]:
        assert "files" not in folder


def test_no_pep701_multiline_fstrings_in_backend():
    """Guardrail for Python 3.11 Docker compatibility."""
    for py_file in (BACKEND_DIR / "app").rglob("*.py"):
        text = py_file.read_text(encoding="utf-8")
        # Check f-string expressions do not contain literal multiline dict dumps
        assert 'yield f"data: {json.dumps({\n' not in text, f"PEP 701 f-string in {py_file}"
