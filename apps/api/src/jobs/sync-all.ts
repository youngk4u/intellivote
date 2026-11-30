/**
 * Fan out across every adapter we have keys for, for a given state.
 *
 * Usage:
 *   pnpm --filter @iv/api exec tsx src/jobs/sync-all.ts CA 2026
 *
 * Designed to be cron-friendly:
 *   - Skips an adapter if its API key is missing (warns, doesn't throw).
 *   - Each adapter's sync is idempotent (deterministic ids + upsert).
 *   - Writes a SyncLog row per adapter for "last updated" visibility.
 *   - Logs a structured summary at the end for log scrapers / alerting.
 */
import { prisma } from "@iv/db";
import { syncOpenStatesForState } from "./sync-openstates.js";
import { syncFecForState } from "./sync-fec.js";
import { syncCa } from "./sync-ca.js";

interface AdapterResult {
  raceCount: number;
  candidateCount: number;
  [k: string]: unknown;
}

interface SyncSummary {
  state: string;
  cycle: number;
  startedAt: string;
  finishedAt: string;
  results: Record<string, unknown>;
  skipped: string[];
  errors: { adapter: string; message: string }[];
}

async function runAdapter(
  source: string,
  state: string,
  cycle: number | null,
  fn: () => Promise<AdapterResult>,
): Promise<{ ok: true; result: AdapterResult } | { ok: false; error: string }> {
  const startedAt = Date.now();
  try {
    const result = await fn();
    await prisma.syncLog.create({
      data: {
        source,
        jurisdiction: state.toUpperCase(),
        cycle: cycle ?? null,
        raceCount: result.raceCount,
        candidateCount: result.candidateCount,
        durationMs: Date.now() - startedAt,
      },
    });
    return { ok: true, result };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await prisma.syncLog.create({
      data: {
        source,
        jurisdiction: state.toUpperCase(),
        cycle: cycle ?? null,
        durationMs: Date.now() - startedAt,
        errors: message.slice(0, 500),
      },
    });
    return { ok: false, error: message };
  }
}

export async function syncAllForState(state: string, cycle: number): Promise<SyncSummary> {
  const startedAt = new Date().toISOString();
  const results: Record<string, unknown> = {};
  const skipped: string[] = [];
  const errors: { adapter: string; message: string }[] = [];

  if (process.env.OPENSTATES_API_KEY) {
    const r = await runAdapter("openstates", state, null, () => syncOpenStatesForState(state) as Promise<AdapterResult>);
    if (r.ok) results.openstates = r.result;
    else errors.push({ adapter: "openstates", message: r.error });
  } else {
    skipped.push("openstates (OPENSTATES_API_KEY not set)");
  }

  if (process.env.FEC_API_KEY) {
    const r = await runAdapter("fec", state, cycle, () => syncFecForState(state, cycle) as Promise<AdapterResult>);
    if (r.ok) results.fec = r.result;
    else errors.push({ adapter: "fec", message: r.error });
  } else {
    skipped.push("fec (FEC_API_KEY not set)");
  }

  // Per-state scrapers + curated fallbacks. CA is the first one; the same
  // pattern repeats for NY/TX/etc. as separate adapters.
  if (state.toUpperCase() === "CA") {
    const r = await runAdapter("ca-sos", state, cycle, () => syncCa() as Promise<AdapterResult>);
    if (r.ok) results["ca-sos"] = r.result;
    else errors.push({ adapter: "ca-sos", message: r.error });
  }

  return {
    state: state.toUpperCase(), cycle,
    startedAt,
    finishedAt: new Date().toISOString(),
    results, skipped, errors,
  };
}

if (process.argv[1] && process.argv[1].endsWith("sync-all.ts")) {
  const state = process.argv[2];
  const cycle = Number(process.argv[3] ?? new Date().getFullYear());
  if (!state || !/^[A-Z]{2}$/i.test(state)) {
    console.error("Usage: tsx src/jobs/sync-all.ts <STATE> [CYCLE]");
    process.exit(1);
  }
  syncAllForState(state, cycle)
    .then((s) => {
      console.log(JSON.stringify(s, null, 2));
      return prisma.$disconnect();
    })
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
