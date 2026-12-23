import type {
  AnalyzeRequest,
  ProgressStep,
  UserPreferences,
} from "@/types/archonix";
import { AnalysisForm } from "@/components/analysis/AnalysisForm";
import { ProgressTimeline } from "@/components/analysis/ProgressTimeline";

interface NewAnalysisPageProps {
  initialUrl: string;
  preferences: UserPreferences;
  isRunning: boolean;
  backendOnline: boolean;
  steps: ProgressStep[];
  elapsedMs: number;
  error: string | null;
  onStart: (request: AnalyzeRequest) => void;
  onCancel: () => void;
  onResetTimeline: () => void;
}

export function NewAnalysisPage({
  initialUrl,
  preferences,
  isRunning,
  backendOnline,
  steps,
  elapsedMs,
  error,
  onStart,
  onCancel,
  onResetTimeline,
}: NewAnalysisPageProps) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-foreground">
          Analyze a Repository
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Configure scan parameters and follow real-time backend progress over POST-based SSE streaming.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        <div className="xl:col-span-7">
          <AnalysisForm
            initialUrl={initialUrl}
            defaultAnalysisType={preferences.defaultAnalysisType}
            defaultMaxDepth={preferences.defaultMaxDepth}
            defaultIncludeTests={preferences.defaultIncludeTests}
            isRunning={isRunning}
            backendOnline={backendOnline}
            onSubmit={onStart}
          />
        </div>

        <div className="xl:col-span-5">
          <ProgressTimeline
            steps={steps}
            isRunning={isRunning}
            elapsedMs={elapsedMs}
            error={error}
            onCancel={onCancel}
            onReset={onResetTimeline}
          />
        </div>
      </div>
    </div>
  );
}
