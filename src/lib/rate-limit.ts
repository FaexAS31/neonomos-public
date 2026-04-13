/**
 * Distributed rate limiter using Upstash Redis (sliding window).
 * Falls back to in-memory for local development without Upstash credentials.
 */

import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

// ---------------------------------------------------------------------------
// Upstash-backed rate limiter (production)
// ---------------------------------------------------------------------------

let redis: Redis | null = null;

function getRedis(): Redis | null {
  if (redis) return redis;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  redis = new Redis({ url, token });
  return redis;
}

// Cache Ratelimit instances per (key-prefix, maxRequests) pair
const limiters = new Map<string, Ratelimit>();

function getUpstashLimiter(prefix: string, maxRequests: number): Ratelimit {
  const cacheKey = `${prefix}:${maxRequests}`;
  let limiter = limiters.get(cacheKey);
  if (limiter) return limiter;

  limiter = new Ratelimit({
    redis: getRedis()!,
    limiter: Ratelimit.slidingWindow(maxRequests, "60 s"),
    prefix: `rl:${prefix}`,
  });
  limiters.set(cacheKey, limiter);
  return limiter;
}

// ---------------------------------------------------------------------------
// In-memory fallback (development only)
// ---------------------------------------------------------------------------

const windowMs = 60 * 1000;
const hits = new Map<string, { count: number; resetAt: number }>();

if (typeof globalThis !== "undefined") {
  // Clean stale entries every 5 min — dev only
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) {
      if (now > v.resetAt) hits.delete(k);
    }
  }, 5 * 60 * 1000).unref?.();
}

function rateLimitInMemory(
  key: string,
  maxRequests: number
): { success: boolean; remaining: number } {
  const now = Date.now();
  const entry = hits.get(key);

  if (!entry || now > entry.resetAt) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return { success: true, remaining: maxRequests - 1 };
  }

  entry.count++;
  if (entry.count > maxRequests) {
    return { success: false, remaining: 0 };
  }

  return { success: true, remaining: maxRequests - entry.count };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export async function rateLimit(
  key: string,
  maxRequests: number
): Promise<{ success: boolean; remaining: number }> {
  const r = getRedis();
  if (!r) {
    // Fallback: in-memory (dev / missing credentials)
    return rateLimitInMemory(key, maxRequests);
  }

  // Extract the prefix part (everything before the last colon = user/ip id)
  const colonIdx = key.lastIndexOf(":");
  const prefix = colonIdx > 0 ? key.slice(0, colonIdx) : key;
  const identifier = colonIdx > 0 ? key.slice(colonIdx + 1) : key;

  const limiter = getUpstashLimiter(prefix, maxRequests);
  try {
    const result = await limiter.limit(identifier);
    return { success: result.success, remaining: result.remaining };
  } catch (error) {
    console.error("[rate-limit] Upstash Redis error, failing closed:", error);
    return { success: false, remaining: 0 };
  }
}
