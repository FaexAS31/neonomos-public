"use client";

import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { useArticle } from "@/hooks/use-article";

import { useArticleHistory } from "@/hooks/use-article-history";
import { useArticleNotes } from "@/hooks/use-article-notes";
import { useTrackEvent } from "@/hooks/use-track-event";
import { useExpedienteContext } from "@/contexts/expediente-context";
import { useRecentArticles } from "@/hooks/use-recent-articles";
import { useLegalCodes } from "@/hooks/use-legal-codes";
import dynamic from "next/dynamic";
import { FeedbackWidget } from "@/components/feedback-widget";
import { NotesPanel, NotesPanelToggle } from "@/components/notes-panel";
import { ArticleSummary } from "@/components/article-summary";
import { GuidedKnowledgePath } from "@/components/guided-knowledge-path";
import { FollowButton } from "@/components/follow-button";
import { RelationsSection } from "@/components/relations-section";
import { JurisprudenceSection } from "@/components/jurisprudence-section";
import { TrustButton } from "@/components/trust-button";
import { ArticleExplainer } from "@/components/article-explainer";
import { SelectionToolbar } from "@/components/selection-toolbar";

const HighlightedContent = dynamic(
  () =>
    import("@/components/highlighted-content").then(
      (mod) => mod.HighlightedContent
    ),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-5 animate-pulse rounded bg-muted" />
        ))}
      </div>
    ),
  }
);
const ArticleHistory = dynamic(
  () =>
    import("@/components/article-history").then((mod) => mod.ArticleHistory),
  {
    loading: () => (
      <div className="space-y-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="h-12 animate-pulse rounded bg-muted" />
        ))}
      </div>
    ),
  }
);
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Bookmark,
  BookmarkCheck,
  CheckCircle,
  AlertTriangle,
  Clock,
  ExternalLink,
  Copy,
  Check,
} from "lucide-react";
import { AppBreadcrumb } from "@/components/app-breadcrumb";
import { ArticleSiblingNav } from "@/components/article-sibling-nav";
import type { ArticleNoteData } from "@/types";

const SOURCE_PATTERNS: { pattern: string; name: string }[] = [
  { pattern: "congresobc", name: "Congreso del Estado de B.C. (POBC)" },
  { pattern: "diputados", name: "Cámara de Diputados (DOF)" },
  { pattern: "dof.gob", name: "Diario Oficial de la Federación" },
  { pattern: "tijuana.gob", name: "H. Ayuntamiento de Tijuana" },
  { pattern: "mexicali.gob", name: "H. Ayuntamiento de Mexicali" },
  { pattern: "ensenada.gob", name: "H. Ayuntamiento de Ensenada" },
  { pattern: "tecate.gob", name: "H. Ayuntamiento de Tecate" },
  { pattern: "rosarito.gob", name: "H. Ayuntamiento de Playas de Rosarito" },
];

function getSourceLabel(
  sourceUrl: string | null | undefined
): { name: string; url: string | null } {
  if (!sourceUrl) return { name: "Fuente oficial", url: null };
  const match = SOURCE_PATTERNS.find((s) => sourceUrl.includes(s.pattern));
  return { name: match?.name ?? "Fuente oficial", url: sourceUrl };
}

// Vigency config with static Tailwind classes (safe for purge)
const VIGENCY_CONFIGS = {
  reformado_reciente: {
    icon: AlertTriangle,
    label: "Reformado recientemente",
    className: "border-l-amber-500 bg-amber-50/50 dark:bg-amber-950/20",
    textClassName: "text-amber-700 dark:text-amber-400",
  },
  vigente: {
    icon: CheckCircle,
    label: "Texto vigente",
    className: "border-l-green-600 bg-muted/30",
    textClassName: "text-green-700 dark:text-green-400",
  },
  sin_reformas: {
    icon: Clock,
    label: "Sin reformas registradas",
    className: "border-l-muted-foreground/30 bg-muted/30",
    textClassName: "text-muted-foreground",
  },
} as const;

function getVigencyConfig(status: string, lastReformDate: string | null) {
  if (status === "reformado_reciente") return VIGENCY_CONFIGS.reformado_reciente;
  if (lastReformDate) return VIGENCY_CONFIGS.vigente;
  return VIGENCY_CONFIGS.sin_reformas;
}

interface ArticleViewerProps {
  articleId: string;
}

