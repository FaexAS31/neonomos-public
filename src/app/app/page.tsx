"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  History,
  ArrowRight,
  FileText,
  Clock,
  FolderOpen,
  Search,
  BookOpen,
  Sparkles,
} from "lucide-react";
import { useLegalCodes } from "@/hooks/use-legal-codes";
import { useExpedienteContext } from "@/contexts/expediente-context";
import { useRecentArticles } from "@/hooks/use-recent-articles";
import {
  type PracticeArea,
  classifyLaw,
} from "@/lib/practice-areas";
import {
  type JurisdictionTier,
  getJurisdictionTier,
} from "@/lib/jurisdictions";
import { QuickActionsBar } from "@/components/dashboard/quick-actions-bar";
import { FollowedLawsCard } from "@/components/dashboard/followed-laws-card";
import { RecentJurisprudenciaCard } from "@/components/dashboard/recent-jurisprudencia-card";
import { TopicsCard } from "@/components/dashboard/topics-card";
import { LegislationBrowser } from "@/components/dashboard/legislation-browser";
import { OnboardingWizard } from "@/components/onboarding-wizard";

type RecentChange = {
  id: string;
  changeType: "added" | "modified" | "unknown";
  versionNumber: number;
  detectedAt: string;
  article: {
    id: string;
    articleNum: string;
    codeId: string;
  };
};

const CHANGE_LABELS: Record<string, string> = {
  added: "Nuevo",
  modified: "Modificado",
  unknown: "Cambio detectado",
};

