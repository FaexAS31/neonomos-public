import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireScraperAuth } from "@/lib/api-auth";
import { sendReformAlertEmail } from "@/lib/email";
import type { ReformChange } from "@/lib/email";

/**
 * POST /api/notifications/deliver
 * Delivers undelivered reform alert notifications via email.
 * Auth: SCRAPER_API_KEY bearer token
 */
export async function POST(request: NextRequest) {
  const authError = requireScraperAuth(request);
  if (authError) return authError;

  try {
    // Find undelivered reform_alert notifications
    const undelivered = await prisma.notification.findMany({
      where: {
        type: "reform_alert",
        deliveredAt: null,
      },
      include: {
        user: {
          select: {
            id: true,
            email: true,
          },
        },
      },
      take: 200,
    });

    if (undelivered.length === 0) {
      return NextResponse.json({
        message: "Sin notificaciones pendientes",
        delivered: 0,
        skipped: 0,
      });
    }

    // Check user preferences for email alerts
    const userIds = [...new Set(undelivered.map((n) => n.userId))];
    const preferences = await prisma.userPreference.findMany({
      where: { userId: { in: userIds } },
      select: { userId: true, emailAlerts: true },
    });
    const prefMap = new Map(preferences.map((p) => [p.userId, p.emailAlerts]));

    // Group by user for batch email
    const userNotifications = new Map<
      string,
      { email: string; notifications: typeof undelivered }
    >();
    for (const notif of undelivered) {
      const entry = userNotifications.get(notif.userId) || {
        email: notif.user.email,
        notifications: [],
      };
      entry.notifications.push(notif);
      userNotifications.set(notif.userId, entry);
    }

    let delivered = 0;
    let skipped = 0;
    const deliveredIds: string[] = [];

    for (const [userId, { email, notifications }] of userNotifications) {
      // Check if user wants email alerts (default true if no preference set)
      const wantsEmail = prefMap.get(userId) ?? true;
      if (!wantsEmail) {
        // Mark as delivered but don't send email
        deliveredIds.push(...notifications.map((n) => n.id));
        skipped += notifications.length;
        continue;
      }

      // Extract changes from notification metadata
      const changes: ReformChange[] = [];
      for (const notif of notifications) {
        const meta = notif.metadata as {
          changes?: { articleNum: string; codeName: string }[];
        } | null;
        if (meta?.changes) {
          for (const c of meta.changes) {
            changes.push({
              codeName: c.codeName,
              articleNum: c.articleNum,
              changeType: "modified",
            });
          }
        }
      }

      if (changes.length === 0) {
        deliveredIds.push(...notifications.map((n) => n.id));
        skipped += notifications.length;
        continue;
      }

      // Send email (respecting Resend free tier: max 100/day)
      const sent = await sendReformAlertEmail(email, changes);
      if (sent) {
        deliveredIds.push(...notifications.map((n) => n.id));
        delivered += notifications.length;
      }
    }

    // Mark all processed notifications as delivered
    if (deliveredIds.length > 0) {
      await prisma.notification.updateMany({
        where: { id: { in: deliveredIds } },
        data: { deliveredAt: new Date() },
      });
    }

    return NextResponse.json({
      message: "Entrega completada",
      delivered,
      skipped,
    });
  } catch (error) {
    console.error("[api/notifications/deliver]", error);
    return NextResponse.json(
      { error: "Error al entregar notificaciones" },
      { status: 500 }
    );
  }
}
