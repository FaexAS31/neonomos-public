import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

export async function GET(request: NextRequest) {
  const auth = await requireAuth({
    rateLimitKey: "notifications",
    maxRequests: 30,
  });
  if (auth.response) return auth.response;

  const searchParams = request.nextUrl.searchParams;
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "20", 10)));
  const readFilter = searchParams.get("read");

  const where: { userId: string; read?: boolean } = {
    userId: auth.session.user.id,
  };
  if (readFilter === "false") where.read = false;
  if (readFilter === "true") where.read = true;

  const [notifications, total] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.notification.count({ where }),
  ]);

  return NextResponse.json({
    notifications: notifications.map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      link: n.link,
      read: n.read,
      metadata: n.metadata,
      createdAt: n.createdAt.toISOString(),
    })),
    total,
    page,
    limit,
  });
}
