import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { rateLimitByIp } from "@/lib/api-auth";
import { sendVerificationEmail } from "@/lib/email";

const schema = z.object({
  email: z.string().email(),
});

export async function POST(request: Request) {
  const limited = await rateLimitByIp(request, "resend-verification", 3);
  if (limited) return limited;

  try {
    const body = await request.json();
    const parsed = schema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Correo invalido" },
        { status: 400 }
      );
    }

    const { email } = parsed.data;

    // Always return success to prevent email enumeration
    const successResponse = NextResponse.json({
      message: "Si el correo existe, recibirás un nuevo enlace de verificación.",
    });

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return successResponse;

    if (user.emailVerified) {
      return NextResponse.json({
        message: "Este correo ya está verificado.",
        alreadyVerified: true,
      });
    }

    // Invalidate existing unused tokens
    await prisma.emailVerification.updateMany({
      where: { userId: user.id, verifiedAt: null },
      data: { verifiedAt: new Date() },
    });

    // Generate new token
    const token = randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    await prisma.emailVerification.create({
      data: {
        userId: user.id,
        token,
        expiresAt,
      },
    });

    await sendVerificationEmail(email, token);

    return successResponse;
  } catch (error) {
    console.error("[resend-verification]", error);
    return NextResponse.json(
      { error: "Error al reenviar verificación" },
      { status: 500 }
    );
  }
}
