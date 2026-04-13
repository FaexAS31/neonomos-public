import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

describe("env validation", () => {
  const ORIGINAL_ENV = process.env;

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...ORIGINAL_ENV };
  });

  afterEach(() => {
    process.env = ORIGINAL_ENV;
  });

  it("throws when required vars are missing", async () => {
    // Remove required vars
    delete process.env.DATABASE_URL;
    delete process.env.NEXTAUTH_URL;
    delete process.env.NEXTAUTH_SECRET;
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
    delete process.env.STRIPE_PRICE_ID;

    await expect(import("../env")).rejects.toThrow(
      /Missing or invalid environment variables/
    );
  });

  it("validates successfully when all required vars present", async () => {
    process.env.DATABASE_URL = "postgresql://test";
    process.env.NEXTAUTH_URL = "http://localhost:3000";
    process.env.NEXTAUTH_SECRET = "secret";
    process.env.STRIPE_SECRET_KEY = "sk_test_123";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_123";
    process.env.STRIPE_PRICE_ID = "price_123";

    const { env } = await import("../env");
    expect(env.DATABASE_URL).toBe("postgresql://test");
    expect(env.STRIPE_PRICE_ID).toBe("price_123");
  });

  it("allows optional vars to be absent", async () => {
    process.env.DATABASE_URL = "postgresql://test";
    process.env.NEXTAUTH_URL = "http://localhost:3000";
    process.env.NEXTAUTH_SECRET = "secret";
    process.env.STRIPE_SECRET_KEY = "sk_test_123";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_123";
    process.env.STRIPE_PRICE_ID = "price_123";
    delete process.env.OPENAI_API_KEY;

    const { env } = await import("../env");
    expect(env.OPENAI_API_KEY).toBeUndefined();
  });
});
