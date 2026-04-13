"use client";

import { Button } from "@/components/ui/button";

export function ScrollToButton({ target }: { target: string }) {
  return (
    <Button
      size="lg"
      variant="outline"
      className="h-13 rounded-xl px-10 text-base"
      onClick={() => {
        document.getElementById(target)?.scrollIntoView({ behavior: "smooth" });
      }}
    >
      Ver que incluye
    </Button>
  );
}
