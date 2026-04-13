"use client";

import { useReducer, useEffect } from "react";
import type { HierarchyNode } from "@/types";

type State = {
  tree: HierarchyNode[];
  loading: boolean;
  error: string | null;
};

type Action =
  | { type: "success"; tree: HierarchyNode[] }
  | { type: "error"; message: string };

function reducer(_state: State, action: Action): State {
  switch (action.type) {
    case "success":
      return { tree: action.tree, loading: false, error: null };
    case "error":
      return { tree: [], loading: false, error: action.message };
  }
}

export function useHierarchy(codeId: string) {
  const [state, dispatch] = useReducer(reducer, {
    tree: [],
    loading: true,
    error: null,
  });

  useEffect(() => {
    if (!codeId) return;
    let cancelled = false;

    fetch(`/api/articulos?codeId=${encodeURIComponent(codeId)}`)
      .then((res) => {
        if (!res.ok) throw new Error("Error al cargar jerarquía");
        return res.json();
      })
      .then((tree) => {
        if (!cancelled) dispatch({ type: "success", tree });
      })
      .catch((err) => {
        if (!cancelled) dispatch({ type: "error", message: err.message });
      });

    return () => {
      cancelled = true;
    };
  }, [codeId]);

  return state;
}
