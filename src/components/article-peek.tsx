"use client";

import {
  useEffect,
  useCallback,
  useReducer,
  useRef,
  useState,
  useMemo,
  Fragment,
} from "react";
import Link from "next/link";
import {
  X,
  ArrowRight,
  Loader2,
  MessageSquarePlus,
  Trash2,
  Check,
  Copy,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useArticleNotes } from "@/hooks/use-article-notes";
import {
  classifyLine,
  lineFormatClass,
  findArticleReferences,
  buildSegments,
} from "@/lib/legal-text-utils";

// ─── Types ────────────────────────────────────────────

interface PeekArticle {
  id: string;
  articleNum: string;
  content: string;
  chapter: string;
  book: string;
  title: string;
}

type FetchState = {
  article: PeekArticle | null;
  loading: boolean;
  error: string | null;
};

type FetchAction =
  | { type: "fetch" }
  | { type: "success"; article: PeekArticle }
  | { type: "error"; message: string };

function fetchReducer(_state: FetchState, action: FetchAction): FetchState {
  switch (action.type) {
    case "fetch":
      return { article: null, loading: true, error: null };
    case "success":
      return { article: action.article, loading: false, error: null };
    case "error":
      return { article: null, loading: false, error: action.message };
  }
}

export type PeekTab = {
  articleNum: string;
  /** Set after fetch resolves */
  articleId?: string;
};

// ─── Single tab content ───────────────────────────────

type PeekSelection = {
  text: string;
  start: number;
  end: number;
};

