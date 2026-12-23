import {
  FileBarChart2,
  Files,
  Boxes,
  Share2,
  Code2,
  FolderTree,
  Package,
  ScanSearch,
  GitFork,
  Workflow,
  BookOpen,
  Lightbulb,
  Sparkles,
  Braces,
} from "lucide-react";
import type { AnalysisResult, NavRoute, ThemeMode } from "@/types/archonix";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DiagramViewer } from "@/components/diagrams/DiagramViewer";
import { MarkdownPanel } from "@/components/markdown/MarkdownPanel";
import { ProviderBadge } from "@/components/analysis/ProviderBadge";
import { formatBytes, normalizeLanguages } from "@/lib/utils";

interface ResultsPageProps {
  result: AnalysisResult | null;
  repositoryName: string | null;
  theme: ThemeMode;
  showRawDataTab: boolean;
  onNavigate: (route: NavRoute) => void;
}

export function ResultsPage({
  result,
  repositoryName,
  theme,
  showRawDataTab,
  onNavigate,
}: ResultsPageProps) {
  if (!result) {
    return (
      <div className="flex flex-col items-center justify-center rounded-lg border border-border bg-surface px-6 py-20 text-center shadow-panel">
        <div className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-surface-elevated text-muted-foreground">
          <FileBarChart2 className="h-5 w-5" />
        </div>
        <h2 className="mt-4 text-base font-semibold text-foreground">
          No analysis results yet
        </h2>
        <p className="mt-1.5 max-w-md text-xs text-muted-foreground">
          Submit a public repository URL to populate architecture diagrams, overview,
          dependency metrics, insights, and recommendations.
        </p>
        <Button className="mt-5" onClick={() => onNavigate("analyze")}>
          <ScanSearch className="h-4 w-4" />
          New Analysis
        </Button>
      </div>
    );
  }

  const summary = result.analysis_summary;
  const languages = normalizeLanguages(summary?.languages);
  const folders = summary?.main_folders || [];
  const topExternal = summary?.top_external_packages || [];
  const manifestDeps = summary?.manifest_dependencies || {};
  const repoInfo = summary?.repository_info;
  const safePrefix = (repositoryName || "archonix").replace(/[^a-zA-Z0-9_-]/g, "_");
  const maxLangCount = Math.max(...languages.map((l) => l.count || 0), 1);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5 shadow-panel sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate font-mono text-base font-semibold text-foreground">
              {repositoryName || repoInfo?.name || "Repository Analysis"}
            </h2>
            {repoInfo?.branch && <Badge variant="secondary">{repoInfo.branch}</Badge>}
            {repoInfo?.last_commit && (
              <Badge variant="outline" className="font-mono">
                {repoInfo.last_commit.slice(0, 8)}
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">{result.message}</p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <ProviderBadge metadata={result.repository_overview?.metadata} />
          <Button variant="outline" size="sm" onClick={() => onNavigate("analyze")}>
            Re-run
          </Button>
        </div>
      </div>

      {/* Measured Summary KPIs */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <MetricCard
          label="Files Analyzed"
          value={summary?.total_files ?? 0}
          icon={Files}
          hint={folders.length > 0 ? `${folders.length} main folders` : "Root layout"}
        />
        <MetricCard
          label="Components / Nodes"
          value={summary?.dependencies_found ?? 0}
          icon={Boxes}
          hint={
            summary?.external_packages !== undefined
              ? `${summary.external_packages} external packages`
              : "Folders, files & deps"
          }
        />
        <MetricCard
          label="Relationships"
          value={summary?.relationships ?? 0}
          icon={Share2}
          hint={
            summary?.internal_edges !== undefined
              ? `${summary.internal_edges} internal imports`
              : "Graph edges"
          }
        />
        <MetricCard
          label="Languages"
          value={languages.length}
          icon={Code2}
          hint={languages[0]?.name ? `Primary: ${languages[0].name}` : "None detected"}
        />
      </div>

      {/* Tabbed Analysis Workspace */}
      <Tabs defaultValue="summary">
        <TabsList>
          <TabsTrigger value="summary">
            <BookOpen className="h-3.5 w-3.5" />
            Overview
          </TabsTrigger>
          <TabsTrigger value="dependency">
            <GitFork className="h-3.5 w-3.5" />
            Dependency Diagram
          </TabsTrigger>
          <TabsTrigger value="workflow">
            <Workflow className="h-3.5 w-3.5" />
            Business Flow
          </TabsTrigger>
          <TabsTrigger value="insights">
            <Sparkles className="h-3.5 w-3.5" />
            Insights
          </TabsTrigger>
          <TabsTrigger value="recommendations">
            <Lightbulb className="h-3.5 w-3.5" />
            Recommendations
          </TabsTrigger>
          {showRawDataTab && (
            <TabsTrigger value="raw">
              <Braces className="h-3.5 w-3.5" />
              Raw JSON
            </TabsTrigger>
          )}
        </TabsList>

        {/* Overview Tab */}
        <TabsContent value="summary" className="space-y-5">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <Card className="lg:col-span-8">
              <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
                <div>
                  <CardTitle>Repository Overview</CardTitle>
                  <CardDescription>
                    Technology stack, major modules, and architectural summary.
                  </CardDescription>
                </div>
                <ProviderBadge metadata={result.repository_overview?.metadata} />
              </CardHeader>
              <CardContent>
                {result.repository_overview?.overview_content ? (
                  <MarkdownPanel content={result.repository_overview.overview_content} />
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Repository overview is not available for this run.
                  </p>
                )}
                {result.repository_overview?.error && (
                  <div className="mt-4 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
                    {result.repository_overview.error}
                  </div>
                )}
              </CardContent>
            </Card>

            <div className="space-y-5 lg:col-span-4">
              {/* Language Breakdown */}
              <Card>
                <CardHeader>
                  <CardTitle>Language Breakdown</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {languages.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No languages detected.</p>
                  ) : (
                    languages.slice(0, 8).map((lang) => (
                      <div key={lang.name} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-foreground">{lang.name}</span>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {lang.count !== null ? `${lang.count} files` : ""}
                          </span>
                        </div>
                        {lang.count !== null && (
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
                            <div
                              className="h-full rounded-full bg-primary/80"
                              style={{
                                width: `${Math.max(4, (lang.count / maxLangCount) * 100)}%`,
                              }}
                            />
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              {/* External Packages */}
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle>Top External Packages</CardTitle>
                    <Package className="h-4 w-4 text-muted-foreground" />
                  </div>
                </CardHeader>
                <CardContent>
                  {topExternal.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {topExternal.slice(0, 18).map((pkg) => (
                        <Badge key={pkg.name} variant="secondary" className="font-mono">
                          {pkg.name}
                          <span className="text-muted-foreground/70">·{pkg.count}</span>
                        </Badge>
                      ))}
                    </div>
                  ) : Object.keys(manifestDeps).length > 0 ? (
                    <div className="space-y-2.5">
                      {Object.entries(manifestDeps).map(([eco, pkgs]) => (
                        <div key={eco} className="space-y-1">
                          <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                            {eco}
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {pkgs.slice(0, 12).map((p) => (
                              <Badge key={p} variant="secondary" className="font-mono">
                                {p}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      No external dependencies detected.
                    </p>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Main Folders Table */}
          {folders.length > 0 && (
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Main Folders</CardTitle>
                    <CardDescription>
                      Top-level directories classified by tokenized name and file contents.
                    </CardDescription>
                  </div>
                  <FolderTree className="h-4 w-4 text-muted-foreground" />
                </div>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr>
                      <th className="border-b border-border px-3 py-2 text-left font-medium text-muted-foreground">Folder</th>
                      <th className="border-b border-border px-3 py-2 text-left font-medium text-muted-foreground">Role</th>
                      <th className="border-b border-border px-3 py-2 text-right font-medium text-muted-foreground">Files</th>
                      <th className="border-b border-border px-3 py-2 text-right font-medium text-muted-foreground">Size</th>
                      <th className="border-b border-border px-3 py-2 text-left font-medium text-muted-foreground">Languages</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {folders.map((folder) => (
                      <tr key={folder.path} className="hover:bg-surface-elevated/40">
                        <td className="px-3 py-2.5 font-mono text-foreground">{folder.name}</td>
                        <td className="px-3 py-2.5">
                          <Badge variant="secondary">{folder.type}</Badge>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-muted-foreground">
                          {folder.file_count}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-muted-foreground">
                          {formatBytes(folder.total_size)}
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground">
                          {Object.keys(folder.languages || {}).slice(0, 3).join(", ") || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Dependency Diagram Tab */}
        <TabsContent value="dependency">
          {result.mermaid_diagram ? (
            <DiagramViewer
              title="Dependency Architecture Diagram"
              code={result.mermaid_diagram}
              theme={theme}
              filenamePrefix={`${safePrefix}-dependencies`}
              heightClassName="h-[580px]"
            />
          ) : (
            <EmptySection message="No dependency diagram was returned by the backend." />
          )}
        </TabsContent>

        {/* Business Flow Tab */}
        <TabsContent value="workflow">
          {result.business_flow_diagram ? (
            <DiagramViewer
              title="Business Flow & Component Workflow"
              code={result.business_flow_diagram}
              theme={theme}
              filenamePrefix={`${safePrefix}-workflow`}
              heightClassName="h-[580px]"
            />
          ) : (
            <EmptySection message="No business flow diagram was returned by the backend." />
          )}
        </TabsContent>

        {/* Insights Tab */}
        <TabsContent value="insights">
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
              <div>
                <CardTitle>Analysis Insights</CardTitle>
                <CardDescription>
                  Architectural evaluation grounded in extracted repository metrics.
                </CardDescription>
              </div>
              <ProviderBadge metadata={result.ai_analysis_insight?.metadata} />
            </CardHeader>
            <CardContent>
              {result.ai_analysis_insight?.analysis_content ? (
                <MarkdownPanel content={result.ai_analysis_insight.analysis_content} />
              ) : (
                <p className="text-xs text-muted-foreground">
                  No analysis insights available.
                </p>
              )}
              {result.ai_analysis_insight?.error && (
                <div className="mt-4 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
                  {result.ai_analysis_insight.error}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Recommendations Tab */}
        <TabsContent value="recommendations">
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
              <div>
                <CardTitle>Recommendations</CardTitle>
                <CardDescription>
                  Prioritized improvement suggestions based on the analyzed repository.
                </CardDescription>
              </div>
              <ProviderBadge metadata={result.ai_recommendations?.metadata} />
            </CardHeader>
            <CardContent>
              {result.ai_recommendations?.recommendations_content ? (
                <MarkdownPanel content={result.ai_recommendations.recommendations_content} />
              ) : (
                <p className="text-xs text-muted-foreground">
                  No recommendations available.
                </p>
              )}
              {result.ai_recommendations?.error && (
                <div className="mt-4 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
                  {result.ai_recommendations.error}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Raw JSON Tab */}
        {showRawDataTab && (
          <TabsContent value="raw">
            <Card>
              <CardHeader>
                <CardTitle>Raw API Response Payload</CardTitle>
                <CardDescription>
                  Unmodified response JSON for debugging and API inspection.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <pre className="max-h-[540px] overflow-auto rounded-md border border-border bg-background p-4 font-mono text-xs leading-relaxed text-foreground">
                  {JSON.stringify(result, null, 2)}
                </pre>
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

function MetricCard({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string;
  value: number;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-muted-foreground">{label}</span>
          <Icon className="h-3.5 w-3.5 text-muted-foreground" />
        </div>
        <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-foreground">
          {value.toLocaleString()}
        </div>
        <div className="mt-1 truncate text-[11px] text-muted-foreground">{hint}</div>
      </CardContent>
    </Card>
  );
}

function EmptySection({ message }: { message: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-10 text-center text-xs text-muted-foreground shadow-panel">
      {message}
    </div>
  );
}
