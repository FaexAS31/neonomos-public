"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Scale, ArrowRight } from "lucide-react";

type Tesis = {
  id: string;
  tipo: string;
  rubro: string;
  epoca: string | null;
};

export function RecentJurisprudenciaCard() {
  const [tesis, setTesis] = useState<Tesis[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/jurisprudencia?limit=5&tab=tesis")
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((data) => {
        if (!cancelled) setTesis(data.tesis || []);
      })
      .catch(() => {
        if (!cancelled) setTesis([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  if (!loading && tesis.length === 0) return null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Scale className="h-4 w-4 text-muted-foreground" />
          Jurisprudencia Reciente
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-1">
        {loading ? (
          <div className="space-y-2" role="status" aria-busy="true">
            <span className="sr-only">Cargando jurisprudencia...</span>
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-8 animate-pulse rounded bg-muted" />
            ))}
          </div>
        ) : (
          <>
            {tesis.map((t) => (
              <Link
                key={t.id}
                href={`/app/jurisprudencia/tesis/${t.id}`}
                className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-accent"
              >
                <Badge
                  variant={t.tipo === "Jurisprudencia" ? "default" : "secondary"}
                  className="shrink-0 text-[10px] px-1.5 py-0"
                >
                  {t.tipo === "Jurisprudencia" ? "J" : "TA"}
                </Badge>
                <span className="truncate text-xs">{t.rubro}</span>
              </Link>
            ))}
            <Link
              href="/app/jurisprudencia"
              className="mt-2 flex items-center justify-end gap-1 text-xs text-primary hover:underline"
            >
              Explorar jurisprudencia
              <ArrowRight className="h-3 w-3" />
            </Link>
          </>
        )}
      </CardContent>
    </Card>
  );
}
