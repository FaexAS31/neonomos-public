"use client";

import { useReducer, useEffect, useCallback } from "react";
import Link from "next/link";
import { Bell, Check, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AppBreadcrumb } from "@/components/app-breadcrumb";

interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  createdAt: string;
}

type State = {
  notifications: Notification[];
  total: number;
  page: number;
  loading: boolean;
  filter: "all" | "unread";
};

type Action =
  | { type: "fetch" }
  | {
      type: "success";
      notifications: Notification[];
      total: number;
      page: number;
    }
  | { type: "mark_read"; id: string }
  | { type: "mark_all_read" }
  | { type: "set_filter"; filter: "all" | "unread" };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "fetch":
      return { ...state, loading: true };
    case "success":
      return {
        ...state,
        notifications: action.notifications,
        total: action.total,
        page: action.page,
        loading: false,
      };
    case "mark_read":
      return {
        ...state,
        notifications: state.notifications.map((n) =>
          n.id === action.id ? { ...n, read: true } : n
        ),
      };
    case "mark_all_read":
      return {
        ...state,
        notifications: state.notifications.map((n) => ({ ...n, read: true })),
      };
    case "set_filter":
      return { ...state, filter: action.filter, page: 1 };
  }
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("es-MX", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function NotificacionesPage() {
  const [state, dispatch] = useReducer(reducer, {
    notifications: [],
    total: 0,
    page: 1,
    loading: true,
    filter: "all",
  });

  const fetchNotifications = useCallback(
    (page: number, filter: "all" | "unread") => {
      dispatch({ type: "fetch" });
      const params = new URLSearchParams({
        page: String(page),
        limit: "20",
      });
      if (filter === "unread") params.set("read", "false");

      fetch(`/api/notifications?${params}`)
        .then((res) => res.json())
        .then((data) => {
          dispatch({
            type: "success",
            notifications: data.notifications || [],
            total: data.total || 0,
            page,
          });
        })
        .catch(() => {
          dispatch({ type: "success", notifications: [], total: 0, page: 1 });
        });
    },
    []
  );

  useEffect(() => {
    fetchNotifications(state.page, state.filter);
  }, [state.page, state.filter, fetchNotifications]);

  const handleMarkRead = useCallback(async (id: string) => {
    dispatch({ type: "mark_read", id });
    await fetch(`/api/notifications/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ read: true }),
    });
  }, []);

  const handleMarkAllRead = useCallback(async () => {
    dispatch({ type: "mark_all_read" });
    await fetch("/api/notifications/mark-all-read", { method: "POST" });
  }, []);

  const totalPages = Math.ceil(state.total / 20);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <AppBreadcrumb segments={[{ label: "Notificaciones" }]} />
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Notificaciones</h1>
        <div className="flex gap-2">
          <Button
            variant={state.filter === "all" ? "default" : "outline"}
            size="sm"
            onClick={() => dispatch({ type: "set_filter", filter: "all" })}
          >
            Todas
          </Button>
          <Button
            variant={state.filter === "unread" ? "default" : "outline"}
            size="sm"
            onClick={() => dispatch({ type: "set_filter", filter: "unread" })}
          >
            No leidas
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="gap-1"
            onClick={handleMarkAllRead}
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Marcar todas
          </Button>
        </div>
      </div>

      {state.loading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-16 animate-pulse rounded-lg border bg-muted"
            />
          ))}
        </div>
      )}

      {!state.loading && state.notifications.length === 0 && (
        <div className="py-12 text-center">
          <Bell className="mx-auto h-10 w-10 text-muted-foreground/30" />
          <p className="mt-3 text-sm text-muted-foreground">
            {state.filter === "unread"
              ? "No tienes notificaciones sin leer"
              : "No tienes notificaciones"}
          </p>
        </div>
      )}

      {!state.loading && (
        <div className="space-y-2">
          {state.notifications.map((notif) => (
            <div
              key={notif.id}
              className={`flex items-start gap-3 rounded-lg border px-4 py-3 transition-colors ${
                notif.read
                  ? "opacity-60"
                  : "border-primary/20 bg-primary/5"
              }`}
            >
              {!notif.read && (
                <div className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-primary" />
              )}
              {notif.read && (
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <p className="text-sm font-medium">{notif.title}</p>
                  <Badge variant="outline" className="text-[10px]">
                    {notif.type}
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {notif.body}
                </p>
                <p className="mt-1 text-[10px] text-muted-foreground/60">
                  {formatDate(notif.createdAt)}
                </p>
              </div>
              <div className="flex shrink-0 gap-1">
                {!notif.read && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => handleMarkRead(notif.id)}
                    title="Marcar como leida"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </Button>
                )}
                {notif.link && (
                  <Button variant="ghost" size="sm" className="h-7 text-xs" asChild>
                    <Link href={notif.link}>Ver</Link>
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={state.page <= 1}
            onClick={() =>
              fetchNotifications(state.page - 1, state.filter)
            }
          >
            Anterior
          </Button>
          <span className="text-xs text-muted-foreground">
            {state.page} / {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={state.page >= totalPages}
            onClick={() =>
              fetchNotifications(state.page + 1, state.filter)
            }
          >
            Siguiente
          </Button>
        </div>
      )}
    </div>
  );
}
