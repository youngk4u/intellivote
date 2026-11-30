import type { FastifyRequest } from "fastify";
import jwt from "jsonwebtoken";
import { prisma } from "@iv/db";

const SECRET = process.env.API_JWT_SECRET ?? "dev-only-shared-secret-change-in-prod";

interface IvClaims {
  sub: string;
  email?: string;
  ageVerified?: boolean;
  iss?: string;
}

/**
 * Verify the bearer JWT issued by either:
 *  - the web BFF (issuer "iv-web") after a NextAuth session, or
 *  - the mobile login flow (issuer "iv-api") — wired up later.
 *
 * Falls back to the dev `x-user-id` header ONLY if the env explicitly
 * opts in (NODE_ENV=development AND IV_DEV_AUTH=1) so production cannot
 * be tricked into trusting a header.
 */
export async function requireUser(req: FastifyRequest) {
  const authz = req.headers.authorization;
  let userId: string | null = null;
  let claimedAgeVerified = false;

  if (authz?.startsWith("Bearer ")) {
    try {
      const decoded = jwt.verify(authz.slice(7), SECRET, {
        algorithms: ["HS256"],
      }) as IvClaims;
      userId = decoded.sub;
      claimedAgeVerified = !!decoded.ageVerified;
    } catch {
      throw Object.assign(new Error("invalid_token"), { statusCode: 401 });
    }
  } else if (process.env.NODE_ENV !== "production" && process.env.IV_DEV_AUTH === "1") {
    const h = req.headers["x-user-id"];
    if (typeof h === "string") userId = h;
  }

  if (!userId) throw Object.assign(new Error("unauthorized"), { statusCode: 401 });

  // Cheap path: the JWT carried the ageVerified claim (issued <10 min ago).
  if (claimedAgeVerified) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw Object.assign(new Error("unauthorized"), { statusCode: 401 });
    return user;
  }

  // Otherwise verify against DB (covers dev header path + token-without-claim).
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw Object.assign(new Error("unauthorized"), { statusCode: 401 });
  if (!user.ageVerifiedAt) {
    throw Object.assign(new Error("age_verification_required"), { statusCode: 403 });
  }
  return user;
}

/**
 * Pure helpers, exported so tests can exercise the JWT round-trip
 * without spinning up the whole server.
 */
export function signTokenForTesting(claims: IvClaims, opts: { expiresIn?: jwt.SignOptions["expiresIn"] } = {}) {
  return jwt.sign(claims, SECRET, { algorithm: "HS256", expiresIn: opts.expiresIn ?? "10m" });
}
export function verifyToken(token: string): IvClaims {
  return jwt.verify(token, SECRET, { algorithms: ["HS256"] }) as IvClaims;
}
