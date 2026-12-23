import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AnalysisResult,
  AnalyzeRequest,
  HealthResponse,
  NavRoute,
  ProgressStep,
  SSEEventPayload,
  StoredAnalysisRecord,
  UserPreferences,
} from "@/types/archonix";
import { SSE_STEP_DEFINITIONS } from "@/types/archonix";
import { fetchHealth, streamAnalysis } from "@/lib/api";
import {
  clearHistoryStorage,
  detectAiMode,
  loadHistory,
  loadPreferences,
  saveHistory,
  savePreferences,
} from "@/lib/storage";
import { extractRepoDisplayName } from "@/lib/utils";
import { AppShell } from "@/components/layout/AppShell";
import { OverviewPage } from "@/pages/OverviewPage";
import { NewAnalysisPage } from "@/pages/NewAnalysisPage";
import { ArchitecturePage } from "@/pages/ArchitecturePage";
import { ResultsPage } from "@/pages/ResultsPage";
import { SettingsPage } from "@/pages/SettingsPage";

function buildInitialSteps(): ProgressStep[] {
  return SSE_STEP_DEFINITIONS.map((def) => ({
    ...def,
    state: "pending",
  }));
}

export function App() {
  const [preferences, setPreferences] = useState<UserPreferences>(() =>
    loadPreferences()
  );
  const [activeRoute, setActiveRoute] = useState<NavRoute>("overview");
  const [draftRepoUrl, setDraftRepoUrl] = useState("");
  const [history, setHistory] = useState<StoredAnalysisRecord[]>(() =>
    loadHistory()
  );

  // Active analysis result
  const [activeResult, setActiveResult] = useState<AnalysisResult | null>(null);
  const [activeRepoName, setActiveRepoName] = useState<string | null>(null);

  // Backend health state
  const [healthStatus, setHealthStatus] = useState<
    "checking" | "connected" | "disconnected"
  >("checking");
  const [health, setHealth] = useState<HealthResponse | null>(null);

  // Live SSE stream state
  const [isRunning, setIsRunning] = useState(false);
  const [steps, setSteps] = useState<ProgressStep[]>(() => buildInitialSteps());
  const [streamError, setStreamError] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const startTimeRef = useRef<number | null>(null);

  // Sync theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (preferences.theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    savePreferences(preferences);
  }, [preferences]);

  // Check backend health when API URL changes
  const checkBackendHealth = useCallback(async () => {
    setHealthStatus("checking");
    try {
      const data = await fetchHealth(preferences.apiBaseUrl);
      setHealth(data);
      setHealthStatus("connected");
    } catch {
      setHealth(null);
      setHealthStatus("disconnected");
    }
  }, [preferences.apiBaseUrl]);

  useEffect(() => {
    void checkBackendHealth();
  }, [checkBackendHealth]);

  // Elapsed timer while streaming
  useEffect(() => {
    if (!isRunning) return;
    startTimeRef.current = Date.now();
    const timer = window.setInterval(() => {
      if (startTimeRef.current !== null) {
        setElapsedMs(Date.now() - startTimeRef.current);
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [isRunning]);

  // Cleanup active SSE stream on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const applySseEvent = useCallback((event: SSEEventPayload) => {
    const now = Date.now();
    if (event.status === "complete") {
      setSteps((prev) =>
        prev.map((step) => ({
          ...step,
          state: "completed",
          timestamp: step.timestamp ?? now,
        }))
      );
      return;
    }

    if (event.status === "error") {
      setSteps((prev) =>
        prev.map((step) =>
          step.state === "active"
            ? { ...step, state: "error", message: event.error || "Step failed" }
            : step
        )
      );
      return;
    }

    const activeIdx = SSE_STEP_DEFINITIONS.findIndex(
      (s) => s.status === event.status
    );
    if (activeIdx === -1) return;

    setSteps((prev) =>
      prev.map((step, idx) => {
        if (idx < activeIdx) {
          return {
            ...step,
            state: "completed",
            timestamp: step.timestamp ?? now,
          };
        }
        if (idx === activeIdx) {
          return {
            ...step,
            state: "active",
            message: event.message || step.detail,
            timestamp: now,
          };
        }
        return { ...step, state: "pending" };
      })
    );
  }, []);

  const handleStartAnalysis = useCallback(
    async (request: AnalyzeRequest) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsRunning(true);
      setStreamError(null);
      setElapsedMs(0);
      setSteps(buildInitialSteps());

      try {
        const result = await streamAnalysis(preferences.apiBaseUrl, request, {
          onEvent: applySseEvent,
          signal: controller.signal,
        });

        const repoName =
          result.analysis_summary?.repository_info?.owner &&
          result.analysis_summary?.repository_info?.name &&
          result.analysis_summary.repository_info.owner !== "unknown"
            ? `${result.analysis_summary.repository_info.owner}/${result.analysis_summary.repository_info.name}`
            : extractRepoDisplayName(request.repository_url);

        setActiveResult(result);
        setActiveRepoName(repoName);

        const record: StoredAnalysisRecord = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          repository_url: request.repository_url,
          repository_name: repoName,
          analysis_type: request.analysis_type,
          include_tests: request.include_tests,
          max_depth: request.max_depth,
          analyzed_at: new Date().toISOString(),
          ai_mode: detectAiMode(result),
          result,
        };
        setHistory((prev) => {
          const next = [record, ...prev.filter((r) => r.repository_url !== request.repository_url)];
          saveHistory(next);
          return next;
        });

        setActiveRoute("results");
      } catch (err) {
        if (controller.signal.aborted) {
          setStreamError("Analysis cancelled by user.");
        } else {
          setStreamError(
            err instanceof Error ? err.message : "Failed to complete analysis."
          );
        }
      } finally {
        setIsRunning(false);
        abortRef.current = null;
      }
    },
    [applySseEvent, preferences.apiBaseUrl]
  );

  const handleCancelAnalysis = () => {
    abortRef.current?.abort();
  };

  const handleResetTimeline = () => {
    setSteps(buildInitialSteps());
    setStreamError(null);
    setElapsedMs(0);
  };

  const handleQuickStart = (url: string) => {
    setDraftRepoUrl(url);
    setActiveRoute("analyze");
  };

  const handleOpenRecord = (record: StoredAnalysisRecord) => {
    setActiveResult(record.result);
    setActiveRepoName(record.repository_name);
    setActiveRoute("results");
  };

  const handleClearHistory = () => {
    clearHistoryStorage();
    setHistory([]);
  };

  const handleToggleTheme = () => {
    setPreferences((prev) => ({
      ...prev,
      theme: prev.theme === "dark" ? "light" : "dark",
    }));
  };

  return (
    <AppShell
      activeRoute={activeRoute}
      onNavigate={setActiveRoute}
      activeRepoName={activeRepoName}
      theme={preferences.theme}
      onToggleTheme={handleToggleTheme}
      healthStatus={healthStatus}
      health={health}
      onRecheckHealth={() => void checkBackendHealth()}
      hasResults={Boolean(activeResult)}
    >
      {activeRoute === "overview" && (
        <OverviewPage
          health={health}
          healthStatus={healthStatus}
          history={history}
          onQuickStart={handleQuickStart}
          onNavigate={setActiveRoute}
          onOpenRecord={handleOpenRecord}
          onClearHistory={handleClearHistory}
        />
      )}

      {activeRoute === "analyze" && (
        <NewAnalysisPage
          initialUrl={draftRepoUrl}
          preferences={preferences}
          isRunning={isRunning}
          backendOnline={healthStatus === "connected"}
          steps={steps}
          elapsedMs={elapsedMs}
          error={streamError}
          onStart={(req) => void handleStartAnalysis(req)}
          onCancel={handleCancelAnalysis}
          onResetTimeline={handleResetTimeline}
        />
      )}

      {activeRoute === "architecture" && (
        <ArchitecturePage
          result={activeResult}
          repositoryName={activeRepoName}
          theme={preferences.theme}
          onNavigate={setActiveRoute}
        />
      )}

      {activeRoute === "results" && (
        <ResultsPage
          result={activeResult}
          repositoryName={activeRepoName}
          theme={preferences.theme}
          showRawDataTab={preferences.showRawDataTab}
          onNavigate={setActiveRoute}
        />
      )}

      {activeRoute === "settings" && (
        <SettingsPage
          preferences={preferences}
          health={health}
          healthStatus={healthStatus}
          historyCount={history.length}
          onUpdatePreferences={setPreferences}
          onClearHistory={handleClearHistory}
          onRecheckHealth={() => void checkBackendHealth()}
        />
      )}
    </AppShell>
  );
}

export default App;
