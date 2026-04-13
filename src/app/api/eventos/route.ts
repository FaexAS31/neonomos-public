import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

const eventSchema = z.object({
  eventType: z.string().min(1).max(100),
  metadata: z.any().optional().default({}),
});

export async function POST(request: Request) {
  const auth = await requireAuth({
    rateLimitKey: "eventos",
    maxRequests: 60,
    requireSubscription: false,
  });
  if (auth.response) return auth.response;

  try {
    const body = await request.json();
    const parsed = eventSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const event = await prisma.usageEvent.create({
      data: {
        userId: auth.session.user.id,
        eventType: parsed.data.eventType,
        metadata: parsed.data.metadata,
      },
    });

    return NextResponse.json({ id: event.id }, { status: 201 });
  } catch (error) {
    console.error("[api/eventos]", error);
    return NextResponse.json(
      { error: "Error al guardar evento" },
      { status: 500 }
    );
  }
}
