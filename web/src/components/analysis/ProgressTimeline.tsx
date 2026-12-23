import { CheckCircle2, Circle, Loader2, AlertCircle, X } from "lucide-react";
import type { ProgressStep } from "@/types/archonix";
import { Button } from "@/components/ui/button";
import { cn, formatDuration } from "@/lib/utils";

interface ProgressTimelineProps {
  steps: ProgressStep[];
  isRunning: boolean;
  elapsedMs: number;
  error: string | null;
  onCancel?: () => void;
  onReset?: () => void;
}

export function ProgressTimeline({
  steps,
  isRunning,
  elapsedMs,
  error,
  onCancel,
  onReset,
}: ProgressTimelineProps) {
  const completedCount = steps.filter((s) => s.state === "completed").length;

  return (
    <div className="rounded-lg border border-border bg-surface shadow-panel overflow-hidden">
      <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            Live Pipeline Events
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Streamed directly from <code className="font-mono text-[11px]">POST /analyze/stream</code>
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {(isRunning || elapsedMs > 0) && (
            <span className="rounded-md bg-surface-elevated border border-border px-2 py-1 font-mono text-[11px] text-muted-foreground">
              {completedCount}/{steps.length} · {formatDuration(elapsedMs)}
            </span>
          )}
          {isRunning && onCancel && (
            <Button variant="outline" size="sm" onClick={onCancel}>
              <X className="h-3.5 w-3.5" />
              Cancel
            </Button>
          )}
          {!isRunning && (error || completedCount > 0) && onReset && (
            <Button variant="ghost" size="sm" onClick={onReset}>
              Clear
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mx-5 mt-4 flex items-start gap-2.5 rounded-md border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <div className="leading-relaxed">
            <span className="font-semibold">Analysis failed: </span>
            {error}
          </div>
        </div>
      )}

      <ol className="divide-y divide-border/50 px-5 py-2">
        {steps.map((step) => (
          <li
            key={step.status}
            className="flex items-start gap-3 py-2.5 text-xs"
          >
            <div className="mt-0.5 shrink-0">
              {step.state === "completed" && (
                <CheckCircle2 className="h-4 w-4 text-success" />
              )}
              {step.state === "active" && (
                <Loader2 className="h-4 w-4 text-primary animate-spin" />
              )}
              {step.state === "error" && (
                <AlertCircle className="h-4 w-4 text-destructive" />
              )}
              {step.state === "pending" && (
                <Circle className="h-4 w-4 text-border" />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={cn(
                    "font-medium",
                    step.state === "active" && "text-foreground",
                    step.state === "completed" && "text-foreground",
                    step.state === "error" && "text-destructive",
                    step.state === "pending" && "text-muted-foreground"
                  )}
                >
                  {step.label}
                </span>
                <span className="font-mono text-[10px] text-muted-foreground/70 hidden sm:inline">
                  {step.status}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-muted-foreground truncate">
                {step.message || step.detail}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