export function ArticleViewer({ articleId }: ArticleViewerProps) {
  const { article, loading, error } = useArticle(articleId);
  const {
    versions,
    totalVersions,
    loading: historyLoading,
  } = useArticleHistory(articleId);
  const trackEvent = useTrackEvent();
  const {
    activeCaseId,
    createCase,
    setActiveCaseId,
    cases,
  } = useExpedienteContext();
  const {
    highlightNotes,
    generalNotes,
    doctrineNotes,
    createNote,
    deleteNote,
  } = useArticleNotes(activeCaseId, articleId);
  const { addRecent } = useRecentArticles();
  const { codes } = useLegalCodes();

  const code = useMemo(
    () => (article ? codes.find((c) => c.id === article.codeId) : undefined),
    [codes, article]
  );
  const codeName = code?.name || article?.codeId || "";
  const source = getSourceLabel(code?.sourceUrl);

  const [bookmarked, setBookmarked] = useState(false);
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [showCreateExpediente, setShowCreateExpediente] = useState(false);
  const [newExpedienteName, setNewExpedienteName] = useState("");
  const [notesPanelOpen, setNotesPanelOpen] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  // Track article view + add to recents (only on article ID change)
  useEffect(() => {
    if (!article) return;
    trackEvent("article_view", {
      articleId: article.id,
      articleNum: article.articleNum,
      codeId: article.codeId,
    });
    addRecent({
      id: article.id,
      articleNum: article.articleNum,
      codeId: article.codeId,
      codeName,
      chapter: article.chapter,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [article?.id]);

  // Sync bookmark state
  useEffect(() => {
    if (!activeCaseId || !article?.id) {
      setBookmarked(false);
      return;
    }

    let cancelled = false;
    fetch(
      `/api/expedientes/${activeCaseId}/articulos?articleId=${article.id}`
    )
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) setBookmarked(data.bookmarked ?? false);
      })
      .catch(() => {
        if (!cancelled) setBookmarked(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeCaseId, article?.id]);

  const toggleBookmark = useCallback(async () => {
    if (!activeCaseId) return;
    try {
      if (bookmarked) {
        const res = await fetch(
          `/api/expedientes/${activeCaseId}/articulos?articleId=${articleId}`,
          { method: "DELETE" }
        );
        if (res.ok) setBookmarked(false);
      } else {
        const res = await fetch(`/api/expedientes/${activeCaseId}/articulos`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ articleId }),
        });
        if (res.ok) setBookmarked(true);
      }
    } catch {
      // Silently fail — bookmark state stays unchanged
    }
  }, [activeCaseId, articleId, bookmarked]);

  // Copy article with legal citation (including hierarchy path)
  const handleCopy = useCallback(async () => {
    if (!article) return;

    const hierarchyParts = [article.book, article.title, article.chapter].filter(Boolean);
    const hierarchyInfo = hierarchyParts.length > 0 ? ` (${hierarchyParts.join(" > ")})` : "";

    const reformInfo = article.lastReformDate
      ? `, ultima reforma ${new Date(article.lastReformDate).toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" })}${article.lastReformDecree?.number ? `, Decreto ${article.lastReformDecree.number}` : ""}`
      : "";

    const citation = `Articulo ${article.articleNum} del ${codeName}${hierarchyInfo}${reformInfo}.`;
    const fullText = `${article.content}\n\n— ${citation}`;

    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API not available (e.g. HTTP context)
    }
  }, [article, codeName]);

  // Quick expediente creation
  const handleCreateExpediente = async () => {
    if (!newExpedienteName.trim()) return;
    try {
      const exp = await createCase(newExpedienteName.trim());
      setActiveCaseId(exp.id);
      setNewExpedienteName("");
      setShowCreateExpediente(false);
    } catch {
      // createCase already handles errors internally
    }
  };

  // Scroll to a highlighted note in the content
  const handleHighlightClick = useCallback((note: ArticleNoteData) => {
    if (!contentRef.current || note.startOffset == null) return;

    // Find the mark element for this note
    const marks = contentRef.current.querySelectorAll("mark[role='button']");
    for (const mark of marks) {
      if (mark.textContent?.includes((note.selectedText ?? "").slice(0, 30))) {
        mark.scrollIntoView({ behavior: "smooth", block: "center" });
        // Flash effect
        const el = mark as HTMLElement;
        el.style.outline = "2px solid hsl(var(--primary))";
        el.style.outlineOffset = "2px";
        setTimeout(() => {
          el.style.outline = "";
          el.style.outlineOffset = "";
        }, 2000);
        break;
      }
    }
  }, []);

  // Create general note
  const handleCreateGeneralNote = useCallback(
    async (content: string) => {
      await createNote({
        noteType: "general",
        noteContent: content,
      });
    },
    [createNote]
  );

  // Create doctrine citation note
  const handleCreateDoctrineNote = useCallback(
    async (data: {
      doctrineAuthor: string;
      doctrineWork: string;
      doctrinePage: string;
      noteContent: string;
    }) => {
      await createNote({
        noteType: "doctrine",
        noteContent: data.noteContent,
        doctrineAuthor: data.doctrineAuthor,
        doctrineWork: data.doctrineWork,
        doctrinePage: data.doctrinePage,
      });
    },
    [createNote]
  );

  // Keyboard shortcuts: Cmd+S (save to expediente), Cmd+B (toggle notes)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key === "s") {
        e.preventDefault();
        if (activeCaseId) toggleBookmark();
      } else if (e.key === "b") {
        e.preventDefault();
        if (activeCaseId) setNotesPanelOpen((prev) => !prev);
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [activeCaseId, toggleBookmark]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-5 w-64 animate-pulse rounded bg-muted" />
        <div className="h-8 w-48 animate-pulse rounded bg-muted" />
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-4 animate-pulse rounded bg-muted" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !article) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <p className="text-sm text-muted-foreground">
            {error || "Articulo no encontrado"}
          </p>
        </CardContent>
      </Card>
    );
  }

  const vigency = getVigencyConfig(
    article.vigencyStatus,
    article.lastReformDate
  );
  const VigencyIcon = vigency.icon;

  return (
    <div className="flex gap-0">
      {/* Main content */}
      <div className="min-w-0 flex-1">
        <div className="mx-auto max-w-3xl space-y-6">
          {/* Breadcrumb */}
          <AppBreadcrumb
            segments={[
              {
                label: codeName,
                href: `/app/buscar?codeId=${article.codeId}`,
              },
              ...(article.book ? [{ label: article.book, level: "book" as const }] : []),
              ...(article.title ? [{ label: article.title, level: "title" as const }] : []),
              ...(article.chapter ? [{ label: article.chapter, level: "chapter" as const }] : []),
              { label: `Art. ${article.articleNum}` },
            ]}
          />

          {/* Heading — wraps on mobile */}
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold">
              Articulo {article.articleNum}
            </h1>
            {article.versionCount > 1 && (
              <Badge variant="secondary" className="text-xs">
                {article.versionCount} versiones
              </Badge>
            )}
            <div className="ml-auto flex shrink-0 gap-1.5">
              {/* Trust / source verification button */}
              <TrustButton
                articleId={article.id}
                sourceUrl={article.sourceUrl ?? source.url ?? null}
                hasSourceDocument={article.hasSourceDocument ?? false}
                verificationStatus={article.verificationStatus ?? "verified"}
              />

              {/* Copy button */}
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={handleCopy}
              >
                {copied ? (
                  <Check className="h-4 w-4 text-green-600" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">{copied ? "Copiado" : "Copiar"}</span>
              </Button>

              {/* Notes panel toggle */}
              {activeCaseId && (
                <NotesPanelToggle
                  totalNotes={highlightNotes.length + generalNotes.length + doctrineNotes.length}
                  onClick={() => setNotesPanelOpen(!notesPanelOpen)}
                />
              )}

              {/* Bookmark button */}
              {activeCaseId && (
                <Button
                  variant={bookmarked ? "default" : "outline"}
                  size="sm"
                  className="gap-1.5"
                  onClick={toggleBookmark}
                >
                  {bookmarked ? (
                    <BookmarkCheck className="h-4 w-4" />
                  ) : (
                    <Bookmark className="h-4 w-4" />
                  )}
                  <span className="hidden sm:inline">
                    {bookmarked ? "En expediente" : "Guardar"}
                  </span>
                </Button>
              )}

              {/* Follow button — reform alerts */}
              <FollowButton codeId={article.codeId} />
            </div>
          </div>

          {/* Vigency bar — static Tailwind classes */}
          <div
            className={`rounded-r-lg border-l-2 px-4 py-3 ${vigency.className}`}
          >
            <div
              className={`flex items-center gap-2 text-sm font-medium ${vigency.textClassName}`}
            >
              <VigencyIcon className="h-4 w-4" />
              {vigency.label}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {article.lastReformDate ? (
                <>
                  Ultima reforma:{" "}
                  {new Date(article.lastReformDate).toLocaleDateString(
                    "es-MX",
                    {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    }
                  )}
                  {article.lastReformDecree?.number && (
                    <> · Decreto {article.lastReformDecree.number}</>
                  )}
                </>
              ) : (
                "Sin reformas registradas"
              )}
            </div>
            <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
              Fuente:{" "}
              {source.url ? (
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 underline hover:text-foreground"
                >
                  {source.name}
                  <ExternalLink className="h-3 w-3" />
                </a>
              ) : (
                source.name
              )}
            </div>
          </div>

          {/* Summary — plain-language explanation */}
          <ArticleSummary summary={article.summary} />

          {/* AI Explainer */}
          <ArticleExplainer articleId={article.id} />

          {/* Content */}
          <Card>
            <CardContent className="relative pt-6" ref={contentRef}>
              <SelectionToolbar
                containerRef={contentRef}
                onSearch={(text) => {
                  window.open(
                    `/app/buscar?q=${encodeURIComponent(text)}`,
                    "_blank"
                  );
                }}
              />
              <HighlightedContent
                content={article.content}
                codeId={article.codeId}
                codeName={codeName}
                currentArticleNum={article.articleNum}
                notes={highlightNotes}
                activeCaseId={activeCaseId}
                onCreateNote={createNote}
                onDeleteNote={deleteNote}
                requiresExpediente={!activeCaseId}
                onRequestExpediente={() => setShowCreateExpediente(true)}
              />
            </CardContent>
          </Card>

          {/* Quick expediente creation dialog */}
          <Dialog
            open={showCreateExpediente}
            onOpenChange={setShowCreateExpediente}
          >
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>Crear expediente</DialogTitle>
              </DialogHeader>
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  Para tomar notas necesitas un expediente activo.
                  {cases.length > 0 && " Puedes seleccionar uno existente o crear uno nuevo."}
                </p>

                {/* Existing cases */}
                {cases.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-muted-foreground">
                      Expedientes existentes:
                    </p>
                    {cases.slice(0, 5).map((c) => (
                      <Button
                        key={c.id}
                        variant="outline"
                        size="sm"
                        className="w-full justify-start text-sm"
                        onClick={() => {
                          setActiveCaseId(c.id);
                          setShowCreateExpediente(false);
                        }}
                      >
                        {c.name}
                      </Button>
                    ))}
                  </div>
                )}

                <Separator />

                {/* Create new */}
                <div className="flex gap-2">
                  <Input
                    placeholder="Nombre del expediente..."
                    value={newExpedienteName}
                    onChange={(e) => setNewExpedienteName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleCreateExpediente();
                    }}
                    autoFocus
                  />
                  <Button
                    onClick={handleCreateExpediente}
                    disabled={!newExpedienteName.trim()}
                  >
                    Crear
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>

          {/* Guided knowledge path */}
          <GuidedKnowledgePath knowledgePath={article.knowledgePath} />

          {/* Relations — always visible */}
          <Separator />
          <RelationsSection relations={article.relations} articleId={article.id} />

          {/* Linked jurisprudence */}
          {article.jurisprudence &&
            (article.jurisprudence.tesis.length > 0 || article.jurisprudence.cidh.length > 0) && (
              <>
                <Separator />
                <JurisprudenceSection
                  tesis={article.jurisprudence.tesis}
                  cidh={article.jurisprudence.cidh}
                  articleId={article.id}
                />
              </>
            )}

          {/* Version history */}
          {(totalVersions > 0 || historyLoading) && (
            <>
              <Separator />
              <ArticleHistory
                versions={versions}
                loading={historyLoading}
                totalVersions={totalVersions}
                currentContent={article.content}
              />
            </>
          )}

          {/* Sibling navigation */}
          <ArticleSiblingNav articleId={article.id} />

          {/* Feedback — at the very end, non-intrusive */}
          <div className="border-t pt-4">
            <FeedbackWidget articleId={article.id} />
          </div>
        </div>
      </div>

      {/* Notes panel (right side) */}
      {activeCaseId && (
        <NotesPanel
          highlightNotes={highlightNotes}
          generalNotes={generalNotes}
          doctrineNotes={doctrineNotes}
          open={notesPanelOpen}
          onToggle={() => setNotesPanelOpen(!notesPanelOpen)}
          onDeleteNote={deleteNote}
          onCreateGeneralNote={handleCreateGeneralNote}
          onCreateDoctrineNote={handleCreateDoctrineNote}
          onHighlightClick={handleHighlightClick}
          disabled={!activeCaseId}
        />
      )}
    </div>
  );
}
