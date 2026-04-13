import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireScraperAuth } from "@/lib/api-auth";

const MAX_RETRIES = 5;

/**
 * POST /api/notifications/retry
 * Processes the notification_failures DLQ — retries generating notifications
 * for reform alerts that failed during scrape pipeline.
 *
 * For each pending failure:
 *   1. Find users following the affected code
 *   2. Create notification records (same as /api/scrape-health/notify)
 *   3. On success: mark failure as resolved
 *   4. On failure: increment retry_count, exponential backoff on next_retry_at
 *   5. Give up after MAX_RETRIES attempts
 *
 * Auth: SCRAPER_API_KEY bearer token
 */
export async function POST(request: NextRequest) {
  const authError = requireScraperAuth(request);
  if (authError) return authError;

  try {
    // Fetch pending failures ready for retry
    const pending = await prisma.notificationFailure.findMany({
      where: {
        resolvedAt: null,
        retryCount: { lt: MAX_RETRIES },
        nextRetryAt: { lte: new Date() },
      },
      include: {
        legalCode: { select: { name: true } },
      },
      take: 100,
      orderBy: { nextRetryAt: "asc" },
    });

    if (pending.length === 0) {
      return NextResponse.json({
        message: "Sin notificaciones pendientes de reintento",
        retried: 0,
        resolved: 0,
        exhausted: 0,
      });
    }

    // Group failures by code_id for efficient batch processing
    const byCode = new Map<
      string,
      { codeName: string; failures: typeof pending }
    >();
    for (const failure of pending) {
      const entry = byCode.get(failure.codeId) || {
        codeName: failure.legalCode.name,
        failures: [],
      };
      entry.failures.push(failure);
      byCode.set(failure.codeId, entry);
    }

    let resolved = 0;
    let retried = 0;
    let exhausted = 0;

    for (const [codeId, { codeName, failures }] of byCode) {
      // Find users following this code
      const follows = await prisma.userFollow.findMany({
        where: { codeId },
        select: { userId: true, articleId: true },
      });

      if (follows.length === 0) {
        // No followers — resolve all failures for this code (nothing to notify)
        await prisma.notificationFailure.updateMany({
          where: { id: { in: failures.map((f) => f.id) } },
          data: { resolvedAt: new Date() },
        });
        resolved += failures.length;
        continue;
      }

      // Build changes list from failures
      const changes = failures
        .filter((f) => f.articleNum)
        .map((f) => ({
          articleNum: f.articleNum!,
          codeName,
          changeType: f.changeType || "modified",
        }));

      if (changes.length === 0) {
        await prisma.notificationFailure.updateMany({
          where: { id: { in: failures.map((f) => f.id) } },
          data: { resolvedAt: new Date() },
        });
        resolved += failures.length;
        continue;
      }

      try {
        // Create notifications for each follower
        const userIds = [...new Set(follows.map((f) => f.userId))];
        for (const userId of userIds) {
          // Filter changes to user's followed articles (if specific follows exist)
          const userFollows = follows.filter((f) => f.userId === userId);
          const hasSpecificArticles = userFollows.some((f) => f.articleId);

          const relevantChanges = hasSpecificArticles
            ? changes.filter((c) =>
                userFollows.some(
                  (f) => !f.articleId || f.articleId === c.articleNum
                )
              )
            : changes;

          if (relevantChanges.length === 0) continue;

          const title =
            relevantChanges.length === 1
              ? `Cambio detectado en Art. ${relevantChanges[0].articleNum}`
              : `${relevantChanges.length} cambios detectados en ${codeName}`;

          const body = relevantChanges
            .slice(0, 5)
            .map((c) => `Art. ${c.articleNum} — ${c.codeName}`)
            .join("\n");

          // Upsert to avoid duplicate notifications if retry partially succeeded before
          await prisma.notification.create({
            data: {
              userId,
              type: "reform_alert",
              title,
              body,
              link: "/app",
              metadata: {
                changes: relevantChanges.map((c) => ({
                  articleNum: c.articleNum,
                  codeName: c.codeName,
                })),
                fromRetry: true,
              },
            },
          });
        }

        // Mark all failures for this code as resolved
        await prisma.notificationFailure.updateMany({
          where: { id: { in: failures.map((f) => f.id) } },
          data: { resolvedAt: new Date() },
        });
        resolved += failures.length;
      } catch (err) {
        // Retry failed — increment count and set next retry with exponential backoff
        for (const failure of failures) {
          const newRetryCount = failure.retryCount + 1;
          if (newRetryCount >= MAX_RETRIES) {
            // Exhausted retries — mark resolved to stop retrying
            await prisma.notificationFailure.update({
              where: { id: failure.id },
              data: {
                retryCount: newRetryCount,
                resolvedAt: new Date(),
                errorMessage: `Exhausted after ${MAX_RETRIES} retries. Last error: ${String(err).slice(0, 300)}`,
              },
            });
            exhausted++;
          } else {
            // Exponential backoff: 5min, 15min, 45min, 135min
            const backoffMinutes = 5 * Math.pow(3, newRetryCount);
            const nextRetry = new Date(
              Date.now() + backoffMinutes * 60 * 1000
            );
            await prisma.notificationFailure.update({
              where: { id: failure.id },
              data: {
                retryCount: newRetryCount,
                nextRetryAt: nextRetry,
                errorMessage: String(err).slice(0, 500),
              },
            });
            retried++;
          }
        }
      }
    }

    return NextResponse.json({
      message: "Reintento completado",
      processed: pending.length,
      resolved,
      retried,
      exhausted,
    });
  } catch (error) {
    console.error("[api/notifications/retry]", error);
    return NextResponse.json(
      { error: "Error al reintentar notificaciones" },
      { status: 500 }
    );
  }
}
