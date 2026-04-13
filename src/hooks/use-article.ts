"use client";

import { useReducer, useEffect } from "react";
import type { ArticleDetail } from "@/types";

type State = {
  article: ArticleDetail | null;
  loading: boolean;
  error: string | null;
};

type Action =
  | { type: "fetch" }
  | { type: "success"; article: ArticleDetail }
  | { type: "error"; message: string };

function reducer(_state: State, action: Action): State {
  switch (action.type) {
    case "fetch":
      return { article: null, loading: true, error: null };
    case "success":
      return { article: action.article, loading: false, error: null };
    case "error":
      return { article: null, loading: false, error: action.message };
  }
}

export function useArticle(id: string | null) {
  const [state, dispatch] = useReducer(reducer, {
    article: null,
    loading: !!id,
    error: null,
  });

  useEffect(() => {
    if (!id) return;

    const controller = new AbortController();
    dispatch({ type: "fetch" });

    fetch(`/api/articulos/${id}`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error("Error al cargar artículo");
        return res.json();
      })
      .then((article) => {
        dispatch({ type: "success", article });
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        dispatch({ type: "error", message: err.message });
      });

    return () => {
      controller.abort();
    };
  }, [id]);

  if (!id) return { article: null, loading: false, error: null };
  return state;
}
