"use client";

import Link from "next/link";
import { Search, Briefcase, Bell, FolderOpen } from "lucide-react";

type QuickActionsBarProps = {
  activeCase: { id: string; name: string } | null;
  casesCount: number;
  unreadCount: number;
};

export function QuickActionsBar({
  activeCase,
  casesCount,
  unreadCount,
}: QuickActionsBarProps) {
  return (
    <div className="flex items-center gap-3 rounded-lg border bg-muted/30 px-4 py-2.5">
      <Link
        href="/app/buscar"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <Search className="h-4 w-4" />
        <span className="hidden sm:inline">Buscar</span>
      </Link>

      <kbd className="hidden rounded border bg-muted px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground sm:inline-block">
        Cmd+K
      </kbd>

      <div className="h-4 w-px bg-border" />

      {activeCase ? (
        <Link
          href={`/app/expedientes/${activeCase.id}`}
          className="inline-flex min-w-0 items-center gap-1.5 text-sm transition-colors hover:text-primary"
        >
          <Briefcase className="h-4 w-4 shrink-0 text-primary" />
          <span className="truncate max-w-[200px]">{activeCase.name}</span>
        </Link>
      ) : (
        <Link
          href="/app/expedientes"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <FolderOpen className="h-4 w-4" />
          <span className="hidden sm:inline">
            {casesCount > 0 ? "Ver expedientes" : "Crear expediente"}
          </span>
        </Link>
      )}

      <div className="ml-auto h-4 w-px bg-border" />

      <Link
        href="/app/notificaciones"
        className="relative inline-flex items-center text-muted-foreground transition-colors hover:text-foreground"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-medium text-primary-foreground">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </Link>
    </div>
  );
}
