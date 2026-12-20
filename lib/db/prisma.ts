import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

declare global {
  var __prisma: PrismaClient | undefined;
}

const connectionString = process.env.DATABASE_URL || "";

const adapter = new PrismaPg({
  connectionString
});

export const prisma =
  global.__prisma ??
  new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"]
  });

if (process.env.NODE_ENV !== "production") {
  global.__prisma = prisma;
}

// Validate DATABASE_URL on first use, not at import time, so the module can
// be imported during build even when DATABASE_URL is not yet configured.
export const assertDatabaseUrl = (): string => {
  if (!connectionString) {
    throw new Error("DATABASE_URL is required to initialize Prisma");
  }
  return connectionString;
};
