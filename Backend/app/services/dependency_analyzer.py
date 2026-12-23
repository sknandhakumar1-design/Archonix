import ast
import logging
import posixpath
import re
from typing import Any, Dict, List, Optional, Set, Tuple

from app.utils.security import sanitize_mermaid_id

logger = logging.getLogger(__name__)

PYTHON_STDLIB = {
    "__future__", "_typeshed", "abc", "argparse", "ast", "asyncio", "base64", "bisect", "builtins",
    "collections", "concurrent", "contextlib", "contextvars", "copy", "csv", "dataclasses",
    "datetime", "decimal", "enum", "errno", "fnmatch", "functools", "glob", "graphlib", "gzip",
    "hashlib", "heapq", "html", "http", "importlib", "inspect", "io", "ipaddress", "itertools",
    "json", "logging", "math", "mimetypes", "multiprocessing", "operator", "os", "pathlib",
    "pickle", "platform", "posixpath", "pprint", "queue", "random", "re", "secrets", "shutil",
    "signal", "socket", "sqlite3", "ssl", "stat", "statistics", "string", "subprocess", "sys",
    "sysconfig", "tempfile", "textwrap", "threading", "time", "tomllib", "traceback", "typing",
    "types", "unittest", "urllib", "uuid", "warnings", "weakref", "xml", "zipfile", "zlib",
    "zoneinfo",
}

NODE_STDLIB = {
    "assert", "buffer", "child_process", "cluster", "crypto", "dns", "events", "fs", "http",
    "http2", "https", "net", "os", "path", "perf_hooks", "process", "querystring", "readline",
    "stream", "string_decoder", "timers", "tls", "url", "util", "v8", "vm", "worker_threads", "zlib",
}


