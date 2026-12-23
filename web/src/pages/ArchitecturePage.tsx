import { useState } from "react";
import { GitFork, Workflow, ScanSearch } from "lucide-react";
import type { AnalysisResult, NavRoute, ThemeMode } from "@/types/archonix";
import { DiagramViewer } from "@/components/diagrams/DiagramViewer";
import { ProviderBadge } from "@/components/analysis/ProviderBadge";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface ArchitecturePageProps {
  result: AnalysisResult | null;
  repositoryName: string | null;
  theme: ThemeMode;
  onNavigate: (route: NavRoute) => void;
}

export function ArchitecturePage({
  result,
  repositoryName,
  theme,
  onNavigate,
}: ArchitecturePageProps) {
  const [view, setView] = useState<"dependency" | "workflow">("dependency");

  if (!result) {
    return (
      <div className="flex flex-col items-center justify-center rounded-lg border border-border bg-surface px-6 py-20 text-center shadow-panel">
        <div className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-surface-elevated text-muted-foreground">
          <GitFork className="h-5 w-5" />
        </div>
        <h2 className="mt-4 text-base font-semibold text-foreground">
          No architecture graph loaded
        </h2>
        <p className="mt-1.5 max-w-md text-xs text-muted-foreground">
          Analyze a repository first to explore its interactive dependency flowchart,
          component workflow diagram, and cross-folder dependency matrix.
        </p>
        <Button className="mt-5" onClick={() => onNavigate("analyze")}>
          <ScanSearch className="h-4 w-4" />
          Start New Analysis
        </Button>
      </div>
    );
  }

  const activeCode =
    view === "dependency"
      ? result.mermaid_diagram || ""
      : result.business_flow_diagram || "";
  const safePrefix = (repositoryName || "archonix").replace(/[^a-zA-Z0-9_-]/g, "_");
  const interFolder = result.analysis_summary?.inter_folder_dependencies || [];
  const matrix = result.analysis_summary?.folder_dependency_matrix || {};
  const matrixKeys = Object.keys(matrix);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            Architecture Explorer
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Scroll to zoom, drag to pan, double-click to fit, or export high-resolution SVG/PNG.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-border bg-surface-elevated p-1">
            <button
              type="button"
              onClick={() => setView("dependency")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                view === "dependency"
                  ? "bg-surface text-foreground shadow-panel"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <GitFork className="h-3.5 w-3.5" />
              Dependency Graph
            </button>
            <button
              type="button"
              onClick={() => setView("workflow")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                view === "workflow"
                  ? "bg-surface text-foreground shadow-panel"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Workflow className="h-3.5 w-3.5" />
              Workflow Flow
            </button>
          </div>
          <ProviderBadge metadata={result.repository_overview?.metadata} />
        </div>
      </div>

      <DiagramViewer
        title={
          view === "dependency"
            ? `${repositoryName || "Repository"} — Dependency Diagram`
            : `${repositoryName || "Repository"} — System & Business Flow`
        }
        code={activeCode}
        theme={theme}
        filenamePrefix={`${safePrefix}-${view}`}
        heightClassName="h-[620px]"
      />

      {/* Cross-folder Dependency Matrix */}
      {matrixKeys.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Inter-Folder Dependency Matrix</CardTitle>
            <CardDescription>
              Direct source-code imports resolved across top-level repository folders.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr>
                    <th className="border-b border-border bg-surface-elevated px-3 py-2 text-left font-medium text-foreground">
                      From \ To
                    </th>
                    {matrixKeys.map((col) => (
                      <th
                        key={col}
                        className="border-b border-border bg-surface-elevated px-3 py-2 text-center font-mono text-[11px] font-medium text-muted-foreground"
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {matrixKeys.map((row) => (
                    <tr key={row} className="hover:bg-surface-elevated/40">
                      <td className="border-b border-border/60 px-3 py-2 font-mono text-[11px] font-medium text-foreground">
                        {row}
                      </td>
                      {matrixKeys.map((col) => {
                        const count = matrix[row]?.[col] ?? 0;
                        return (
                          <td
                            key={col}
                            className="border-b border-border/60 px-3 py-2 text-center font-mono"
                          >
                            {count > 0 ? (
                              <Badge variant="default">{count}</Badge>
                            ) : (
                              <span className="text-muted-foreground/40">·</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {interFolder.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-muted-foreground">
                  Sample resolved cross-folder imports ({interFolder.length} shown)
                </div>
                <div className="max-h-48 overflow-y-auto rounded-md border border-border bg-background divide-y divide-border/50">
                  {interFolder.slice(0, 20).map((edge, idx) => (
                    <div
                      key={`${edge.source_file}-${edge.target_file}-${idx}`}
                      className="flex flex-wrap items-center gap-2 px-3 py-2 font-mono text-[11px]"
                    >
                      <span className="text-foreground">{edge.source_file}</span>
                      <span className="text-muted-foreground">→</span>
                      <span className="text-primary">{edge.target_file}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
