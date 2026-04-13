export function isTrialExpired(trialEndsAt: string): boolean {
  return new Date(trialEndsAt) < new Date();
}

export function trialDaysRemaining(trialEndsAt: string): number {
  const now = new Date();
  const end = new Date(trialEndsAt);
  const diff = end.getTime() - now.getTime();
  return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
}

export function hasAccess(
  subscriptionStatus: string,
  trialEndsAt: string
): boolean {
  if (subscriptionStatus === "active") return true;
  if (subscriptionStatus === "trialing" && !isTrialExpired(trialEndsAt))
    return true;
  return false;
}
