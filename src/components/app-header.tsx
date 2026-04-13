"use client";

import { signOut, useSession } from "next-auth/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Menu, LogOut, PanelLeftClose, PanelLeftOpen, User, History, FolderOpen, Scale, Search, Gavel, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { TrialBanner } from "@/components/trial-banner";
import { AppSidebar } from "@/components/app-sidebar";
import { NotificationBell } from "@/components/notification-bell";
import { useSidebar } from "@/contexts/sidebar-context";

export function AppHeader() {
  const { data: session } = useSession();
  const pathname = usePathname();
  const { open: sidebarOpen, toggle: toggleSidebar } = useSidebar();

  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-4 border-b bg-background px-4 lg:px-6">
      {/* Mobile menu */}
      <Sheet>
        <SheetTrigger asChild>
          <Button variant="ghost" size="icon" className="lg:hidden">
            <Menu className="h-5 w-5" />
            <span className="sr-only">Menú</span>
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-72 p-0">
          <SheetHeader className="p-4 border-b">
            <SheetTitle>Neonomos</SheetTitle>
          </SheetHeader>
          <AppSidebar />
        </SheetContent>
      </Sheet>

      {/* Desktop sidebar toggle */}
      <Button
        variant="ghost"
        size="icon"
        className="hidden lg:inline-flex"
        onClick={toggleSidebar}
        title={sidebarOpen ? "Ocultar navegación" : "Mostrar navegación"}
      >
        {sidebarOpen ? (
          <PanelLeftClose className="h-5 w-5" />
        ) : (
          <PanelLeftOpen className="h-5 w-5" />
        )}
        <span className="sr-only">
          {sidebarOpen ? "Ocultar navegación" : "Mostrar navegación"}
        </span>
      </Button>

      {/* Logo */}
      <Link href="/app" className="hidden items-center gap-2 font-bold lg:flex">
        <Scale className="h-5 w-5 text-primary" />
        Neonomos
      </Link>

      {/* Search trigger → opens command palette */}
      <div className="flex-1">
        <button
          type="button"
          onClick={() =>
            document.dispatchEvent(new Event("open-command-palette"))
          }
          className="flex h-9 w-full max-w-md items-center gap-2 rounded-md border border-input bg-muted/40 px-3 text-sm text-muted-foreground transition-colors hover:bg-muted/70"
        >
          <Search className="h-4 w-4" aria-hidden="true" />
          <span className="flex-1 text-left">Buscar artículos...</span>
          <kbd className="pointer-events-none hidden h-5 select-none items-center gap-0.5 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium opacity-80 sm:flex">
            <span className="text-xs">⌘</span>K
          </kbd>
        </button>
      </div>

      {/* Trial/subscription status */}
      {session?.user && (
        <TrialBanner
          trialEndsAt={session.user.trialEndsAt}
          subscriptionStatus={session.user.subscriptionStatus}
        />
      )}

      {/* Notification bell */}
      {session?.user && <NotificationBell />}

      {/* Navigation */}
      <nav className="flex items-center gap-1" aria-label="Navegación principal">
        {[
          { href: "/app", label: "Inicio", icon: Home, exact: true },
          { href: "/app/expedientes", label: "Expedientes", icon: FolderOpen, exact: false },
          { href: "/app/cambios", label: "Cambios", icon: History, exact: false },
          { href: "/app/jurisprudencia", label: "Jurisprudencia", icon: Gavel, exact: false },
          { href: "/app/temas", label: "Temas", icon: BookOpen, exact: false },
          { href: "/app/cuenta", label: "Mi cuenta", icon: User, exact: false },
        ].map(({ href, label, icon: Icon, exact }) => {
          const active = exact ? pathname === href : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-label={label}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-accent",
                active ? "text-primary" : "text-muted-foreground"
              )}
            >
              <Icon className="h-4 w-4" />
              <span className="hidden md:inline">{label}</span>
            </Link>
          );
        })}

        <div className="mx-1 h-4 w-px bg-border" aria-hidden="true" />

        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          title="Cerrar sesión"
          onClick={() => signOut({ callbackUrl: "/" })}
        >
          <LogOut className="h-4 w-4" />
          <span className="hidden md:inline">Salir</span>
        </Button>
      </nav>
    </header>
  );
}
