import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireScraperAuth } from "@/lib/api-auth";

/**
 * POST /api/scrape-health/notify
 * Called after a scrape run to generate notifications for users following changed laws.
 * Auth: SCRAPER_API_KEY bearer token
 */
export async function POST(request: NextRequest) {
  const authError = requireScraperAuth(request);
  if (authError) return authError;

  try {
    // Find article versions created in the last 24 hours (since last scrape)
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const recentVersions = await prisma.articleVersion.findMany({
      where: {
        detectedAt: { gte: since },
      },
      select: {
        id: true,
        articleId: true,
        changedFields: true,
        article: {
          select: {
            id: true,
            articleNum: true,
            codeId: true,
            legalCode: { select: { name: true } },
          },
        },
      },
    });

    if (recentVersions.length === 0) {
      return NextResponse.json({
        message: "Sin cambios recientes",
        notificationsCreated: 0,
      });
    }

    // Get unique code IDs that changed
    const changedCodeIds = [
      ...new Set(recentVersions.map((v) => v.article.codeId)),
    ];

    // Find users following these codes
    const follows = await prisma.userFollow.findMany({
      where: {
        codeId: { in: changedCodeIds },
      },
      select: {
        userId: true,
        codeId: true,
        articleId: true,
      },
    });

    if (follows.length === 0) {
      return NextResponse.json({
        message: "Nadie sigue las leyes modificadas",
        notificationsCreated: 0,
      });
    }

    // Group changes by user
    const userChanges = new Map<
      string,
      { articleNum: string; codeName: string; articleId: string }[]
    >();

    for (const follow of follows) {
      const relevantVersions = recentVersions.filter((v) => {
        if (v.article.codeId !== follow.codeId) return false;
        // If user follows a specific article, only notify for that article
        if (follow.articleId && follow.articleId !== v.articleId) return false;
        return true;
      });

      if (relevantVersions.length === 0) continue;

      const existing = userChanges.get(follow.userId) || [];
      for (const v of relevantVersions) {
        // Avoid duplicate entries for same article
        if (!existing.some((e) => e.articleId === v.articleId)) {
          existing.push({
            articleNum: v.article.articleNum,
            codeName: v.article.legalCode.name,
            articleId: v.articleId,
          });
        }
      }
      userChanges.set(follow.userId, existing);
    }

    // Create notifications in batch
    let created = 0;
    for (const [userId, changes] of userChanges) {
      const title =
        changes.length === 1
          ? `Cambio detectado en Art. ${changes[0].articleNum}`
          : `${changes.length} cambios detectados en leyes que sigues`;

      const body = changes
        .slice(0, 5)
        .map((c) => `Art. ${c.articleNum} — ${c.codeName}`)
        .join("\n");

      await prisma.notification.create({
        data: {
          userId,
          type: "reform_alert",
          title,
          body,
          link: "/app",
          metadata: {
            changes: changes.map((c) => ({
              articleNum: c.articleNum,
              codeName: c.codeName,
              articleId: c.articleId,
            })),
          },
        },
      });
      created++;
    }

    return NextResponse.json({
      message: `Notificaciones creadas`,
      versionsDetected: recentVersions.length,
      notificationsCreated: created,
    });
  } catch (error) {
    console.error("[api/scrape-health/notify]", error);
    return NextResponse.json(
      { error: "Error al generar notificaciones" },
      { status: 500 }
    );
  }
}
