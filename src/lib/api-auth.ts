import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import type { Session } from "next-auth";
import { authOptions } from "@/lib/auth";
import { hasAccess } from "@/lib/trial-utils";
import { rateLimit } from "@/lib/rate-limit";

interface AuthResult {
  session: Session;
  response?: never;
}

interface AuthError {
  session?: never;
  response: NextResponse;
}

/**
 * Require authenticated session with active subscription.
 * Optionally enforce rate limiting.
 */
export async function requireAuth(opts?: {
  rateLimitKey?: string;
  maxRequests?: number;
  requireSubscription?: boolean;
}): Promise<AuthResult | AuthError> {
  const session = await getServerSession(authOptions);

  if (!session?.user) {
    return {
      response: NextResponse.json(
        { error: "No autorizado" },
        { status: 401 }
      ),
    };
  }

  if (opts?.requireSubscription !== false) {
    const access = hasAccess(
      session.user.subscriptionStatus,
      session.user.trialEndsAt
    );
    if (!access) {
      return {
        response: NextResponse.json(
          { error: "Suscripción requerida" },
          { status: 403 }
        ),
      };
    }
  }

  if (opts?.rateLimitKey) {
    const key = `${opts.rateLimitKey}:${session.user.id}`;
    const result = await rateLimit(key, opts.maxRequests ?? 30);
    if (!result.success) {
      return {
        response: NextResponse.json(
          { error: "Demasiadas solicitudes, intenta más tarde" },
          { status: 429 }
        ),
      };
    }
  }

  return { session };
}

/**
 * Require scraper service authentication via Bearer token.
 * Validates against SCRAPER_API_KEY env var.
 */
export function requireScraperAuth(
  request: Request
): NextResponse | null {
  const apiKey = process.env.SCRAPER_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Servicio no configurado" },
      { status: 503 }
    );
  }

  const authHeader = request.headers.get("authorization");
  const token = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7)
    : null;

  if (!token || token !== apiKey) {
    return NextResponse.json(
      { error: "No autorizado" },
      { status: 401 }
    );
  }

  return null;
}

/**
 * Rate limit by IP for unauthenticated endpoints (e.g., register).
 */
export async function rateLimitByIp(
  request: Request,
  key: string,
  maxRequests: number = 5
): Promise<NextResponse | null> {
  const forwarded = request.headers.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() ?? "unknown";
  const result = await rateLimit(`${key}:${ip}`, maxRequests);
  if (!result.success) {
    return NextResponse.json(
      { error: "Demasiadas solicitudes, intenta más tarde" },
      { status: 429 }
    );
  }
  return null;
}