class DependencyAnalyzer:
    """Extracts real imports from source files and builds internal/external/inter-folder dependency graphs."""

    def __init__(self):
        self.import_patterns: Dict[str, List[str]] = {
            "Python": [
                r"^\s*import\s+([a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)*)",
                r"^\s*from\s+(\.*[a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)*)\s+import\s+",
            ],
            "JavaScript": [
                r"""(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]""",
                r"""require\s*\(\s*['"]([^'"]+)['"]\s*\)""",
                r"""import\s*\(\s*['"]([^'"]+)['"]\s*\)""",
            ],
            "TypeScript": [
                r"""(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]""",
                r"""require\s*\(\s*['"]([^'"]+)['"]\s*\)""",
                r"""import\s*\(\s*['"]([^'"]+)['"]\s*\)""",
            ],
            "React": [
                r"""(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]""",
                r"""require\s*\(\s*['"]([^'"]+)['"]\s*\)""",
                r"""import\s*\(\s*['"]([^'"]+)['"]\s*\)""",
            ],
            "Java": [
                r"^\s*import\s+(?:static\s+)?([a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)*)\s*;",
            ],
            "C": [r'^\s*#include\s*[<"]([^>"]+)[>"]'],
            "C++": [r'^\s*#include\s*[<"]([^>"]+)[>"]'],
            "C/C++": [r'^\s*#include\s*[<"]([^>"]+)[>"]'],
            "C#": [r"^\s*using\s+(?:static\s+)?([a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)*)\s*;"],
            "Rust": [
                r"^\s*use\s+([a-zA-Z_][a-zA-Z0-9_]*(?:::[a-zA-Z_][a-zA-Z0-9_]*)*)",
                r"^\s*extern\s+crate\s+([a-zA-Z_][a-zA-Z0-9_]*)",
            ],
            "PHP": [
                r"^\s*use\s+([a-zA-Z_][a-zA-Z0-9_\\]*)",
                r"""(?:require|require_once|include|include_once)\s*\(?\s*['"]([^'"]+)['"]""",
            ],
            "Ruby": [
                r"""^\s*require\s+['"]([^'"]+)['"]""",
                r"""^\s*require_relative\s+['"]([^'"]+)['"]""",
            ],
        }

    async def analyze_dependencies(
        self,
        repo_data: Dict[str, Any],
        analysis_type: str = "dependencies",
        include_tests: bool = False,
        max_depth: int = 3,
    ) -> Dict[str, Any]:
        """Analyze real file imports and folder relationships respecting analysis_type, include_tests, and max_depth."""
        try:
            all_files = list(repo_data.get("files", []))
            main_folders = list(repo_data.get("main_folders", []))
            file_contents: Dict[str, str] = repo_data.get("_file_contents", {}) or {}

            # Fallback for callers passing files only inside main_folders
            if not all_files and main_folders:
                for folder in main_folders:
                    all_files.extend(folder.get("files", []))

            # Apply include_tests and max_depth filters
            filtered_files = [
                f for f in all_files
                if (include_tests or not f.get("is_test", False))
                and f.get("depth", 0) <= max(max_depth, 0) + 1
            ]

            # Build path & module lookup indexes across ALL repo files so imports still resolve accurately
            file_index = self._build_file_index(filtered_files)
            raw_deps = self._extract_dependencies_enhanced(filtered_files, file_contents)
            graph = self._build_dependency_graph_enhanced(raw_deps, filtered_files, main_folders, file_index)

            if analysis_type == "structure":
                return self._analyze_structure_enhanced(graph, main_folders)
            if analysis_type == "full":
                struct_res = self._analyze_structure_enhanced(graph, main_folders)
                dep_res = self._analyze_dependencies_enhanced(graph, raw_deps, filtered_files, main_folders, file_index)
                return {**struct_res, **dep_res, "analysis_type": "full_enhanced"}
            return self._analyze_dependencies_enhanced(graph, raw_deps, filtered_files, main_folders, file_index)

        except Exception as exc:
            logger.error("Error analyzing dependencies: %s", exc, exc_info=True)
            return {
                "nodes": [],
                "edges": [],
                "external_dependencies": [],
                "inter_folder_dependencies": [],
                "folder_dependency_matrix": {},
                "error": str(exc),
            }

    def _build_file_index(self, files_info: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Build fast lookup tables to resolve Python/JS/TS/C/Rust imports to repository files."""
        paths_set: Set[str] = set()
        no_ext_map: Dict[str, str] = {}
        python_mod_map: Dict[str, str] = {}
        basename_map: Dict[str, List[str]] = {}
        top_level_names: Set[str] = set()

        for f in files_info:
            path = f["path"].replace("\\", "/")
            paths_set.add(path)
            parts = path.split("/")
            if len(parts) > 1:
                top_level_names.add(parts[0])
            base_no_ext = posixpath.splitext(path)[0]
            no_ext_map.setdefault(base_no_ext, path)

            # Map index files to their parent directory
            name_lower = f.get("name", "").lower()
            parent = posixpath.dirname(path)
            if name_lower in {"index.js", "index.ts", "index.jsx", "index.tsx", "__init__.py"} and parent:
                no_ext_map.setdefault(parent, path)

            if path.endswith(".py"):
                mod = base_no_ext.replace("/", ".")
                python_mod_map[mod] = path
                if mod.endswith(".__init__"):
                    python_mod_map[mod[:-9]] = path
                # Also register suffix module names (e.g. app.services.ai_service inside Backend/app/...)
                mod_parts = mod.split(".")
                for idx in range(1, len(mod_parts)):
                    suffix = ".".join(mod_parts[idx:])
                    if suffix.endswith(".__init__"):
                        suffix = suffix[:-9]
                    python_mod_map.setdefault(suffix, path)

            basename_map.setdefault(f["name"], []).append(path)

        return {
            "paths": paths_set,
            "no_ext": no_ext_map,
            "python_mod": python_mod_map,
            "basename": basename_map,
            "top_level": top_level_names,
        }

    def _extract_dependencies_enhanced(
        self,
        files_info: List[Dict[str, Any]],
        file_contents: Dict[str, str],
    ) -> Dict[str, List[str]]:
        """Extract unique raw imports for every source file with available text content."""
        dependencies: Dict[str, List[str]] = {}
        for file_info in files_info:
            file_path = file_info["path"]
            content = file_contents.get(file_path) or file_info.get("content_preview") or ""
            if not content or content in {"[Binary file]", "[Could not read file]"}:
                continue
            language = file_info.get("language", "Unknown")
            extracted = self._extract_file_dependencies(file_info, content, language)
            if extracted:
                dependencies[file_path] = extracted
        return dependencies

    def _extract_file_dependencies(
        self,
        file_info: Dict[str, Any],
        content: str = "",
        language: Optional[str] = None,
    ) -> List[str]:
        """Extract deduplicated import specifiers from a single source file."""
        lang = language or file_info.get("language", "Unknown")
        if not content:
            content = file_info.get("content_preview", "") or ""
        if not content:
            return []

        found: List[str] = []
        if lang == "Python":
            found.extend(self._extract_python_ast_imports(content))
            if not found:
                found.extend(self._extract_regex_imports(content, "Python"))
        elif lang == "Go":
            found.extend(self._extract_go_imports(content))
        elif lang in self.import_patterns:
            found.extend(self._extract_regex_imports(content, lang))

        # Preserve order while deduplicating
        seen: Set[str] = set()
        unique: List[str] = []
        for item in found:
            dep = item.strip()
            if dep and dep not in seen:
                seen.add(dep)
                unique.append(dep)
        return unique

    def _extract_python_ast_imports(self, content: str) -> List[str]:
        deps: List[str] = []
        try:
            tree = ast.parse(content)
        except (SyntaxError, ValueError):
            return deps

        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    deps.append(alias.name)
            elif isinstance(node, ast.ImportFrom):
                prefix = "." * (node.level or 0)
                if node.module:
                    deps.append(f"{prefix}{node.module}")
                elif prefix:
                    for alias in node.names:
                        if alias.name != "*":
                            deps.append(f"{prefix}{alias.name}")
        return deps

    def _extract_go_imports(self, content: str) -> List[str]:
        deps: List[str] = []
        for block in re.findall(r"import\s*\((.*?)\)", content, re.DOTALL):
            for match in re.findall(r'"([^"]+)"', block):
                deps.append(match)
        for match in re.findall(r'^\s*import\s+(?:[a-zA-Z0-9_.]+\s+)?"([^"]+)"', content, re.MULTILINE):
            deps.append(match)
        return deps

    def _extract_regex_imports(self, content: str, language: str) -> List[str]:
        deps: List[str] = []
        for pattern in self.import_patterns.get(language, []):
            try:
                for match in re.findall(pattern, content, re.MULTILINE):
                    if isinstance(match, tuple):
                        match = match[0]
                    deps.append(match)
            except re.error as exc:
                logger.debug("Regex error for %s: %s", language, exc)
        return deps

    def _resolve_import(
        self,
        dep: str,
        source_path: str,
        language: str,
        file_index: Dict[str, Any],
    ) -> Tuple[str, Optional[str]]:
        """
        Classify an import as ('internal', target_file_path), ('stdlib', root_pkg), or ('external', root_pkg).
        """
        source_dir = posixpath.dirname(source_path)

        # Relative imports (JS/TS/PHP/Ruby)
        if dep.startswith(("./", "../")):
            joined = posixpath.normpath(posixpath.join(source_dir, dep)) if source_dir else posixpath.normpath(dep)
            for candidate in (
                joined,
                f"{joined}.py", f"{joined}.ts", f"{joined}.tsx", f"{joined}.js", f"{joined}.jsx",
                f"{joined}.mjs", f"{joined}.cjs", f"{joined}.php", f"{joined}.rb",
            ):
                if candidate in file_index["paths"]:
                    return "internal", candidate
            if joined in file_index["no_ext"]:
                return "internal", file_index["no_ext"][joined]
            return "internal", None

        # Python relative imports (e.g. .utils, ..core.config)
        if language == "Python" and dep.startswith("."):
            dots = len(dep) - len(dep.lstrip("."))
            rest = dep.lstrip(".").replace(".", "/")
            base_dir = source_dir
            for _ in range(max(dots - 1, 0)):
                base_dir = posixpath.dirname(base_dir)
            joined = posixpath.normpath(posixpath.join(base_dir, rest)) if rest else base_dir
            for candidate in (f"{joined}.py", f"{joined}/__init__.py"):
                if candidate in file_index["paths"]:
                    return "internal", candidate
            if joined in file_index["no_ext"]:
                return "internal", file_index["no_ext"][joined]
            return "internal", None

        # Python module lookup
        if language == "Python":
            if dep in file_index["python_mod"]:
                return "internal", file_index["python_mod"][dep]
            root_pkg = dep.split(".", 1)[0]
            if root_pkg in file_index["python_mod"]:
                return "internal", file_index["python_mod"][root_pkg]
            if root_pkg in PYTHON_STDLIB:
                return "stdlib", root_pkg
            return "external", root_pkg

        # JS / TS / React bare specifiers
        if language in {"JavaScript", "TypeScript", "React"}:
            if dep.startswith("@/") or dep.startswith("~/"):
                alias_path = dep[2:]
                for prefix in ("", "src/", "app/"):
                    key = f"{prefix}{alias_path}"
                    if key in file_index["no_ext"]:
                        return "internal", file_index["no_ext"][key]
                return "internal", None
            if dep.startswith("node:"):
                return "stdlib", dep[5:].split("/", 1)[0]
            pkg_name = self._normalize_npm_package(dep)
            if pkg_name in NODE_STDLIB:
                return "stdlib", pkg_name
            return "external", pkg_name

        # C / C++ local header check
        if language in {"C", "C++", "C/C++"}:
            if dep in file_index["paths"]:
                return "internal", dep
            header_name = posixpath.basename(dep)
            if header_name in file_index["basename"]:
                return "internal", file_index["basename"][header_name][0]
            return "external", dep

        # Rust local module check
        if language == "Rust":
            if dep.startswith(("crate::", "self::", "super::")):
                return "internal", None
            return "external", dep.split("::", 1)[0]

        # Go packages
        if language == "Go":
            if "." not in dep.split("/", 1)[0]:
                return "stdlib", dep
            return "external", dep

        # Java / C# / PHP / Ruby default
        if language in {"Java", "C#"}:
            parts = dep.split(".")
            return "external", ".".join(parts[:2]) if len(parts) >= 2 else dep

        return "external", dep

    def _normalize_npm_package(self, specifier: str) -> str:
        if specifier.startswith("@"):
            parts = specifier.split("/")
            return "/".join(parts[:2]) if len(parts) >= 2 else specifier
        return specifier.split("/", 1)[0]

    def _is_external_dependency(self, dependency: str, language: str = "Python", file_index: Optional[Dict[str, Any]] = None) -> bool:
        """Return True if the import refers to an external third-party package (not internal or stdlib)."""
        if file_index is None:
            file_index = {"paths": set(), "no_ext": {}, "python_mod": {}, "basename": {}, "top_level": set()}
        kind, _ = self._resolve_import(dependency, "", language, file_index)
        return kind == "external"

    def _build_dependency_graph_enhanced(
        self,
        dependencies: Dict[str, List[str]],
        files_info: List[Dict[str, Any]],
        main_folders: List[Dict[str, Any]],
        file_index: Dict[str, Any],
    ) -> Dict[str, Any]:
        nodes: List[Dict[str, Any]] = []
        edges: List[Dict[str, Any]] = []
        node_ids: Set[str] = set()
        seen_edges: Set[Tuple[str, str, str]] = set()
        file_to_node_id: Dict[str, str] = {}
        file_to_lang: Dict[str, str] = {f["path"]: f.get("language", "Unknown") for f in files_info}
        file_folder_map: Dict[str, str] = {}

        # Folder nodes
        folder_nodes: List[Dict[str, Any]] = []
        for folder in main_folders:
            folder_name = folder["name"]
            folder_id = f"folder_{sanitize_mermaid_id(folder_name)}"
            if folder_id not in node_ids:
                folder_nodes.append(
                    {
                        "id": folder_id,
                        "label": f"{folder_name} ({folder.get('type', 'general')})",
                        "type": "folder",
                        "folder_type": folder.get("type", "general"),
                        "file_count": folder.get("file_count", 0),
                        "languages": list((folder.get("languages") or {}).keys()),
                        "path": folder.get("path", folder_name),
                        "size": "large",
                    }
                )
                node_ids.add(folder_id)
            for f in folder.get("files", []):
                file_folder_map[f["path"]] = folder_name

        # File nodes + folder->file contains edges
        for file_info in files_info:
            file_path = file_info["path"]
            file_id = f"file_{sanitize_mermaid_id(file_path)}"
            file_to_node_id[file_path] = file_id
            folder_name = file_folder_map.get(file_path, "root")

            if file_id not in node_ids:
                nodes.append(
                    {
                        "id": file_id,
                        "label": file_info["name"],
                        "type": "file",
                        "language": file_info.get("language", "Unknown"),
                        "path": file_path,
                        "directory": file_info.get("directory", ""),
                        "folder": folder_name,
                        "size": file_info.get("size", 0),
                        "is_test": file_info.get("is_test", False),
                        "is_config": file_info.get("is_config", False),
                    }
                )
                node_ids.add(file_id)

            folder_id = f"folder_{sanitize_mermaid_id(folder_name)}"
            if folder_id in node_ids:
                edge_key = (folder_id, file_id, "contains")
                if edge_key not in seen_edges:
                    seen_edges.add(edge_key)
                    edges.append({"from": folder_id, "to": file_id, "type": "contains", "label": "contains"})

        # Import edges & external dependency nodes
        external_deps_count: Dict[str, int] = {}
        internal_edges_count = 0
        stdlib_count = 0

        for file_path, deps in dependencies.items():
            source_id = file_to_node_id.get(file_path)
            if not source_id:
                continue
            lang = file_to_lang.get(file_path, "Unknown")

            for dep in deps:
                kind, resolved = self._resolve_import(dep, file_path, lang, file_index)
                if kind == "stdlib":
                    stdlib_count += 1
                    continue

                if kind == "external" and resolved:
                    external_deps_count[resolved] = external_deps_count.get(resolved, 0) + 1
                    ext_id = f"ext_{sanitize_mermaid_id(resolved)}"
                    if ext_id not in node_ids:
                        nodes.append(
                            {
                                "id": ext_id,
                                "label": resolved,
                                "type": "external",
                                "package": resolved,
                                "size": "small",
                            }
                        )
                        node_ids.add(ext_id)
                    edge_key = (source_id, ext_id, "imports")
                    if edge_key not in seen_edges:
                        seen_edges.add(edge_key)
                        edges.append({"from": source_id, "to": ext_id, "type": "imports", "label": "imports"})

                elif kind == "internal" and resolved:
                    target_id = file_to_node_id.get(resolved)
                    if target_id and target_id != source_id:
                        edge_key = (source_id, target_id, "imports")
                        if edge_key not in seen_edges:
                            seen_edges.add(edge_key)
                            edges.append({"from": source_id, "to": target_id, "type": "imports", "label": "imports"})
                            internal_edges_count += 1

        all_nodes = folder_nodes + nodes
        return {
            "nodes": all_nodes,
            "edges": edges,
            "folder_count": len(folder_nodes),
            "file_count": len(file_to_node_id),
            "external_count": len(external_deps_count),
            "internal_edges_count": internal_edges_count,
            "stdlib_references_count": stdlib_count,
            "top_external_packages": [
                {"name": k, "count": v}
                for k, v in sorted(external_deps_count.items(), key=lambda x: x[1], reverse=True)[:30]
            ],
        }

    def _analyze_structure_enhanced(
        self, graph: Dict[str, Any], main_folders: List[Dict[str, Any]]
    ) -> Dict[str, Any]:
        folder_stats: Dict[str, Any] = {}
        for folder in main_folders:
            name = folder["name"]
            folder_stats[name] = {
                "type": folder.get("type", "general"),
                "file_count": folder.get("file_count", 0),
                "languages": folder.get("languages", {}),
                "total_size": folder.get("total_size", 0),
                "entry_points": folder.get("entry_points", []),
                "dependencies": folder.get("dependencies", {}),
            }
        return {
            "nodes": graph["nodes"],
            "edges": graph["edges"],
            "folder_structure": folder_stats,
            "main_folders": [f["name"] for f in main_folders],
            "folder_types": [f.get("type", "general") for f in main_folders],
            "structure_type": "multi-folder" if len(main_folders) > 1 else "single-folder",
            "total_folders": len(main_folders),
        }

    def _analyze_dependencies_enhanced(
        self,
        graph: Dict[str, Any],
        dependencies: Dict[str, List[str]],
        files_info: List[Dict[str, Any]],
        main_folders: List[Dict[str, Any]],
        file_index: Dict[str, Any],
    ) -> Dict[str, Any]:
        file_folder_map: Dict[str, str] = {}
        file_to_lang = {f["path"]: f.get("language", "Unknown") for f in files_info}
        for folder in main_folders:
            for f in folder.get("files", []):
                file_folder_map[f["path"]] = folder["name"]

        inter_folder_deps: List[Dict[str, Any]] = []
        seen_inter: Set[Tuple[str, str, str]] = set()

        for file_path, deps in dependencies.items():
            source_folder = file_folder_map.get(file_path, "root")
            lang = file_to_lang.get(file_path, "Unknown")
            for dep in deps:
                kind, resolved = self._resolve_import(dep, file_path, lang, file_index)
                if kind == "internal" and resolved:
                    target_folder = file_folder_map.get(resolved, "root")
                    if source_folder != target_folder and source_folder != "root" and target_folder != "root":
                        key = (source_folder, target_folder, resolved)
                        if key not in seen_inter:
                            seen_inter.add(key)
                            inter_folder_deps.append(
                                {
                                    "from_folder": source_folder,
                                    "to_folder": target_folder,
                                    "dependency": dep,
                                    "source_file": file_path,
                                    "target_file": resolved,
                                }
                            )

        return {
            "nodes": graph["nodes"],
            "edges": graph["edges"],
            "dependency_count": len(dependencies),
            "external_dependencies": [n for n in graph["nodes"] if n.get("type") == "external"],
            "top_external_packages": graph.get("top_external_packages", []),
            "internal_edges_count": graph.get("internal_edges_count", 0),
            "stdlib_references_count": graph.get("stdlib_references_count", 0),
            "inter_folder_dependencies": inter_folder_deps,
            "folder_dependency_matrix": self._build_folder_dependency_matrix(inter_folder_deps, main_folders),
        }

    def _build_folder_dependency_matrix(
        self, inter_folder_deps: List[Dict[str, Any]], main_folders: List[Dict[str, Any]]
    ) -> Dict[str, Dict[str, int]]:
        names = [f["name"] for f in main_folders]
        matrix: Dict[str, Dict[str, int]] = {n: {t: 0 for t in names} for n in names}
        for dep in inter_folder_deps:
            src = dep["from_folder"]
            dst = dep["to_folder"]
            if src in matrix and dst in matrix[src]:
                matrix[src][dst] += 1
        return matrix
