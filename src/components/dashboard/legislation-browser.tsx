"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ChevronRight, FileText, Search, Check, X } from "lucide-react";
import type { LegalCodeOption } from "@/hooks/use-legal-codes";
import {
  type PracticeArea,
  PRACTICE_AREA_LABELS,
  classifyLaw,
} from "@/lib/practice-areas";
import {
  type JurisdictionTier,
  JURISDICTION_TIER_ORDER,
  JURISDICTION_TIER_LABELS,
  getJurisdictionTier,
} from "@/lib/jurisdictions";
import {
  DOCUMENT_CATEGORY_LABELS,
  DOCUMENT_CATEGORY_ORDER,
  type DocumentCategory,
} from "@/types";

type LegislationBrowserProps = {
  codes: LegalCodeOption[];
  loading: boolean;
  selectedAreas: PracticeArea[];
  jurisdictionTab: JurisdictionTier | null;
  onToggleArea: (area: PracticeArea) => void;
  onClearAreas: () => void;
  onSetJurisdiction: (tier: JurisdictionTier | null) => void;
  areaCounts: Map<PracticeArea, number>;
  jurisdictionCounts: Map<JurisdictionTier, number>;
};

const DEFAULT_OPEN: Set<DocumentCategory> = new Set(["codigo", "ley"]);

