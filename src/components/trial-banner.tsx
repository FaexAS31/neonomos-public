"use client";

import { Badge } from "@/components/ui/badge";
import { trialDaysRemaining } from "@/lib/trial-utils";

interface TrialBannerProps {
  trialEndsAt: string;
  subscriptionStatus: string;
}

export function TrialBanner({
  trialEndsAt,
  subscriptionStatus,
}: TrialBannerProps) {
  if (subscriptionStatus === "active") {
    return <Badge variant="default">Plan Activo</Badge>;
  }

  const days = trialDaysRemaining(trialEndsAt);

  if (days <= 0) {
    return <Badge variant="destructive">Prueba expirada</Badge>;
  }

  if (days <= 3) {
    return (
      <Badge variant="destructive">
        {days} día{days !== 1 ? "s" : ""} restante{days !== 1 ? "s" : ""}
      </Badge>
    );
  }

  return (
    <Badge variant="secondary">
      Prueba: {days} día{days !== 1 ? "s" : ""}
    </Badge>
  );
}
