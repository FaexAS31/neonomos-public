"use client";

import { useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  MessageSquarePlus,
  StickyNote,
  Highlighter,
  Trash2,
  PanelRightClose,
  PanelRightOpen,
  Send,
  BookOpen,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import type { ArticleNoteData } from "@/types";

interface NotesPanelProps {
  highlightNotes: ArticleNoteData[];
  generalNotes: ArticleNoteData[];
  doctrineNotes: ArticleNoteData[];
  open: boolean;
  onToggle: () => void;
  onDeleteNote: (noteId: string) => Promise<void>;
  onCreateGeneralNote: (content: string) => Promise<unknown>;
  onCreateDoctrineNote: (data: {
    doctrineAuthor: string;
    doctrineWork: string;
    doctrinePage: string;
    noteContent: string;
  }) => Promise<unknown>;
  onHighlightClick: (note: ArticleNoteData) => void;
  disabled?: boolean;
}

export function NotesPanel({
  highlightNotes,
  generalNotes,
  doctrineNotes,
  open,
  onToggle,
  onDeleteNote,
  onCreateGeneralNote,
  onCreateDoctrineNote,
  onHighlightClick,
  disabled,
}: NotesPanelProps) {
  const [newNote, setNewNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<"general" | "highlights" | "doctrine">("general");

  // Doctrine form state
  const [docAuthor, setDocAuthor] = useState("");
  const [docWork, setDocWork] = useState("");
  const [docPage, setDocPage] = useState("");
  const [docNote, setDocNote] = useState("");

  const handleCreate = useCallback(async () => {
    if (!newNote.trim() || saving) return;
    setSaving(true);
    try {
      await onCreateGeneralNote(newNote.trim());
      setNewNote("");
    } finally {
      setSaving(false);
    }
  }, [newNote, saving, onCreateGeneralNote]);

  const handleCreateDoctrine = useCallback(async () => {
    if (!docAuthor.trim() || !docWork.trim() || saving) return;
    setSaving(true);
    try {
      await onCreateDoctrineNote({
        doctrineAuthor: docAuthor.trim(),
        doctrineWork: docWork.trim(),
        doctrinePage: docPage.trim(),
        noteContent: docNote.trim(),
      });
      setDocAuthor("");
      setDocWork("");
      setDocPage("");
      setDocNote("");
    } finally {
      setSaving(false);
    }
  }, [docAuthor, docWork, docPage, docNote, saving, onCreateDoctrineNote]);

  const totalNotes = highlightNotes.length + generalNotes.length + doctrineNotes.length;

  // Toggle button (always visible)
  if (!open) {
    return (
      <Button
        variant="outline"
        size="sm"
        className="fixed right-4 top-1/2 z-30 -translate-y-1/2 gap-1.5 shadow-md"
        onClick={onToggle}
      >
        <PanelRightOpen className="h-4 w-4" />
        <span className="hidden lg:inline">Notas</span>
        {totalNotes > 0 && (
          <span className="ml-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-medium text-primary-foreground">
            {totalNotes}
          </span>
        )}
      </Button>
    );
  }

  return (
    <div className="flex h-full w-80 shrink-0 flex-col border-l bg-background">
      {/* Header */}
      <div className="flex items-center justify-between border-b px-4 py-3">
        <h3 className="text-sm font-semibold">Notas</h3>
        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onToggle}>
          <PanelRightClose className="h-4 w-4" />
        </Button>
      </div>

      {/* Tabs */}
      <div className="flex border-b">
        <button
          className={`flex flex-1 items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium transition-colors ${
            activeTab === "general"
              ? "border-b-2 border-primary text-primary"
              : "text-muted-foreground hover:text-foreground"
          }`}
          onClick={() => setActiveTab("general")}
        >
          <StickyNote className="h-3.5 w-3.5" />
          Generales
          {generalNotes.length > 0 && (
            <span className="text-[10px] text-muted-foreground">({generalNotes.length})</span>
          )}
        </button>
        <button
          className={`flex flex-1 items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium transition-colors ${
            activeTab === "highlights"
              ? "border-b-2 border-primary text-primary"
              : "text-muted-foreground hover:text-foreground"
          }`}
          onClick={() => setActiveTab("highlights")}
        >
          <Highlighter className="h-3.5 w-3.5" />
          Subrayados
          {highlightNotes.length > 0 && (
            <span className="text-[10px] text-muted-foreground">({highlightNotes.length})</span>
          )}
        </button>
        <button
          className={`flex flex-1 items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium transition-colors ${
            activeTab === "doctrine"
              ? "border-b-2 border-primary text-primary"
              : "text-muted-foreground hover:text-foreground"
          }`}
          onClick={() => setActiveTab("doctrine")}
        >
          <BookOpen className="h-3.5 w-3.5" />
          Doctrina
          {doctrineNotes.length > 0 && (
            <span className="text-[10px] text-muted-foreground">({doctrineNotes.length})</span>
          )}
        </button>
      </div>

      {/* Content */}
      <ScrollArea className="flex-1">
        <div className="p-3 space-y-2">
          {activeTab === "general" && (
            <>
              {generalNotes.length === 0 && (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  Sin notas generales. Escribe una abajo.
                </p>
              )}
              {generalNotes.map((note) => (
                <div
                  key={note.id}
                  className="group rounded-lg border bg-muted/30 p-3 space-y-1.5"
                >
                  <p className="text-sm leading-relaxed">{note.noteContent}</p>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-muted-foreground">
                      {new Date(note.createdAt).toLocaleDateString("es-MX", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 opacity-0 transition-opacity group-hover:opacity-100"
                      onClick={() => onDeleteNote(note.id)}
                    >
                      <Trash2 className="h-3 w-3 text-destructive" />
                    </Button>
                  </div>
                </div>
              ))}
            </>
          )}

          {activeTab === "highlights" && (
            <>
              {highlightNotes.length === 0 && (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  Sin subrayados. Selecciona texto en el articulo para crear uno.
                </p>
              )}
              {highlightNotes.map((note) => (
                <button
                  key={note.id}
                  type="button"
                  className="group w-full rounded-lg border bg-muted/30 p-3 text-left space-y-1.5 transition-colors hover:border-primary/30 hover:bg-muted/50"
                  onClick={() => onHighlightClick(note)}
                >
                  <div
                    className="rounded px-1.5 py-0.5 text-xs italic leading-relaxed"
                    style={{ backgroundColor: note.color + "30" }}
                  >
                    &ldquo;{(note.selectedText ?? "").slice(0, 120)}
                    {(note.selectedText ?? "").length > 120 ? "..." : ""}
                    &rdquo;
                  </div>
                  {note.noteContent && (
                    <p className="text-sm leading-relaxed">{note.noteContent}</p>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-muted-foreground">
                      {new Date(note.createdAt).toLocaleDateString("es-MX", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 opacity-0 transition-opacity group-hover:opacity-100"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteNote(note.id);
                      }}
                    >
                      <Trash2 className="h-3 w-3 text-destructive" />
                    </Button>
                  </div>
                </button>
              ))}
            </>
          )}

          {activeTab === "doctrine" && (
            <>
              {doctrineNotes.length === 0 && (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  Sin referencias de doctrina. Agrega una cita abajo.
                </p>
              )}
              {doctrineNotes.map((note) => (
                <div
                  key={note.id}
                  className="group rounded-lg border bg-muted/30 p-3 space-y-1.5"
                >
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium leading-snug">
                      {note.doctrineAuthor}
                    </p>
                    <p className="text-xs italic text-muted-foreground leading-snug">
                      {note.doctrineWork}
                      {note.doctrinePage && `, p. ${note.doctrinePage}`}
                    </p>
                  </div>
                  {note.noteContent && (
                    <p className="text-sm leading-relaxed text-foreground/80">
                      {note.noteContent}
                    </p>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-muted-foreground">
                      {new Date(note.createdAt).toLocaleDateString("es-MX", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 opacity-0 transition-opacity group-hover:opacity-100"
                      onClick={() => onDeleteNote(note.id)}
                    >
                      <Trash2 className="h-3 w-3 text-destructive" />
                    </Button>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </ScrollArea>

      {/* Create general note (only on general tab) */}
      {activeTab === "general" && !disabled && (
        <div className="border-t p-3">
          <div className="flex gap-2">
            <Textarea
              placeholder="Nota general sobre este articulo..."
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              className="min-h-[60px] text-sm"
              rows={2}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  handleCreate();
                }
              }}
            />
          </div>
          <Button
            size="sm"
            className="mt-2 w-full gap-1.5"
            onClick={handleCreate}
            disabled={!newNote.trim() || saving}
          >
            <Send className="h-3 w-3" />
            {saving ? "Guardando..." : "Agregar nota"}
          </Button>
        </div>
      )}

      {/* Create doctrine citation (only on doctrine tab) */}
      {activeTab === "doctrine" && !disabled && (
        <div className="border-t p-3 space-y-2">
          <Input
            placeholder="Autor (ej. Garcia Maynez, Eduardo)"
            value={docAuthor}
            onChange={(e) => setDocAuthor(e.target.value)}
            className="text-sm"
          />
          <Input
            placeholder="Obra (ej. Introduccion al Estudio del Derecho)"
            value={docWork}
            onChange={(e) => setDocWork(e.target.value)}
            className="text-sm"
          />
          <Input
            placeholder="Pagina(s) (opcional, ej. 45-48)"
            value={docPage}
            onChange={(e) => setDocPage(e.target.value)}
            className="text-sm"
          />
          <Textarea
            placeholder="Nota o comentario (opcional)..."
            value={docNote}
            onChange={(e) => setDocNote(e.target.value)}
            className="min-h-[40px] text-sm"
            rows={2}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                handleCreateDoctrine();
              }
            }}
          />
          <Button
            size="sm"
            className="w-full gap-1.5"
            onClick={handleCreateDoctrine}
            disabled={!docAuthor.trim() || !docWork.trim() || saving}
          >
            <BookOpen className="h-3 w-3" />
            {saving ? "Guardando..." : "Agregar cita"}
          </Button>
        </div>
      )}
    </div>
  );
}

export function NotesPanelToggle({
  totalNotes,
  onClick,
}: {
  totalNotes: number;
  onClick: () => void;
}) {
  return (
    <Button
      variant="outline"
      size="sm"
      className="gap-1.5"
      onClick={onClick}
    >
      <MessageSquarePlus className="h-4 w-4" />
      <span className="hidden sm:inline">Notas</span>
      {totalNotes > 0 && (
        <span className="ml-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-medium text-primary-foreground">
          {totalNotes}
        </span>
      )}
    </Button>
  );
}
