import React from "react";
import {
  LayoutDashboard,
  ScanSearch,
  GitFork,
  FileBarChart2,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from "lucide-react";
import type { NavRoute } from "@/types/archonix";
import { cn } from "@/lib/utils";

interface SidebarProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  hasResults: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "analyze", label: "New Analysis", icon: ScanSearch },
  { id: "architecture", label: "Architecture Explorer", icon: GitFork },
  { id: "results", label: "Analysis Results", icon: FileBarChart2 },
  { id: "settings", label: "Settings", icon: Settings },
];

export function Sidebar({
  activeRoute,
  onNavigate,
  collapsed,
  onToggleCollapse,
  hasResults,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const handleSelect = (route: NavRoute) => {
    onNavigate(route);
    onCloseMobile();
  };

  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px] lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex flex-col border-r border-border bg-surface transition-all duration-200 lg:static lg:z-auto",
          collapsed ? "lg:w-[64px]" : "lg:w-[244px]",
          mobileOpen ? "w-[244px] translate-x-0" : "-translate-x-full lg:translate-x-0"
        )}
        aria-label="Primary navigation"
      >
        {/* Brand Header */}
        <div
          className={cn(
            "flex h-14 items-center border-b border-border px-3.5",
            collapsed ? "lg:justify-center lg:px-0" : "justify-between"
          )}
        >
          <button
            type="button"
            onClick={() => handleSelect("overview")}
            className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-sm">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-4 w-4"
                aria-hidden="true"
              >
                <circle cx="6" cy="6" r="2.2" />
                <circle cx="18" cy="6" r="2.2" />
                <circle cx="12" cy="18" r="2.2" />
                <path d="M8 7.5 10.8 16" />
                <path d="M16 7.5 13.2 16" />
                <path d="M8.2 6h7.6" />
              </svg>
            </div>
            <div className={cn("leading-none", collapsed && "lg:hidden")}>
              <div className="text-sm font-semibold tracking-tight text-foreground">
                Archonix
              </div>
              <div className="mt-0.5 text-[10px] font-medium tracking-wide text-muted-foreground">
                Software Intelligence
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-md p-1 text-muted-foreground hover:bg-surface-elevated hover:text-foreground lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1 p-2.5 overflow-y-auto">
          {!collapsed && (
            <div className="px-2.5 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80">
              Workspace
            </div>
          )}
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            const showDot =
              hasResults && (item.id === "results" || item.id === "architecture");
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                title={collapsed ? item.label : undefined}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group relative flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  collapsed && "lg:justify-center lg:px-0",
                  active
                    ? "bg-primary/10 text-foreground"
                    : "text-muted-foreground hover:bg-surface-elevated hover:text-foreground"
                )}
              >
                {active && (
                  <span
                    className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-primary"
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    active ? "text-primary" : "text-muted-foreground group-hover:text-foreground"
                  )}
                />
                <span className={cn("truncate", collapsed && "lg:hidden")}>
                  {item.label}
                </span>
                {showDot && (
                  <span
                    className={cn(
                      "ml-auto h-1.5 w-1.5 rounded-full bg-success",
                      collapsed && "lg:hidden"
                    )}
                    title="Analysis loaded"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Footer Collapse Toggle */}
        <div className="border-t border-border p-2.5 hidden lg:flex items-center justify-between">
          {!collapsed && (
            <span className="px-2 text-[11px] font-mono text-muted-foreground">
              v1.1.0
            </span>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            className={cn(
              "inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-elevated hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              collapsed && "mx-auto"
            )}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>
      </aside>
    </>
  );
}
