import { NextRequest, NextResponse } from "next/server";
import { z } from "zod/v4";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

/**
 * GET /api/expedientes/[id]/argumentos — list arguments for a case
 * POST /api/expedientes/[id]/argumentos — create a new argument
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({
    rateLimitKey: "argumentos-list",
    maxRequests: 60,
  });
  if (auth.response) return auth.response;

  const { id } = await params;

  try {
    // Verify ownership
    const expediente = await prisma.expediente.findFirst({
      where: { id, userId: auth.session.user.id },
      select: { id: true },
    });
    if (!expediente) {
      return NextResponse.json(
        { error: "Expediente no encontrado" },
        { status: 404 }
      );
    }

    const arguments_ = await prisma.caseArgument.findMany({
      where: { caseId: id },
      orderBy: { position: "asc" },
      include: {
        sources: {
          orderBy: { position: "asc" },
        },
      },
    });

    return NextResponse.json(
      arguments_.map((arg) => ({
        id: arg.id,
        title: arg.title,
        argumentType: arg.argumentType,
        position: arg.position,
        content: arg.content,
        status: arg.status,
        createdAt: arg.createdAt.toISOString(),
        updatedAt: arg.updatedAt.toISOString(),
        sources: arg.sources.map((s) => ({
          id: s.id,
          sourceType: s.sourceType,
          sourceId: s.sourceId,
          excerpt: s.excerpt,
          position: s.position,
        })),
      }))
    );
  } catch (error) {
    console.error("[api/expedientes/id/argumentos] GET", error);
    return NextResponse.json(
      { error: "Error al cargar argumentos" },
      { status: 500 }
    );
  }
}

const createSchema = z.object({
  title: z.string().min(1).max(300).transform((s) => s.trim()),
  argumentType: z.enum(["claim", "defense", "constitutional", "procedural"]).default("claim"),
  content: z.string().max(50000).default(""),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({
    rateLimitKey: "argumentos-create",
    maxRequests: 20,
  });
  if (auth.response) return auth.response;

  const { id } = await params;

  try {
    const body = await request.json();
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    // Verify ownership
    const expediente = await prisma.expediente.findFirst({
      where: { id, userId: auth.session.user.id },
      select: { id: true },
    });
    if (!expediente) {
      return NextResponse.json(
        { error: "Expediente no encontrado" },
        { status: 404 }
      );
    }

    // Get max position
    const last = await prisma.caseArgument.findFirst({
      where: { caseId: id },
      orderBy: { position: "desc" },
      select: { position: true },
    });

    const argument = await prisma.caseArgument.create({
      data: {
        caseId: id,
        title: parsed.data.title,
        argumentType: parsed.data.argumentType,
        content: parsed.data.content,
        position: (last?.position ?? -1) + 1,
      },
    });

    return NextResponse.json(
      {
        id: argument.id,
        title: argument.title,
        argumentType: argument.argumentType,
        position: argument.position,
        content: argument.content,
        status: argument.status,
        createdAt: argument.createdAt.toISOString(),
        updatedAt: argument.updatedAt.toISOString(),
        sources: [],
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[api/expedientes/id/argumentos] POST", error);
    return NextResponse.json(
      { error: "Error al crear argumento" },
      { status: 500 }
    );
  }
}
