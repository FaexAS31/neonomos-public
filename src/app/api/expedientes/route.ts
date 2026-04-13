import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

const createSchema = z.object({
  name: z.string().min(1).max(200).transform((s) => s.trim()),
  description: z
    .string()
    .max(1000)
    .optional()
    .nullable()
    .transform((s) => s?.trim() || null),
});

export async function GET() {
  const auth = await requireAuth({ rateLimitKey: "expedientes", maxRequests: 60 });
  if (auth.response) return auth.response;

  try {
    const userId = auth.session.user.id;

    // Ensure user has a default "Notas personales" expediente
    const hasDefault = await prisma.expediente.findFirst({
      where: { userId, isDefault: true },
      select: { id: true },
    });

    if (!hasDefault) {
      await prisma.expediente.create({
        data: {
          userId,
          name: "Notas personales",
          description: "Tu espacio privado de notas y anotaciones",
          isDefault: true,
        },
      });
    }

    const expedientes = await prisma.expediente.findMany({
      where: { userId, status: "active" },
      include: {
        _count: { select: { articles: true, notes: true } },
      },
      orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
    });

    return NextResponse.json({
      expedientes: expedientes.map((e) => ({
        id: e.id,
        name: e.name,
        description: e.description,
        status: e.status,
        isDefault: e.isDefault,
        articleCount: e._count.articles,
        noteCount: e._count.notes,
        createdAt: e.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("[api/expedientes]", error);
    return NextResponse.json(
      { error: "Error al cargar expedientes" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireAuth({ rateLimitKey: "expedientes-create", maxRequests: 20 });
  if (auth.response) return auth.response;

  try {
    const body = await request.json();
    const parsed = createSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const expediente = await prisma.expediente.create({
      data: {
        userId: auth.session.user.id,
        name: parsed.data.name,
        description: parsed.data.description,
      },
    });

    return NextResponse.json(
      {
        id: expediente.id,
        name: expediente.name,
        description: expediente.description,
        status: expediente.status,
        isDefault: expediente.isDefault,
        articleCount: 0,
        noteCount: 0,
        createdAt: expediente.createdAt.toISOString(),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[api/expedientes]", error);
    return NextResponse.json(
      { error: "Error al crear expediente" },
      { status: 500 }
    );
  }
}
