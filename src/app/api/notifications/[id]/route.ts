import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({
    rateLimitKey: "notifications",
    maxRequests: 30,
  });
  if (auth.response) return auth.response;

  const { id } = await params;
  const body = await request.json();
  const { read } = body as { read?: boolean };

  if (typeof read !== "boolean") {
    return NextResponse.json(
      { error: "Campo 'read' (boolean) requerido" },
      { status: 400 }
    );
  }

  // Only allow owner to update
  const notification = await prisma.notification.findFirst({
    where: { id, userId: auth.session.user.id },
  });

  if (!notification) {
    return NextResponse.json(
      { error: "Notificacion no encontrada" },
      { status: 404 }
    );
  }

  await prisma.notification.update({
    where: { id },
    data: { read },
  });

  return NextResponse.json({ ok: true });
}
