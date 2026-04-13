"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ArrowUpRight,
  ArrowDownLeft,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { translateRelationType } from "@/lib/legal-text-utils";
import { useTrackEvent } from "@/hooks/use-track-event";
import type { ArticleRelation } from "@/types";

export function RelationsSection({ relations, articleId }: { relations: ArticleRelation[]; articleId?: string }) {
  const [expanded, setExpanded] = useState(false);
  const trackEvent = useTrackEvent();

  const { outgoing, incoming, outGroups, inGroups } = useMemo(() => {
    const out = relations.filter((r) => r.direction === "outgoing");
    const inc = relations.filter((r) => r.direction === "incoming");

    const groupByType = (rels: ArticleRelation[]) => {
      const groups: Record<string, ArticleRelation[]> = {};
      for (const r of rels) {
        const key = translateRelationType(r.relationType);
        (groups[key] ??= []).push(r);
      }
      return groups;
    };

    return {
      outgoing: out,
      incoming: inc,
      outGroups: groupByType(out),
      inGroups: groupByType(inc),
    };
  }, [relations]);

  const totalRels = relations.length;
  const COLLAPSE_THRESHOLD = 4;
  const shouldCollapse = totalRels > COLLAPSE_THRESHOLD;
  const visibleOutgoing = expanded ? outgoing : outgoing.slice(0, 4);
  const visibleIncoming = expanded
    ? incoming
    : incoming.slice(0, Math.max(0, 4 - visibleOutgoing.length));

  const renderGroup = (
    label: string,
    icon: React.ReactNode,
    groups: Record<string, ArticleRelation[]>,
    visible: ArticleRelation[]
  ) => {
    const visibleIds = new Set(visible.map((r) => r.id));
    const visibleGroups: Record<string, ArticleRelation[]> = {};
    for (const [type, rels] of Object.entries(groups)) {
      const filtered = rels.filter((r) => visibleIds.has(r.id));
      if (filtered.length > 0) visibleGroups[type] = filtered;
    }
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          {icon}
          {label}
          <span className="text-muted-foreground/60">
            ({Object.values(groups).reduce((sum, r) => sum + r.length, 0)})
          </span>
        </div>
        {Object.keys(visibleGroups).length === 0 && (
          <p className="pl-1 text-xs text-muted-foreground/50">
            Ninguna referencia detectada
          </p>
        )}
        {Object.entries(visibleGroups).map(([type, rels]) => (
          <div key={type} className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground/70 pl-1">
              {type}
            </p>
            <div className="grid gap-1.5">
              {rels.map((rel) => (
                <Link
                  key={rel.id}
                  href={`/app/articulo/${rel.targetArticleId}`}
                  className="group flex items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors hover:border-primary/30 hover:bg-muted/50"
                  onClick={() =>
                    trackEvent("relation_click", {
                      fromArticleId: articleId,
                      toArticleId: rel.targetArticleId,
                      relationType: rel.relationType,
                      direction: rel.direction,
                    })
                  }
                >
                  <Badge
                    variant="secondary"
                    className="mt-0.5 shrink-0 font-mono text-xs"
                  >
                    Art. {rel.targetArticleNum}
                  </Badge>
                  <div className="min-w-0 flex-1">
                    {rel.snippet && (
                      <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground group-hover:text-foreground/70">
                        {rel.snippet}
                      </p>
                    )}
                    {!rel.snippet && rel.context && (
                      <p className="line-clamp-1 text-xs text-muted-foreground">
                        {rel.context}
                      </p>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold">
          Referencias normativas
          <span className="ml-2 text-sm font-normal text-muted-foreground">
            ({totalRels})
          </span>
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Articulos que se mencionan en este texto o que hacen referencia a el.
        </p>
      </div>

      <div className="space-y-6">
        {renderGroup(
          "Este articulo remite a",
          <ArrowUpRight className="h-3.5 w-3.5" />,
          outGroups,
          visibleOutgoing
        )}
        {renderGroup(
          "Articulos que refieren a este",
          <ArrowDownLeft className="h-3.5 w-3.5" />,
          inGroups,
          visibleIncoming
        )}
      </div>

      {shouldCollapse && (
        <Button
          variant="ghost"
          size="sm"
          className="w-full gap-1.5 text-xs text-muted-foreground"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              Mostrar menos
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              Ver todas ({totalRels} relaciones)
            </>
          )}
        </Button>
      )}
    </div>
  );
}
