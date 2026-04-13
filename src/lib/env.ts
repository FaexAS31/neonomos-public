import { z } from "zod/v4";

const envSchema = z
  .object({
    // Required
    DATABASE_URL: z.string().min(1),
    DATABASE_POOLER_URL: z.string().optional(),
    NEXTAUTH_URL: z.string().min(1),
    NEXTAUTH_SECRET: z.string().min(32, "NEXTAUTH_SECRET must be at least 32 characters for sufficient entropy"),
    STRIPE_SECRET_KEY: z.string().min(1),
    STRIPE_WEBHOOK_SECRET: z.string().min(1),
    STRIPE_PRICE_ID: z.string().min(1),

    // Optional
    OPENAI_API_KEY: z.string().optional(),
    UPSTASH_REDIS_REST_URL: z.string().optional(),
    UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
    NEXT_PUBLIC_SENTRY_DSN: z.string().optional(),
    SCRAPER_API_KEY: z.string().optional(),
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
  })
  .refine(
    (data) => {
      const hasUrl = !!data.UPSTASH_REDIS_REST_URL;
      const hasToken = !!data.UPSTASH_REDIS_REST_TOKEN;
      return hasUrl === hasToken;
    },
    {
      message:
        "UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must both be set or both be unset",
    }
  );

function validateEnv() {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    const missing = result.error.issues
      .map((i) => i.path.join("."))
      .join(", ");
    throw new Error(
      `Missing or invalid environment variables: ${missing}. ` +
        "Check your .env file or deployment configuration."
    );
  }
  return result.data;
}

export const env = validateEnv();
