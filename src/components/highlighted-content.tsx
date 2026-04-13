"use client";

import { useState, useRef, useCallback, useMemo, Fragment } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MessageSquarePlus, Trash2, X } from "lucide-react";
import { ArticlePeekPanel, type PeekTab } from "@/components/article-peek";
import {
  classifyLine,
  lineFormatClass,
  findArticleReferences,
  buildSegments,
} from "@/lib/legal-text-utils";
import type { ArticleNoteData } from "@/types";

interface HighlightedContentProps {
  content: string;
  codeId: string;
  codeName: string;
  currentArticleNum?: string;
  notes: ArticleNoteData[];
  activeCaseId: string | null;
  onCreateNote: (data: {
    selectedText: string;
    startOffset: number;
    endOffset: number;
    noteContent: string;
  }) => Promise<unknown>;
  onDeleteNote: (noteId: string) => Promise<void>;
  requiresExpediente?: boolean;
  onRequestExpediente?: () => void;
}

type Selection = {
  text: string;
  start: number;
  end: number;
  x: number;
  y: number;
};

/**
 * Renders a text fragment with article reference auto-links.
 * Clicking a reference opens it as a tab in the peek panel.
 */
function TextWithRefs({
  text,
  currentArticleNum,
  onPeekOpen,
}: {
  text: string;
  currentArticleNum?: string;
  onPeekOpen: (articleNum: string) => void;
}) {
  const refs = findArticleReferences(text);
  if (refs.length === 0) return <>{text}</>;

  const parts: React.ReactNode[] = [];
  let lastEnd = 0;

  for (const ref of refs) {
    if (ref.articleNum === currentArticleNum) continue;

    if (ref.index > lastEnd) {
      parts.push(text.slice(lastEnd, ref.index));
    }

    parts.push(
      <button
        key={ref.index}
        type="button"
        className="cursor-pointer rounded-sm text-blue-600 underline decoration-blue-400/50 decoration-dotted underline-offset-2 transition-colors hover:text-blue-800 hover:decoration-solid dark:text-blue-400 dark:hover:text-blue-300"
        onClick={(e) => {
          e.stopPropagation();
          onPeekOpen(ref.articleNum);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onPeekOpen(ref.articleNum);
          }
        }}
        title={`Ver Art. ${ref.articleNum}`}
        aria-haspopup="dialog"
      >
        {ref.fullMatch}
      </button>
    );
    lastEnd = ref.endIndex;
  }

  if (lastEnd < text.length) {
    parts.push(text.slice(lastEnd));
  }

  if (parts.length === 0) return <>{text}</>;
  return <>{parts}</>;
}

