import asyncio
import fnmatch
import json
import logging
import os
import re
import shutil
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse

from app.core.config import settings
from app.utils.security import (
    RepoCloneError,
    RepoCloneTimeoutError,
    RepoValidationError,
    safe_rmtree,
    validate_repository_url,
)

logger = logging.getLogger(__name__)


SUPPORTED_EXTENSIONS: Dict[str, str] = {
    ".py": "Python",
    ".js": "JavaScript",
    ".mjs": "JavaScript",
    ".cjs": "JavaScript",
    ".ts": "TypeScript",
    ".mts": "TypeScript",
    ".cts": "TypeScript",
    ".jsx": "React",
    ".tsx": "React",
    ".java": "Java",
    ".cpp": "C++",
    ".cc": "C++",
    ".cxx": "C++",
    ".c": "C",
    ".h": "C/C++",
    ".hpp": "C++",
    ".cs": "C#",
    ".go": "Go",
    ".rs": "Rust",
    ".php": "PHP",
    ".rb": "Ruby",
    ".swift": "Swift",
    ".kt": "Kotlin",
    ".scala": "Scala",
    ".json": "JSON",
    ".yaml": "YAML",
    ".yml": "YAML",
    ".xml": "XML",
    ".html": "HTML",
    ".css": "CSS",
    ".scss": "SCSS",
    ".sass": "SASS",
    ".md": "Markdown",
    ".sql": "SQL",
    ".sh": "Shell",
    ".toml": "TOML",
}

SOURCE_CODE_LANGUAGES = {
    "Python",
    "JavaScript",
    "TypeScript",
    "React",
    "Java",
    "C",
    "C++",
    "C/C++",
    "C#",
    "Go",
    "Rust",
    "PHP",
    "Ruby",
}

EXCLUDED_DIRS = {
    ".git",
    ".hg",
    ".svn",
    ".vscode",
    ".idea",
    "__pycache__",
    "node_modules",
    ".pytest_cache",
    ".mypy_cache",
    ".ruff_cache",
    ".next",
    ".nuxt",
    "venv",
    ".venv",
    "env",
    "codevenv",
    "build",
    "dist",
    "target",
    "bin",
    "obj",
    "coverage",
    "vendor",
}

EXCLUDED_FILE_PATTERNS = (
    "*.pyc",
    "*.pyo",
    "*.pyd",
    "*.class",
    "*.o",
    "*.so",
    "*.dll",
    "*.exe",
    "*.dylib",
    "*.min.js",
    "*.min.css",
    "*.map",
    "*.lock",
    ".DS_Store",
    "Thumbs.db",
)

FOLDER_TYPE_TOKENS: Dict[str, set] = {
    "frontend": {"fe", "frontend", "client", "ui", "web", "www", "webapp", "views", "pages"},
    "backend": {"be", "backend", "server", "api", "service", "services", "routes", "routers"},
    "component": {"component", "components", "shared", "common", "lib", "libs", "library", "packages"},
    "mobile": {"mobile", "android", "ios", "flutter", "rn"},
    "database": {"db", "database", "sql", "migration", "migrations", "prisma", "schema"},
    "documentation": {"docs", "doc", "documentation", "wiki"},
    "testing": {"test", "tests", "testing", "spec", "specs", "e2e", "__tests__"},
    "configuration": {"config", "configs", "configuration", "settings", "infra", "deploy", "k8s", "helm", "terraform"},
    "scripts": {"scripts", "tools", "utils", "utilities", "cli"},
}

ENTRY_POINT_NAMES = {
    "main.py", "app.py", "index.py", "__main__.py", "manage.py", "run.py", "wsgi.py", "asgi.py",
    "index.js", "main.js", "app.js", "server.js", "index.ts", "main.ts", "app.ts", "server.ts",
    "main.tsx", "app.tsx", "index.tsx", "main.jsx", "app.jsx",
    "Main.java", "Application.java", "App.java",
    "Program.cs", "Startup.cs",
    "main.go", "main.rs", "lib.rs", "index.html", "index.php",
}


