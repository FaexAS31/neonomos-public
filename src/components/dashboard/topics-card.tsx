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
import { BookOpen, ArrowRight } from "lucide-react";

type TopicNode = {
  id: string;
  name: string;
  slug: string;
  practiceArea: string | null;
  depth: number;
  articleCount: number;
};

export function TopicsCard() {
  const [topics, setTopics] = useState<TopicNode[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/temas")
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((data) => {
        if (!cancelled) {
          const root = (data.topics || []).filter(
            (t: TopicNode) => t.depth === 0
          );
          setTopics(root);
        }
      })
      .catch(() => {
        if (!cancelled) setTopics([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  // Hide entirely if no topics
  if (!loading && topics.length === 0) return null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <BookOpen className="h-4 w-4 text-muted-foreground" />
          Temas Juridicos
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-1">
        {loading ? (
          <div className="space-y-2" role="status" aria-busy="true">
            <span className="sr-only">Cargando temas...</span>
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-8 animate-pulse rounded bg-muted" />
            ))}
          </div>
        ) : (
          <>
            {topics.slice(0, 8).map((t) => (
              <Link
                key={t.id}
                href={`/app/temas/${t.slug}`}
                className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-accent"
              >
                <span className="truncate">{t.name}</span>
                {t.practiceArea && (
                  <Badge
                    variant="outline"
                    className="ml-auto shrink-0 text-[10px] px-1.5 py-0"
                  >
                    {t.practiceArea}
                  </Badge>
                )}
                {t.articleCount > 0 && (
                  <span className="shrink-0 text-[10px] text-muted-foreground">
                    {t.articleCount}
                  </span>
                )}
              </Link>
            ))}
            <Link
              href="/app/temas"
              className="mt-2 flex items-center justify-end gap-1 text-xs text-primary hover:underline"
            >
              Ver todos los temas
              <ArrowRight className="h-3 w-3" />
            </Link>
          </>
        )}
      </CardContent>
    </Card>
  );
}