export default function AppPage() {
  const { codes, loading: codesLoading } = useLegalCodes();
  const { activeCase, cases } = useExpedienteContext();
  const { recentArticles } = useRecentArticles();
  const [recentChanges, setRecentChanges] = useState<RecentChange[]>([]);
  const [changesLoading, setChangesLoading] = useState(true);
  const [selectedAreas, setSelectedAreas] = useState<PracticeArea[]>([]);
  const [jurisdictionTab, setJurisdictionTab] = useState<JurisdictionTier | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const [showOnboarding, setShowOnboarding] = useState(false);

  // Show onboarding only once (client-side only, after hydration)
  useEffect(() => {
    const done = localStorage.getItem("neonomos_onboarding_done");
    if (!done) {
      const timer = setTimeout(() => setShowOnboarding(true), 500);
      return () => clearTimeout(timer);
    }
  }, []);

  // Fetch recent changes
  useEffect(() => {
    let cancelled = false;
    fetch("/api/cambios?limit=5")
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) setRecentChanges(data.changes || []);
      })
      .catch(() => {
        if (!cancelled) setRecentChanges([]);
      })
      .finally(() => {
        if (!cancelled) setChangesLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  // Fetch unread notification count
  useEffect(() => {
    let cancelled = false;
    fetch("/api/notifications/unread-count")
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((data) => {
        if (!cancelled) setUnreadCount(data.count || 0);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Load saved practice areas
  useEffect(() => {
    let cancelled = false;
    fetch("/api/preferences")
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && Array.isArray(data.practiceAreas) && data.practiceAreas.length > 0) {
          setSelectedAreas(data.practiceAreas);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const toggleArea = useCallback((area: PracticeArea) => {
    setSelectedAreas((prev) => {
      const next = prev.includes(area)
        ? prev.filter((a) => a !== area)
        : [...prev, area];
      fetch("/api/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ practiceAreas: next }),
      }).catch(() => {});
      return next;
    });
  }, []);

  const clearAreas = useCallback(() => {
    setSelectedAreas([]);
    fetch("/api/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ practiceAreas: [] }),
    }).catch(() => {});
  }, []);

  const codeNameMap = useMemo(
    () => new Map(codes.map((c) => [c.id, c.name])),
    [codes]
  );
  const codeName = (codeId: string) => codeNameMap.get(codeId) || codeId;

  const areaCounts = useMemo(() => {
    const counts = new Map<PracticeArea, number>();
    for (const code of codes) {
      const areas = classifyLaw(code.name);
      for (const area of areas) {
        counts.set(area, (counts.get(area) ?? 0) + 1);
      }
    }
    return counts;
  }, [codes]);

  const jurisdictionCounts = useMemo(() => {
    const counts = new Map<JurisdictionTier, number>();
    for (const code of codes) {
      const tier = getJurisdictionTier(code.jurisdiction);
      counts.set(tier, (counts.get(tier) ?? 0) + 1);
    }
    return counts;
  }, [codes]);

  const topLaws = useMemo(
    () =>
      codes.map((c) => ({
        id: c.id,
        name: c.name,
        areas: classifyLaw(c.name) as PracticeArea[],
      })),
    [codes]
  );

  const isNewUser = recentArticles.length === 0 && !changesLoading;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <h1 className="sr-only">Panel de Neonomos</h1>

      {/* Onboarding wizard */}
      <OnboardingWizard
        open={showOnboarding}
        onClose={() => setShowOnboarding(false)}
        topLaws={topLaws}
      />

      {/* S0: Onboarding — only for new users */}
      {isNewUser && (
        <Card className="border-primary/30 bg-gradient-to-br from-primary/5 via-transparent to-primary/3">
          <CardContent className="py-6">
            <div className="flex items-start gap-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                <Sparkles className="h-5 w-5 text-primary" />
              </div>
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-semibold">Bienvenido a Neonomos</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Tu plataforma de navegacion normativa. Aqui tienes como empezar:
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Link
                    href="/app/buscar"
                    className="flex items-start gap-3 rounded-lg border bg-background p-3 transition-colors hover:border-primary/50"
                  >
                    <Search className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div>
                      <p className="text-sm font-medium">Buscar articulos</p>
                      <p className="text-xs text-muted-foreground">
                        Busca por concepto juridico en toda la legislacion
                      </p>
                    </div>
                  </Link>
                  <Link
                    href="/app/buscar?codeId="
                    className="flex items-start gap-3 rounded-lg border bg-background p-3 transition-colors hover:border-primary/50"
                  >
                    <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div>
                      <p className="text-sm font-medium">Explorar codigos</p>
                      <p className="text-xs text-muted-foreground">
                        Navega la estructura jerarquica de cualquier ley
                      </p>
                    </div>
                  </Link>
                  <Link
                    href="/app/expedientes"
                    className="flex items-start gap-3 rounded-lg border bg-background p-3 transition-colors hover:border-primary/50"
                  >
                    <FolderOpen className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div>
                      <p className="text-sm font-medium">Mis expedientes</p>
                      <p className="text-xs text-muted-foreground">
                        Organiza articulos y notas por caso
                      </p>
                    </div>
                  </Link>
                </div>
                <p className="text-xs text-muted-foreground">
                  Usa <kbd className="rounded border bg-muted px-1.5 py-0.5 text-[10px] font-mono">Cmd+K</kbd> para buscar rapidamente desde cualquier pantalla.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* S1: Quick Actions Bar */}
      <QuickActionsBar
        activeCase={activeCase ? { id: activeCase.id, name: activeCase.name } : null}
        casesCount={cases.length}
        unreadCount={unreadCount}
      />

      {/* S2: Actividad Personalizada — 3 columns */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {/* Recent Activity */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Clock className="h-4 w-4 text-muted-foreground" />
              Actividad Reciente
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            {recentArticles.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">
                Tus articulos visitados apareceran aqui
              </p>
            ) : (
              recentArticles.slice(0, 5).map((art) => (
                <Link
                  key={art.id}
                  href={`/app/articulo/${art.id}`}
                  className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent transition-colors"
                >
                  <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="font-medium">Art. {art.articleNum}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    — {art.codeName}
                  </span>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        {/* Latest Changes */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-sm">
                <History className="h-4 w-4 text-muted-foreground" />
                Cambios Detectados
              </CardTitle>
              <Link href="/app/cambios">
                <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs">
                  Ver todos
                  <ArrowRight className="h-3 w-3" />
                </Button>
              </Link>
            </div>
          </CardHeader>
          <CardContent className="space-y-1">
            {changesLoading ? (
              <div className="space-y-2" role="status" aria-busy="true">
                <span className="sr-only">Cargando cambios recientes...</span>
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-8 animate-pulse rounded bg-muted" />
                ))}
              </div>
            ) : recentChanges.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">
                No hay cambios detectados aun
              </p>
            ) : (
              recentChanges.map((change) => (
                <Link
                  key={change.id}
                  href={`/app/articulo/${change.article.id}`}
                  className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent transition-colors"
                >
                  <Badge
                    variant={change.changeType === "added" ? "default" : "secondary"}
                    className="text-[10px] px-1.5 py-0"
                  >
                    {CHANGE_LABELS[change.changeType] || "Cambio detectado"}
                  </Badge>
                  <span className="font-medium">
                    Art. {change.article.articleNum}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {codeName(change.article.codeId)}
                  </span>
                  <span className="ml-auto text-[10px] text-muted-foreground">
                    {new Date(change.detectedAt).toLocaleDateString("es-MX", {
                      month: "short",
                      day: "numeric",
                    })}
                  </span>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        {/* Followed Laws */}
        <FollowedLawsCard />
      </div>

      {/* S3: Descubrimiento — 2 columns */}
      <div className="grid gap-4 md:grid-cols-2">
        <RecentJurisprudenciaCard />
        <TopicsCard />
      </div>

      {/* S4: Legislacion Disponible */}
      <LegislationBrowser
        codes={codes}
        loading={codesLoading}
        selectedAreas={selectedAreas}
        jurisdictionTab={jurisdictionTab}
        onToggleArea={toggleArea}
        onClearAreas={clearAreas}
        onSetJurisdiction={setJurisdictionTab}
        areaCounts={areaCounts}
        jurisdictionCounts={jurisdictionCounts}
      />
    </div>
  );
}
