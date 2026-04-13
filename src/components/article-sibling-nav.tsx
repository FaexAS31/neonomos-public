"use client";

import { useEffect, useReducer } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Sibling {
  id: string;
  articleNum: string;
}

type SiblingState = { prev: Sibling | null; next: Sibling | null };
type SiblingAction =
  | { type: "reset" }
  | { type: "loaded"; prev: Sibling | null; next: Sibling | null };

function siblingReducer(_state: SiblingState, action: SiblingAction): SiblingState {
  switch (action.type) {
    case "reset":
      return { prev: null, next: null };
    case "loaded":
      return { prev: action.prev, next: action.next };
  }
}

interface ArticleSiblingNavProps {
  articleId: string;
}

export function ArticleSiblingNav({ articleId }: ArticleSiblingNavProps) {
  const [{ prev, next }, dispatch] = useReducer(siblingReducer, { prev: null, next: null });

  useEffect(() => {
    let cancelled = false;
    dispatch({ type: "reset" });

    fetch(`/api/articulos/${articleId}/siblings`)
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) {
          dispatch({ type: "loaded", prev: data.prev || null, next: data.next || null });
        }
      })
      .catch(() => {
        if (!cancelled) dispatch({ type: "reset" });
      });

    return () => {
      cancelled = true;
    };
  }, [articleId]);

  if (!prev && !next) return null;

  return (
    <div className="flex items-center justify-between border-t pt-4">
      {prev ? (
        <Button variant="ghost" size="sm" asChild className="gap-1 text-xs">
          <Link href={`/app/articulo/${prev.id}`}>
            <ChevronLeft className="h-3.5 w-3.5" />
            Art. {prev.articleNum}
          </Link>
        </Button>
      ) : (
        <span />
      )}
      {next ? (
        <Button variant="ghost" size="sm" asChild className="ml-auto gap-1 text-xs">
          <Link href={`/app/articulo/${next.id}`}>
            Art. {next.articleNum}
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </Button>
      ) : (
        <span />
      )}
    </div>
  );
}
