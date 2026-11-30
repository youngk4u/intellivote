import Fastify from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import { registerRoutes } from "./routes/index.js";
import { redis } from "./lib/redis.js";

async function main() {
  const app = Fastify({ logger: true });

  await app.register(cors, {
    origin: process.env.WEB_ORIGIN?.split(",") ?? true,
    credentials: true,
    methods: ["GET", "HEAD", "POST", "PUT", "DELETE", "OPTIONS"],
  });

  await app.register(rateLimit, {
    max: 120,
    timeWindow: "1 minute",
    redis: redis ?? undefined,
  });

  app.get("/health", async () => ({ ok: true, ts: Date.now() }));

  await registerRoutes(app);

  const port = Number(process.env.PORT ?? 4000);
  await app.listen({ port, host: process.env.IV_API_HOST ?? "0.0.0.0" });
  app.log.info(`API listening on :${port}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
