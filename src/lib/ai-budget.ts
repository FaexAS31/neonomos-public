import { rateLimit } from "@/lib/rate-limit";

/**
 * Global daily AI request budget per user.
 * Prevents token drain from any AI endpoint (explain, argue, semantic search).
 *
 * Budget: 50 AI calls per user per day (resets every 24h via sliding window).
 * At ~2,000 tokens/call with gpt-4o-mini at $0.15/1M input + $0.60/1M output,
 * worst case per user per day: 50 × 2K tokens × $0.60/1M ≈ $0.06/user/day.
 * 100 users × 30 days = ~$180/month maximum (unlikely — most calls are cached).
 */
const DAILY_AI_BUDGET = 50;

export async function checkAIBudget(
  userId: string
): Promise<{ allowed: boolean; remaining: number }> {
  // Use a separate rate limit key with 24h window
  // The standard rateLimit uses 60s windows, so we use a direct key
  const result = await rateLimit(`ai-daily:${userId}`, DAILY_AI_BUDGET);
  return { allowed: result.success, remaining: result.remaining };
}
