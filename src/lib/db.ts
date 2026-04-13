import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient() {
  // Prefer the pooled connection (PgBouncer on port 6432) for serverless.
  // Fall back to direct DATABASE_URL for local dev / scraper.
  const connectionString =
    process.env.DATABASE_POOLER_URL || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "Missing DATABASE_POOLER_URL or DATABASE_URL environment variable"
    );
  }

  const isPooler = !!process.env.DATABASE_POOLER_URL;
  const pool = new Pool({
    connectionString,
    // When behind PgBouncer, keep the local pool small —
    // the external pooler manages the real connection budget.
    max: isPooler ? 5 : 20,
    min: 0,
    idleTimeoutMillis: isPooler ? 10000 : 30000,
    connectionTimeoutMillis: 5000,
    statement_timeout: 30000,
    ssl: connectionString.includes("sslmode=require")
      ? { rejectUnauthorized: false }
      : undefined,
  });
  const adapter = new PrismaPg(pool);
  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