function safeNoteColor(color: string, opacity: string): string {
  if (/^#[0-9a-fA-F]{6}$/.test(color)) return color + opacity;
  return `color-mix(in srgb, ${color} ${parseInt(opacity, 16) / 2.55}%, transparent)`;
}

function PeekTabContent({
  codeId,
  codeName,
  articleNum,
  activeCaseId,
  requiresExpediente,
  onRequestExpediente,
}: {
  codeId: string;
  codeName: string;
  articleNum: string;
  activeCaseId: string | null;
  requiresExpediente: boolean;
  onRequestExpediente?: () => void;
}) {
  const [state, dispatch] = useReducer(fetchReducer, {
    article: null,
    loading: true,
    error: null,
  });
  const contentRef = useRef<HTMLDivElement>(null);
  const justSavedTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [selection, setSelection] = useState<PeekSelection | null>(null);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [newNoteText, setNewNoteText] = useState("");
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const articleId = state.article?.id ?? "";
  const { notes, createNote, deleteNote } = useArticleNotes(
    activeCaseId,
    articleId
  );

  // Fetch article
  useEffect(() => {
    let cancelled = false;
    dispatch({ type: "fetch" });

    fetch(
      `/api/articulos/by-ref?codeId=${encodeURIComponent(codeId)}&num=${encodeURIComponent(articleNum)}`
    )
      .then((res) => {
        if (!res.ok) throw new Error("No encontrado");
        return res.json();
      })
      .then((article) => {
        if (!cancelled) dispatch({ type: "success", article });
      })
      .catch((err) => {
        if (!cancelled) dispatch({ type: "error", message: err.message });
      });

    return () => {
      cancelled = true;
    };
  }, [codeId, articleNum]);

  // Handle text selection inside peek
  const handleMouseUp = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation(); // Prevent parent HighlightedContent from capturing

      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !contentRef.current) return;

      const range = sel.getRangeAt(0);
      const text = sel.toString().trim();
      if (!text) return;

      const startContainer = range.startContainer;
      const startRangeOffset = range.startOffset;
      const container = contentRef.current;

      requestAnimationFrame(() => {
        const preRange = document.createRange();
        preRange.selectNodeContents(container);
        preRange.setEnd(startContainer, startRangeOffset);
        const startOffset = preRange.toString().length;
        const endOffset = startOffset + text.length;

        setSelection({ text, start: startOffset, end: endOffset });
        setActiveNoteId(null);
      });
    },
    []
  );

  const handleSave = async () => {
    if (!selection || !newNoteText.trim()) return;
    setSaving(true);
    try {
      await createNote({
        selectedText: selection.text,
        startOffset: selection.start,
        endOffset: selection.end,
        noteContent: newNoteText.trim(),
      });
      setSelection(null);
      setNewNoteText("");
      window.getSelection()?.removeAllRanges();
      setJustSaved(true);
      clearTimeout(justSavedTimerRef.current);
      justSavedTimerRef.current = setTimeout(() => setJustSaved(false), 1500);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (noteId: string) => {
    await deleteNote(noteId);
    setActiveNoteId(null);
  };

  const cancelSelection = () => {
    setSelection(null);
    setNewNoteText("");
    window.getSelection()?.removeAllRanges();
  };

  const handleCopy = async () => {
    if (!state.article) return;
    const url = `${window.location.origin}/app/articulo/${state.article.id}`;
    const citation = `Art. ${state.article.articleNum} del ${codeName}. ${url}`;
    const fullText = `${state.article.content}\n\n— ${citation}`;
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API not available
    }
  };

  const validNotes = useMemo(
    () =>
      notes.flatMap((n) =>
        n.startOffset != null && n.endOffset != null
          ? [{ id: n.id, startOffset: n.startOffset, endOffset: n.endOffset, color: n.color }]
          : []
      ),
    [notes]
  );

  const segments = useMemo(
    () => buildSegments(state.article?.content ?? "", validNotes),
    [state.article?.content, validNotes]
  );

  const activeNote = activeNoteId
    ? notes.find((n) => n.id === activeNoteId)
    : null;

  // Memoized content rendering (must be before early returns to preserve hook order)
  const renderedContent = useMemo(() => {
    const elements: React.ReactNode[] = [];

    for (let si = 0; si < segments.length; si++) {
      const seg = segments[si];
      const lines = seg.text.split("\n");

      for (let li = 0; li < lines.length; li++) {
        const lineText = lines[li];
        const trimmed = lineText.trim();
        const format = classifyLine(trimmed);
        const formatCls = lineFormatClass(format);

        // Render references as <Link>s (no nested peeks)
        let textContent: React.ReactNode = lineText;
        if (trimmed) {
          const refs = findArticleReferences(trimmed);
          if (refs.length > 0) {
            const parts: React.ReactNode[] = [];
            let lastEnd = 0;
            for (const ref of refs) {
              if (ref.index > lastEnd) parts.push(lineText.slice(lastEnd, ref.index));
              parts.push(
                <Link
                  key={`${si}-${li}-${ref.index}`}
                  href={`/app/buscar?q=${encodeURIComponent(`articulo ${ref.articleNum}`)}&codeId=${codeId}`}
                  className="text-blue-600 underline decoration-dotted underline-offset-2 hover:decoration-solid dark:text-blue-400"
                >
                  {ref.fullMatch}
                </Link>
              );
              lastEnd = ref.endIndex;
            }
            if (lastEnd < lineText.length) parts.push(lineText.slice(lastEnd));
            textContent = <>{parts}</>;
          }
        }

        if (seg.noteId) {
          const noteId = seg.noteId;
          const noteColor = seg.color || "#fef08a";
          elements.push(
            <mark
              key={`${si}-${li}`}
              role="button"
              tabIndex={0}
              className={`cursor-pointer rounded-sm px-0.5 transition-opacity hover:opacity-80 ${formatCls}`}
              style={{ backgroundColor: safeNoteColor(noteColor, "66") }}
              onClick={(e) => {
                e.stopPropagation();
                setActiveNoteId((prev) =>
                  prev === noteId ? null : noteId
                );
                setSelection(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setActiveNoteId((prev) =>
                    prev === noteId ? null : noteId
                  );
                  setSelection(null);
                }
              }}
            >
              {textContent}
            </mark>
          );
        } else if (formatCls) {
          elements.push(
            <span key={`${si}-${li}`} className={formatCls}>
              {textContent}
            </span>
          );
        } else {
          elements.push(
            <Fragment key={`${si}-${li}`}>{textContent}</Fragment>
          );
        }

        if (li < lines.length - 1) elements.push("\n");
      }
    }

    return elements;
  }, [segments, codeId]);

  // Loading
  if (state.loading) {
    return (
      <div className="flex items-center gap-2 px-4 py-8 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Cargando articulo...
      </div>
    );
  }

  // Error
  if (state.error || !state.article) {
    return (
      <div className="px-4 py-8 text-center text-sm text-muted-foreground">
        <p>Art. {articleNum} no encontrado en {codeName}.</p>
        <Link
          href={`/app/buscar?q=${encodeURIComponent(`articulo ${articleNum}`)}`}
          className="mt-2 inline-block text-xs text-blue-600 underline hover:text-blue-800 dark:text-blue-400"
        >
          Buscar en todos los codigos
        </Link>
      </div>
    );
  }

  return (
    <div>
      {/* Scrollable content area */}
      <div
        ref={contentRef}
        className="max-h-64 overflow-y-auto px-4 py-3"
        onMouseUp={handleMouseUp}
      >
        <div className="whitespace-pre-wrap text-sm leading-6 text-foreground/90">
          {renderedContent}
        </div>
      </div>

      {/* "Just saved" micro-feedback */}
      {justSaved && (
        <div className="flex items-center gap-1.5 border-t bg-green-50 px-4 py-1.5 text-xs text-green-700 dark:bg-green-950/30 dark:text-green-400">
          <Check className="h-3 w-3" />
          Nota guardada
        </div>
      )}

      {/* Active note viewer */}
      {activeNote && !selection && (
        <div className="border-t px-4 py-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p
                className="mb-1 rounded px-1 text-xs italic"
                style={{ backgroundColor: safeNoteColor(activeNote.color, "40") }}
              >
                &ldquo;{(activeNote.selectedText ?? "").slice(0, 80)}
                {(activeNote.selectedText ?? "").length > 80 ? "..." : ""}&rdquo;
              </p>
              <p className="text-sm">{activeNote.noteContent}</p>
            </div>
            <div className="flex shrink-0 gap-1">
              <Button
                size="icon"
                variant="ghost"
                className="h-6 w-6"
                aria-label="Eliminar nota"
                onClick={() => handleDelete(activeNote.id)}
              >
                <Trash2 className="h-3 w-3" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-6 w-6"
                aria-label="Cerrar"
                onClick={() => setActiveNoteId(null)}
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Note creation bottom bar */}
      {selection && (
        <div className="border-t px-4 py-2">
          <p className="mb-1.5 text-xs italic text-muted-foreground">
            &ldquo;{selection.text.slice(0, 80)}
            {selection.text.length > 80 ? "..." : ""}&rdquo;
          </p>

          {requiresExpediente ? (
            <div className="flex items-center gap-2">
              <p className="flex-1 text-xs text-muted-foreground">
                Necesitas un expediente activo.
              </p>
              <Button size="sm" className="h-7 text-xs" onClick={() => {
                onRequestExpediente?.();
                cancelSelection();
              }}>
                Crear expediente
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs"
                onClick={cancelSelection}
              >
                Cancelar
              </Button>
            </div>
          ) : (
            <div className="flex gap-2">
              <Textarea
                aria-label="Contenido de la nota"
                placeholder="Escribe tu nota..."
                value={newNoteText}
                onChange={(e) => setNewNoteText(e.target.value)}
                className="min-h-[2rem] flex-1 text-xs"
                rows={1}
                autoFocus
              />
              <div className="flex flex-col gap-1">
                <Button
                  size="sm"
                  className="h-7 gap-1 text-xs"
                  onClick={handleSave}
                  disabled={!newNoteText.trim() || saving}
                >
                  <MessageSquarePlus className="h-3 w-3" />
                  {saving ? "..." : "Guardar"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs"
                  onClick={cancelSelection}
                >
                  Cancelar
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Navigate to full article */}
      <div className="flex items-center justify-between border-t bg-muted/30 px-4 py-1.5">
        <Button
          variant="ghost"
          size="sm"
          className="h-6 gap-1 px-2 text-xs"
          asChild
        >
          <Link href={`/app/articulo/${state.article.id}`}>
            Ir al articulo completo
            <ArrowRight className="h-3 w-3" />
          </Link>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-6 gap-1 px-2 text-xs"
          onClick={handleCopy}
        >
          {copied ? (
            <Check className="h-3 w-3 text-green-600" />
          ) : (
            <Copy className="h-3 w-3" />
          )}
          {copied ? "Copiado" : "Copiar"}
        </Button>
      </div>
    </div>
  );
}

// ─── Tabbed Peek Panel ────────────────────────────────

interface ArticlePeekPanelProps {
  tabs: PeekTab[];
  activeTab: string; // articleNum of active tab
  codeId: string;
  codeName: string;
  activeCaseId: string | null;
  requiresExpediente: boolean;
  onRequestExpediente?: () => void;
  onTabSelect: (articleNum: string) => void;
  onTabClose: (articleNum: string) => void;
  onCloseAll: () => void;
}

export function ArticlePeekPanel({
  tabs,
  activeTab,
  codeId,
  codeName,
  activeCaseId,
  requiresExpediente,
  onRequestExpediente,
  onTabSelect,
  onTabClose,
  onCloseAll,
}: ArticlePeekPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  // Scroll into view on mount
  useEffect(() => {
    requestAnimationFrame(() => {
      panelRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    });
  }, []);

  // Escape to close active tab — only when panel has focus
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        panelRef.current?.contains(document.activeElement)
      ) {
        if (tabs.length === 1) {
          onCloseAll();
        } else {
          onTabClose(activeTab);
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [tabs.length, activeTab, onTabClose, onCloseAll]);

  // Focus panel on mount
  useEffect(() => {
    panelRef.current?.focus();
  }, []);

  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      className="animate-in fade-in slide-in-from-top-2 overflow-hidden rounded-md border border-blue-500/50 shadow-lg outline-none duration-150"
      role="dialog"
      aria-label="Articulos referenciados"
    >
      {/* Tab bar */}
      <div className="flex items-center border-b border-blue-500/30 bg-blue-500/10">
        <div className="flex flex-1 overflow-x-auto" role="tablist">
          {tabs.map((tab) => {
            const isActive = tab.articleNum === activeTab;
            return (
              <div
                key={tab.articleNum}
                role="tab"
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                className={`group flex shrink-0 cursor-pointer items-center gap-1.5 border-r border-blue-500/20 px-3 py-1.5 text-xs font-medium transition-colors ${
                  isActive
                    ? "bg-background text-blue-700 dark:text-blue-300"
                    : "text-muted-foreground hover:bg-background/50 hover:text-foreground"
                }`}
                onClick={() => onTabSelect(tab.articleNum)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onTabSelect(tab.articleNum);
                  }
                }}
              >
                {isActive && (
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-blue-500" />
                )}
                Art. {tab.articleNum}
                <button
                  type="button"
                  className="ml-0.5 rounded p-0.5 opacity-0 transition-opacity hover:bg-muted group-hover:opacity-100"
                  onClick={(e) => {
                    e.stopPropagation();
                    onTabClose(tab.articleNum);
                  }}
                  aria-label={`Cerrar Art. ${tab.articleNum}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Close all */}
        <div className="flex shrink-0 items-center px-2">
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            onClick={onCloseAll}
            aria-label="Cerrar panel"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Active tab content */}
      {tabs.map((tab) => (
        <div
          key={tab.articleNum}
          role="tabpanel"
          className={tab.articleNum === activeTab ? "block" : "hidden"}
        >
          <PeekTabContent
            codeId={codeId}
            codeName={codeName}
            articleNum={tab.articleNum}
            activeCaseId={activeCaseId}
            requiresExpediente={requiresExpediente}
            onRequestExpediente={onRequestExpediente}
          />
        </div>
      ))}

      {/* Footer */}
      <div className="border-t border-blue-500/20 bg-blue-500/5 px-3 py-1">
        <p className="text-[10px] text-muted-foreground">
          <kbd className="rounded border bg-muted px-1 font-mono text-[10px]">
            Esc
          </kbd>{" "}
          cerrar pestana
          {activeCaseId && (
            <span className="ml-2">· Selecciona texto para anotar</span>
          )}
        </p>
      </div>
    </div>
  );
}
