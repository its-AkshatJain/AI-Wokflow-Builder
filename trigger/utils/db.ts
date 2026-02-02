import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

/**
 * Prisma client for Trigger.dev tasks.
 * Uses PrismaPg adapter (required for Prisma 7.x with "client" engine).
 * Uses a separate instance since Trigger.dev runs in isolated workers.
 */
const globalForTrigger = globalThis as unknown as { triggerDb?: PrismaClient };

function createTriggerPrismaClient(): PrismaClient {
  const pool = new Pool({
    connectionString: process.env["DATABASE_URL"],
  });
  
  return new PrismaClient({
    adapter: new PrismaPg(pool),
    log: process.env["NODE_ENV"] === "development" ? ["error", "warn"] : ["error"],
  });
}

export const db = globalForTrigger.triggerDb ?? createTriggerPrismaClient();

if (process.env["NODE_ENV"] !== "production") {
  globalForTrigger.triggerDb = db;
}
