"use client";

import { useState, memo, useCallback } from "react";
import Link from "next/link";
import { ChevronRight, Circle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useHierarchy } from "@/hooks/use-hierarchy";
import { useLegalCodes } from "@/hooks/use-legal-codes";
import { FollowButton } from "@/components/follow-button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { HierarchyNode } from "@/types";
import { DOCUMENT_CATEGORY_LABELS, DOCUMENT_CATEGORY_ORDER } from "@/types";
import {
  JURISDICTION_TIER_ORDER,
  JURISDICTION_TIER_LABELS,
  getJurisdictionTier,
} from "@/lib/jurisdictions";

const TreeItem = memo(function TreeItem({ node, depth = 0 }: { node: HierarchyNode; depth?: number }) {
  const hasChildren = node.children && node.children.length > 0;
  const isArticle = node.type === "article";
  // Lazy mount: only render children after the node is opened once
  const [mounted, setMounted] = useState(false);

  const handleOpenChange = useCallback((open: boolean) => {
    if (open && !mounted) setMounted(true);
  }, [mounted]);

  if (isArticle) {
    return (
      <li role="treeitem" aria-selected={false}>
        <Link
          href={`/app/articulo/${node.articleId}`}
          className={cn(
            "flex items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-accent",
            "transition-colors min-w-0"
          )}
          style={{ paddingLeft: `${depth * 12 + 8}px` }}
        >
          <span className="truncate">{node.label}</span>
          {node.hasRelations && (
            <Circle className="h-1.5 w-1.5 shrink-0 fill-primary text-primary" aria-hidden="true" />
          )}
        </Link>
      </li>
    );
  }

  return (
    <li role="treeitem" aria-selected={false}>
      <Collapsible onOpenChange={handleOpenChange}>
        <CollapsibleTrigger
          className={cn(
            "flex w-full items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium hover:bg-accent",
            "transition-colors text-left group min-w-0"
          )}
          style={{ paddingLeft: `${depth * 12 + 8}px` }}
        >
          <ChevronRight className="h-3.5 w-3.5 shrink-0 transition-transform group-data-[state=open]:rotate-90" aria-hidden="true" />
          <span className="truncate">{node.label}</span>
        </CollapsibleTrigger>
        {hasChildren && mounted && (
          <CollapsibleContent>
            <ul role="group">
              {node.children!.map((child) => (
                <TreeItem key={child.id} node={child} depth={depth + 1} />
              ))}
            </ul>
          </CollapsibleContent>
        )}
      </Collapsible>
    </li>
  );
});

export function TreeNavigation() {
  const { codes, loading: codesLoading } = useLegalCodes();
  const [codeId, setCodeId] = useState("");

  const effectiveCodeId = codeId || codes[0]?.id || "";
  const { tree, loading, error } = useHierarchy(effectiveCodeId);

  return (
    <nav className="space-y-1 min-w-0 overflow-hidden" aria-label="Navegación de artículos">
      <div className="px-1 pb-2">
        {codesLoading ? (
          <div className="h-7 animate-pulse rounded bg-muted" />
        ) : (
          <div className="flex items-center gap-1">
          <select
            value={effectiveCodeId}
            onChange={(e) => setCodeId(e.target.value)}
            aria-label="Seleccionar código legal"
            className="min-w-0 flex-1 rounded-md border border-input bg-background px-2 py-1 text-xs ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
          >
            {JURISDICTION_TIER_ORDER.map((tier) => {
              const tierCodes = codes.filter(
                (c) => getJurisdictionTier(c.jurisdiction) === tier
              );
              if (tierCodes.length === 0) return null;
              return DOCUMENT_CATEGORY_ORDER.map((category) => {
                const group = tierCodes.filter(
                  (c) => c.codeType === category
                );
                if (group.length === 0) return null;
                return (
                  <optgroup
                    key={`${tier}-${category}`}
                    label={`${JURISDICTION_TIER_LABELS[tier]} — ${DOCUMENT_CATEGORY_LABELS[category]}`}
                  >
                    {group.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.name}
                      </option>
                    ))}
                  </optgroup>
                );
              });
            })}
          </select>
          {effectiveCodeId && <FollowButton codeId={effectiveCodeId} />}
          </div>
        )}
      </div>

      {loading && (
        <div className="space-y-2 p-2" role="status" aria-busy="true">
          <span className="sr-only">Cargando estructura...</span>
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="h-6 animate-pulse rounded bg-muted"
            />
          ))}
        </div>
      )}

      {error && (
        <p className="p-4 text-sm text-muted-foreground">
          Error al cargar la estructura
        </p>
      )}

      {!loading && !error && tree.length === 0 && (
        <p className="p-4 text-sm text-muted-foreground">
          No hay artículos cargados para este código
        </p>
      )}

      {!loading && !error && tree.length > 0 && (
        <ul role="tree" aria-label={codes.find((o) => o.id === effectiveCodeId)?.name ?? "Artículos"} className="overflow-hidden">
          {tree.map((node) => (
            <TreeItem key={node.id} node={node} />
          ))}
        </ul>
      )}
    </nav>
  );
}
