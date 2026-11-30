/**
 * Wikipedia adapter — 2026 CA U.S. House race roster (all 52 districts).
 */
import { fetchHtml, parseDistrictPage, type WikiDistrict } from "./_shared.js";
export type { WikiCandidate, WikiDistrict } from "./_shared.js";

export const PAGE_URL = "https://en.wikipedia.org/wiki/2026_United_States_House_of_Representatives_elections_in_California";
const CAPTION_RE = /California['’]s\s+(\d+)(?:st|nd|rd|th)?\s+congressional district/i;

export function parseCaHousePage(html: string): WikiDistrict[] {
  return parseDistrictPage(html, { pageUrl: PAGE_URL, captionRe: CAPTION_RE, maxDistrict: 52 });
}

export async function fetchCaHouse(): Promise<WikiDistrict[]> {
  const html = await fetchHtml(PAGE_URL);
  return parseCaHousePage(html);
}