class EnhancedGitAnalyzer:
    """Clones and scans Git repositories safely with single-pass multi-folder analysis."""

    def __init__(self):
        self.supported_extensions = SUPPORTED_EXTENSIONS

    async def analyze_repository(self, repo_url: str, branch: Optional[str] = None) -> Dict[str, Any]:
        """
        Validate URL, shallow-clone repository into an isolated temp directory,
        extract structure, manifest dependencies, and bounded source contents for AST/regex parsing.
        """
        validated_url = validate_repository_url(
            repo_url,
            allowed_hosts=settings.ALLOWED_GIT_HOSTS,
            allow_private=settings.ALLOW_PRIVATE_GIT_HOSTS,
        )
        return await asyncio.to_thread(self._analyze_sync, validated_url, branch)

    def _analyze_sync(self, repo_url: str, branch: Optional[str]) -> Dict[str, Any]:
        if not shutil.which("git"):
            raise RepoCloneError("Git CLI is not installed on the server.")

        temp_dir = tempfile.mkdtemp(prefix="archonix_clone_")
        try:
            logger.info("Cloning repository %s into temp directory", repo_url)
            self._clone_repository(repo_url, temp_dir, branch)

            repo_path = Path(temp_dir)
            repo_info = self._get_repository_info(repo_path, repo_url)

            (
                main_folders,
                all_files,
                source_contents,
                readme_summary,
                dependencies_summary,
            ) = self._scan_repository(repo_path)

            languages = self._detect_languages(all_files)
            structure = self._build_comprehensive_structure(main_folders, all_files)

            result = {
                "url": repo_url,
                "repository_info": repo_info,
                "main_folders": main_folders,
                "files": all_files,
                "languages": languages,
                "total_files": len(all_files),
                "total_folders": len(main_folders),
                "structure": structure,
                "dependencies_summary": dependencies_summary,
                "readme_summary": readme_summary,
                # Internal transient cache — stripped before returning to API clients
                "_file_contents": source_contents,
            }

            logger.info(
                "Repository scan complete: %d main folders, %d files, %d source files cached",
                len(main_folders),
                len(all_files),
                len(source_contents),
            )
            return result
        finally:
            safe_rmtree(temp_dir)
            logger.debug("Cleaned up temporary directory %s", temp_dir)

    def _clone_repository(self, repo_url: str, target_dir: str, branch: Optional[str]) -> None:
        """Perform a shallow, non-interactive git clone with strict timeout and protocol restrictions."""
        env = os.environ.copy()
        env["GIT_TERMINAL_PROMPT"] = "0"
        env["GIT_ALLOW_PROTOCOL"] = "https:http" if settings.ALLOW_PRIVATE_GIT_HOSTS else "https"
        env["GIT_LFS_SKIP_SMUDGE"] = "1"

        base_cmd = [
            "git",
            "-c", "http.followRedirects=false",
            "-c", "protocol.file.allow=never",
            "-c", "core.symlinks=false",
            "clone",
            "--depth", "1",
            "--single-branch",
            "--no-tags",
        ]
        cmd = base_cmd + (["--branch", branch] if branch else []) + ["--", repo_url, target_dir]

        try:
            proc = subprocess.run(
                cmd,
                env=env,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                timeout=settings.GIT_CLONE_TIMEOUT_SECONDS,
                check=False,
            )
        except subprocess.TimeoutExpired as exc:
            raise RepoCloneTimeoutError(
                f"Git clone exceeded {settings.GIT_CLONE_TIMEOUT_SECONDS}s timeout."
            ) from exc

        if proc.returncode != 0 and branch:
            # Retry default branch cleanly inside a wiped directory
            for item in Path(target_dir).iterdir():
                if item.is_dir():
                    safe_rmtree(item)
                else:
                    item.unlink(missing_ok=True)
            retry_cmd = base_cmd + ["--", repo_url, target_dir]
            try:
                proc = subprocess.run(
                    retry_cmd,
                    env=env,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    text=True,
                    timeout=settings.GIT_CLONE_TIMEOUT_SECONDS,
                    check=False,
                )
            except subprocess.TimeoutExpired as exc:
                raise RepoCloneTimeoutError(
                    f"Git clone exceeded {settings.GIT_CLONE_TIMEOUT_SECONDS}s timeout."
                ) from exc

        if proc.returncode != 0:
            stderr_lower = (proc.stderr or "").lower()
            if "not found" in stderr_lower or "does not appear to be a git repository" in stderr_lower:
                raise RepoCloneError("Repository not found or is private. Please verify the URL.")
            if "could not resolve host" in stderr_lower:
                raise RepoCloneError("Could not resolve repository host.")
            raise RepoCloneError("Failed to clone repository. Verify the URL is a public Git repository.")

    def _scan_repository(
        self, repo_path: Path
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], Dict[str, str], str, Dict[str, List[str]]]:
        """Single-pass os.walk extracting folder summaries, file metadata, manifest deps, and bounded source text."""
        all_files: List[Dict[str, Any]] = []
        folder_buckets: Dict[str, List[Dict[str, Any]]] = {}
        folder_subfolders: Dict[str, set] = {}
        source_contents: Dict[str, str] = {}
        readme_summary = ""
        dep_summary: Dict[str, List[str]] = {}
        total_bytes = 0
        total_source_cache_bytes = 0
        max_repo_bytes = settings.MAX_REPO_SIZE_MB * 1024 * 1024

        for root, dirs, files in os.walk(repo_path, followlinks=False):
            # Prune excluded directories and hidden directories (except .github)
            dirs[:] = sorted(
                d for d in dirs
                if d not in EXCLUDED_DIRS and (not d.startswith(".") or d == ".github")
            )

            root_path = Path(root)
            rel_root = root_path.relative_to(repo_path)
            rel_dir_str = "" if rel_root == Path(".") else str(rel_root).replace("\\", "/")

            # Track top-level folders and their immediate subfolders
            if len(rel_root.parts) == 1:
                top_folder = rel_root.parts[0]
                folder_buckets.setdefault(top_folder, [])
                folder_subfolders.setdefault(top_folder, set())
                for sub in dirs:
                    folder_subfolders[top_folder].add(f"{top_folder}/{sub}")

            for filename in sorted(files):
                if len(all_files) >= settings.MAX_FILES_TO_ANALYZE:
                    break
                file_path = root_path / filename
                if file_path.is_symlink() or self._should_exclude_file(filename):
                    continue

                try:
                    file_size = file_path.stat().st_size
                except OSError:
                    continue

                if total_bytes + file_size > max_repo_bytes:
                    logger.warning("Repository size limit (%d MB) reached; stopping scan", settings.MAX_REPO_SIZE_MB)
                    break

                total_bytes += file_size
                rel_file = file_path.relative_to(repo_path)
                rel_path_str = str(rel_file).replace("\\", "/")
                language = self._get_language(file_path.suffix, filename)

                file_info = {
                    "path": rel_path_str,
                    "name": filename,
                    "extension": file_path.suffix.lower(),
                    "size": file_size,
                    "language": language,
                    "directory": rel_dir_str,
                    "is_test": self._is_test_file(rel_path_str, filename),
                    "is_config": self._is_config_file(filename),
                    "depth": len(rel_file.parts) - 1,
                }
                all_files.append(file_info)

                if len(rel_file.parts) > 1:
                    top_folder = rel_file.parts[0]
                    folder_buckets.setdefault(top_folder, []).append(file_info)

                # Capture root README excerpt for genuine repo understanding
                if not readme_summary and len(rel_file.parts) == 1 and filename.lower().startswith("readme"):
                    readme_summary = self._safe_read_text(file_path, max_bytes=4096)[:1800].strip()

                # Parse dependency manifests (at root or depth <= 2)
                if len(rel_file.parts) <= 3:
                    manifest_deps = self._parse_manifest_file(file_path)
                    for eco, pkgs in manifest_deps.items():
                        bucket = dep_summary.setdefault(eco, [])
                        for pkg in pkgs:
                            if pkg not in bucket:
                                bucket.append(pkg)

                # Cache source code for AST/regex dependency extraction (bounded)
                if (
                    language in SOURCE_CODE_LANGUAGES
                    and 0 < file_size <= settings.MAX_SOURCE_FILE_BYTES
                    and total_source_cache_bytes + file_size <= settings.MAX_TOTAL_SOURCE_CACHE_BYTES
                ):
                    text = self._safe_read_text(file_path, max_bytes=settings.MAX_SOURCE_FILE_BYTES)
                    if text:
                        source_contents[rel_path_str] = text
                        total_source_cache_bytes += len(text.encode("utf-8", errors="ignore"))

            if len(all_files) >= settings.MAX_FILES_TO_ANALYZE or total_bytes >= max_repo_bytes:
                break

        main_folders: List[Dict[str, Any]] = []
        for folder_name, folder_files in folder_buckets.items():
            if not folder_files:
                continue
            folder_path = repo_path / folder_name
            folder_type = self._detect_folder_type(folder_name, folder_files)
            folder_langs = self._detect_languages(folder_files)
            entry_points = [
                f["path"] for f in folder_files if f["name"] in ENTRY_POINT_NAMES
            ]
            folder_deps = self._analyze_folder_dependencies(folder_path)
            clean_name = re.sub(r"^\d+\.\s+", "", folder_name)

            main_folders.append(
                {
                    "name": clean_name,
                    "original_name": folder_name,
                    "path": folder_name,
                    "type": folder_type,
                    "files": folder_files,
                    "file_count": len(folder_files),
                    "total_size": sum(f["size"] for f in folder_files),
                    "languages": folder_langs,
                    "entry_points": entry_points[:10],
                    "dependencies": folder_deps,
                    "subfolders": sorted(folder_subfolders.get(folder_name, set()))[:25],
                }
            )

        main_folders.sort(key=lambda x: (self._get_folder_priority(x.get("type", "general")), -x.get("file_count", 0)))
        return main_folders, all_files, source_contents, readme_summary, dep_summary

    def _safe_read_text(self, file_path: Path, max_bytes: int) -> str:
        """Read UTF-8 text safely, skipping binary files."""
        try:
            with open(file_path, "rb") as f:
                raw = f.read(max_bytes)
            if b"\x00" in raw:
                return ""
            return raw.decode("utf-8", errors="ignore")
        except OSError:
            return ""

    def _detect_folder_type(self, folder_name: str, files: List[Dict[str, Any]]) -> str:
        """Classify folder using tokenized name matching before content heuristics."""
        tokens = {t for t in re.split(r"[-_./\s]+", folder_name.lower()) if t}
        for folder_type, keywords in FOLDER_TYPE_TOKENS.items():
            if tokens & keywords:
                return folder_type

        extensions = {f.get("extension", "").lower() for f in files}
        names = {f.get("name", "").lower() for f in files}

        if extensions & {".jsx", ".tsx", ".vue", ".svelte"}:
            return "frontend"
        if names & {"androidmanifest.xml", "info.plist", "pubspec.yaml"}:
            return "mobile"
        if names & {"server.js", "server.ts", "app.py", "main.py", "wsgi.py", "asgi.py", "index.php"}:
            return "backend"
        if "package.json" in names:
            return "nodejs"
        if names & {"requirements.txt", "setup.py", "pyproject.toml"}:
            return "python"
        if names & {"pom.xml", "build.gradle"}:
            return "java"
        if "cargo.toml" in names:
            return "rust"
        if "go.mod" in names:
            return "go"
        return "general"

    def _get_folder_priority(self, folder_type: str) -> int:
        priorities = {
            "frontend": 1,
            "backend": 2,
            "component": 3,
            "mobile": 4,
            "nodejs": 5,
            "python": 6,
            "java": 7,
            "go": 8,
            "rust": 9,
            "database": 10,
            "scripts": 11,
            "configuration": 12,
            "testing": 13,
            "documentation": 14,
            "general": 15,
        }
        return priorities.get(folder_type, 99)

    def _parse_manifest_file(self, file_path: Path) -> Dict[str, List[str]]:
        parsers = {
            "package.json": self._parse_package_json,
            "requirements.txt": self._parse_requirements_txt,
            "pyproject.toml": self._parse_pyproject_toml,
            "pom.xml": self._parse_pom_xml,
            "Cargo.toml": self._parse_cargo_toml,
            "go.mod": self._parse_go_mod,
            "composer.json": self._parse_composer_json,
            "Gemfile": self._parse_gemfile,
        }
        parser = parsers.get(file_path.name)
        if not parser or not file_path.is_file():
            return {}
        try:
            return parser(file_path)
        except Exception as exc:
            logger.debug("Error parsing manifest %s: %s", file_path.name, exc)
            return {}

    def _analyze_folder_dependencies(self, folder_path: Path) -> Dict[str, Any]:
        dependencies: Dict[str, Any] = {"external": {}, "internal": [], "package_files": []}
        manifest_names = (
            "package.json",
            "requirements.txt",
            "pyproject.toml",
            "pom.xml",
            "Cargo.toml",
            "go.mod",
            "composer.json",
            "Gemfile",
        )
        for name in manifest_names:
            dep_path = folder_path / name
            if dep_path.is_file():
                parsed = self._parse_manifest_file(dep_path)
                if parsed:
                    dependencies["package_files"].append(name)
                    for eco, pkgs in parsed.items():
                        target = dependencies["external"].setdefault(eco, [])
                        for pkg in pkgs:
                            if pkg not in target:
                                target.append(pkg)
        return dependencies

    def _parse_package_json(self, file_path: Path) -> Dict[str, List[str]]:
        deps: List[str] = []
        data = json.loads(self._safe_read_text(file_path, max_bytes=200_000) or "{}")
        for key in ("dependencies", "devDependencies", "peerDependencies"):
            section = data.get(key)
            if isinstance(section, dict):
                deps.extend(section.keys())
        return {"npm": deps[:100]} if deps else {}

    def _parse_requirements_txt(self, file_path: Path) -> Dict[str, List[str]]:
        deps: List[str] = []
        for line in self._safe_read_text(file_path, max_bytes=100_000).splitlines():
            line = line.strip()
            if not line or line.startswith(("#", "-")):
                continue
            pkg = re.split(r"[=<>!~\[;\s]", line, maxsplit=1)[0].strip()
            if pkg:
                deps.append(pkg)
        return {"pip": deps[:100]} if deps else {}

    def _parse_pyproject_toml(self, file_path: Path) -> Dict[str, List[str]]:
        content = self._safe_read_text(file_path, max_bytes=150_000)
        deps: List[str] = []
        for match in re.finditer(r'dependencies\s*=\s*\[(.*?)\]', content, re.DOTALL):
            for entry in re.findall(r'["\']([^"\']+)["\']', match.group(1)):
                pkg = re.split(r"[=<>!~\[;\s]", entry, maxsplit=1)[0].strip()
                if pkg:
                    deps.append(pkg)
        return {"pip": deps[:100]} if deps else {}

    def _parse_pom_xml(self, file_path: Path) -> Dict[str, List[str]]:
        deps: List[str] = []
        tree = ET.parse(file_path)
        root = tree.getroot()
        ns = root.tag.split("}")[0] + "}" if root.tag.startswith("{") else ""
        for artifact in root.findall(f".//{ns}dependencies/{ns}dependency/{ns}artifactId"):
            if artifact.text and artifact.text.strip():
                deps.append(artifact.text.strip())
        return {"maven": deps[:100]} if deps else {}

    def _parse_cargo_toml(self, file_path: Path) -> Dict[str, List[str]]:
        deps: List[str] = []
        content = self._safe_read_text(file_path, max_bytes=100_000)
        match = re.search(r"\[dependencies\](.*?)(?=\n\[|\Z)", content, re.DOTALL)
        if match:
            for line in match.group(1).splitlines():
                line = line.strip()
                if "=" in line and not line.startswith("#"):
                    name = line.split("=", 1)[0].strip()
                    if name:
                        deps.append(name)
        return {"cargo": deps[:100]} if deps else {}

    def _parse_go_mod(self, file_path: Path) -> Dict[str, List[str]]:
        deps: List[str] = []
        in_block = False
        for line in self._safe_read_text(file_path, max_bytes=100_000).splitlines():
            stripped = line.strip()
            if stripped.startswith("require ("):
                in_block = True
                continue
            if in_block:
                if stripped == ")":
                    in_block = False
                elif stripped and not stripped.startswith("//"):
                    deps.append(stripped.split()[0])
            elif stripped.startswith("require "):
                parts = stripped.split()
                if len(parts) >= 2:
                    deps.append(parts[1])
        return {"go": deps[:100]} if deps else {}

    def _parse_composer_json(self, file_path: Path) -> Dict[str, List[str]]:
        deps: List[str] = []
        data = json.loads(self._safe_read_text(file_path, max_bytes=150_000) or "{}")
        for key in ("require", "require-dev"):
            section = data.get(key)
            if isinstance(section, dict):
                deps.extend(section.keys())
        return {"composer": deps[:100]} if deps else {}

    def _parse_gemfile(self, file_path: Path) -> Dict[str, List[str]]:
        deps: List[str] = []
        for line in self._safe_read_text(file_path, max_bytes=100_000).splitlines():
            stripped = line.strip()
            if stripped.startswith("gem "):
                parts = stripped.split()
                if len(parts) >= 2:
                    deps.append(parts[1].strip("\"',"))
        return {"gem": deps[:100]} if deps else {}

    def _detect_languages(self, files_info: List[Dict[str, Any]]) -> Dict[str, int]:
        counts: Dict[str, int] = {}
        for info in files_info:
            lang = info.get("language")
            if lang and lang != "Unknown":
                counts[lang] = counts.get(lang, 0) + 1
        return dict(sorted(counts.items(), key=lambda item: item[1], reverse=True))

    def _build_comprehensive_structure(
        self, main_folders: List[Dict[str, Any]], all_files: List[Dict[str, Any]]
    ) -> Dict[str, Any]:
        structure: Dict[str, Any] = {
            "root": {
                "files": [f["name"] for f in all_files if f.get("depth", 0) == 0][:50],
                "folders": {},
            },
            "folders_by_type": {},
            "folder_relationships": [],
        }
        for folder in main_folders:
            f_type = folder.get("type", "general")
            structure["folders_by_type"].setdefault(f_type, []).append(folder["name"])
            structure["root"]["folders"][folder["name"]] = {
                "type": f_type,
                "file_count": folder.get("file_count", 0),
                "languages": folder.get("languages", {}),
                "subfolders": folder.get("subfolders", []),
            }
        return structure

    def _should_exclude_file(self, filename: str) -> bool:
        return any(fnmatch.fnmatch(filename, pat) for pat in EXCLUDED_FILE_PATTERNS)

    def _get_language(self, extension: str, filename: str = "") -> str:
        if filename.lower() == "dockerfile" or filename.lower().startswith("dockerfile."):
            return "Docker"
        return self.supported_extensions.get(extension.lower(), "Unknown")

    def _is_test_file(self, rel_path: str, filename: str) -> bool:
        lower_name = filename.lower()
        lower_path = rel_path.lower()
        if any(seg in lower_path.split("/") for seg in ("test", "tests", "__tests__", "spec", "specs")):
            return True
        return (
            lower_name.startswith("test_")
            or lower_name.endswith("_test.py")
            or lower_name.endswith("_test.go")
            or ".test." in lower_name
            or ".spec." in lower_name
            or lower_name.endswith("test.java")
            or lower_name.endswith("tests.cs")
        )

    def _is_config_file(self, filename: str) -> bool:
        lower = filename.lower()
        return lower in {
            "package.json",
            "tsconfig.json",
            "vite.config.ts",
            "vite.config.js",
            "requirements.txt",
            "pyproject.toml",
            "setup.py",
            "pom.xml",
            "build.gradle",
            "cargo.toml",
            "go.mod",
            "composer.json",
            "gemfile",
            "dockerfile",
            "docker-compose.yml",
            "docker-compose.yaml",
            ".env.example",
            ".gitignore",
        } or "config." in lower or lower.startswith(".env")

    def _get_repository_info(self, repo_path: Path, repo_url: str) -> Dict[str, Any]:
        parsed_url = urlparse(repo_url)
        path_parts = [p for p in parsed_url.path.strip("/").split("/") if p]
        name = path_parts[-1].removesuffix(".git") if path_parts else "unknown"
        owner = path_parts[-2] if len(path_parts) >= 2 else "unknown"

        branch = "unknown"
        last_commit: Optional[str] = None
        try:
            b = subprocess.run(
                ["git", "-C", str(repo_path), "rev-parse", "--abbrev-ref", "HEAD"],
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                text=True,
                timeout=10,
                check=False,
            )
            if b.returncode == 0 and b.stdout.strip():
                val = b.stdout.strip()
                branch = "detached" if val == "HEAD" else val

            c = subprocess.run(
                ["git", "-C", str(repo_path), "rev-parse", "HEAD"],
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                text=True,
                timeout=10,
                check=False,
            )
            if c.returncode == 0 and c.stdout.strip():
                last_commit = c.stdout.strip()
        except Exception as exc:
            logger.debug("Could not read Git HEAD metadata: %s", exc)

        return {
            "url": repo_url,
            "name": name,
            "owner": owner,
            "branch": branch,
            "last_commit": last_commit,
            "description": None,
        }
