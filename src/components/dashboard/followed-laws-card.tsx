"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Bell, Search } from "lucide-react";
import { useLegalCodes } from "@/hooks/use-legal-codes";

type Follow = {
  id: string;
  codeId: string;
  articleId: string | null;
  createdAt: string;
};

export function FollowedLawsCard() {
  const { codes } = useLegalCodes();
  const [follows, setFollows] = useState<Follow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/follows")
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((data: Follow[]) => {
        if (!cancelled) setFollows(data);
      })
      .catch(() => {
        if (!cancelled) setFollows([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  const codeNameMap = new Map(codes.map((c) => [c.id, c.name]));

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Bell className="h-4 w-4 text-muted-foreground" />
          Leyes Seguidas
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-1">
        {loading ? (
          <div className="space-y-2" role="status" aria-busy="true">
            <span className="sr-only">Cargando leyes seguidas...</span>
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-8 animate-pulse rounded bg-muted" />
            ))}
          </div>
        ) : follows.length === 0 ? (
          <div className="py-4 text-center">
            <p className="text-xs text-muted-foreground">
              Sigue leyes para recibir alertas de cambios
            </p>
            <Link
              href="/app/buscar"
              className="mt-2 inline-flex items-center gap-1 text-xs text-primary hover:underline"
            >
              <Search className="h-3 w-3" />
              Explorar legislacion
            </Link>
          </div>
        ) : (
          follows.slice(0, 5).map((follow) => (
            <Link
              key={follow.id}
              href={`/app/buscar?codeId=${follow.codeId}`}
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-accent"
            >
              <Bell className="h-3.5 w-3.5 shrink-0 text-primary/60" />
              <span className="truncate">
                {codeNameMap.get(follow.codeId) || follow.codeId}
              </span>
            </Link>
          ))
        )}
      </CardContent>
    </Card>
  );
}
