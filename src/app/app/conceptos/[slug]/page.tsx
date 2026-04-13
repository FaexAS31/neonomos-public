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
  Gavel,
  ChevronRight,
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

interface ConceptArticle {
  id: string;
  articleNum: string;
  codeId: string;
  codeName: string;
  relevance: number;
  snippet: string;
}

interface ConceptJuris {
  id: string;
  rubro: string;
  tipo: string;
  relevance: number;
}

interface RelatedConcept {
  id: string;
  name: string;
  slug: string;
}

interface ConceptDetail {
  id: string;
  name: string;
  slug: string;
  definition: string;
  practiceArea: string | null;
  sourceCount: number;
  topicName: string | null;
  topicSlug: string | null;
  topic: { id: string; name: string; slug: string } | null;
  articles: ConceptArticle[];
  jurisprudence: ConceptJuris[];
  relatedConcepts: RelatedConcept[];
}

interface PageState {
  concept: ConceptDetail | null;
  loading: boolean;
  errorMessage: string;
}

type PageAction =
  | { type: "fetch" }
  | { type: "success"; concept: ConceptDetail }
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

function ConceptDetailContent() {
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
          if (res.status === 429) throw new Error("Demasiadas solicitudes. Intenta en un momento.");
          if (res.status === 401) throw new Error("Sesion expirada. Recarga la pagina.");
          throw new Error("Error al cargar concepto.");
        }
        return res.json();
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        dispatch({ type: "success", concept: data });
      })
      .catch((err) => {
        if (err.name === "AbortError") return;
        dispatch({ type: "error", message: err.message });
      });

    return () => { controller.abort(); };
  }, [slug]);

  const { concept } = state;

  const segments = [
    { label: "Temas Juridicos", href: "/app/temas" },
    ...(concept?.topic
      ? [{ label: concept.topic.name, href: `/app/temas/${concept.topic.slug}` }]
      : []),
    { label: concept?.name ?? slug },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <AppBreadcrumb segments={segments} />

      {/* Loading */}
      {state.loading && (
        <div role="status" aria-busy="true" className="space-y-4">
          <span className="sr-only">Cargando concepto...</span>
          <div className="h-8 w-64 animate-pulse rounded bg-muted" />
          <div className="h-20 animate-pulse rounded-lg bg-muted" />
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

      {/* Detail */}
      {!state.loading && !state.errorMessage && concept && (
        <>
          {/* Header */}
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-bold">{concept.name}</h1>
              {concept.practiceArea && (
                <Badge variant="outline">{concept.practiceArea}</Badge>
              )}
              {concept.sourceCount > 0 && (
                <Badge variant="secondary" className="text-xs">
                  {concept.sourceCount} articulo{concept.sourceCount !== 1 ? "s" : ""} fuente
                </Badge>
              )}
            </div>
            {concept.topic && (
              <p className="mt-1 text-sm text-muted-foreground">
                Tema:{" "}
                <Link href={`/app/temas/${concept.topic.slug}`} className="text-primary hover:underline">
                  {concept.topic.name}
                </Link>
              </p>
            )}
          </div>

          {/* Definition */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Definicion</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-relaxed">{concept.definition}</p>
            </CardContent>
          </Card>

          {/* Articles */}
          {concept.articles.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-foreground">
                <FileText className="mr-1.5 inline h-4 w-4" />
                Articulos vinculados ({concept.articles.length})
              </h2>
              <div className="space-y-2">
                {concept.articles.map((art) => (
                  <Link
                    key={art.id}
                    href={`/app/articulo/${art.id}`}
                    className="block rounded-lg border p-3 transition-colors hover:bg-muted"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium">
                          Art. {art.articleNum}
                          <span className="ml-2 font-normal text-muted-foreground">
                            {art.codeName}
                          </span>
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">
                          {art.snippet}
                        </p>
                      </div>
                      {art.relevance < 1.0 && (
                        <Badge variant="outline" className="shrink-0 text-[10px]">
                          {Math.round(art.relevance * 100)}%
                        </Badge>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Jurisprudence */}
          {concept.jurisprudence.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-foreground">
                <Gavel className="mr-1.5 inline h-4 w-4" />
                Jurisprudencia vinculada ({concept.jurisprudence.length})
              </h2>
              <div className="space-y-2">
                {concept.jurisprudence.map((j) => (
                  <Link
                    key={j.id}
                    href={`/app/jurisprudencia/tesis/${j.id}`}
                    className="block rounded-lg border p-3 transition-colors hover:bg-muted"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="line-clamp-2 text-sm font-medium">{j.rubro}</p>
                      </div>
                      <Badge
                        variant={j.tipo === "Jurisprudencia" ? "default" : "secondary"}
                        className="shrink-0 text-[10px]"
                      >
                        {j.tipo}
                      </Badge>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Related concepts */}
          {concept.relatedConcepts.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-foreground">
                Conceptos relacionados
              </h2>
              <div className="flex flex-wrap gap-2">
                {concept.relatedConcepts.map((rc) => (
                  <Link
                    key={rc.slug}
                    href={`/app/conceptos/${rc.slug}`}
                    className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm transition-colors hover:bg-muted"
                  >
                    <Lightbulb className="h-3 w-3 text-muted-foreground" />
                    {rc.name}
                    <ChevronRight className="h-3 w-3 text-muted-foreground" />
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Empty state */}
          {concept.articles.length === 0 && concept.jurisprudence.length === 0 && (
            <Card>
              <CardContent className="py-12 text-center">
                <Lightbulb className="mx-auto mb-4 h-10 w-10 text-muted-foreground/40" />
                <p className="font-medium">Sin vinculaciones aun</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Los articulos y jurisprudencia de este concepto se vincularan proximamente.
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
      <ConceptDetailContent />
    </Suspense>
  );
}
