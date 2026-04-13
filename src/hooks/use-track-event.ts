"use client";

import { useCallback } from "react";

/**
 * Generate or retrieve a session ID for behavioral event correlation.
 * Uses sessionStorage so it persists within a browser tab session
 * but resets when the tab is closed.
 */
function getSessionId(): string {
  if (typeof window === "undefined") return "ssr";
  let id = sessionStorage.getItem("neonomos_session_id");
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem("neonomos_session_id", id);
  }
  return id;
}

export function useTrackEvent() {
  const trackEvent = useCallback(
    (eventType: string, metadata?: Record<string, unknown>) => {
      fetch("/api/eventos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventType,
          metadata: {
            ...metadata,
            sessionId: getSessionId(),
            ts: Date.now(),
          },
        }),
      }).catch(() => {
        // Non-critical — silently fail
      });
    },
    []
  );

  return trackEvent;
}
