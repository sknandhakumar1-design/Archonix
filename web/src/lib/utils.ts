import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value.toFixed(value >= 10 || idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function formatRelativeTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const sec = Math.floor(diffMs / 1000);
  if (sec < 60) return "just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(isoDate).toLocaleDateString();
}

export function formatDuration(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

export function extractRepoDisplayName(url: string): string {
  try {
    const parsed = new URL(url.trim());
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[parts.length - 2]}/${parts[parts.length - 1].replace(/\.git$/i, "")}`;
    }
    return parts[0] || parsed.hostname;
  } catch {
    return url;
  }
}

export function normalizeLanguages(
  languages?: Record<string, number> | string[]
): Array<{ name: string; count: number | null }> {
  if (!languages) return [];
  if (Array.isArray(languages)) {
    return languages.map((name) => ({ name, count: null }));
  }
  return Object.entries(languages)
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, count }));
}

export function validateRepositoryUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return "Enter a public Git repository URL.";
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return "Enter a valid URL starting with https:// (e.g. https://github.com/owner/repo).";
  }
  if (parsed.protocol !== "https:") {
    return "Only public https:// repository URLs are accepted.";
  }
  if (parsed.username || parsed.password) {
    return "Repository URLs with embedded credentials are not allowed.";
  }
  const parts = parsed.pathname.split("/").filter(Boolean);
  if (parts.length < 2) {
    return "Include both owner and repository name (e.g. https://github.com/owner/repo).";
  }
  return null;
}

export function normalizeApiBaseUrl(raw: string): string {
  const envDefault =
    (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ||
    `${window.location.protocol}//${window.location.hostname}:8000`;
  const trimmed = raw.trim().replace(/\/+$/, "");
  return trimmed || envDefault.replace(/\/+$/, "");
}
