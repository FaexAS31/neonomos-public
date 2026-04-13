"use client";

import { Suspense } from "react";
import { useEffect, useReducer, useRef } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  BookOpen,
  AlertCircle,
  RotateCcw,
  ArrowLeft,
  FileText,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AppBreadcrumb } from "@/components/app-breadcrumb";

interface GuideSection {
  title: string;
  content: string;
  articleRefs: string[];
}

interface GuideDetail {
  id: string;
  title: string;
  slug: string;
  content: string;
  sections: GuideSection[];
  articleCount: number;
  status: string;
  topic: {
    id: string;
    name: string;
    slug: string;
    practiceArea: string;
  };
}

interface PageState {
  guide: GuideDetail | null;
  loading: boolean;
  errorMessage: string;
}

type PageAction =
  | { type: "fetch" }
  | { type: "success"; guide: GuideDetail }
  | { type: "error"; message: string };

function reducer(state: PageState, action: PageAction): PageState {
  switch (action.type) {
    case "fetch":
      return { ...state, loading: true, errorMessage: "" };
    case "success":
      return { guide: action.guide, loading: false, errorMessage: "" };
    case "error":
      return { ...state, loading: false, errorMessage: action.message };
  }
}

function GuideContent() {
  const params = useParams();
  const slug = params.slug as string;
  const abortRef = useRef<AbortController | null>(null);

  const [state, dispatch] = useReducer(reducer, {
    guide: null,
    loading: true,
    errorMessage: "",
  });

  useEffect(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    dispatch({ type: "fetch" });

    fetch(`/api/guias/${encodeURIComponent(slug)}`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) {
          if (res.status === 404) throw new Error("Guia no encontrada.");
          if (res.status === 429) throw new Error("Demasiadas solicitudes. Intenta en un momento.");
          if (res.status === 401) throw new Error("Sesion expirada. Recarga la pagina.");
          throw new Error("Error al cargar guia.");
        }
        return res.json();
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        dispatch({ type: "success", guide: data });
      })
      .catch((err) => {
        if (err.name === "AbortError") return;
        dispatch({ type: "error", message: err.message });
      });

    return () => { controller.abort(); };
  }, [slug]);

  const { guide } = state;

  const segments = [
    { label: "Temas Juridicos", href: "/app/temas" },
    ...(guide?.topic
      ? [{ label: guide.topic.name, href: `/app/temas/${guide.topic.slug}` }]
      : []),
    { label: guide?.title ?? "Guia" },
  ];

  // Parse sections from JSON — handle both array and stringified array
  const sections: GuideSection[] = guide
    ? Array.isArray(guide.sections)
      ? guide.sections
      : []
    : [];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <AppBreadcrumb segments={segments} />

      {/* Loading */}
      {state.loading && (
        <div role="status" aria-busy="true" className="space-y-4">
          <span className="sr-only">Cargando guia...</span>
          <div className="h-8 w-80 animate-pulse rounded bg-muted" />
          <div className="h-4 w-48 animate-pulse rounded bg-muted" />
          <div className="h-64 animate-pulse rounded-lg bg-muted" />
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

      {/* Guide detail */}
      {!state.loading && !state.errorMessage && guide && (
        <>
          {/* Header */}
          <div>
            <h1 className="text-2xl font-bold">{guide.title}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <Link
                href={`/app/temas/${guide.topic.slug}`}
                className="text-primary hover:underline"
              >
                {guide.topic.name}
              </Link>
              <span>·</span>
              <Badge variant="outline">{guide.topic.practiceArea}</Badge>
              {guide.articleCount > 0 && (
                <>
                  <span>·</span>
                  <span className="flex items-center gap-1">
                    <FileText className="h-3 w-3" />
                    {guide.articleCount} articulo{guide.articleCount !== 1 ? "s" : ""} de referencia
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Table of contents (if sections exist) */}
          {sections.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Contenido</CardTitle>
              </CardHeader>
              <CardContent>
                <ol className="space-y-1">
                  {sections.map((section, i) => (
                    <li key={i}>
                      <a
                        href={`#seccion-${i}`}
                        className="text-sm text-primary hover:underline"
                      >
                        {i + 1}. {section.title}
                      </a>
                    </li>
                  ))}
                </ol>
              </CardContent>
            </Card>
          )}

          {/* Main content */}
          {guide.content && (
            <div className="prose prose-sm max-w-none text-foreground">
              {guide.content.split("\n").map((paragraph, i) => {
                const trimmed = paragraph.trim();
                if (!trimmed) return null;
                // Render ## headings
                if (trimmed.startsWith("## ")) {
                  return (
                    <h2 key={i} className="mt-6 mb-3 text-lg font-semibold">
                      {trimmed.slice(3)}
                    </h2>
                  );
                }
                if (trimmed.startsWith("### ")) {
                  return (
                    <h3 key={i} className="mt-4 mb-2 text-base font-semibold">
                      {trimmed.slice(4)}
                    </h3>
                  );
                }
                // Render list items
                if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
                  return (
                    <li key={i} className="ml-4 text-sm leading-relaxed">
                      {trimmed.slice(2)}
                    </li>
                  );
                }
                // Regular paragraph
                return (
                  <p key={i} className="text-sm leading-relaxed">
                    {trimmed}
                  </p>
                );
              })}
            </div>
          )}

          {/* Structured sections */}
          {sections.length > 0 && (
            <div className="space-y-8">
              {sections.map((section, i) => (
                <section key={i} id={`seccion-${i}`}>
                  <h2 className="mb-3 text-lg font-semibold">
                    {i + 1}. {section.title}
                  </h2>
                  <div className="space-y-2">
                    {section.content.split("\n").map((p, j) => {
                      const trimmed = p.trim();
                      if (!trimmed) return null;
                      return (
                        <p key={j} className="text-sm leading-relaxed">
                          {trimmed}
                        </p>
                      );
                    })}
                  </div>
                  {section.articleRefs.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {section.articleRefs.map((ref, k) => (
                        <Badge key={k} variant="outline" className="text-[10px]">
                          <FileText className="mr-1 h-2.5 w-2.5" />
                          {ref}
                        </Badge>
                      ))}
                    </div>
                  )}
                </section>
              ))}
            </div>
          )}

          {/* Empty content fallback */}
          {!guide.content && sections.length === 0 && (
            <Card>
              <CardContent className="py-12 text-center">
                <BookOpen className="mx-auto mb-4 h-10 w-10 text-muted-foreground/40" />
                <p className="font-medium">Guia en desarrollo</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  El contenido de esta guia se generara proximamente.
                </p>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

export default function GuiaPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-muted" />}>
      <GuideContent />
    </Suspense>
  );
}
