import { Menu, Moon, Sun, RefreshCw } from "lucide-react";
import type { HealthResponse, NavRoute, ThemeMode } from "@/types/archonix";
import { cn } from "@/lib/utils";

interface TopBarProps {
  activeRoute: NavRoute;
  activeRepoName?: string | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  healthStatus: "checking" | "connected" | "disconnected";
  health: HealthResponse | null;
  onRecheckHealth: () => void;
  onOpenMobileMenu: () => void;
}

const ROUTE_TITLES: Record<NavRoute, { title: string; section: string }> = {
  overview: { title: "Overview", section: "Archonix" },
  analyze: { title: "New Analysis", section: "Workspace" },
  architecture: { title: "Architecture Explorer", section: "Workspace" },
  results: { title: "Analysis Results", section: "Workspace" },
  settings: { title: "Settings", section: "Configuration" },
};

export function TopBar({
  activeRoute,
  activeRepoName,
  theme,
  onToggleTheme,
  healthStatus,
  health,
  onRecheckHealth,
  onOpenMobileMenu,
}: TopBarProps) {
  const meta = ROUTE_TITLES[activeRoute];

  const statusLabel =
    healthStatus === "checking"
      ? "Checking API"
      : healthStatus === "connected"
      ? health?.ai_configured
        ? `API Ready · ${health.ai_provider === "azure_openai" ? "Azure OpenAI" : "OpenAI"}`
        : "API Ready · Fallback Mode"
      : "API Offline";

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-surface/90 px-4 backdrop-blur-md lg:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-surface-elevated hover:text-foreground lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="flex min-w-0 items-center gap-2 text-xs">
          <span className="hidden text-muted-foreground sm:inline">
            {meta.section}
          </span>
          <span className="hidden text-muted-foreground/50 sm:inline">/</span>
          <h1 className="truncate text-sm font-semibold tracking-tight text-foreground">
            {meta.title}
          </h1>
          {activeRepoName &&
            (activeRoute === "results" || activeRoute === "architecture") && (
              <>
                <span className="hidden text-muted-foreground/50 md:inline">/</span>
                <span className="hidden truncate font-mono text-xs text-muted-foreground md:inline max-w-[260px]">
                  {activeRepoName}
                </span>
              </>
            )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onRecheckHealth}
          title="Recheck backend API status"
          className="inline-flex h-8 items-center gap-2 rounded-full border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span
            className={cn(
              "h-2 w-2 rounded-full",
              healthStatus === "connected" && "bg-success",
              healthStatus === "disconnected" && "bg-destructive",
              healthStatus === "checking" && "bg-warning animate-pulse"
            )}
          />
          <span className="hidden sm:inline">{statusLabel}</span>
          <RefreshCw
            className={cn(
              "h-3 w-3 text-muted-foreground",
              healthStatus === "checking" && "animate-spin"
            )}
          />
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-background text-muted-foreground transition-colors hover:bg-surface-elevated hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
        >
          {theme === "dark" ? (
            <Sun className="h-4 w-4" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </button>
      </div>
    </header>
  );
}
