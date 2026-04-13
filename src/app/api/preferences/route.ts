import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";

import { PRACTICE_AREAS, type PracticeArea } from "@/lib/practice-areas";

const VALID_FREQUENCIES = ["immediate", "daily_digest", "weekly_digest"];

export async function GET() {
  const auth = await requireAuth({
    rateLimitKey: "preferences",
    maxRequests: 30,
  });
  if (auth.response) return auth.response;

  // Upsert: create default if not exists
  const prefs = await prisma.userPreference.upsert({
    where: { userId: auth.session.user.id },
    create: { userId: auth.session.user.id },
    update: {},
  });

  return NextResponse.json({
    emailAlerts: prefs.emailAlerts,
    emailFrequency: prefs.emailFrequency,
    practiceAreas: prefs.practiceAreas,
  });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAuth({
    rateLimitKey: "preferences",
    maxRequests: 30,
  });
  if (auth.response) return auth.response;

  const body = await request.json();
  const { emailAlerts, emailFrequency, practiceAreas } = body as {
    emailAlerts?: boolean;
    emailFrequency?: string;
    practiceAreas?: string[];
  };

  const data: {
    emailAlerts?: boolean;
    emailFrequency?: string;
    practiceAreas?: string[];
  } = {};
  if (typeof emailAlerts === "boolean") data.emailAlerts = emailAlerts;
  if (emailFrequency && VALID_FREQUENCIES.includes(emailFrequency)) {
    data.emailFrequency = emailFrequency;
  }
  if (Array.isArray(practiceAreas)) {
    const valid = practiceAreas.filter((a): a is PracticeArea =>
      PRACTICE_AREAS.includes(a as PracticeArea)
    );
    data.practiceAreas = valid;
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json(
      { error: "No hay campos validos para actualizar" },
      { status: 400 }
    );
  }

  const prefs = await prisma.userPreference.upsert({
    where: { userId: auth.session.user.id },
    create: { userId: auth.session.user.id, ...data },
    update: data,
  });

  return NextResponse.json({
    emailAlerts: prefs.emailAlerts,
    emailFrequency: prefs.emailFrequency,
    practiceAreas: prefs.practiceAreas,
  });
}
