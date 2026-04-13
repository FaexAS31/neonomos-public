import { NextRequest, NextResponse } from "next/server";
import { z } from "zod/v4";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

const followSchema = z.object({
  codeId: z.string().min(1),
  articleId: z.string().min(1).optional(),
});

export async function GET() {
  const auth = await requireAuth({ rateLimitKey: "follows", maxRequests: 30 });
  if (auth.response) return auth.response;

  const follows = await prisma.userFollow.findMany({
    where: { userId: auth.session.user.id },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(
    follows.map((f) => ({
      id: f.id,
      codeId: f.codeId,
      articleId: f.articleId,
      createdAt: f.createdAt.toISOString(),
    }))
  );
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth({ rateLimitKey: "follows", maxRequests: 30 });
  if (auth.response) return auth.response;

  const body = await request.json();
  const parsed = followSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Datos inválidos", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const { codeId, articleId } = parsed.data;

  try {
    const follow = await prisma.userFollow.create({
      data: {
        userId: auth.session.user.id,
        codeId,
        articleId: articleId || null,
      },
    });

    return NextResponse.json(
      { id: follow.id, codeId: follow.codeId, articleId: follow.articleId },
      { status: 201 }
    );
  } catch (err: unknown) {
    // Unique constraint violation — already following
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code: string }).code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Ya sigues este elemento" },
        { status: 409 }
      );
    }
    throw err;
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAuth({ rateLimitKey: "follows", maxRequests: 30 });
  if (auth.response) return auth.response;

  const body = await request.json();
  const parsed = followSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Datos inválidos", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const { codeId, articleId } = parsed.data;

  try {
    const result = await prisma.userFollow.deleteMany({
      where: {
        userId: auth.session.user.id,
        codeId,
        articleId: articleId || null,
      },
    });

    if (result.count === 0) {
      return NextResponse.json(
        { error: "No se encontró el seguimiento" },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/follows error:", err);
    return NextResponse.json(
      { error: "Error al dejar de seguir" },
      { status: 500 }
    );
  }
}
