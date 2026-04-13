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
  List,
} from "lucide-react";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { AppBreadcrumb } from "@/components/app-breadcrumb";

interface GuideSection {
  id: string;
  title: string;
  content: string;
  articleRefs?: string[];
}

interface GuideData {
  id: string;
  title: string;
  slug: string;
  content: string;
  sections: GuideSection[];
  articleCount: number;
  status: string;
  topic: {
    name: string;
    slug: string;
    practiceArea: string;
  };
}

interface PageState {
  guide: GuideData | null;
  loading: boolean;
  errorMessage: string;
}

type PageAction =
  | { type: "fetch" }
  | { type: "success"; guide: GuideData }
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
          if (res.status === 429) throw new Error("Demasiadas solicitudes.");
          throw new Error("Error al cargar guia.");
        }
        return res.json();
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        dispatch({ type: "success", guide: data.guide ?? data });
      })
      .catch((err) => {
        if (err.name === "AbortError") return;
        dispatch({ type: "error", message: err.message });
      });

    return () => { controller.abort(); };
  }, [slug]);

  const { guide } = state;

  const segments = [
    { label: "Temas", href: "/app/temas" },
    ...(guide?.topic
      ? [{ label: guide.topic.name, href: `/app/temas/${guide.topic.slug}` }]
      : []),
    { label: guide?.title ?? "Guia" },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <AppBreadcrumb segments={segments} />

      <Button variant="ghost" size="sm" className="gap-1.5" asChild>
        <Link href={guide?.topic ? `/app/temas/${guide.topic.slug}` : "/app/temas"}>
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver al tema
        </Link>
      </Button>

      {/* Loading */}
      {state.loading && (
        <div className="space-y-4">
          <div className="h-8 w-64 animate-pulse rounded bg-muted" />
          <div className="h-48 animate-pulse rounded-lg bg-muted" />
        </div>
      )}

      {/* Error */}
      {!state.loading && state.errorMessage && (
        <Card className="border-destructive/50">
          <CardContent className="py-10 text-center">
            <AlertCircle className="mx-auto mb-3 h-8 w-8 text-destructive" />
            <p className="font-medium text-destructive">{state.errorMessage}</p>
            <Button variant="outline" size="sm" className="mt-4" onClick={() => window.location.reload()}>
              <RotateCcw className="mr-2 h-3.5 w-3.5" />
              Reintentar
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Guide detail */}
      {!state.loading && !state.errorMessage && guide && (
        <>
          {/* Header */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-primary" />
              <h1 className="text-2xl font-bold">{guide.title}</h1>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge variant="outline">{guide.topic.practiceArea}</Badge>
              <Badge variant="secondary">{guide.topic.name}</Badge>
              {guide.articleCount > 0 && (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <FileText className="h-3 w-3" />
                  {guide.articleCount} articulo{guide.articleCount !== 1 ? "s" : ""} de referencia
                </span>
              )}
            </div>
          </div>

          {/* Table of contents */}
          {guide.sections.length > 0 && (
            <Card>
              <CardContent className="pt-6">
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  <List className="h-4 w-4" />
                  Contenido
                </h2>
                <nav className="space-y-1">
                  {guide.sections.map((section, i) => (
                    <a
                      key={section.id || i}
                      href={`#section-${i}`}
                      className="block rounded-md px-3 py-1.5 text-sm transition-colors hover:bg-muted"
                    >
                      {i + 1}. {section.title}
                    </a>
                  ))}
                </nav>
              </CardContent>
            </Card>
          )}

          <Separator />

          {/* Main content */}
          {guide.sections.length > 0 ? (
            <div className="space-y-8">
              {guide.sections.map((section, i) => (
                <section key={section.id || i} id={`section-${i}`}>
                  <h2 className="text-lg font-semibold">
                    {i + 1}. {section.title}
                  </h2>
                  <div className="mt-3 text-sm leading-relaxed whitespace-pre-wrap">
                    {section.content}
                  </div>
                  {section.articleRefs && section.articleRefs.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {section.articleRefs.map((ref) => (
                        <Badge key={ref} variant="outline" className="text-[10px]">
                          {ref}
                        </Badge>
                      ))}
                    </div>
                  )}
                </section>
              ))}
            </div>
          ) : (
            <Card>
              <CardContent className="pt-6">
                <div className="text-sm leading-relaxed whitespace-pre-wrap">
                  {guide.content}
                </div>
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
