import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { prisma } from "@/lib/db";
import { rateLimitByIp } from "@/lib/api-auth";
import { sendPasswordResetEmail } from "@/lib/email";
import { z } from "zod/v4";

const schema = z.object({
  email: z.email(),
});

export async function POST(request: Request) {
  const rl = await rateLimitByIp(request, "forgot-password", 3);
  if (rl) return rl;

  const body = await request.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Email invalido" },
      { status: 400 }
    );
  }

  const { email } = parsed.data;

  // Always return success to prevent email enumeration
  const successResponse = NextResponse.json({
    message: "Si el email existe, recibiras instrucciones para restablecer tu contraseña.",
  });

  try {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return successResponse;

    // Invalidate any existing unused tokens for this user
    await prisma.passwordReset.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    // Generate secure token (64 hex chars)
    const token = randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await prisma.passwordReset.create({
      data: {
        userId: user.id,
        token,
        expiresAt,
      },
    });

    await sendPasswordResetEmail(email, token);

    return successResponse;
  } catch (error) {
    console.error("[forgot-password]", error);
    return successResponse; // Don't leak errors
  }
}
