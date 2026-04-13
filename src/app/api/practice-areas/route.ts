import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";
import { getPracticeAreaCounts } from "@/lib/practice-areas";

export async function GET() {
  const auth = await requireAuth({
    rateLimitKey: "practice-areas",
    maxRequests: 30,
  });
  if (auth.response) return auth.response;

  const codes = await prisma.legalCode.findMany({
    where: { isActive: true },
    select: { id: true, name: true },
  });

  const areas = getPracticeAreaCounts(codes);

  return NextResponse.json({ areas });
}
