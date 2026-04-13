"use client";

import { Suspense } from "react";
import { useEffect, useReducer, useRef } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Lightbulb,
  AlertCircle,
  RotateCcw,
  ArrowLeft,
  FileText,
  Scale,
  BookOpen,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { AppBreadcrumb } from "@/components/app-breadcrumb";

interface ConceptArticle {
  id: string;
  articleNum: string;
  codeId: string;
  codeName: string;
  relevance: number;
  context: string | null;
}

interface ConceptJuris {
  id: string;
  rubro: string;
  tipo: string;
  registroDigital: string;
  relevance: number;
}

interface ConceptData {
  id: string;
  name: string;
  slug: string;
  definition: string;
  practiceArea: string | null;
  sourceCount: number;
  topic: { name: string; slug: string } | null;
  articles: ConceptArticle[];
  jurisprudence: ConceptJuris[];
}

interface PageState {
  concept: ConceptData | null;
  loading: boolean;
  errorMessage: string;
}

type PageAction =
  | { type: "fetch" }
  | { type: "success"; concept: ConceptData }
  | { type: "error"; message: string };

function reducer(state: PageState, action: PageAction): PageState {
  switch (action.type) {
    case "fetch":
      return { ...state, loading: true, errorMessage: "" };
    case "success":
      return { concept: action.concept, loading: false, errorMessage: "" };
    case "error":
      return { ...state, loading: false, errorMessage: action.message };
  }
}

function ConceptContent() {
  const params = useParams();
  const slug = params.slug as string;
  const abortRef = useRef<AbortController | null>(null);

  const [state, dispatch] = useReducer(reducer, {
    concept: null,
    loading: true,
    errorMessage: "",
  });

  useEffect(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    dispatch({ type: "fetch" });

    fetch(`/api/conceptos/${encodeURIComponent(slug)}`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) {
          if (res.status === 404) throw new Error("Concepto no encontrado.");
          if (res.status === 429) throw new Error("Demasiadas solicitudes.");
          throw new Error("Error al cargar concepto.");
        }
        return res.json();
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        dispatch({ type: "success", concept: data.concept ?? data });
      })
      .catch((err) => {
        if (err.name === "AbortError") return;
        dispatch({ type: "error", message: err.message });
      });

    return () => { controller.abort(); };
  }, [slug]);

  const { concept } = state;

  const segments = [
    { label: "Temas", href: "/app/temas" },
    ...(concept?.topic
      ? [{ label: concept.topic.name, href: `/app/temas/${concept.topic.slug}` }]
      : []),
    { label: concept?.name ?? slug },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <AppBreadcrumb segments={segments} />

      <Button variant="ghost" size="sm" className="gap-1.5" asChild>
        <Link href={concept?.topic ? `/app/temas/${concept.topic.slug}` : "/app/temas"}>
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver
        </Link>
      </Button>

      {/* Loading */}
      {state.loading && (
        <div className="space-y-4">
          <div className="h-8 w-64 animate-pulse rounded bg-muted" />
          <div className="h-24 animate-pulse rounded-lg bg-muted" />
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

      {/* Concept detail */}
      {!state.loading && !state.errorMessage && concept && (
        <>
          {/* Header */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Lightbulb className="h-5 w-5 text-primary" />
              <h1 className="text-2xl font-bold">{concept.name}</h1>
            </div>
            <div className="flex flex-wrap gap-2">
              {concept.practiceArea && (
                <Badge variant="outline">{concept.practiceArea}</Badge>
              )}
              {concept.topic && (
                <Badge variant="secondary">{concept.topic.name}</Badge>
              )}
            </div>
          </div>

          {/* Definition */}
          <Card>
            <CardContent className="pt-6">
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                Definicion
              </h2>
              <p className="text-sm leading-relaxed">{concept.definition}</p>
            </CardContent>
          </Card>

          {/* Linked articles */}
          {concept.articles.length > 0 && (
            <>
              <Separator />
              <section>
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  <FileText className="h-4 w-4" />
                  Articulos relacionados ({concept.articles.length})
                </h2>
                <div className="space-y-2">
                  {concept.articles.map((art) => (
                    <Link
                      key={art.id}
                      href={`/app/articulo/${art.id}`}
                      className="flex items-center justify-between rounded-lg border px-4 py-3 transition-colors hover:bg-muted/50"
                    >
                      <div>
                        <span className="text-sm font-medium">Art. {art.articleNum}</span>
                        <span className="ml-2 text-xs text-muted-foreground">{art.codeName}</span>
                        {art.context && (
                          <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                            {art.context}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-12 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${Math.round(art.relevance * 100)}%` }}
                          />
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            </>
          )}

          {/* Linked jurisprudence */}
          {concept.jurisprudence.length > 0 && (
            <>
              <Separator />
              <section>
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  <Scale className="h-4 w-4" />
                  Jurisprudencia relacionada ({concept.jurisprudence.length})
                </h2>
                <div className="space-y-2">
                  {concept.jurisprudence.map((j) => (
                    <Link
                      key={j.id}
                      href={`/app/jurisprudencia/tesis/${j.id}`}
                      className="block rounded-lg border px-4 py-3 transition-colors hover:bg-muted/50"
                    >
                      <div className="flex items-start gap-2">
                        <Badge
                          variant={j.tipo === "Jurisprudencia" ? "default" : "secondary"}
                          className="shrink-0 text-[10px]"
                        >
                          {j.tipo}
                        </Badge>
                        <p className="text-sm leading-snug line-clamp-2">{j.rubro}</p>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Reg. {j.registroDigital}
                      </p>
                    </Link>
                  ))}
                </div>
              </section>
            </>
          )}

          {/* Empty — no articles and no jurisprudence */}
          {concept.articles.length === 0 && concept.jurisprudence.length === 0 && (
            <Card>
              <CardContent className="py-12 text-center">
                <BookOpen className="mx-auto mb-4 h-10 w-10 text-muted-foreground/40" />
                <p className="text-sm text-muted-foreground">
                  Aun no se han vinculado articulos ni jurisprudencia a este concepto.
                </p>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

export default function ConceptoPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-muted" />}>
      <ConceptContent />
    </Suspense>
  );
}
