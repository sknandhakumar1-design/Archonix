export type AnalysisType = "dependencies" | "structure" | "full";

export type SSELifecycleStatus =
  | "started"
  | "cloning"
  | "cloned"
  | "analyzing"
  | "dependencies_found"
  | "generating"
  | "generating_business"
  | "generating_overview"
  | "generating_insight"
  | "generating_recommendations"
  | "complete"
  | "error";

export type ThemeMode = "dark" | "light";

export type NavRoute =
  | "overview"
  | "analyze"
  | "architecture"
  | "results"
  | "settings";

export interface AnalyzeRequest {
  repository_url: string;
  analysis_type: AnalysisType;
  include_tests: boolean;
  max_depth: number;
  custom_instructions?: string | null;
}

export interface HealthResponse {
  status: string;
  service: string;
  version?: string;
  ai_provider?: "azure_openai" | "openai" | "fallback" | string;
  ai_configured?: boolean;
  git_available?: boolean;
}

export interface LanguagesResponse {
  languages: string[];
}

export interface SectionMetadata {
  repository_name?: string;
  total_folders?: number;
  ai_provider?: string;
  model_used?: string;
  is_fallback?: boolean;
  fallback_reason?: string;
  diagram_focus?: string;
  analysis_focus?: string;
  recommendation_focus?: string;
}

export interface RepositoryOverviewResult {
  success: boolean;
  overview_content: string;
  overview_type?: string;
  error?: string;
  metadata?: SectionMetadata;
}

export interface AnalysisInsightResult {
  success: boolean;
  analysis_content: string;
  insight_type?: string;
  error?: string;
  metadata?: SectionMetadata;
}

export interface RecommendationsResult {
  success: boolean;
  recommendations_content: string;
  recommendation_type?: string;
  error?: string;
  metadata?: SectionMetadata;
}

export interface FolderSummary {
  name: string;
  path: string;
  type: string;
  file_count: number;
  total_size: number;
  languages: Record<string, number>;
  entry_points: string[];
}

export interface RepositoryInfo {
  url?: string;
  name?: string;
  owner?: string;
  branch?: string;
  last_commit?: string | null;
  description?: string | null;
}

export interface ExternalPackageStat {
  name: string;
  count: number;
}

export interface InterFolderDependency {
  from_folder: string;
  to_folder: string;
  dependency: string;
  source_file: string;
  target_file: string;
}

export interface AnalysisSummary {
  total_files: number;
  languages: Record<string, number> | string[];
  dependencies_found: number;
  relationships: number;
  internal_edges?: number;
  external_packages?: number;
  repository_info?: RepositoryInfo;
  top_external_packages?: ExternalPackageStat[];
  manifest_dependencies?: Record<string, string[]>;
  main_folders?: FolderSummary[];
  folder_structure?: Record<string, unknown>;
  inter_folder_dependencies?: InterFolderDependency[];
  folder_dependency_matrix?: Record<string, Record<string, number>>;
}

export interface AnalysisResult {
  status: string;
  message: string;
  mermaid_diagram?: string | null;
  business_flow_diagram?: string | null;
  repository_overview?: RepositoryOverviewResult | null;
  ai_analysis_insight?: AnalysisInsightResult | null;
  ai_recommendations?: RecommendationsResult | null;
  analysis_summary?: AnalysisSummary | null;
  error?: string | null;
}

export interface SSEEventPayload extends Partial<AnalysisResult> {
  status: SSELifecycleStatus;
}

export interface ProgressStep {
  status: Exclude<SSELifecycleStatus, "complete" | "error">;
  label: string;
  detail: string;
  state: "pending" | "active" | "completed" | "error";
  message?: string;
  timestamp?: number;
}

export interface StoredAnalysisRecord {
  id: string;
  repository_url: string;
  repository_name: string;
  analysis_type: AnalysisType;
  include_tests: boolean;
  max_depth: number;
  analyzed_at: string;
  ai_mode: "ai" | "partial" | "fallback";
  result: AnalysisResult;
}

export interface UserPreferences {
  theme: ThemeMode;
  apiBaseUrl: string;
  defaultAnalysisType: AnalysisType;
  defaultMaxDepth: number;
  defaultIncludeTests: boolean;
  showRawDataTab: boolean;
}

export const SSE_STEP_DEFINITIONS: Array<{
  status: Exclude<SSELifecycleStatus, "complete" | "error">;
  label: string;
  detail: string;
}> = [
  { status: "started", label: "Initialize", detail: "Preparing analysis pipeline" },
  { status: "cloning", label: "Clone repository", detail: "Shallow cloning source files" },
  { status: "cloned", label: "Scan workspace", detail: "Indexing folders & manifests" },
  { status: "analyzing", label: "Parse dependencies", detail: "Extracting AST & regex imports" },
  { status: "dependencies_found", label: "Build graph", detail: "Resolving internal & external links" },
  { status: "generating", label: "Dependency diagram", detail: "Synthesizing architecture graph" },
  { status: "generating_business", label: "Workflow diagram", detail: "Mapping system component flow" },
  { status: "generating_overview", label: "Repository overview", detail: "Summarizing stack & modules" },
  { status: "generating_insight", label: "Analysis insights", detail: "Evaluating architecture metrics" },
  { status: "generating_recommendations", label: "Recommendations", detail: "Preparing actionable suggestions" },
];
