import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";

export const authOptions: NextAuthOptions = {
  session: {
    strategy: "jwt",
    maxAge: 7 * 24 * 60 * 60, // 7 days
  },
  pages: {
    signIn: "/auth/login",
    newUser: "/app",
  },
  providers: [
    // OAuth providers (conditional — only added if env vars exist)
    ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? [
          GoogleProvider({
            clientId: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          }),
        ]
      : []),
    CredentialsProvider({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Contraseña", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null;
        }

        const user = await prisma.user.findUnique({
          where: { email: credentials.email },
          include: { subscription: true },
        });

        if (!user || !user.passwordHash) {
          return null;
        }

        const isValid = await bcrypt.compare(
          credentials.password,
          user.passwordHash
        );

        if (!isValid) {
          return null;
        }

        return {
          id: user.id,
          email: user.email,
          emailVerified: user.emailVerified,
          trialEndsAt: user.trialEndsAt.toISOString(),
          subscriptionStatus: user.subscription?.status ?? "trialing",
        };
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account }) {
      // OAuth sign-in: auto-create user if first time
      if (account?.provider === "google") {
        const email = user.email;
        if (!email) return false;

        try {
          const existing = await prisma.user.findUnique({
            where: { email },
            include: { subscription: true },
          });

          if (!existing) {
            // Create new user with 14-day trial, email pre-verified
            const trialEndsAt = new Date();
            trialEndsAt.setDate(trialEndsAt.getDate() + 14);

            await prisma.user.create({
              data: {
                email,
                passwordHash: null,
                emailVerified: true,
                trialEndsAt,
                subscription: {
                  create: {
                    status: "trialing",
                  },
                },
              },
            });
          } else {
            // Existing user — ensure email is verified and subscription exists
            const updates: Record<string, unknown> = {};
            if (!existing.emailVerified) updates.emailVerified = true;

            if (Object.keys(updates).length > 0) {
              await prisma.user.update({
                where: { email },
                data: updates,
              });
            }

            // Create subscription if missing (e.g. user registered before subscription was added)
            if (!existing.subscription) {
              const trialEndsAt = new Date();
              trialEndsAt.setDate(trialEndsAt.getDate() + 14);
              await prisma.subscription.create({
                data: {
                  userId: existing.id,
                  status: "trialing",
                },
              });
              await prisma.user.update({
                where: { email },
                data: { trialEndsAt },
              });
            }
          }
        } catch (error) {
          console.error("[auth] Google OAuth signIn callback failed:", error);
          // Don't block login — let the user through even if DB ops fail
          // The JWT callback will handle populating token from DB
        }
      }

      return true;
    },

    async jwt({ token, user, account }) {
      // First sign-in: populate token from user object
      if (user) {
        token.id = user.id;
        token.email = user.email;
        token.emailVerified = Boolean(user.emailVerified);
        token.trialEndsAt = user.trialEndsAt;
        token.subscriptionStatus = user.subscriptionStatus;
      }

      // OAuth sign-in: user object from provider doesn't have our custom fields.
      // Load from DB on first OAuth token creation.
      if (account && account.provider === "google") {
        const dbUser = await prisma.user.findUnique({
          where: { email: token.email as string },
          include: { subscription: true },
        });
        if (dbUser) {
          token.id = dbUser.id;
          token.emailVerified = dbUser.emailVerified;
          token.trialEndsAt = dbUser.trialEndsAt.toISOString();
          token.subscriptionStatus =
            dbUser.subscription?.status ?? "trialing";
        }
      }

      // Refresh subscription status from DB every ~15 minutes (with jitter)
      const REFRESH_INTERVAL = 15 * 60; // seconds
      const jitter = Math.floor(Math.random() * 120); // 0-2 min random offset
      const lastRefreshed = (token.lastRefreshed as number) || 0;
      if (
        !user &&
        !account &&
        token.id &&
        Date.now() / 1000 - lastRefreshed > REFRESH_INTERVAL + jitter
      ) {
        const dbUser = await prisma.user.findUnique({
          where: { id: token.id as string },
          include: { subscription: true },
        });
        if (dbUser) {
          token.emailVerified = dbUser.emailVerified;
          token.trialEndsAt = dbUser.trialEndsAt.toISOString();
          token.subscriptionStatus =
            dbUser.subscription?.status ?? "trialing";
        }
        token.lastRefreshed = Date.now() / 1000;
      }

      return token;
    },
    async session({ session, token }) {
      session.user = {
        id: token.id,
        email: token.email,
        emailVerified: token.emailVerified,
        trialEndsAt: token.trialEndsAt,
        subscriptionStatus: token.subscriptionStatus,
      };
      return session;
    },
  },
};
