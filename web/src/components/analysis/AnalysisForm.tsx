import React, { useEffect, useState } from "react";
import { ArrowRight, GitBranch, AlertCircle } from "lucide-react";
import type { AnalysisType, AnalyzeRequest } from "@/types/archonix";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn, validateRepositoryUrl } from "@/lib/utils";

interface AnalysisFormProps {
  initialUrl?: string;
  defaultAnalysisType: AnalysisType;
  defaultMaxDepth: number;
  defaultIncludeTests: boolean;
  isRunning: boolean;
  backendOnline: boolean;
  onSubmit: (request: AnalyzeRequest) => void;
}

const EXAMPLE_REPOS = [
  { label: "octocat/Hello-World", url: "https://github.com/octocat/Hello-World", size: "Tiny" },
  { label: "pallets/flask", url: "https://github.com/pallets/flask", size: "Small" },
  { label: "fastapi/fastapi", url: "https://github.com/fastapi/fastapi", size: "Medium" },
];

const ANALYSIS_TYPES: Array<{
  value: AnalysisType;
  title: string;
  desc: string;
}> = [
  { value: "dependencies", title: "Dependencies", desc: "Import graph & external packages" },
  { value: "structure", title: "Structure", desc: "Folders, modules & hierarchy" },
  { value: "full", title: "Full Analysis", desc: "Structure + dependencies + insights" },
];

export function AnalysisForm({
  initialUrl = "",
  defaultAnalysisType,
  defaultMaxDepth,
  defaultIncludeTests,
  isRunning,
  backendOnline,
  onSubmit,
}: AnalysisFormProps) {
  const [repoUrl, setRepoUrl] = useState(initialUrl);
  const [analysisType, setAnalysisType] = useState<AnalysisType>(defaultAnalysisType);
  const [maxDepth, setMaxDepth] = useState<number>(defaultMaxDepth);
  const [includeTests, setIncludeTests] = useState<boolean>(defaultIncludeTests);
  const [customInstructions, setCustomInstructions] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (initialUrl) {
      setRepoUrl(initialUrl);
      setValidationError(null);
    }
  }, [initialUrl]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateRepositoryUrl(repoUrl);
    if (err) {
      setValidationError(err);
      return;
    }
    setValidationError(null);
    onSubmit({
      repository_url: repoUrl.trim(),
      analysis_type: analysisType,
      include_tests: includeTests,
      max_depth: maxDepth,
      custom_instructions: customInstructions.trim() || null,
    });
  };

  const applyExample = (url: string) => {
    setRepoUrl(url);
    setValidationError(null);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg border border-border bg-surface p-5 lg:p-6 shadow-panel space-y-5"
      noValidate
    >
      {/* Repository URL */}
      <div className="space-y-2">
        <Label htmlFor="repo-url-input">Public Git Repository URL</Label>
        <div className="relative">
          <GitBranch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="repo-url-input"
            type="url"
            value={repoUrl}
            onChange={(e) => {
              setRepoUrl(e.target.value);
              if (validationError) setValidationError(null);
            }}
            placeholder="https://github.com/owner/repository"
            className="pl-9 font-mono text-[13px]"
            disabled={isRunning}
            autoComplete="url"
          />
        </div>
        {validationError ? (
          <p className="flex items-center gap-1.5 text-xs text-destructive" role="alert">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            {validationError}
          </p>
        ) : (
          <p className="text-[11px] text-muted-foreground">
            Supports public HTTPS repositories on GitHub, GitLab, Bitbucket, or Codeberg.
          </p>
        )}

        {/* Working Example Repository Buttons */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-[11px] text-muted-foreground">Examples:</span>
          {EXAMPLE_REPOS.map((repo) => (
            <button
              key={repo.url}
              type="button"
              disabled={isRunning}
              onClick={() => applyExample(repo.url)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-elevated px-2.5 py-1 text-[11px] font-mono text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 disabled:opacity-50"
            >
              <span>{repo.label}</span>
              <span className="font-sans text-[10px] text-muted-foreground">
                {repo.size}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Analysis Type Selector */}
      <div className="space-y-2">
        <Label>Analysis Mode</Label>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {ANALYSIS_TYPES.map((opt) => {
            const active = analysisType === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                disabled={isRunning}
                onClick={() => setAnalysisType(opt.value)}
                className={cn(
                  "rounded-md border p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                  active
                    ? "border-primary/60 bg-primary/8"
                    : "border-border bg-background hover:border-border hover:bg-surface-elevated"
                )}
              >
                <div className="text-xs font-semibold text-foreground">
                  {opt.title}
                </div>
                <div className="mt-1 text-[11px] leading-snug text-muted-foreground">
                  {opt.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Max Depth & Include Tests */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-md border border-border bg-background p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="max-depth-range">Maximum Depth</Label>
            <span className="rounded bg-surface-elevated border border-border px-1.5 py-0.5 font-mono text-xs text-foreground">
              {maxDepth}
            </span>
          </div>
          <input
            id="max-depth-range"
            type="range"
            min={1}
            max={10}
            value={maxDepth}
            onChange={(e) => setMaxDepth(Number(e.target.value))}
            disabled={isRunning}
            className="w-full accent-indigo-500 cursor-pointer"
          />
          <p className="text-[11px] text-muted-foreground">
            Directory nesting depth included in dependency scanning (1–10).
          </p>
        </div>

        <div className="flex items-center justify-between gap-4 rounded-md border border-border bg-background p-3.5">
          <div className="space-y-1">
            <Label htmlFor="include-tests-switch">Include Test Files</Label>
            <p className="text-[11px] text-muted-foreground leading-snug">
              Include unit, spec, and integration test modules in the graph.
            </p>
          </div>
          <Switch
            id="include-tests-switch"
            checked={includeTests}
            onCheckedChange={setIncludeTests}
            disabled={isRunning}
          />
        </div>
      </div>

      {/* Custom Instructions */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="custom-instructions">
            Custom Instructions <span className="text-muted-foreground font-normal">(optional)</span>
          </Label>
          <span className="font-mono text-[10px] text-muted-foreground">
            {customInstructions.length}/1000
          </span>
        </div>
        <Textarea
          id="custom-instructions"
          value={customInstructions}
          maxLength={1000}
          onChange={(e) => setCustomInstructions(e.target.value)}
          placeholder="Optional focus guidance for the architecture diagram (e.g., highlight routing and service layers)..."
          disabled={isRunning}
        />
      </div>

      {/* Backend offline warning */}
      {!backendOnline && (
        <div className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            The backend API appears unreachable. Verify the server URL in{" "}
            <strong className="font-semibold">Settings</strong> before starting an analysis.
          </span>
        </div>
      )}

      <div className="flex items-center justify-end gap-3 pt-1">
        <Button type="submit" size="lg" disabled={isRunning} className="w-full sm:w-auto">
          {isRunning ? "Analyzing Repository..." : "Start Analysis"}
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </form>
  );
}
