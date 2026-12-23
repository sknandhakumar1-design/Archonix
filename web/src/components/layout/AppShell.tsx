import React, { useState } from "react";
import type { HealthResponse, NavRoute, ThemeMode } from "@/types/archonix";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopBar } from "@/components/layout/TopBar";

interface AppShellProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  activeRepoName?: string | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  healthStatus: "checking" | "connected" | "disconnected";
  health: HealthResponse | null;
  onRecheckHealth: () => void;
  hasResults: boolean;
  children: React.ReactNode;
}

export function AppShell({
  activeRoute,
  onNavigate,
  activeRepoName,
  theme,
  onToggleTheme,
  healthStatus,
  health,
  onRecheckHealth,
  hasResults,
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-background text-foreground">
      <Sidebar
        activeRoute={activeRoute}
        onNavigate={onNavigate}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        hasResults={hasResults}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar
          activeRoute={activeRoute}
          activeRepoName={activeRepoName}
          theme={theme}
          onToggleTheme={onToggleTheme}
          healthStatus={healthStatus}
          health={health}
          onRecheckHealth={onRecheckHealth}
          onOpenMobileMenu={() => setMobileOpen(true)}
        />
        <main className="flex-1 overflow-y-auto overflow-x-hidden">
          <div className="mx-auto w-full max-w-[1440px] px-4 py-6 lg:px-8 lg:py-7">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
