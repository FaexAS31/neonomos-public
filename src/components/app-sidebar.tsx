"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ChevronRight,
  Clock,
  BookOpen,
  FileText,
  Lock,
  Scale,
  Lightbulb,
  Compass,
} from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { TreeNavigation } from "@/components/tree-navigation";
import { useRecentArticles } from "@/hooks/use-recent-articles";
import { cn } from "@/lib/utils";

/* ────────── Collapsible Section ────────── */

function SidebarSection({
  icon,
  title,
  badge,
  defaultOpen = true,
  children,
}: {
  icon: ReactNode;
  title: string;
  badge?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="space-y-1">
      <div className="flex w-full items-center gap-1 px-1 py-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground min-w-0">
        <button
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="flex flex-1 items-center gap-1.5 min-w-0 rounded-sm py-0.5 hover:text-foreground transition-colors"
        >
          <ChevronRight
            className={cn(
              "h-3.5 w-3.5 shrink-0 transition-transform duration-200",
              open && "rotate-90"
            )}
          />
          {icon}
          <span className="flex-1 text-left truncate">{title}</span>
        </button>
        {badge}
      </div>
      <div className={cn("space-y-0.5 overflow-hidden", !open && "hidden")}>{children}</div>
    </div>
  );
}

/* ────────── Recent Articles Section ────────── */

function RecentArticlesSection() {
  const { recentArticles } = useRecentArticles();

  if (recentArticles.length === 0) return null;

  return (
    <SidebarSection
      icon={<Clock className="h-3.5 w-3.5" />}
      title="Recientes"
      badge={
        <span className="text-[10px] font-normal tabular-nums text-muted-foreground">
          {recentArticles.length}
        </span>
      }
    >
      {recentArticles.slice(0, 5).map((art) => (
        <Link
          key={art.id}
          href={`/app/articulo/${art.id}`}
          className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-accent transition-colors"
        >
          <FileText className="h-3 w-3 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <span className="block truncate font-medium">
              Art. {art.articleNum}
            </span>
            <span className="block truncate text-[10px] text-muted-foreground">
              {art.codeName}
            </span>
          </div>
        </Link>
      ))}
    </SidebarSection>
  );
}

/* ────────── Main Sidebar ────────── */

export function AppSidebar() {
  return (
    <aside className="flex h-full flex-col overflow-hidden">
      <ScrollArea className="h-full">
        <div className="space-y-4 min-w-0 px-3 py-3">
          {/* Explore section */}
          <SidebarSection
            icon={<Compass className="h-3.5 w-3.5" />}
            title="Explorar"
          >
            <Link
              href="/app/jurisprudencia"
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-accent transition-colors"
            >
              <Scale className="h-3 w-3 shrink-0 text-muted-foreground" />
              <span>Jurisprudencia</span>
            </Link>
            <Link
              href="/app/temas"
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-accent transition-colors"
            >
              <Lightbulb className="h-3 w-3 shrink-0 text-muted-foreground" />
              <span>Temas juridicos</span>
            </Link>
          </SidebarSection>

          <RecentArticlesSection />
          <SidebarSection
            icon={<BookOpen className="h-3.5 w-3.5" />}
            title="Navegacion"
          >
            <TreeNavigation />
          </SidebarSection>
        </div>
        <div className="border-t mx-3 pt-3 pb-3 px-2 flex items-center gap-1.5 text-[10px] text-muted-foreground">
          <Lock className="h-3 w-3 shrink-0" />
          <span>Tus notas y expedientes son privados</span>
        </div>
      </ScrollArea>
    </aside>
  );
}
