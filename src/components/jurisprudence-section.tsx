"use client";

import { useState, useCallback } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Scale, ChevronDown, ExternalLink } from "lucide-react";
import { useTrackEvent } from "@/hooks/use-track-event";
import type { LinkedTesis, LinkedCidhCase } from "@/types";

interface JurisprudenceSectionProps {
  tesis: LinkedTesis[];
  cidh: LinkedCidhCase[];
  articleId?: string;
}

function getTesisBadgeVariant(tipo: string): "default" | "secondary" {
  return tipo.toLowerCase().includes("jurisprudencia") ? "default" : "secondary";
}

function RelevanceBar({ score }: { score: number }) {
  return (
    <div className="h-1 w-full rounded-full bg-muted">
      <div
        className="h-1 rounded-full bg-primary/60"
        style={{ width: `${Math.min(score * 100, 100)}%` }}
      />
    </div>
  );
}

export function JurisprudenceSection({ tesis, cidh, articleId }: JurisprudenceSectionProps) {
  const [expanded, setExpanded] = useState(false);
  const trackEvent = useTrackEvent();

  const handleTesisClick = useCallback(
    (tesisId: string, tipo: string) => {
      trackEvent("juris_click", {
        articleId,
        jurisprudenceId: tesisId,
        tipo,
        source: "article_view",
      });
    },
    [trackEvent, articleId]
  );

  const handleCidhClick = useCallback(
    (cidhId: string) => {
      trackEvent("juris_click", {
        articleId,
        jurisprudenceId: cidhId,
        tipo: "cidh",
        source: "article_view",
      });
    },
    [trackEvent, articleId]
  );

  if (tesis.length === 0 && cidh.length === 0) {
    return null;
  }

  const INITIAL_TESIS_COUNT = 2;
  const visibleTesis = expanded ? tesis : tesis.slice(0, INITIAL_TESIS_COUNT);
  const hasMoreTesis = tesis.length > INITIAL_TESIS_COUNT;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <Scale className="h-4 w-4" />
          Jurisprudencia vinculada
          <span className="text-sm font-normal text-muted-foreground">
            ({tesis.length + cidh.length})
          </span>
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Tesis y casos internacionales relacionados con este articulo.
        </p>
      </div>

      {/* Tesis section */}
      {tesis.length > 0 && (
        <div className="space-y-2">
          {visibleTesis.map((t) => (
            <Card key={t.id} className="transition-colors hover:border-primary/30">
              <CardContent className="space-y-2 p-4">
                <div className="flex items-start gap-2">
                  <Badge variant={getTesisBadgeVariant(t.tipo)} className="shrink-0 text-xs">
                    {t.tipo}
                  </Badge>
                  <p className="line-clamp-2 flex-1 text-sm leading-snug">
                    {t.rubro}
                  </p>
                </div>
                {(t.epoca || t.instancia) && (
                  <p className="text-xs text-muted-foreground">
                    {[t.epoca, t.instancia].filter(Boolean).join(" · ")}
                  </p>
                )}
                <RelevanceBar score={t.relevanceScore} />
                <div className="flex justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1.5 text-xs"
                    asChild
                    onClick={() => handleTesisClick(t.id, t.tipo)}
                  >
                    <Link href={`/app/jurisprudencia/tesis/${t.id}`}>
                      Ver completa
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}

          {hasMoreTesis && !expanded && (
            <Button
              variant="ghost"
              size="sm"
              className="w-full gap-1.5 text-xs text-muted-foreground"
              onClick={() => setExpanded(true)}
            >
              <ChevronDown className="h-3.5 w-3.5" />
              Ver mas ({tesis.length - INITIAL_TESIS_COUNT} tesis mas)
            </Button>
          )}
        </div>
      )}

      {/* CIDH section */}
      {cidh.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium text-muted-foreground">
            Casos CIDH
          </h3>
          {cidh.map((c) => (
            <Card key={c.id} className="transition-colors hover:border-primary/30">
              <CardContent className="space-y-2 p-4">
                <p className="text-sm font-medium leading-snug">
                  {c.caseName}
                </p>
                <div className="flex items-center gap-2">
                  {c.country && (
                    <Badge variant="secondary" className="text-xs">
                      {c.country}
                    </Badge>
                  )}
                  {c.caseType && (
                    <span className="text-xs text-muted-foreground">
                      {c.caseType}
                    </span>
                  )}
                </div>
                <RelevanceBar score={c.relevanceScore} />
                <div className="flex justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1.5 text-xs"
                    asChild
                    onClick={() => handleCidhClick(c.id)}
                  >
                    <Link href={`/app/jurisprudencia/cidh/${c.id}`}>
                      Ver caso
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
