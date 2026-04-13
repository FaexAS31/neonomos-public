"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { AppSidebar } from "@/components/app-sidebar";
import { ExpedienteBar } from "@/components/expediente-bar";
import { ErrorBoundary } from "@/components/error-boundary";
import { useSidebar } from "@/contexts/sidebar-context";
import { cn } from "@/lib/utils";

export function AppShell({ children }: { children: ReactNode }) {
  const { open } = useSidebar();
  const pathname = usePathname();
  const hideIsland = pathname === "/app";

  return (
    <div className="flex flex-1 overflow-hidden">
      {/* Desktop sidebar */}
      <div
        className={cn(
          "hidden shrink-0 overflow-hidden border-r transition-[width] duration-200 lg:block",
          open ? "w-72" : "w-0 border-r-0"
        )}
      >
        <AppSidebar />
      </div>
      {/* Main content */}
      <main id="main-content" className="relative flex-1 overflow-y-auto p-4 lg:p-6">
        {!hideIsland && (
          <div className="pointer-events-none absolute top-3 right-3 z-10 flex justify-end lg:top-4 lg:right-6">
            <div className="pointer-events-auto">
              <ExpedienteBar />
            </div>
          </div>
        )}
        <ErrorBoundary>
          {children}
        </ErrorBoundary>
      </main>
    </div>
  );
}