export function LegislationBrowser({
  codes,
  loading,
  selectedAreas,
  jurisdictionTab,
  onToggleArea,
  onClearAreas,
  onSetJurisdiction,
  areaCounts,
  jurisdictionCounts,
}: LegislationBrowserProps) {
  const [searchText, setSearchText] = useState("");
  const [openCategories, setOpenCategories] = useState<Set<DocumentCategory>>(
    () => new Set(DEFAULT_OPEN)
  );

  const hasFilter = searchText.trim().length > 0 || selectedAreas.length > 0 || jurisdictionTab !== null;

  // Filter codes
  const visibleCodes = useMemo(() => {
    const query = searchText.trim().toLowerCase();
    return codes.filter((c) => {
      if (jurisdictionTab && getJurisdictionTier(c.jurisdiction) !== jurisdictionTab) return false;
      if (selectedAreas.length > 0) {
        const areas = classifyLaw(c.name);
        if (!areas.some((a) => selectedAreas.includes(a))) return false;
      }
      if (query && !c.name.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [codes, jurisdictionTab, selectedAreas, searchText]);

  // Group by category
  const grouped = useMemo(() => {
    const map = new Map<DocumentCategory, LegalCodeOption[]>();
    for (const category of DOCUMENT_CATEGORY_ORDER) {
      const items = visibleCodes.filter((c) => c.codeType === category);
      if (items.length > 0) map.set(category, items);
    }
    return map;
  }, [visibleCodes]);

  // When filter is active, auto-expand all categories with results
  const effectiveOpen = useMemo(() => {
    if (hasFilter) {
      return new Set(grouped.keys());
    }
    return openCategories;
  }, [hasFilter, grouped, openCategories]);

  const toggleCategory = (cat: DocumentCategory) => {
    if (hasFilter) return; // don't toggle when filtering
    setOpenCategories((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  return (
    <div>
      {/* Header + search */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold">Legislacion Disponible</h2>
          {!loading && (
            <span className="text-xs text-muted-foreground">
              {visibleCodes.length !== codes.length
                ? `${visibleCodes.length} de ${codes.length}`
                : codes.length}{" "}
              documentos
            </span>
          )}
        </div>
        <div className="relative max-w-xs w-full sm:w-auto">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Filtrar por nombre..."
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            className="h-8 pl-8 text-sm"
          />
        </div>
      </div>

      {/* Jurisdiction pills */}
      {!loading && codes.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar por jurisdiccion">
          <button
            onClick={() => onSetJurisdiction(null)}
            aria-pressed={jurisdictionTab === null}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              jurisdictionTab === null
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground"
            }`}
          >
            {jurisdictionTab === null && <Check className="h-3 w-3" aria-hidden="true" />}
            Todos
            <span className="text-[10px] opacity-70">{codes.length}</span>
          </button>
          {JURISDICTION_TIER_ORDER.map((tier) => {
            const count = jurisdictionCounts.get(tier) ?? 0;
            if (count === 0) return null;
            const isSelected = jurisdictionTab === tier;
            return (
              <button
                key={tier}
                onClick={() => onSetJurisdiction(isSelected ? null : tier)}
                aria-pressed={isSelected}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  isSelected
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground"
                }`}
              >
                {isSelected && <Check className="h-3 w-3" aria-hidden="true" />}
                {JURISDICTION_TIER_LABELS[tier]}
                <span className="text-[10px] opacity-70">{count}</span>
              </button>
            );
          })}
          {jurisdictionTab && (
            <button
              onClick={() => onSetJurisdiction(null)}
              className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              <X className="h-3 w-3" />
              Limpiar
            </button>
          )}
        </div>
      )}

      {/* Practice area chips */}
      {loading ? (
        <div className="mb-4 flex flex-wrap items-center gap-2" role="status" aria-busy="true">
          <span className="sr-only">Cargando areas de practica...</span>
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-7 w-20 animate-pulse rounded-full bg-muted" />
          ))}
        </div>
      ) : codes.length > 0 ? (
        <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar por area de practica">
          {(Object.keys(PRACTICE_AREA_LABELS) as PracticeArea[]).map((area) => {
            const count = areaCounts.get(area) ?? 0;
            if (count === 0) return null;
            const isSelected = selectedAreas.includes(area);
            return (
              <button
                key={area}
                onClick={() => onToggleArea(area)}
                aria-pressed={isSelected}
                aria-label={`${PRACTICE_AREA_LABELS[area]}, ${count} leyes${isSelected ? ", seleccionado" : ""}`}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  isSelected
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground"
                }`}
              >
                {isSelected && <Check className="h-3 w-3" aria-hidden="true" />}
                {PRACTICE_AREA_LABELS[area]}
                <span className="text-[10px] opacity-70">{count}</span>
              </button>
            );
          })}
          {selectedAreas.length > 0 && (
            <button
              onClick={onClearAreas}
              className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              <X className="h-3 w-3" />
              Limpiar
            </button>
          )}
        </div>
      ) : null}

      {/* Collapsible grid */}
      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-busy="true">
          <span className="sr-only">Cargando legislacion...</span>
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-10 animate-pulse rounded bg-muted" />
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {DOCUMENT_CATEGORY_ORDER.map((category) => {
            const items = grouped.get(category);
            if (!items) return null;
            const isOpen = effectiveOpen.has(category);
            return (
              <Collapsible
                key={category}
                open={isOpen}
                onOpenChange={() => toggleCategory(category)}
              >
                <CollapsibleTrigger className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm font-semibold text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
                  <ChevronRight
                    className={`h-4 w-4 shrink-0 transition-transform ${isOpen ? "rotate-90" : ""}`}
                  />
                  {DOCUMENT_CATEGORY_LABELS[category]}
                  <span className="font-normal text-xs">({items.length})</span>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <div className="mt-1 grid gap-0.5 sm:grid-cols-2 lg:grid-cols-3">
                    {items.map((code) => (
                      <Link
                        key={code.id}
                        href={`/app/buscar?codeId=${code.id}`}
                        className="flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors hover:bg-accent"
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0 text-primary/60" />
                        <span className="truncate">{code.name}</span>
                        <Badge
                          variant="secondary"
                          className="ml-auto shrink-0 text-[10px]"
                        >
                          {code.articleCount}
                        </Badge>
                      </Link>
                    ))}
                  </div>
                </CollapsibleContent>
              </Collapsible>
            );
          })}
          {grouped.size === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No se encontraron leyes con los filtros aplicados
            </p>
          )}
        </div>
      )}
    </div>
  );
}
