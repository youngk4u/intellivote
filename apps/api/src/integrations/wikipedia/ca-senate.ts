/**
 * Wikipedia adapter — 2026 CA State Senate race roster.
 *
 * Only even-numbered districts (2, 4, 6, ..., 40) are up for election this
 * cycle (Senators serve 4-year staggered terms), so expect ~20 districts.
 */
import { fetchHtml, parseDistrictPage, type WikiDistrict } from "./_shared.js";
export type { WikiCandidate, WikiDistrict } from "./_shared.js";

export const PAGE_URL = "https://en.wikipedia.org/wiki/2026_California_State_Senate_election";

// Matches "Nth (State) Senate district".
const CAPTION_RE = /(\d+)(?:st|nd|rd|th)?\s+(?:State\s+)?Senate district/i;

export function parseCaSenatePage(html: string): WikiDistrict[] {
  return parseDistrictPage(html, {
    pageUrl: PAGE_URL,
    captionRe: CAPTION_RE,
    maxDistrict: 40,
  });
}

export async function fetchCaSenate(): Promise<WikiDistrict[]> {
  const html = await fetchHtml(PAGE_URL);
  return parseCaSenatePage(html);
}
