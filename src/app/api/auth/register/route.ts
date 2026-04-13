import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { rateLimitByIp } from "@/lib/api-auth";
import { sendVerificationEmail } from "@/lib/email";

const registerSchema = z.object({
  email: z.string().email("Correo inválido").max(255),
  password: z
    .string()
    .min(8, "Mínimo 8 caracteres")
    .max(72)
    .refine((p) => /[A-Z]/.test(p), "Debe incluir al menos una mayúscula")
    .refine((p) => /[a-z]/.test(p), "Debe incluir al menos una minúscula")
    .refine((p) => /[0-9]/.test(p), "Debe incluir al menos un número")
    .refine(
      (p) => /[^A-Za-z0-9]/.test(p),
      "Debe incluir al menos un carácter especial"
    ),
});

export async function POST(request: Request) {
  // 3 registrations per IP per minute — prevents trial farming
  const limited = await rateLimitByIp(request, "register", 3);
  if (limited) return limited;

  try {
    const body = await request.json();
    const parsed = registerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const { email, password } = parsed.data;

    const existing = await prisma.user.findUnique({
      where: { email },
    });

    if (existing) {
      return NextResponse.json(
        { error: "Ya existe una cuenta con este correo" },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const trialEndsAt = new Date();
    trialEndsAt.setDate(trialEndsAt.getDate() + 14);

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        trialEndsAt,
        subscription: {
          create: {
            status: "trialing",
          },
        },
      },
      include: { subscription: true },
    });

    // Generate email verification token
    const token = randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    await prisma.emailVerification.create({
      data: {
        userId: user.id,
        token,
        expiresAt,
      },
    });

    try {
      await sendVerificationEmail(email, token);
    } catch (emailError) {
      console.error("[api/register] Verification email failed (user created):", emailError);
      // Don't block registration — user can request re-verification later
    }

    return NextResponse.json(
      { id: user.id, email: user.email, requiresVerification: true },
      { status: 201 }
    );
  } catch (error) {
    console.error("[api/register]", error);
    return NextResponse.json(
      { error: "Error al crear la cuenta" },
      { status: 500 }
    );
  }
}
