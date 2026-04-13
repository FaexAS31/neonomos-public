import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

export async function GET() {
  const auth = await requireAuth({
    rateLimitKey: "notifications-count",
    maxRequests: 60,
  });
  if (auth.response) return auth.response;

  const count = await prisma.notification.count({
    where: { userId: auth.session.user.id, read: false },
  });

  return NextResponse.json({ count });
}
