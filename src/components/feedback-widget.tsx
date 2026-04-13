"use client";

import { useState } from "react";
import { ThumbsUp, ThumbsDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

interface FeedbackWidgetProps {
  articleId: string;
}

export function FeedbackWidget({ articleId }: FeedbackWidgetProps) {
  const [submitted, setSubmitted] = useState(false);
  const [showComment, setShowComment] = useState(false);
  const [comment, setComment] = useState("");
  const [selectedUseful, setSelectedUseful] = useState<boolean | null>(null);

  async function handleFeedback(isUseful: boolean) {
    setSelectedUseful(isUseful);

    if (!isUseful) {
      setShowComment(true);
      return;
    }

    await submitFeedback(isUseful, "");
  }

  async function submitFeedback(isUseful: boolean, feedbackComment: string) {
    try {
      await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          articleId,
          isUseful,
          comment: feedbackComment || null,
        }),
      });
      setSubmitted(true);
    } catch {
      // Silently fail — non-critical
    }
  }

  if (submitted) {
    return (
      <p className="text-sm text-muted-foreground">
        Gracias por tu retroalimentación
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <span className="text-sm text-muted-foreground">¿Te fue útil?</span>
        <Button
          variant={selectedUseful === true ? "default" : "outline"}
          size="sm"
          onClick={() => handleFeedback(true)}
        >
          <ThumbsUp className="mr-1 h-4 w-4" />
          Sí
        </Button>
        <Button
          variant={selectedUseful === false ? "default" : "outline"}
          size="sm"
          onClick={() => handleFeedback(false)}
        >
          <ThumbsDown className="mr-1 h-4 w-4" />
          No
        </Button>
      </div>
      {showComment && (
        <div className="space-y-2">
          <Textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            aria-label="Comentario de retroalimentación"
            placeholder="¿Cómo podemos mejorar?"
            rows={2}
          />
          <Button
            size="sm"
            onClick={() => submitFeedback(selectedUseful ?? false, comment)}
          >
            Enviar
          </Button>
        </div>
      )}
    </div>
  );
}
