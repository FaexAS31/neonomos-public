"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { Bell, Check, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  createdAt: string;
}

function formatTimeAgo(dateStr: string): string {
  const seconds = Math.floor(
    (Date.now() - new Date(dateStr).getTime()) / 1000
  );
  if (seconds < 60) return "ahora";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

export function NotificationBell() {
  const [unreadCount, setUnreadCount] = useState(0);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const router = useRouter();
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Poll unread count every 60s
  useEffect(() => {
    let cancelled = false;

    const fetchCount = () => {
      fetch("/api/notifications/unread-count")
        .then((res) => res.json())
        .then((data) => {
          if (!cancelled && typeof data.count === "number") {
            setUnreadCount(data.count);
          }
        })
        .catch(() => {});
    };

    fetchCount();
    const interval = setInterval(fetchCount, 60_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    if (!dropdownOpen) return;
    function handleClick(e: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [dropdownOpen]);

  // Fetch notifications when dropdown opens
  const openDropdown = useCallback(() => {
    setDropdownOpen(true);
    setLoadingNotifs(true);
    fetch("/api/notifications?limit=10")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data.notifications)) {
          setNotifications(data.notifications);
        }
        setLoadingNotifs(false);
      })
      .catch(() => setLoadingNotifs(false));
  }, []);

  const handleMarkRead = useCallback(
    async (notif: NotificationItem) => {
      if (!notif.read) {
        const prevNotifs = notifications;
        const prevCount = unreadCount;
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n))
        );
        setUnreadCount((c) => Math.max(0, c - 1));
        try {
          await fetch(`/api/notifications/${notif.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ read: true }),
          });
        } catch {
          setNotifications(prevNotifs);
          setUnreadCount(prevCount);
        }
      }
      if (notif.link) {
        setDropdownOpen(false);
        router.push(notif.link);
      }
    },
    [router, notifications, unreadCount]
  );

  const handleMarkAllRead = useCallback(async () => {
    const prevNotifs = notifications;
    const prevCount = unreadCount;
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
    try {
      await fetch("/api/notifications/mark-all-read", { method: "POST" });
    } catch {
      setNotifications(prevNotifs);
      setUnreadCount(prevCount);
    }
  }, [notifications, unreadCount]);

  return (
    <div className="relative" ref={dropdownRef}>
      <Button
        variant="ghost"
        size="icon"
        className="relative"
        onClick={() => (dropdownOpen ? setDropdownOpen(false) : openDropdown())}
        title="Notificaciones"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </Button>

      {dropdownOpen && (
        <div className="absolute right-0 top-full z-50 mt-2 w-80 rounded-lg border bg-popover shadow-lg">
          <div className="flex items-center justify-between border-b px-3 py-2">
            <span className="text-xs font-semibold">Notificaciones</span>
            {unreadCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="h-6 gap-1 px-2 text-[10px]"
                onClick={handleMarkAllRead}
              >
                <CheckCheck className="h-3 w-3" />
                Marcar todas
              </Button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto">
            {loadingNotifs && (
              <div className="space-y-2 p-3">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-12 animate-pulse rounded bg-muted"
                  />
                ))}
              </div>
            )}

            {!loadingNotifs && notifications.length === 0 && (
              <div className="p-6 text-center">
                <Bell className="mx-auto h-6 w-6 text-muted-foreground/30" />
                <p className="mt-2 text-xs text-muted-foreground">
                  Sin notificaciones
                </p>
              </div>
            )}

            {!loadingNotifs &&
              notifications.map((notif) => (
                <button
                  key={notif.id}
                  type="button"
                  className={`flex w-full gap-2 border-b px-3 py-2.5 text-left transition-colors hover:bg-muted/50 last:border-b-0 ${
                    notif.read ? "opacity-60" : ""
                  }`}
                  onClick={() => handleMarkRead(notif)}
                >
                  {!notif.read && (
                    <div className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
                  )}
                  {notif.read && (
                    <Check className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium">
                      {notif.title}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[10px] text-muted-foreground">
                      {notif.body}
                    </p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground/60">
                      {formatTimeAgo(notif.createdAt)}
                    </p>
                  </div>
                </button>
              ))}
          </div>

          {notifications.length > 0 && (
            <div className="border-t px-3 py-2">
              <Button
                variant="ghost"
                size="sm"
                className="w-full text-xs"
                onClick={() => {
                  setDropdownOpen(false);
                  router.push("/app/notificaciones");
                }}
              >
                Ver todas
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
