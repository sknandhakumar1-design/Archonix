import { useState } from "react";
import { CheckCircle2, XCircle, RefreshCw, Trash2, RotateCcw } from "lucide-react";
import type {
  AnalysisType,
  HealthResponse,
  UserPreferences,
} from "@/types/archonix";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { fetchHealth, fetchSupportedLanguages } from "@/lib/api";
import { getDefaultPreferences } from "@/lib/storage";
import { normalizeApiBaseUrl } from "@/lib/utils";

interface SettingsPageProps {
  preferences: UserPreferences;
  health: HealthResponse | null;
  healthStatus: "checking" | "connected" | "disconnected";
  historyCount: number;
  onUpdatePreferences: (next: UserPreferences) => void;
  onClearHistory: () => void;
  onRecheckHealth: () => void;
}

export function SettingsPage({
  preferences,
  health,
  healthStatus,
  historyCount,
  onUpdatePreferences,
  onClearHistory,
  onRecheckHealth,
}: SettingsPageProps) {
  const [apiInput, setApiInput] = useState(preferences.apiBaseUrl);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    languages?: string[];
  } | null>(null);

  const handleSaveUrl = () => {
    const cleaned = normalizeApiBaseUrl(apiInput);
    setApiInput(cleaned);
    onUpdatePreferences({ ...preferences, apiBaseUrl: cleaned });
    setTestResult(null);
    window.setTimeout(onRecheckHealth, 50);
  };

  const handleTestConnection = async () => {
    const cleaned = normalizeApiBaseUrl(apiInput);
    setTesting(true);
    setTestResult(null);
    try {
      const h = await fetchHealth(cleaned);
      let langs: string[] = [];
      try {
        langs = await fetchSupportedLanguages(cleaned);
      } catch {
        // Optional secondary probe
      }
      setTestResult({
        ok: true,
        message: `Connected to ${h.service} v${h.version || "?"} (${
          h.ai_configured ? `AI: ${h.ai_provider}` : "Fallback mode"
        }).`,
        languages: langs,
      });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : "Connection failed.",
      });
    } finally {
      setTesting(false);
    }
  };

  const handleResetDefaults = () => {
    const defaults = getDefaultPreferences();
    setApiInput(defaults.apiBaseUrl);
    onUpdatePreferences(defaults);
    setTestResult(null);
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-foreground">
          Settings
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Preferences are persisted locally in your browser. Secret LLM API keys remain strictly on the backend server.
        </p>
      </div>

      {/* Backend Connection */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle>Backend API Connection</CardTitle>
              <CardDescription>
                Defaults to <code className="font-mono text-[11px]">VITE_API_BASE_URL</code> or the current host on port 8000.
              </CardDescription>
            </div>
            <Badge
              variant={
                healthStatus === "connected"
                  ? "success"
                  : healthStatus === "checking"
                  ? "warning"
                  : "destructive"
              }
            >
              {healthStatus === "connected"
                ? `Connected${health?.version ? ` v${health.version}` : ""}`
                : healthStatus === "checking"
                ? "Checking"
                : "Offline"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="settings-api-url">Backend Base URL</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="settings-api-url"
                value={apiInput}
                onChange={(e) => setApiInput(e.target.value)}
                placeholder="https://api.example.com"
                className="font-mono text-[13px]"
              />
              <Button variant="secondary" onClick={handleSaveUrl}>
                Save URL
              </Button>
              <Button
                variant="outline"
                onClick={handleTestConnection}
                disabled={testing}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${testing ? "animate-spin" : ""}`} />
                Test
              </Button>
            </div>
          </div>

          {testResult && (
            <div
              className={`rounded-md border px-3.5 py-2.5 text-xs space-y-2 ${
                testResult.ok
                  ? "border-success/30 bg-success/10 text-success"
                  : "border-destructive/30 bg-destructive/10 text-destructive"
              }`}
            >
              <div className="flex items-center gap-2 font-medium">
                {testResult.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0" />
                )}
                <span>{testResult.message}</span>
              </div>
              {testResult.languages && testResult.languages.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {testResult.languages.map((lang) => (
                    <Badge key={lang} variant="outline" className="bg-background/60">
                      {lang}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Appearance & Defaults */}
      <Card>
        <CardHeader>
          <CardTitle>Appearance &amp; Workspace Defaults</CardTitle>
          <CardDescription>
            Customize theme polarity and default repository scan options.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <Label>Theme</Label>
              <p className="text-xs text-muted-foreground">
                Synchronized across cards, navigation, and Mermaid diagrams.
              </p>
            </div>
            <div className="inline-flex rounded-md border border-border bg-surface-elevated p-0.5">
              {(["dark", "light"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdatePreferences({ ...preferences, theme: mode })}
                  className={`rounded px-3 py-1 text-xs font-medium capitalize transition-colors ${
                    preferences.theme === mode
                      ? "bg-surface text-foreground shadow-panel"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-border/60 pt-4">
            <div className="space-y-0.5">
              <Label htmlFor="default-analysis-type">Default Analysis Mode</Label>
              <p className="text-xs text-muted-foreground">
                Pre-selected mode when opening New Analysis.
              </p>
            </div>
            <select
              id="default-analysis-type"
              value={preferences.defaultAnalysisType}
              onChange={(e) =>
                onUpdatePreferences({
                  ...preferences,
                  defaultAnalysisType: e.target.value as AnalysisType,
                })
              }
              className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="dependencies">Dependencies</option>
              <option value="structure">Structure</option>
              <option value="full">Full Analysis</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-border/60 pt-4">
            <div className="space-y-0.5">
              <Label htmlFor="default-depth-input">Default Max Depth</Label>
              <p className="text-xs text-muted-foreground">
                Range 1 to 10 directory levels.
              </p>
            </div>
            <Input
              id="default-depth-input"
              type="number"
              min={1}
              max={10}
              value={preferences.defaultMaxDepth}
              onChange={(e) =>
                onUpdatePreferences({
                  ...preferences,
                  defaultMaxDepth: Math.min(10, Math.max(1, Number(e.target.value) || 3)),
                })
              }
              className="w-20 font-mono text-center"
            />
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-border/60 pt-4">
            <div className="space-y-0.5">
              <Label htmlFor="pref-include-tests">Include Tests by Default</Label>
              <p className="text-xs text-muted-foreground">
                Include test modules in dependency extraction by default.
              </p>
            </div>
            <Switch
              id="pref-include-tests"
              checked={preferences.defaultIncludeTests}
              onCheckedChange={(checked) =>
                onUpdatePreferences({ ...preferences, defaultIncludeTests: checked })
              }
            />
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-border/60 pt-4">
            <div className="space-y-0.5">
              <Label htmlFor="pref-raw-tab">Show Raw JSON Tab</Label>
              <p className="text-xs text-muted-foreground">
                Expose raw API response inspection inside Analysis Results.
              </p>
            </div>
            <Switch
              id="pref-raw-tab"
              checked={preferences.showRawDataTab}
              onCheckedChange={(checked) =>
                onUpdatePreferences({ ...preferences, showRawDataTab: checked })
              }
            />
          </div>
        </CardContent>
      </Card>

      {/* Local Data Management */}
      <Card>
        <CardHeader>
          <CardTitle>Local Storage &amp; History</CardTitle>
          <CardDescription>
            Clear locally cached analyses or restore default frontend preferences.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-muted-foreground">
            {historyCount} analysis {historyCount === 1 ? "record" : "records"} stored in browser{" "}
            <code className="font-mono text-[11px]">localStorage</code>.
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleResetDefaults}>
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Preferences
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={historyCount === 0}
              onClick={onClearHistory}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear History
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
