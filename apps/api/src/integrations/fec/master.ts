import { US_JURISDICTIONS } from "@iv/types";
import { candidateToExternal } from "./index.js";

export function parseMasterRow(line: string, cycle: number) {
  const [id, name, party, year, state, office, district, status, filing] = line.trimEnd().split("|");
  if (!id || !/^[HSP][A-Z0-9]{8}$/.test(id) || !name?.trim() || Number(year) !== cycle ||
      (filing !== "C" && filing !== "F") || !state ||
      (office !== "P" && office !== "S" && office !== "H")) return null;
  const region = office === "P" ? "US" : state;
  if (region !== "US" && !Object.hasOwn(US_JURISDICTIONS, region)) return null;
  const candidate = candidateToExternal({ candidate_id: id, name: name.trim(), office, party, district,
    incumbent_challenge: status === "I" ? "I" : undefined }, region);
  return { region, candidate };
}
