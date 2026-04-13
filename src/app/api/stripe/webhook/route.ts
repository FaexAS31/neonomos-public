import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { stripe } from "@/lib/stripe";
import { env } from "@/lib/env";
import type Stripe from "stripe";

// ---------------------------------------------------------------------------
// Redis-backed idempotency (graceful fallback if unavailable)
// ---------------------------------------------------------------------------

import type { Redis } from "@upstash/redis";

let _redis: Redis | null = null;
let _redisChecked = false;

async function getRedis(): Promise<Redis | null> {
  if (_redisChecked) return _redis;
  _redisChecked = true;
  try {
    const url = process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!url || !token) return null;
    const { Redis: RedisClient } = await import("@upstash/redis");
    _redis = new RedisClient({ url, token });
    return _redis;
  } catch {
    return null;
  }
}

async function isEventProcessed(eventId: string): Promise<boolean> {
  try {
    const redis = await getRedis();
    if (!redis) return false;
    const val = await redis.get(`stripe-event:${eventId}`);
    return val !== null;
  } catch {
    return false; // Graceful fallback: skip check
  }
}

async function markEventProcessed(eventId: string): Promise<void> {
  try {
    const redis = await getRedis();
    if (!redis) return;
    await redis.set(`stripe-event:${eventId}`, "1", { ex: 86400 }); // 24h TTL
  } catch {
    // Non-critical
  }
}

// ---------------------------------------------------------------------------

export async function POST(request: Request) {
  const body = await request.text();
  const signature = request.headers.get("stripe-signature");

  if (!signature) {
    return NextResponse.json(
      { error: "Missing stripe-signature" },
      { status: 400 }
    );
  }

  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(
      body,
      signature,
      env.STRIPE_WEBHOOK_SECRET
    );
  } catch (error) {
    console.error("[stripe-webhook/sig]", error);
    return NextResponse.json(
      { error: "Invalid signature" },
      { status: 400 }
    );
  }

  // Idempotency check
  if (await isEventProcessed(event.id)) {
    return NextResponse.json({ received: true });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = session.metadata?.userId;

        if (userId && session.subscription) {
          const stripeSubscription = await stripe.subscriptions.retrieve(
            session.subscription as string
          );

          const periodEnd =
            stripeSubscription.items.data[0]?.current_period_end;

          await prisma.subscription.update({
            where: { userId },
            data: {
              stripeCustomerId: session.customer as string,
              stripeSubscriptionId: stripeSubscription.id,
              status: "active",
              ...(periodEnd
                ? { currentPeriodEnd: new Date(periodEnd * 1000) }
                : {}),
            },
          });
        }
        break;
      }

      case "customer.subscription.updated": {
        const sub = event.data.object as Stripe.Subscription;

        const existing = await prisma.subscription.findFirst({
          where: { stripeSubscriptionId: sub.id },
        });

        if (existing) {
          const statusMap: Record<string, string> = {
            active: "active",
            past_due: "past_due",
            canceled: "canceled",
            trialing: "trialing",
            unpaid: "expired",
          };

          await prisma.subscription.update({
            where: { id: existing.id },
            data: {
              status: (statusMap[sub.status] || "expired") as
                | "active"
                | "past_due"
                | "canceled"
                | "trialing"
                | "expired",
              ...(sub.items?.data[0]?.current_period_end
                ? {
                    currentPeriodEnd: new Date(
                      sub.items.data[0].current_period_end * 1000
                    ),
                  }
                : {}),
            },
          });
        }
        break;
      }

      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;

        const existing = await prisma.subscription.findFirst({
          where: { stripeSubscriptionId: sub.id },
        });

        if (existing) {
          await prisma.subscription.update({
            where: { id: existing.id },
            data: { status: "canceled" },
          });
        }
        break;
      }
    }

    // Mark as processed AFTER all DB writes succeed.
    // If this fails (Redis unavailable), worst case is a duplicate
    // processing on Stripe retry — DB writes above are idempotent.
    await markEventProcessed(event.id);

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("[stripe-webhook/processing]", error);
    // Return 500 so Stripe retries. Do NOT mark as processed here —
    // DB write may have failed and needs to be retried.
    return NextResponse.json(
      { error: "Webhook processing error" },
      { status: 500 }
    );
  }
}
