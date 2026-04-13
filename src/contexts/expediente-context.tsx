"use client";

import {
  createContext,
  useContext,
  useState,
  useReducer,
  useEffect,
  useCallback,
  useMemo,
  type ReactNode,
} from "react";
import type { ExpedienteData } from "@/types";

type ExpedienteContextValue = {
  cases: ExpedienteData[];
  activeCase: ExpedienteData | null;
  activeCaseId: string | null;
  loading: boolean;
  setActiveCaseId: (id: string | null) => void;
  createCase: (name: string, description?: string) => Promise<ExpedienteData>;
  archiveCase: (id: string) => Promise<void>;
  refreshCases: () => void;
};

const ExpedienteContext = createContext<ExpedienteContextValue | null>(null);

const STORAGE_KEY = "neonomos_active_case";

type CasesState = { cases: ExpedienteData[]; loading: boolean };
type CasesAction =
  | { type: "fetch" }
  | { type: "success"; cases: ExpedienteData[] }
  | { type: "error" }
  | { type: "prepend"; expediente: ExpedienteData }
  | { type: "remove"; id: string };

function casesReducer(state: CasesState, action: CasesAction): CasesState {
  switch (action.type) {
    case "fetch":
      return { ...state, loading: true };
    case "success":
      return { cases: action.cases, loading: false };
    case "error":
      return { cases: [], loading: false };
    case "prepend":
      return { ...state, cases: [action.expediente, ...state.cases] };
    case "remove":
      return { ...state, cases: state.cases.filter((e) => e.id !== action.id) };
  }
}

export function ExpedienteProvider({ children }: { children: ReactNode }) {
  const [casesState, dispatchCases] = useReducer(casesReducer, { cases: [], loading: true });
  const { cases, loading } = casesState;
  const [activeCaseId, setActiveCaseIdState] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return localStorage.getItem(STORAGE_KEY);
  });

  const setActiveCaseId = useCallback((id: string | null) => {
    setActiveCaseIdState(id);
    if (id) {
      localStorage.setItem(STORAGE_KEY, id);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  const fetchCases = useCallback(() => {
    dispatchCases({ type: "fetch" });
    fetch("/api/expedientes")
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((data) => {
        const list: ExpedienteData[] = data.expedientes || [];
        dispatchCases({ type: "success", cases: list });
        const ids = list.map((e) => e.id);
        const defaultCase = list.find((e) => e.isDefault);
        setActiveCaseIdState((prev) => {
          if (prev && !ids.includes(prev)) {
            const fallbackId = defaultCase?.id ?? null;
            if (fallbackId) localStorage.setItem(STORAGE_KEY, fallbackId);
            else localStorage.removeItem(STORAGE_KEY);
            return fallbackId;
          }
          if (!prev && defaultCase) {
            localStorage.setItem(STORAGE_KEY, defaultCase.id);
            return defaultCase.id;
          }
          return prev;
        });
      })
      .catch(() => dispatchCases({ type: "error" }));
  }, []);

  useEffect(() => {
    fetchCases();
  }, [fetchCases]);

  const createCase = useCallback(
    async (name: string, description?: string) => {
      const res = await fetch("/api/expedientes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description }),
      });
      if (!res.ok) throw new Error("Error al crear expediente");
      const expediente: ExpedienteData = await res.json();
      dispatchCases({ type: "prepend", expediente });
      setActiveCaseId(expediente.id);
      return expediente;
    },
    [setActiveCaseId]
  );

  const archiveCase = useCallback(
    async (id: string) => {
      await fetch(`/api/expedientes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "archived" }),
      });
      dispatchCases({ type: "remove", id });
      if (activeCaseId === id) {
        setActiveCaseId(null);
      }
    },
    [activeCaseId, setActiveCaseId]
  );

  const activeCase = useMemo(
    () => cases.find((c) => c.id === activeCaseId) || null,
    [cases, activeCaseId]
  );

  const value = useMemo<ExpedienteContextValue>(
    () => ({
      cases,
      activeCase,
      activeCaseId,
      loading,
      setActiveCaseId,
      createCase,
      archiveCase,
      refreshCases: fetchCases,
    }),
    [cases, activeCase, activeCaseId, loading, setActiveCaseId, createCase, archiveCase, fetchCases]
  );

  return (
    <ExpedienteContext.Provider value={value}>
      {children}
    </ExpedienteContext.Provider>
  );
}

export function useExpedienteContext() {
  const ctx = useContext(ExpedienteContext);
  if (!ctx) {
    throw new Error(
      "useExpedienteContext must be used within ExpedienteProvider"
    );
  }
  return ctx;
}
