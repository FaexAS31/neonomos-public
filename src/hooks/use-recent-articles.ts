"use client";

import { useState, useEffect, useCallback } from "react";

export interface RecentArticle {
  id: string;
  articleNum: string;
  codeId: string;
  codeName: string;
  chapter: string;
  visitedAt: number;
}

const STORAGE_KEY = "neonomos_recent_articles";
const MAX_ITEMS = 10;

function readStorage(): RecentArticle[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as RecentArticle[]) : [];
  } catch {
    return [];
  }
}

function writeStorage(items: RecentArticle[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

// Notify other hook instances within same tab
const listeners = new Set<() => void>();
function notifyListeners() {
  listeners.forEach((fn) => fn());
}

export function useRecentArticles() {
  const [articles, setArticles] = useState<RecentArticle[]>(readStorage);

  const refresh = useCallback(() => {
    setArticles(readStorage());
  }, []);

  useEffect(() => {
    listeners.add(refresh);
    return () => {
      listeners.delete(refresh);
    };
  }, [refresh]);

  const addRecent = useCallback(
    (article: Omit<RecentArticle, "visitedAt">) => {
      const current = readStorage().filter((a) => a.id !== article.id);
      const updated = [
        { ...article, visitedAt: Date.now() },
        ...current,
      ].slice(0, MAX_ITEMS);
      writeStorage(updated);
      notifyListeners();
    },
    []
  );

  const clearRecent = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    notifyListeners();
  }, []);

  return { recentArticles: articles, addRecent, clearRecent };
}
