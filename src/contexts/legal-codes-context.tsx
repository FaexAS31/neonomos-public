"use client";

import {
  createContext,
  useContext,
  useReducer,
  useEffect,
  type ReactNode,
} from "react";
import type { LegalCodeOption } from "@/hooks/use-legal-codes";

type State = {
  codes: LegalCodeOption[];
  loading: boolean;
};

type Action =
  | { type: "fetch" }
  | { type: "success"; codes: LegalCodeOption[] }
  | { type: "error" };

function reducer(_state: State, action: Action): State {
  switch (action.type) {
    case "fetch":
      return { codes: [], loading: true };
    case "success":
      return { codes: action.codes, loading: false };
    case "error":
      return { codes: [], loading: false };
  }
}

const LegalCodesContext = createContext<State>({ codes: [], loading: true });

export function LegalCodesProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, {
    codes: [],
    loading: true,
  });

  useEffect(() => {
    let cancelled = false;
    dispatch({ type: "fetch" });

    fetch("/api/codigos")
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((data) => {
        if (!cancelled) dispatch({ type: "success", codes: data.codes });
      })
      .catch(() => {
        if (!cancelled) dispatch({ type: "error" });
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <LegalCodesContext.Provider value={state}>
      {children}
    </LegalCodesContext.Provider>
  );
}

export function useLegalCodesContext() {
  return useContext(LegalCodesContext);
}
