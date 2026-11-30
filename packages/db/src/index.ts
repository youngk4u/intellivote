import { PrismaClient } from "@prisma/client";

// Reuse a single client across hot-reloads in dev.
declare global {
  // eslint-disable-next-line no-var
  var __ivPrisma: PrismaClient | undefined;
}

export const prisma =
  global.__ivPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["query", "warn", "error"] : ["warn", "error"],
  });

if (process.env.NODE_ENV !== "production") {
  global.__ivPrisma = prisma;
}

export * from "@prisma/client";
