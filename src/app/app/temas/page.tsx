"use client";

import { Suspense } from "react";
import { useEffect, useReducer, useRef } from "react";
import Link from "next/link";
import {
  BookOpen,
  AlertCircle,
  RotateCcw,
  ChevronRight,
  Lightbulb,
  FileText,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AppBreadcrumb } from "@/components/app-breadcrumb";
import type { LegalTopicNode } from "@/types";

interface PageState {
  topics: LegalTopicNode[];
  loading: boolean;
  errorMessage: string;
}

type PageAction =
  | { type: "fetch" }
  | { type: "success"; topics: LegalTopicNode[] }
  | { type: "error"; message: string };

function reducer(state: PageState, action: PageAction): PageState {
  switch (action.type) {
    case "fetch":
      return { ...state, loading: true, errorMessage: "" };
    case "success":
      return { topics: action.topics, loading: false, errorMessage: "" };
    case "error":
      return { ...state, loading: false, errorMessage: action.message };
  }
}

function TopicCard({ topic }: { topic: LegalTopicNode }) {
  const totalConcepts = topic.conceptCount + topic.children.reduce((s, c) => s + c.conceptCount, 0);
  const totalArticles = topic.articleCount + topic.children.reduce((s, c) => s + c.articleCount, 0);

  return (
    <Card className="transition-shadow hover:shadow-md">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="text-lg">
              <Link
                href={`/app/temas/${topic.slug}`}
                className="hover:underline"
              >
                {topic.name}
              </Link>
            </CardTitle>
            {topic.description && (
              <CardDescription className="mt-1 line-clamp-2 text-xs">
                {topic.description}
              </CardDescription>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* Counts */}
        <div className="flex gap-3 text-xs text-muted-foreground">
          {totalConcepts > 0 && (
            <span className="flex items-center gap-1">
              <Lightbulb className="h-3 w-3" />
              {totalConcepts} concepto{totalConcepts !== 1 ? "s" : ""}
            </span>
          )}
          {totalArticles > 0 && (
            <span className="flex items-center gap-1">
              <FileText className="h-3 w-3" />
              {totalArticles} articulo{totalArticles !== 1 ? "s" : ""}
            </span>
          )}
        </div>

        {/* Subtopics */}
        {topic.children.length > 0 && (
          <div className="space-y-1">
            {topic.children.map((child) => (
              <Link
                key={child.slug}
                href={`/app/temas/${child.slug}`}
                className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted"
              >
                <ChevronRight className="h-3 w-3 text-muted-foreground" />
                <span className="flex-1">{child.name}</span>
                {child.conceptCount > 0 && (
                  <Badge variant="secondary" className="text-[10px]">
                    {child.conceptCount}
                  </Badge>
                )}
              </Link>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function TemasContent() {
  const abortRef = useRef<AbortController | null>(null);

  const [state, dispatch] = useReducer(reducer, {
    topics: [],
    loading: true,
    errorMessage: "",
  });

  useEffect(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    dispatch({ type: "fetch" });

    fetch("/api/temas", { signal: controller.signal })
      .then((res) => {
        if (!res.ok) {
          if (res.status === 429) throw new Error("Demasiadas solicitudes. Intenta en un momento.");
          if (res.status === 401) throw new Error("Sesion expirada. Recarga la pagina.");
          throw new Error("Error al cargar temas.");
        }
        return res.json();
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        dispatch({ type: "success", topics: data.topics || [] });
      })
      .catch((err) => {
        if (err.name === "AbortError") return;
        dispatch({ type: "error", message: err.message });
      });

    return () => { controller.abort(); };
  }, []);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <AppBreadcrumb segments={[{ label: "Temas Juridicos" }]} />

      <div>
        <h1 className="text-2xl font-bold">Temas Juridicos</h1>
        <p className="text-sm text-muted-foreground">
          Taxonomia del derecho mexicano organizada por area de practica
        </p>
      </div>

      {/* Loading */}
      {state.loading && (
        <div role="status" aria-busy="true" className="grid gap-4 sm:grid-cols-2">
          <span className="sr-only">Cargando temas...</span>
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-48 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      )}

      {/* Error */}
      {!state.loading && state.errorMessage && (
        <Card className="border-destructive/50">
          <CardContent className="py-10 text-center">
            <AlertCircle className="mx-auto mb-3 h-8 w-8 text-destructive" />
            <p className="font-medium text-destructive">{state.errorMessage}</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-4"
              onClick={() => window.location.reload()}
            >
              <RotateCcw className="mr-2 h-3.5 w-3.5" />
              Reintentar
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Empty */}
      {!state.loading && !state.errorMessage && state.topics.length === 0 && (
        <Card>
          <CardContent className="py-16 text-center">
            <BookOpen className="mx-auto mb-4 h-10 w-10 text-muted-foreground/40" />
            <p className="font-medium">Sin temas disponibles</p>
            <p className="mt-1 text-sm text-muted-foreground">
              La taxonomia de temas se poblara proximamente.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Topics grid */}
      {!state.loading && !state.errorMessage && state.topics.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          {state.topics.map((topic) => (
            <TopicCard key={topic.id} topic={topic} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function TemasPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-muted" />}>
      <TemasContent />
    </Suspense>
  );
}
