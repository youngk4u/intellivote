import type { FastifyInstance } from "fastify";
import { directoryRoutes } from "./directory.js";
import { topicsRoutes } from "./topics.js";
import { racesRoutes } from "./races.js";
import { candidatesRoutes } from "./candidates.js";
import { preferencesRoutes } from "./preferences.js";
import { recommendationsRoutes } from "./recommendations.js";
import { submissionsRoutes } from "./submissions.js";
import { adsRoutes } from "./ads.js";
import { adminRoutes } from "./admin.js";
import { locationRoutes } from "./location.js";
import { ballotRoutes } from "./ballot.js";
import { deadlinesRoutes } from "./deadlines.js";
import { meRoutes } from "./me.js";
import { syncStatusRoutes } from "./sync-status.js";

export async function registerRoutes(app: FastifyInstance) {
  await app.register(directoryRoutes);
  await app.register(topicsRoutes);
  await app.register(racesRoutes);
  await app.register(candidatesRoutes);
  await app.register(preferencesRoutes);
  await app.register(recommendationsRoutes);
  await app.register(submissionsRoutes);
  await app.register(adsRoutes);
  await app.register(adminRoutes);
  await app.register(locationRoutes);
  await app.register(ballotRoutes);
  await app.register(deadlinesRoutes);
  await app.register(meRoutes);
  await app.register(syncStatusRoutes);
}
