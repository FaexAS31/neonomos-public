import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { rateLimitByIp } from "@/lib/api-auth";
import { cleanupEmbeddingCache } from "@/lib/embeddings";

export async function GET(request: Request) {
  const rateLimited = await rateLimitByIp(request, "health", 10);
  if (rateLimited) return rateLimited;

  try {
    await prisma.$queryRaw`SELECT 1`;

    // Fire-and-forget: clean expired embedding cache entries
    cleanupEmbeddingCache().catch(() => {});

    return NextResponse.json({
      status: "ok",
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      {
        status: "degraded",
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
