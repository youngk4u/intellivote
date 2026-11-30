/** Import cn.txt from the FEC's nationwide candidate master ZIP for one cycle. */
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { prisma } from "@iv/db";
import { parseMasterRow } from "../integrations/fec/master.js";
import { saveFederalFilings } from "./sync-fec.js";
import type { ExternalCandidate } from "../integrations/types.js";

async function main() {
  const cycle = Number(process.argv[2]);
  const file = process.argv[3];
  if (!file || !Number.isInteger(cycle) || cycle < 1976 || cycle > 2100 || cycle % 2)
    throw new Error("Usage: import-fec-master.ts <even election year> <path to cn.txt>");
  const byRegion = new Map<string, ExternalCandidate[]>();
  const input = createReadStream(file, { encoding: "utf8" });
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    const row = parseMasterRow(line, cycle);
    if (!row) continue;
    const group = byRegion.get(row.region) ?? [];
    group.push(row.candidate);
    byRegion.set(row.region, group);
  }
  if (!byRegion.size) throw new Error("No qualifying federal filings for that election year.");
  for (const [state, candidates] of byRegion) {
    const result = await saveFederalFilings(state, cycle, candidates);
    await prisma.syncLog.create({ data: { source: "fec-master", jurisdiction: state, cycle,
      raceCount: result.raceCount, candidateCount: result.candidateCount } });
    console.log(`${state}: ${result.candidateCount} filings`);
  }
}
main().catch(err => { console.error(err.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
