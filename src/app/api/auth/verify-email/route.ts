import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { rateLimitByIp } from "@/lib/api-auth";

const schema = z.object({
  token: z.string().min(1),
});

export async function POST(request: Request) {
  const limited = await rateLimitByIp(request, "verify-email", 10);
  if (limited) return limited;

  try {
    const body = await request.json();
    const parsed = schema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Token invalido" },
        { status: 400 }
      );
    }

    const { token } = parsed.data;

    const verification = await prisma.emailVerification.findUnique({
      where: { token },
      include: { user: true },
    });

    if (!verification) {
      return NextResponse.json(
        { error: "Token de verificacion no encontrado" },
        { status: 404 }
      );
    }

    if (verification.verifiedAt) {
      return NextResponse.json(
        { message: "Este correo ya fue verificado", alreadyVerified: true },
        { status: 200 }
      );
    }

    if (new Date() > verification.expiresAt) {
      return NextResponse.json(
        { error: "El token ha expirado. Solicita uno nuevo." },
        { status: 410 }
      );
    }

    // Mark verification as used and user as verified
    await prisma.$transaction([
      prisma.emailVerification.update({
        where: { id: verification.id },
        data: { verifiedAt: new Date() },
      }),
      prisma.user.update({
        where: { id: verification.userId },
        data: { emailVerified: true },
      }),
    ]);

    return NextResponse.json({
      message: "Correo verificado exitosamente",
      email: verification.user.email,
    });
  } catch (error) {
    console.error("[verify-email]", error);
    return NextResponse.json(
      { error: "Error al verificar el correo" },
      { status: 500 }
    );
  }
}
