import React, { useState } from "react";
import {
  ArrowRight,
  Clock,
  GitBranch,
  GitFork,
  FileBarChart2,
  Server,
  Layers,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  HealthResponse,
  NavRoute,
  StoredAnalysisRecord,
} from "@/types/archonix";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatRelativeTime, validateRepositoryUrl } from "@/lib/utils";

interface OverviewPageProps {
  health: HealthResponse | null;
  healthStatus: "checking" | "connected" | "disconnected";
  history: StoredAnalysisRecord[];
  onQuickStart: (url: string) => void;
  onNavigate: (route: NavRoute) => void;
  onOpenRecord: (record: StoredAnalysisRecord) => void;
  onClearHistory: () => void;
}

export function OverviewPage({
  health,
  healthStatus,
  history,
  onQuickStart,
  onNavigate,
  onOpenRecord,
  onClearHistory,
}: OverviewPageProps) {
  const [quickUrl, setQuickUrl] = useState("");
  const [quickError, setQuickError] = useState<string | null>(null);

  const handleQuickLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateRepositoryUrl(quickUrl);
    if (err) {
      setQuickError(err);
      return;
    }
    setQuickError(null);
    onQuickStart(quickUrl.trim());
  };

  return (
    <div className="space-y-6">
      {/* Hero Workspace Launch */}
      <section className="rounded-lg border border-border bg-surface p-6 lg:p-8 shadow-panel">
        <div className="max-w-2xl space-y-3">
          <Badge variant="default">Understand · Visualize · Architect</Badge>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Map any codebase into live architecture diagrams and structured insights.
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Point Archonix at a public HTTPS Git repository to perform shallow cloning,
            AST and regex dependency extraction, multi-folder classification, and real-time
            streamed analysis.
          </p>
        </div>

        <form onSubmit={handleQuickLaunch} className="mt-6 max-w-2xl space-y-2" noValidate>
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <GitBranch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="url"
                value={quickUrl}
                onChange={(e) => {
                  setQuickUrl(e.target.value);
                  if (quickError) setQuickError(null);
                }}
                placeholder="https://github.com/owner/repository"
                className="h-10 pl-9 font-mono text-[13px]"
                aria-label="Repository URL"
              />
            </div>
            <Button type="submit" size="lg" className="shrink-0">
              Configure &amp; Analyze
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
          {quickError && (
            <p className="text-xs text-destructive" role="alert">
              {quickError}
            </p>
          )}
        </form>
      </section>

      {/* Real Environment Status Cards */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                Backend API
              </CardTitle>
              <Server className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <span
                className={
                  healthStatus === "connected"
                    ? "h-2 w-2 rounded-full bg-success"
                    : healthStatus === "checking"
                    ? "h-2 w-2 rounded-full bg-warning animate-pulse"
                    : "h-2 w-2 rounded-full bg-destructive"
                }
              />
              <span className="text-sm font-semibold text-foreground">
                {healthStatus === "connected"
                  ? "Connected"
                  : healthStatus === "checking"
                  ? "Checking..."
                  : "Offline"}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {health?.version
                ? `Archonix API v${health.version}${health.git_available === false ? " · Git CLI missing" : " · Git ready"}`
                : "Configure API endpoint in Settings if running remotely."}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                AI Analysis Mode
              </CardTitle>
              {health?.ai_configured ? (
                <Sparkles className="h-4 w-4 text-success" />
              ) : (
                <Layers className="h-4 w-4 text-warning" />
              )}
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-sm font-semibold text-foreground">
              {healthStatus !== "connected"
                ? "Unavailable"
                : health?.ai_configured
                ? health.ai_provider === "azure_openai"
                  ? "Azure OpenAI"
                  : "OpenAI"
                : "Structural Fallback"}
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {health?.ai_configured
                ? "Backend reports an active LLM provider configuration."
                : "No LLM key reported by backend; static analysis & structural diagrams remain available."}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                Local Browser History
              </CardTitle>
              <Clock className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-sm font-semibold text-foreground">
              {history.length} saved {history.length === 1 ? "run" : "runs"}
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              Stored in this browser&apos;s <code className="font-mono text-[11px]">localStorage</code> only (backend is stateless).
            </p>
          </CardContent>
        </Card>
      </section>

      {/* Recent Local History */}
      <section className="rounded-lg border border-border bg-surface shadow-panel overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              Recent Local Analyses
            </h3>
            <p className="text-xs text-muted-foreground">
              Client-side history stored locally in your browser — not persisted on the backend.
            </p>
          </div>
          {history.length > 0 && (
            <Button variant="ghost" size="sm" onClick={onClearHistory}>
              <Trash2 className="h-3.5 w-3.5" />
              Clear history
            </Button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface-elevated text-muted-foreground">
              <GitFork className="h-4 w-4" />
            </div>
            <h4 className="mt-3 text-sm font-semibold text-foreground">
              No analyses yet
            </h4>
            <p className="mt-1 max-w-sm text-xs text-muted-foreground">
              Run your first repository analysis to inspect its dependency graph, workflow diagram,
              overview, and recommendations.
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-4"
              onClick={() => onNavigate("analyze")}
            >
              Open Analysis Workspace
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {history.map((record) => (
              <div
                key={record.id}
                className="flex flex-col gap-3 px-5 py-3.5 transition-colors hover:bg-surface-elevated/50 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-mono text-xs font-medium text-foreground">
                      {record.repository_name}
                    </span>
                    <Badge variant="secondary">{record.analysis_type}</Badge>
                    <Badge
                      variant={
                        record.ai_mode === "ai"
                          ? "success"
                          : record.ai_mode === "partial"
                          ? "warning"
                          : "secondary"
                      }
                    >
                      {record.ai_mode === "ai"
                        ? "AI"
                        : record.ai_mode === "partial"
                        ? "Partial fallback"
                        : "Fallback"}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                    <span>{formatRelativeTime(record.analyzed_at)}</span>
                    <span>
                      {record.result.analysis_summary?.total_files ?? 0} files
                    </span>
                    <span>
                      {record.result.analysis_summary?.relationships ?? 0} relationships
                    </span>
                    <span>depth {record.max_depth}</span>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onOpenRecord(record)}
                  className="shrink-0"
                >
                  <FileBarChart2 className="h-3.5 w-3.5" />
                  Open Results
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Capabilities Guidance */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>What Archonix Extracts</CardTitle>
            <CardDescription>
              Real static parsing across multi-folder repositories before any LLM call runs.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-muted-foreground">
            <p>
              • <strong className="text-foreground">Source imports:</strong> Python AST &amp; relative imports,
              JS/TS/React ESM/CJS, Go, Java, C/C++, C#, Rust, PHP, and Ruby.
            </p>
            <p>
              • <strong className="text-foreground">Manifest files:</strong>{" "}
              <code className="font-mono text-[11px]">package.json</code>,{" "}
              <code className="font-mono text-[11px]">requirements.txt</code>,{" "}
              <code className="font-mono text-[11px]">pyproject.toml</code>,{" "}
              <code className="font-mono text-[11px]">go.mod</code>,{" "}
              <code className="font-mono text-[11px]">Cargo.toml</code>,{" "}
              <code className="font-mono text-[11px]">pom.xml</code>.
            </p>
            <p>
              • <strong className="text-foreground">Folder topology:</strong> Tokenized role classification
              and cross-folder dependency matrices.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Security &amp; Runtime Guardrails</CardTitle>
            <CardDescription>
              Enforced server-side on every repository request.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-muted-foreground">
            <p>
              • <strong className="text-foreground">Public HTTPS allowlist:</strong> Blocks private/loopback
              IPs, metadata endpoints, embedded credentials, and non-Git protocols.
            </p>
            <p>
              • <strong className="text-foreground">Bounded shallow clones:</strong> Uses{" "}
              <code className="font-mono text-[11px]">--depth 1</code>, timeouts, size/file caps, and automatic temp cleanup.
            </p>
            <p>
              • <strong className="text-foreground">Safe rendering:</strong> Mermaid runs locally in strict mode
              with HTML sanitization and no external CDN scripts.
            </p>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
