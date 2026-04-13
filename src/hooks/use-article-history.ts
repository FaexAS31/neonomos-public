"use client";

import { useReducer, useEffect } from "react";

type VersionDecree = {
  id: string;
  decreeNumber: string | null;
  publishDate: string;
  effectiveDate: string | null;
  description: string | null;
};

export type ArticleVersionEntry = {
  id: string;
  versionNumber: number;
  content: string;
  contentHash: string;
  book: string;
  title: string;
  chapter: string;
  changedFields: Record<string, unknown> | null;
  detectedAt: string;
  effectiveDate: string | null;
  validFrom: string | null;
  validTo: string | null;
  decree: VersionDecree | null;
};

type HistoryState = {
  versions: ArticleVersionEntry[];
  totalVersions: number;
  loading: boolean;
  error: string | null;
};

type HistoryAction =
  | { type: "fetch" }
  | { type: "success"; versions: ArticleVersionEntry[]; totalVersions: number }
  | { type: "error"; message: string };

function historyReducer(_state: HistoryState, action: HistoryAction): HistoryState {
  switch (action.type) {
    case "fetch":
      return { versions: [], totalVersions: 0, loading: true, error: null };
    case "success":
      return { versions: action.versions, totalVersions: action.totalVersions, loading: false, error: null };
    case "error":
      return { versions: [], totalVersions: 0, loading: false, error: action.message };
  }
}

export function useArticleHistory(articleId: string) {
  const [state, dispatch] = useReducer(historyReducer, {
    versions: [],
    totalVersions: 0,
    loading: true,
    error: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    dispatch({ type: "fetch" });

    fetch(`/api/articulos/${encodeURIComponent(articleId)}/historial`, {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error("Error al cargar historial");
        return res.json();
      })
      .then((data) => {
        dispatch({
          type: "success",
          versions: data.versions || [],
          totalVersions: data.totalVersions || 0,
        });
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        dispatch({ type: "error", message: err.message });
      });

    return () => {
      controller.abort();
    };
  }, [articleId]);

  return state;
}
