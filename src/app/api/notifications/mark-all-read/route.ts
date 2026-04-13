import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

export async function POST() {
  const auth = await requireAuth({
    rateLimitKey: "notifications",
    maxRequests: 30,
  });
  if (auth.response) return auth.response;

  const result = await prisma.notification.updateMany({
    where: { userId: auth.session.user.id, read: false },
    data: { read: true },
  });

  return NextResponse.json({ updated: result.count });
}