export function HighlightedContent({
  content,
  codeId,
  codeName,
  currentArticleNum,
  notes,
  activeCaseId,
  onCreateNote,
  onDeleteNote,
  requiresExpediente,
  onRequestExpediente,
}: HighlightedContentProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [newNoteText, setNewNoteText] = useState("");
  const [saving, setSaving] = useState(false);

  // Tabbed peek state
  const [peekTabs, setPeekTabs] = useState<PeekTab[]>([]);
  const [activeTabNum, setActiveTabNum] = useState<string>("");

  const handleMouseUp = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !contentRef.current) return;

    const range = sel.getRangeAt(0);
    const text = sel.toString().trim();
    if (!text) return;

    const rect = range.getBoundingClientRect();
    const containerRect = contentRef.current.getBoundingClientRect();
    const x = Math.max(0, rect.left - containerRect.left);
    const y = rect.bottom - containerRect.top;

    const startContainer = range.startContainer;
    const startRangeOffset = range.startOffset;
    const container = contentRef.current;

    requestAnimationFrame(() => {
      const preRange = document.createRange();
      preRange.selectNodeContents(container);
      preRange.setEnd(startContainer, startRangeOffset);
      const startOffset = preRange.toString().length;
      const endOffset = startOffset + text.length;

      setSelection({ text, start: startOffset, end: endOffset, x, y });
      setActiveNoteId(null);
    });
  }, []);

  const handleSave = async () => {
    if (!selection || !newNoteText.trim()) return;
    setSaving(true);
    try {
      await onCreateNote({
        selectedText: selection.text,
        startOffset: selection.start,
        endOffset: selection.end,
        noteContent: newNoteText.trim(),
      });
      setSelection(null);
      setNewNoteText("");
      window.getSelection()?.removeAllRanges();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (noteId: string) => {
    await onDeleteNote(noteId);
    setActiveNoteId(null);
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
    () => buildSegments(content, validNotes),
    [content, validNotes]
  );
  const activeNote = activeNoteId
    ? notes.find((n) => n.id === activeNoteId)
    : null;

  // ─── Peek tab management ─────────────────────────

  const MAX_PEEK_TABS = 5;

  const handlePeekOpen = useCallback((articleNum: string) => {
    setPeekTabs((prev) => {
      const exists = prev.some((t) => t.articleNum === articleNum);
      if (exists) return prev;
      const next = [...prev, { articleNum }];
      // Close oldest tabs if over limit
      if (next.length > MAX_PEEK_TABS) {
        return next.slice(next.length - MAX_PEEK_TABS);
      }
      return next;
    });
    setActiveTabNum(articleNum);

    // Clear main article UI states
    setSelection(null);
    setActiveNoteId(null);
    window.getSelection()?.removeAllRanges();
  }, []);

  const handleTabSelect = useCallback((articleNum: string) => {
    setActiveTabNum(articleNum);
  }, []);

  const handleTabClose = useCallback(
    (articleNum: string) => {
      setPeekTabs((prev) => {
        const next = prev.filter((t) => t.articleNum !== articleNum);
        if (next.length === 0) {
          setActiveTabNum("");
        } else if (articleNum === activeTabNum) {
          setActiveTabNum(next[next.length - 1].articleNum);
        }
        return next;
      });
    },
    [activeTabNum]
  );

  const handleCloseAll = useCallback(() => {
    setPeekTabs([]);
    setActiveTabNum("");
  }, []);

  const hasPeek = peekTabs.length > 0;

  // ─── Render segments (memoized to avoid recreating DOM on unrelated state changes) ───

  const handleNoteClick = useCallback((noteId: string) => {
    setActiveNoteId((prev) => prev === noteId ? null : noteId);
    setSelection(null);
  }, []);

  const renderedSegments = useMemo(() => {
    const elements: React.ReactNode[] = [];

    for (let si = 0; si < segments.length; si++) {
      const seg = segments[si];
      const lines = seg.text.split("\n");

      for (let li = 0; li < lines.length; li++) {
        const lineText = lines[li];
        const trimmed = lineText.trim();

        const format = classifyLine(trimmed);
        const formatCls = lineFormatClass(format);

        const textContent = trimmed ? (
          <TextWithRefs
            text={lineText}
            currentArticleNum={currentArticleNum}
            onPeekOpen={handlePeekOpen}
          />
        ) : (
          lineText
        );

        if (seg.noteId) {
          const noteId = seg.noteId;
          elements.push(
            <mark
              key={`${si}-${li}`}
              role="button"
              tabIndex={0}
              aria-label={`Nota sobre: ${trimmed.slice(0, 40)}`}
              className={`cursor-pointer rounded-sm px-0.5 transition-opacity hover:opacity-80 ${formatCls}`}
              style={{ backgroundColor: seg.color || "#fef08a" }}
              onClick={(e) => {
                e.stopPropagation();
                handleNoteClick(noteId);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  handleNoteClick(noteId);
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

        if (li < lines.length - 1) {
          elements.push("\n");
        }
      }
    }

    return elements;
  }, [segments, currentArticleNum, handlePeekOpen, handleNoteClick]);

  return (
    <div className="relative">
      <div
        ref={contentRef}
        className="whitespace-pre-wrap text-base leading-7 tracking-normal text-foreground/90"
        onMouseUp={handleMouseUp}
      >
        {renderedSegments}
      </div>

      {/* Tabbed peek panel — hidden via CSS to preserve state */}
      <div className={hasPeek ? "mt-4" : "hidden"}>
        <ArticlePeekPanel
          tabs={peekTabs}
          activeTab={activeTabNum}
          codeId={codeId}
          codeName={codeName}
          activeCaseId={activeCaseId}
          requiresExpediente={!!requiresExpediente}
          onRequestExpediente={onRequestExpediente}
          onTabSelect={handleTabSelect}
          onTabClose={handleTabClose}
          onCloseAll={handleCloseAll}
        />
      </div>

      {/* Selection popover */}
      {selection && (
        <div
          role="dialog"
          aria-label="Crear nota"
          className="absolute z-20 w-72 max-w-[calc(100%-1rem)] rounded-lg border bg-popover p-3 shadow-lg"
          style={{ left: Math.min(selection.x, (contentRef.current?.offsetWidth ?? 288) - 288), top: selection.y + 8 }}
        >
          <p className="mb-2 text-xs italic text-muted-foreground">
            &ldquo;
            {selection.text.slice(0, 80)}
            {selection.text.length > 80 ? "..." : ""}
            &rdquo;
          </p>

          {requiresExpediente ? (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">
                Necesitas un expediente activo para guardar notas.
              </p>
              <Button
                size="sm"
                onClick={() => {
                  onRequestExpediente?.();
                  setSelection(null);
                  window.getSelection()?.removeAllRanges();
                }}
              >
                Crear expediente
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setSelection(null);
                  window.getSelection()?.removeAllRanges();
                }}
              >
                Cancelar
              </Button>
            </div>
          ) : (
            <>
              <Textarea
                aria-label="Contenido de la nota"
                placeholder="Escribe tu nota..."
                value={newNoteText}
                onChange={(e) => setNewNoteText(e.target.value)}
                className="mb-2 text-sm"
                rows={2}
                autoFocus
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  onClick={handleSave}
                  disabled={!newNoteText.trim() || saving}
                  className="gap-1"
                >
                  <MessageSquarePlus className="h-3 w-3" />
                  {saving ? "Guardando..." : "Guardar"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setSelection(null);
                    setNewNoteText("");
                    window.getSelection()?.removeAllRanges();
                  }}
                >
                  Cancelar
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Active note viewer */}
      {activeNote && (
        <div className="mt-3 rounded-lg border bg-muted/50 p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p
                className="mb-1 rounded px-1 text-xs italic"
                style={{ backgroundColor: /^#[0-9a-fA-F]{6}$/.test(activeNote.color) ? activeNote.color + "40" : `color-mix(in srgb, ${activeNote.color} 25%, transparent)` }}
              >
                &ldquo;
                {(activeNote.selectedText ?? "").slice(0, 100)}
                {(activeNote.selectedText ?? "").length > 100 ? "..." : ""}
                &rdquo;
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
                aria-label="Cerrar nota"
                onClick={() => setActiveNoteId(null)}
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
