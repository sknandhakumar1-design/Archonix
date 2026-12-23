import type {
  AnalysisResult,
  StoredAnalysisRecord,
  UserPreferences,
} from "@/types/archonix";
import { normalizeApiBaseUrl } from "@/lib/utils";

const PREFS_KEY = "archonix.preferences.v1";
const HISTORY_KEY = "archonix.history.v1";
const MAX_HISTORY_ITEMS = 12;

export function getDefaultPreferences(): UserPreferences {
  return {
    theme: "dark",
    apiBaseUrl: normalizeApiBaseUrl(""),
    defaultAnalysisType: "full",
    defaultMaxDepth: 3,
    defaultIncludeTests: false,
    showRawDataTab: true,
  };
}

export function loadPreferences(): UserPreferences {
  const defaults = getDefaultPreferences();
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      ...defaults,
      ...parsed,
      apiBaseUrl: parsed.apiBaseUrl
        ? normalizeApiBaseUrl(parsed.apiBaseUrl)
        : defaults.apiBaseUrl,
    };
  } catch {
    return defaults;
  }
}

export function savePreferences(prefs: UserPreferences): void {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadHistory(): StoredAnalysisRecord[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredAnalysisRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveHistory(records: StoredAnalysisRecord[]): void {
  try {
    const trimmed = records.slice(0, MAX_HISTORY_ITEMS);
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    // If quota exceeded, keep only the newest 3 records
    try {
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(records.slice(0, 3)));
    } catch {
      // Ignore if still full
    }
  }
}

export function clearHistoryStorage(): void {
  try {
    window.localStorage.removeItem(HISTORY_KEY);
  } catch {
    // Ignore
  }
}

export function detectAiMode(result: AnalysisResult): "ai" | "partial" | "fallback" {
  const flags = [
    result.repository_overview?.metadata?.is_fallback,
    result.ai_analysis_insight?.metadata?.is_fallback,
    result.ai_recommendations?.metadata?.is_fallback,
  ].filter((v): v is boolean => typeof v === "boolean");

  if (flags.length === 0) return "fallback";
  const fallbackCount = flags.filter(Boolean).length;
  if (fallbackCount === flags.length) return "fallback";
  if (fallbackCount > 0) return "partial";
  return "ai";
}
