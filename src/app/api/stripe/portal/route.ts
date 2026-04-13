import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/db";
import { stripe } from "@/lib/stripe";

export async function POST() {
  const auth = await requireAuth({
    rateLimitKey: "stripe-portal",
    maxRequests: 5,
  });
  if (auth.response) return auth.response;

  try {
    const subscription = await prisma.subscription.findUnique({
      where: { userId: auth.session.user.id },
    });

    if (!subscription?.stripeCustomerId) {
      return NextResponse.json(
        { error: "No se encontro informacion de pago" },
        { status: 404 }
      );
    }

    const portalSession = await stripe.billingPortal.sessions.create({
      customer: subscription.stripeCustomerId,
      return_url: `${process.env.NEXTAUTH_URL}/app/cuenta`,
    });

    return NextResponse.json({ url: portalSession.url });
  } catch (error) {
    console.error("[stripe-portal/POST]", error);
    return NextResponse.json(
      { error: "Error al crear sesion del portal" },
      { status: 500 }
    );
  }
}
