import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

const feedbackSchema = z.object({
  articleId: z.string().max(100).optional().nullable(),
  searchQuery: z.string().max(500).optional().nullable(),
  isUseful: z.boolean(),
  comment: z.string().max(2000).optional().nullable(),
});

export async function POST(request: Request) {
  const auth = await requireAuth({
    rateLimitKey: "feedback",
    maxRequests: 10,
    requireSubscription: false,
  });
  if (auth.response) return auth.response;

  try {
    const body = await request.json();
    const parsed = feedbackSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const feedback = await prisma.feedback.create({
      data: {
        userId: auth.session.user.id,
        articleId: parsed.data.articleId || null,
        searchQuery: parsed.data.searchQuery || null,
        isUseful: parsed.data.isUseful,
        comment: parsed.data.comment || null,
      },
    });

    return NextResponse.json({ id: feedback.id }, { status: 201 });
  } catch (error) {
    console.error("[api/feedback]", error);
    return NextResponse.json(
      { error: "Error al guardar feedback" },
      { status: 500 }
    );
  }
}
