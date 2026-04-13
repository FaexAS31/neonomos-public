"use client";

import { useReducer, useEffect, useCallback, useMemo } from "react";
import type { ArticleNoteData } from "@/types";

type State = {
  notes: ArticleNoteData[];
  loading: boolean;
};

type Action =
  | { type: "fetch" }
  | { type: "success"; notes: ArticleNoteData[] }
  | { type: "error" }
  | { type: "add"; note: ArticleNoteData }
  | { type: "remove"; noteId: string }
  | { type: "update"; noteId: string; data: Partial<ArticleNoteData> };

function sortNotes(notes: ArticleNoteData[]): ArticleNoteData[] {
  return [...notes].sort((a, b) => {
    // General notes first, then highlights by offset
    if (a.noteType !== b.noteType) return a.noteType === "general" ? -1 : 1;
    if (a.noteType === "highlight" && b.noteType === "highlight") {
      return (a.startOffset ?? 0) - (b.startOffset ?? 0);
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "fetch":
      return { ...state, loading: true };
    case "success":
      return { notes: action.notes, loading: false };
    case "error":
      return { notes: [], loading: false };
    case "add":
      return { ...state, notes: sortNotes([...state.notes, action.note]) };
    case "remove":
      return {
        ...state,
        notes: state.notes.filter((n) => n.id !== action.noteId),
      };
    case "update":
      return {
        ...state,
        notes: state.notes.map((n) =>
          n.id === action.noteId ? { ...n, ...action.data } : n
        ),
      };
  }
}

export function useArticleNotes(caseId: string | null, articleId: string) {
  const [state, dispatch] = useReducer(reducer, {
    notes: [],
    loading: !!caseId,
  });

  useEffect(() => {
    if (!caseId || !articleId) return;

    const controller = new AbortController();
    dispatch({ type: "fetch" });

    fetch(`/api/expedientes/${caseId}/notas?articleId=${articleId}`, {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((data) => {
        dispatch({ type: "success", notes: data.notes });
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        dispatch({ type: "error" });
      });

    return () => {
      controller.abort();
    };
  }, [caseId, articleId]);

  const createNote = useCallback(
    async (data: {
      noteType?: "highlight" | "general" | "doctrine";
      selectedText?: string;
      startOffset?: number;
      endOffset?: number;
      noteContent: string;
      color?: string;
      doctrineAuthor?: string;
      doctrineWork?: string;
      doctrinePage?: string;
    }) => {
      if (!caseId) return;
      const payload = {
        ...data,
        noteType: data.noteType ?? "highlight",
        articleId,
      };
      const res = await fetch(`/api/expedientes/${caseId}/notas`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("Error al crear nota");
      const note = await res.json();
      dispatch({ type: "add", note });
      return note;
    },
    [caseId, articleId]
  );

  const deleteNote = useCallback(async (noteId: string) => {
    const res = await fetch(`/api/notas/${noteId}`, { method: "DELETE" });
    if (!res.ok) throw new Error("Error al eliminar nota");
    dispatch({ type: "remove", noteId });
  }, []);

  const updateNote = useCallback(
    async (noteId: string, data: { noteContent?: string; color?: string }) => {
      const res = await fetch(`/api/notas/${noteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Error al actualizar nota");
      dispatch({ type: "update", noteId, data });
    },
    []
  );

  const highlightNotes = useMemo(
    () => state.notes.filter((n) => n.noteType === "highlight"),
    [state.notes]
  );

  const generalNotes = useMemo(
    () => state.notes.filter((n) => n.noteType === "general"),
    [state.notes]
  );

  const doctrineNotes = useMemo(
    () => state.notes.filter((n) => n.noteType === "doctrine"),
    [state.notes]
  );

  return {
    ...state,
    highlightNotes,
    generalNotes,
    doctrineNotes,
    createNote,
    deleteNote,
    updateNote,
  };
}
