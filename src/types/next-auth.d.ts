import "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface User {
    id: string;
    email: string;
    emailVerified: boolean;
    trialEndsAt: string;
    subscriptionStatus: "trialing" | "active" | "past_due" | "canceled" | "expired";
  }

  interface Session {
    user: {
      id: string;
      email: string;
      emailVerified: boolean;
      trialEndsAt: string;
      subscriptionStatus: "trialing" | "active" | "past_due" | "canceled" | "expired";
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    email: string;
    emailVerified: boolean;
    trialEndsAt: string;
    subscriptionStatus: "trialing" | "active" | "past_due" | "canceled" | "expired";
  }
}
