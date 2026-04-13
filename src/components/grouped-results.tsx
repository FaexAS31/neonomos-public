"use client";

import { useMemo, useState, useCallback } from "react";
import Link from "next/link";
import { Pin, PinOff, BookOpen, Scale, Bookmark, BookmarkCheck, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useExpedienteContext } from "@/contexts/expediente-context";
import { classifyLaw, PRACTICE_AREA_LABELS } from "@/lib/practice-areas";
import {
  type JurisdictionTier,
  JURISDICTION_TIER_ORDER,
  JURISDICTION_TIER_LABELS,
  getJurisdictionTier,
  getJurisdictionShortLabel,
} from "@/lib/jurisdictions";
import type { SearchResult } from "@/types";

interface GroupedResultsProps {
  results: SearchResult[];
  pinnedIds: Set<string>;
  onPin: (result: SearchResult) => void;
  onUnpin: (articleId: string) => void;
}

interface ResultGroup {
  codeName: string;
  codeId: string;
  jurisdiction: string;
  results: SearchResult[];
}

interface TierGroup {
  tier: JurisdictionTier;
  label: string;
  codeGroups: ResultGroup[];
  totalResults: number;
}

export function GroupedResults({
  results,
  pinnedIds,
  onPin,
  onUnpin,
}: GroupedResultsProps) {
  const { activeCaseId } = useExpedienteContext();
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [collapsedTiers, setCollapsedTiers] = useState<Set<JurisdictionTier>>(new Set());

  const toggleTier = useCallback((tier: JurisdictionTier) => {
    setCollapsedTiers((prev) => {
      const next = new Set(prev);
      if (next.has(tier)) {
        next.delete(tier);
      } else {
        next.add(tier);
      }
      return next;
    });
  }, []);

  const handleSaveToExpediente = useCallback(
    async (articleId: string) => {
      if (!activeCaseId) return;
      try {
        const res = await fetch(`/api/expedientes/${activeCaseId}/articulos`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ articleId }),
        });
        if (res.ok) {
          setSavedIds((prev) => new Set(prev).add(articleId));
        }
      } catch {
        // Silently fail
      }
    },
    [activeCaseId]
  );

  const tierGroups = useMemo(() => {
    // First group by codeId
    const codeMap = new Map<string, ResultGroup>();
    for (const r of results) {
      const existing = codeMap.get(r.codeId);
      if (existing) {
        existing.results.push(r);
      } else {
        codeMap.set(r.codeId, {
          codeName: r.codeName,
          codeId: r.codeId,
          jurisdiction: r.jurisdiction,
          results: [r],
        });
      }
    }
    const codeGroups = Array.from(codeMap.values());

    // Then group by jurisdiction tier
    const tierMap = new Map<JurisdictionTier, ResultGroup[]>();
    for (const group of codeGroups) {
      const tier = getJurisdictionTier(group.jurisdiction);
      const existing = tierMap.get(tier);
      if (existing) {
        existing.push(group);
      } else {
        tierMap.set(tier, [group]);
      }
    }

    // Build ordered tier groups
    const groups: TierGroup[] = [];
    for (const tier of JURISDICTION_TIER_ORDER) {
      const tierCodes = tierMap.get(tier);
      if (!tierCodes || tierCodes.length === 0) continue;
      groups.push({
        tier,
        label: JURISDICTION_TIER_LABELS[tier],
        codeGroups: tierCodes,
        totalResults: tierCodes.reduce((s, g) => s + g.results.length, 0),
      });
    }
    return groups;
  }, [results]);

  const totalGroups = tierGroups.reduce((s, tg) => s + tg.codeGroups.length, 0);

  return (
    <div className="space-y-6">
      {/* Summary */}
      <p className="text-sm text-muted-foreground">
        {results.length} resultado{results.length !== 1 ? "s" : ""} en{" "}
        {totalGroups} ley{totalGroups !== 1 ? "es" : ""}
      </p>

      {/* Tier sections */}
      <div className="space-y-5">
        {tierGroups.map((tg) => {
          const isOpen = !collapsedTiers.has(tg.tier);
          return (
            <div key={tg.tier} className="space-y-3">
              <button
                onClick={() => toggleTier(tg.tier)}
                className="flex w-full items-center gap-2 text-left"
              >
                <ChevronRight
                  className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${
                    isOpen ? "rotate-90" : ""
                  }`}
                />
                <BookOpen className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-semibold">{tg.label}</span>
                <span className="text-[10px] text-muted-foreground">
                  ({tg.totalResults})
                </span>
              </button>

              {isOpen && (
                <div className="space-y-4 pl-6">
                  {tg.codeGroups.map((group) => (
                    <div key={group.codeId} className="space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-xs font-medium text-muted-foreground">
                          {group.codeName}
                        </h3>
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                          {getJurisdictionShortLabel(group.jurisdiction)}
                        </Badge>
                        {classifyLaw(group.codeName).map((area) => (
                          <Badge
                            key={area}
                            variant="secondary"
                            className="text-[10px] px-1.5 py-0"
                          >
                            {PRACTICE_AREA_LABELS[area]}
                          </Badge>
                        ))}
                        <span className="text-[10px] text-muted-foreground/60">
                          ({group.results.length})
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        {group.results.map((result) => {
                          const isPinned = pinnedIds.has(result.id);
                          return (
                            <div
                              key={result.id}
                              className="group flex items-start gap-2 rounded-lg border px-3 py-2.5 transition-colors hover:border-primary/30 hover:bg-muted/50"
                            >
                              <Link
                                href={`/app/articulo/${result.id}`}
                                className="min-w-0 flex-1"
                              >
                                <div className="flex items-baseline gap-2">
                                  <span className="shrink-0 text-sm font-medium">
                                    Art. {result.articleNum}
                                  </span>
                                  <Badge variant="secondary" className="text-[10px]">
                                    {result.relevance}%
                                  </Badge>
                                </div>
                                <p className="mt-0.5 text-[11px] text-muted-foreground">
                                  {[result.book, result.title, result.chapter]
                                    .filter(Boolean)
                                    .join(" / ")}
                                </p>
                                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                                  {result.content}
                                </p>
                              </Link>
                              <div className="flex shrink-0 gap-0.5">
                                {activeCaseId && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className={`h-7 w-7 ${
                                      savedIds.has(result.id)
                                        ? "text-primary"
                                        : "opacity-0 group-hover:opacity-100"
                                    }`}
                                    onClick={() => handleSaveToExpediente(result.id)}
                                    title={
                                      savedIds.has(result.id)
                                        ? "Guardado en expediente"
                                        : "Guardar en expediente"
                                    }
                                    disabled={savedIds.has(result.id)}
                                  >
                                    {savedIds.has(result.id) ? (
                                      <BookmarkCheck className="h-3.5 w-3.5" />
                                    ) : (
                                      <Bookmark className="h-3.5 w-3.5" />
                                    )}
                                  </Button>
                                )}
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className={`h-7 w-7 ${
                                    isPinned
                                      ? "text-primary"
                                      : "opacity-0 group-hover:opacity-100"
                                  }`}
                                  onClick={() =>
                                    isPinned ? onUnpin(result.id) : onPin(result)
                                  }
                                  title={isPinned ? "Quitar de fijados" : "Fijar articulo"}
                                >
                                  {isPinned ? (
                                    <PinOff className="h-3.5 w-3.5" />
                                  ) : (
                                    <Pin className="h-3.5 w-3.5" />
                                  )}
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Jurisprudence search link */}
      <Link
        href={`/app/jurisprudencia?q=${encodeURIComponent(results[0]?.content?.slice(0, 60) || "")}`}
        className="flex items-center gap-2 rounded-lg border px-4 py-3 text-sm text-muted-foreground transition-colors hover:border-primary/30 hover:bg-muted/50"
      >
        <Scale className="h-4 w-4 shrink-0" />
        <span>Buscar en jurisprudencia (SCJN y CIDH)</span>
      </Link>
    </div>
  );
}
