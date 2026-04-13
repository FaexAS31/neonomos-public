"use client";

import { useState, useEffect, useCallback } from "react";
import { Bell, BellOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTrackEvent } from "@/hooks/use-track-event";

interface FollowButtonProps {
  codeId: string;
  articleId?: string;
}

export function FollowButton({ codeId, articleId }: FollowButtonProps) {
  const [following, setFollowing] = useState(false);
  const [loading, setLoading] = useState(true);
  const trackEvent = useTrackEvent();

  // Fetch initial follow state
  useEffect(() => {
    let cancelled = false;

    fetch("/api/follows")
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        const isFollowing = Array.isArray(data) && data.some(
          (f: { codeId: string; articleId: string | null }) =>
            f.codeId === codeId &&
            (articleId ? f.articleId === articleId : f.articleId === null)
        );
        setFollowing(isFollowing);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [codeId, articleId]);

  const toggle = useCallback(async () => {
    // Optimistic update
    const prev = following;
    setFollowing(!prev);
    trackEvent("follow_toggle", {
      codeId,
      articleId: articleId || null,
      action: prev ? "unfollow" : "follow",
    });

    try {
      if (prev) {
        const res = await fetch("/api/follows", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ codeId, articleId: articleId || null }),
        });
        if (!res.ok) setFollowing(prev);
      } else {
        const res = await fetch("/api/follows", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ codeId, articleId: articleId || null }),
        });
        if (!res.ok) setFollowing(prev);
      }
    } catch {
      setFollowing(prev);
    }
  }, [following, codeId, articleId, trackEvent]);

  if (loading) {
    return (
      <Button variant="outline" size="sm" className="gap-1.5" disabled>
        <Bell className="h-4 w-4" />
        <span className="hidden sm:inline">Seguir</span>
      </Button>
    );
  }

  return (
    <Button
      variant={following ? "default" : "outline"}
      size="sm"
      className="gap-1.5"
      onClick={toggle}
    >
      {following ? (
        <BellOff className="h-4 w-4" />
      ) : (
        <Bell className="h-4 w-4" />
      )}
      <span className="hidden sm:inline">
        {following ? "Siguiendo" : "Seguir"}
      </span>
    </Button>
  );
}
