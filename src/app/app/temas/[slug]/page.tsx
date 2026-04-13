"use client";

import { Suspense } from "react";
import { useEffect, useReducer, useRef } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  BookOpen,
  AlertCircle,
  RotateCcw,
  ChevronRight,
  Lightbulb,
  FileText,
  ArrowLeft,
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

interface TopicConcept {
  id: string;
  name: string;
  slug: string;
  definition: string;
  sourceCount: number;
}

interface TopicChild {
  id: string;
  name: string;
  slug: string;
  conceptCount: number;
  articleCount: number;
}

interface TopicGuide {
  id: string;
  title: string;
  slug: string;
  content: string;
  articleCount: number;
}

interface TopicDetail {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  practiceArea: string;
  depth: number;
  conceptCount: number;
  articleCount: number;
  parent: { id: string; name: string; slug: string } | null;
  children: TopicChild[];
  concepts: TopicConcept[];
  guide: TopicGuide | null;
}

interface PageState {
  topic: TopicDetail | null;
  loading: boolean;
  errorMessage: string;
}

type PageAction =
  | { type: "fetch" }
  | { type: "success"; topic: TopicDetail }
  | { type: "error"; message: string };

function reducer(state: PageState, action: PageAction): PageState {
  switch (action.type) {
    case "fetch":
      return { ...state, loading: true, errorMessage: "" };
    case "success":
      return { topic: action.topic, loading: false, errorMessage: "" };
    case "error":
      return { ...state, loading: false, errorMessage: action.message };
  }
}

function TopicDetailContent() {
  const params = useParams();
  const slug = params.slug as string;
  const abortRef = useRef<AbortController | null>(null);

  const [state, dispatch] = useReducer(reducer, {
    topic: null,
    loading: true,
    errorMessage: "",
  });

  useEffect(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    dispatch({ type: "fetch" });

    fetch(`/api/temas/${encodeURIComponent(slug)}`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) {
          if (res.status === 404) throw new Error("Tema no encontrado.");
          if (res.status === 429) throw new Error("Demasiadas solicitudes. Intenta en un momento.");
          if (res.status === 401) throw new Error("Sesion expirada. Recarga la pagina.");
          throw new Error("Error al cargar tema.");
        }
        return res.json();
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        dispatch({ type: "success", topic: data });
      })
      .catch((err) => {
        if (err.name === "AbortError") return;
        dispatch({ type: "error", message: err.message });
      });

    return () => { controller.abort(); };
  }, [slug]);

  const { topic } = state;

  // Build breadcrumb segments
  const segments = [
    { label: "Temas Juridicos", href: "/app/temas" },
    ...(topic?.parent
      ? [{ label: topic.parent.name, href: `/app/temas/${topic.parent.slug}` }]
      : []),
    { label: topic?.name ?? slug },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <AppBreadcrumb segments={segments} />

      {/* Loading */}
      {state.loading && (
        <div role="status" aria-busy="true" className="space-y-4">
          <span className="sr-only">Cargando tema...</span>
          <div className="h-8 w-64 animate-pulse rounded bg-muted" />
          <div className="h-4 w-96 animate-pulse rounded bg-muted" />
          <div className="h-48 animate-pulse rounded-lg bg-muted" />
        </div>
      )}

      {/* Error */}
      {!state.loading && state.errorMessage && (
        <Card className="border-destructive/50">
          <CardContent className="py-10 text-center">
            <AlertCircle className="mx-auto mb-3 h-8 w-8 text-destructive" />
            <p className="font-medium text-destructive">{state.errorMessage}</p>
            <div className="mt-4 flex justify-center gap-2">
              <Button variant="outline" size="sm" asChild>
                <Link href="/app/temas">
                  <ArrowLeft className="mr-2 h-3.5 w-3.5" />
                  Volver a temas
                </Link>
              </Button>
              <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
                <RotateCcw className="mr-2 h-3.5 w-3.5" />
                Reintentar
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Topic detail */}
      {!state.loading && !state.errorMessage && topic && (
        <>
          {/* Header */}
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold">{topic.name}</h1>
              <Badge variant="outline">{topic.practiceArea}</Badge>
            </div>
            {topic.description && (
              <p className="mt-2 text-sm text-muted-foreground">{topic.description}</p>
            )}
            <div className="mt-2 flex gap-4 text-xs text-muted-foreground">
              {topic.conceptCount > 0 && (
                <span className="flex items-center gap-1">
                  <Lightbulb className="h-3 w-3" />
                  {topic.conceptCount} concepto{topic.conceptCount !== 1 ? "s" : ""}
                </span>
              )}
              {topic.articleCount > 0 && (
                <span className="flex items-center gap-1">
                  <FileText className="h-3 w-3" />
                  {topic.articleCount} articulo{topic.articleCount !== 1 ? "s" : ""}
                </span>
              )}
            </div>
          </div>

          {/* Child topics */}
          {topic.children.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-foreground">
                Subtemas
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {topic.children.map((child) => (
                  <Link
                    key={child.slug}
                    href={`/app/temas/${child.slug}`}
                    className="flex items-center gap-3 rounded-lg border p-3 transition-colors hover:bg-muted"
                  >
                    <BookOpen className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{child.name}</p>
                      <div className="flex gap-3 text-xs text-muted-foreground">
                        {child.conceptCount > 0 && (
                          <span>{child.conceptCount} concepto{child.conceptCount !== 1 ? "s" : ""}</span>
                        )}
                        {child.articleCount > 0 && (
                          <span>{child.articleCount} articulo{child.articleCount !== 1 ? "s" : ""}</span>
                        )}
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Guide */}
          {topic.guide && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  <Link
                    href={`/app/guias/${topic.guide.slug}`}
                    className="hover:underline"
                  >
                    {topic.guide.title}
                  </Link>
                </CardTitle>
                <CardDescription>
                  Guia de estudio · {topic.guide.articleCount} articulo{topic.guide.articleCount !== 1 ? "s" : ""} de referencia
                </CardDescription>
              </CardHeader>
              <CardContent>
                <p className="line-clamp-4 text-sm text-muted-foreground">
                  {topic.guide.content.slice(0, 300)}
                  {topic.guide.content.length > 300 ? "..." : ""}
                </p>
                <Button variant="link" size="sm" className="mt-2 px-0" asChild>
                  <Link href={`/app/guias/${topic.guide.slug}`}>
                    Leer guia completa
                    <ChevronRight className="ml-1 h-3 w-3" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Concepts */}
          {topic.concepts.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-foreground">
                Conceptos ({topic.concepts.length})
              </h2>
              <div className="space-y-2">
                {topic.concepts.map((concept) => (
                  <Link
                    key={concept.slug}
                    href={`/app/conceptos/${concept.slug}`}
                    className="block rounded-lg border p-3 transition-colors hover:bg-muted"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium">{concept.name}</p>
                        <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">
                          {concept.definition}
                        </p>
                      </div>
                      {concept.sourceCount > 0 && (
                        <Badge variant="secondary" className="shrink-0 text-[10px]">
                          {concept.sourceCount} art.
                        </Badge>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Empty state when no concepts and no children */}
          {topic.concepts.length === 0 && topic.children.length === 0 && !topic.guide && (
            <Card>
              <CardContent className="py-12 text-center">
                <Lightbulb className="mx-auto mb-4 h-10 w-10 text-muted-foreground/40" />
                <p className="font-medium">Sin conceptos aun</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Los conceptos de este tema se extraeran proximamente via analisis de articulos.
                </p>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

export default function TopicDetailPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-muted" />}>
      <TopicDetailContent />
    </Suspense>
  );
}
