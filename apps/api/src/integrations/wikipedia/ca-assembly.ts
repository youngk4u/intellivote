/**
 * Wikipedia adapter — 2026 CA State Assembly race roster (all 80 districts).
 *
 * Same structure as the US House page: each district has a "Primary
 * election" result table whose caption identifies the district number.
 */
import { fetchHtml, parseDistrictPage, type WikiDistrict } from "./_shared.js";
export type { WikiCandidate, WikiDistrict } from "./_shared.js";

export const PAGE_URL = "https://en.wikipedia.org/wiki/2026_California_State_Assembly_election";

// Matches captions like:
//   "2026 California's 14th State Assembly district election"
//   "2026 California's 14th Assembly district election"
//   "14th Assembly district"
const CAPTION_RE = /(\d+)(?:st|nd|rd|th)?\s+(?:State\s+)?Assembly district/i;

export function parseCaAssemblyPage(html: string): WikiDistrict[] {
  return parseDistrictPage(html, {
    pageUrl: PAGE_URL,
    captionRe: CAPTION_RE,
    maxDistrict: 80,
  });
}

export async function fetchCaAssembly(): Promise<WikiDistrict[]> {
  const html = await fetchHtml(PAGE_URL);
  return parseCaAssemblyPage(html);
}
