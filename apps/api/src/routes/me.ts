/**
 * "Who am I" endpoint + per-user mutations (district picker, etc.).
 */
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "@iv/db";
import { requireUser } from "../lib/auth.js";

const DistrictsBody = z.object({
  congressionalDistrict: z.number().int().min(1).max(52).nullable().optional(),
  assemblyDistrict:      z.number().int().min(1).max(80).nullable().optional(),
  senateDistrict:        z.number().int().min(1).max(40).nullable().optional(),
});

export async function meRoutes(app: FastifyInstance) {
  app.get("/me", async (req, reply) => {
    try {
      const user = await requireUser(req);
      return {
        id: user.id,
        email: user.email,
        name: user.name,
        zipCode: user.zipCode,
        jurisdictionOcdId: user.jurisdictionOcdId,
        congressionalDistrict: user.congressionalDistrict,
        assemblyDistrict: user.assemblyDistrict,
        senateDistrict: user.senateDistrict,
        ageVerifiedAt: user.ageVerifiedAt,
      };
    } catch {
      return reply.code(401).send({ error: "unauthorized" });
    }
  });

  // Save the user's specific legislative districts. Used by the
  // DistrictPicker on the home page after ZIP entry. Any of the three
  // can be null to "clear" that district (e.g. if the user changes home).
  app.post("/me/districts", async (req, reply) => {
    const user = await requireUser(req).catch(() => null);
    if (!user) return reply.code(401).send({ error: "unauthorized" });
    const parsed = DistrictsBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        congressionalDistrict: parsed.data.congressionalDistrict ?? null,
        assemblyDistrict: parsed.data.assemblyDistrict ?? null,
        senateDistrict: parsed.data.senateDistrict ?? null,
      },
      select: { congressionalDistrict: true, assemblyDistrict: true, senateDistrict: true },
    });
    return updated;
  });
}
