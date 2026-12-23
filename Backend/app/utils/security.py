import ipaddress
import os
import re
import shutil
import socket
import stat
from pathlib import Path
from typing import Iterable, Optional
from urllib.parse import urlparse


class RepoValidationError(ValueError):
    """Raised when a repository URL fails validation or SSRF policy."""


class RepoCloneError(RuntimeError):
    """Raised when cloning or scanning a repository fails."""


class RepoCloneTimeoutError(RepoCloneError):
    """Raised when cloning exceeds the configured timeout."""


def _is_disallowed_ip(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if isinstance(ip_obj, ipaddress.IPv6Address) and ip_obj.ipv4_mapped is not None:
        if _is_disallowed_ip(ip_obj.ipv4_mapped):
            return True
    return (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
    )


def validate_repository_url(
    repo_url: str,
    allowed_hosts: Optional[Iterable[str]] = None,
    allow_private: bool = False,
) -> str:
    """
    Validate a Git repository URL against scheme, syntax, host allowlist,
    and SSRF/private-network policies.
    """
    if not repo_url or not isinstance(repo_url, str):
        raise RepoValidationError("Repository URL is required.")

    cleaned = repo_url.strip()
    if not cleaned:
        raise RepoValidationError("Repository URL cannot be empty.")

    if cleaned.startswith("-") or any(ch in cleaned for ch in ("\r", "\n", "\x00")):
        raise RepoValidationError("Repository URL contains invalid characters.")

    parsed = urlparse(cleaned)
    scheme = (parsed.scheme or "").lower()

    if allow_private:
        if scheme not in {"https", "http"}:
            raise RepoValidationError("Only http:// and https:// repository URLs are supported.")
    else:
        if scheme != "https":
            raise RepoValidationError("Only public https:// repository URLs are supported.")

    if parsed.username or parsed.password:
        raise RepoValidationError("Repository URLs with embedded credentials are not allowed.")

    hostname = (parsed.hostname or "").lower().rstrip(".")
    if not hostname:
        raise RepoValidationError("Repository URL must include a valid hostname.")

    if parsed.port is not None and parsed.port not in {80, 443} and not allow_private:
        raise RepoValidationError("Non-standard ports are not allowed for repository URLs.")

    path_parts = [part for part in parsed.path.split("/") if part]
    if len(path_parts) < 2:
        raise RepoValidationError(
            "Repository URL must include both owner and repository name (e.g., https://github.com/owner/repo)."
        )
    if any(part in {".", ".."} for part in path_parts):
        raise RepoValidationError("Repository URL path cannot contain traversal segments.")

    if allowed_hosts:
        normalized_hosts = {h.lower().strip().rstrip(".") for h in allowed_hosts if h.strip()}
        if normalized_hosts and hostname not in normalized_hosts:
            allowed_display = ", ".join(sorted(normalized_hosts))
            raise RepoValidationError(
                f"Host '{hostname}' is not allowed. Supported hosts: {allowed_display}."
            )

    if not allow_private:
        # Reject direct IP literals that point to internal/private ranges
        try:
            literal_ip = ipaddress.ip_address(hostname)
            if _is_disallowed_ip(literal_ip):
                raise RepoValidationError("Private, loopback, or reserved IP addresses are not allowed.")
        except ValueError:
            pass

        # Resolve DNS and verify no address resolves into private/internal ranges
        try:
            addr_info = socket.getaddrinfo(hostname, parsed.port or 443, type=socket.SOCK_STREAM)
        except socket.gaierror as exc:
            raise RepoValidationError(f"Could not resolve repository host '{hostname}'.") from exc

        for entry in addr_info:
            ip_str = entry[4][0]
            try:
                ip_obj = ipaddress.ip_address(ip_str)
            except ValueError:
                continue
            if _is_disallowed_ip(ip_obj):
                raise RepoValidationError(
                    "Repository URL resolves to a disallowed private or internal IP address."
                )

    return cleaned.rstrip("/")


def sanitize_mermaid_label(text: str, max_len: int = 64) -> str:
    """
    Sanitize dynamic text before interpolating into Mermaid node/subgraph labels.
    Strips HTML tags, quotes, brackets, braces, directives, and newlines.
    """
    if text is None:
        return "unknown"
    cleaned = str(text)
    # Remove HTML tags and Mermaid directive markers
    cleaned = re.sub(r"<[^>]*>", "", cleaned)
    cleaned = cleaned.replace("%%", "")
    # Replace control chars and quotes/brackets that break Mermaid syntax
    cleaned = re.sub(r"[\r\n\t]+", " ", cleaned)
    cleaned = cleaned.replace('"', "'").replace("`", "'")
    cleaned = cleaned.replace("[", "(").replace("]", ")")
    cleaned = cleaned.replace("{", "(").replace("}", ")")
    cleaned = cleaned.replace("|", "/").replace(";", ",")
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if len(cleaned) > max_len:
        cleaned = cleaned[: max_len - 3].rstrip() + "..."
    return cleaned or "unknown"


def sanitize_mermaid_id(text: str) -> str:
    """Sanitize arbitrary text into a safe Mermaid node identifier."""
    sanitized = re.sub(r"[^a-zA-Z0-9_]", "_", str(text or ""))
    sanitized = re.sub(r"_+", "_", sanitized).strip("_")
    if not sanitized or not sanitized[0].isalpha():
        sanitized = f"n_{sanitized}" if sanitized else "n_unknown"
    return sanitized[:80]


def sanitize_error_message(exc: Exception, default: str = "An unexpected error occurred.") -> str:
    """Convert internal exceptions to safe, actionable user-facing messages."""
    if isinstance(exc, RepoValidationError):
        return str(exc)
    if isinstance(exc, RepoCloneTimeoutError):
        return "Repository clone timed out. Try a smaller repository or retry later."
    if isinstance(exc, RepoCloneError):
        return str(exc)

    msg = str(exc).lower()
    if "not found" in msg or "repository not found" in msg:
        return "Repository not found or is private. Please verify the public repository URL."
    if "timeout" in msg or "timed out" in msg:
        return "The operation timed out. Please try again with a smaller repository."
    if "rate limit" in msg or "quota" in msg:
        return "AI provider rate limit or quota exceeded."
    if "authentication" in msg or "api key" in msg or "unauthorized" in msg:
        return "AI provider authentication failed. Check backend API credentials."
    return default


def _handle_remove_readonly(func, path, exc_info=None):
    """Ensure read-only files (e.g. .git packfiles on Windows) can be deleted."""
    try:
        os.chmod(path, stat.S_IWRITE | stat.S_IREAD)
        func(path)
    except OSError:
        pass


def safe_rmtree(path: Optional[str | Path]) -> None:
    """Safely delete a temporary directory, including read-only Git files on Windows."""
    if not path:
        return
    target = Path(path)
    if not target.exists():
        return
    try:
        shutil.rmtree(target, onexc=_handle_remove_readonly)
    except TypeError:
        # Python < 3.12 compatibility (onexc was introduced in 3.12)
        shutil.rmtree(target, onerror=_handle_remove_readonly)
