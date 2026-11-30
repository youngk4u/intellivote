/**
 * CalMatters Voter Guide 2026 adapter.
 *
 * Strategy:
 *   Each candidate card on a CalMatters office page contains an <h3> with
 *   the name and an <h4> "Key Endorsements" sub-heading. The page is a
 *   WordPress site that wraps things in nested <div>s, so we can't rely on
 *   sibling walks. Instead we traverse elements in document order and use
 *   the "Key Endorsements" anchor to identify what is and isn't a real
 *   candidate card (navigation also has H3s).
 *
 *   For each "Key Endorsements" we find:
 *     1. The nearest preceding <h3> in document order  → candidate name
 *     2. All <p>/<img>/<ul> between that h3 and the next h3            → card body
 *
 * Etiquette:
 *   - 1s delay between requests
 *   - identifies as "intelligent-voting-bot/0.1"
 */
import * as cheerio from "cheerio";
import type { AnyNode, Element } from "domhandler";

export const VOTER_GUIDE_BASE = "https://calmatters.org/california-voter-guide-2026";

/** CalMatters office slug → list of office names that should match our DB. */
export const OFFICE_TO_DB_NAMES: Record<string, string[]> = {
  "governor": ["Governor of California", "Governor"],
  "lieutenant-governor": ["Lieutenant Governor of California", "Lieutenant Governor"],
  "secretary-of-state": ["Secretary of State of California", "Secretary of State"],
  "attorney-general": ["Attorney General of California", "Attorney General"],
  "controller": ["State Controller of California", "Controller"],
  "treasurer": ["State Treasurer of California", "Treasurer"],
  "superintendent-of-public-instruction": [
    "Superintendent of Public Instruction",
    "California Superintendent of Public Instruction",
  ],
  "board-of-equalization": ["Board of Equalization", "California Board of Equalization"],
  "insurance-commissioner": ["Insurance Commissioner", "California Insurance Commissioner"],
  "us-house": ["U.S. House", "US House"],
  "state-senate": ["California State Senate", "State Senate"],
  "state-assembly": ["California State Assembly", "State Assembly"],
};

const PARTY_MAP: Record<string, string> = {
  "Democratic": "DEMOCRATIC", "Democrat": "DEMOCRATIC",
  "Republican": "REPUBLICAN",
  "Independent": "INDEPENDENT", "No Party Preference": "UNAFFILIATED",
  "Green": "GREEN", "Libertarian": "LIBERTARIAN",
};

export interface CalMattersCandidate {
  name: string;
  party: string;
  currentTitle: string | null;
  bio: string;
  endorsements: string[];
  relatedLinks: { label: string; url: string }[];
  photoUrl: string | null;
}

export interface CalMattersOfficePage {
  officeSlug: string;
  url: string;
  candidates: CalMattersCandidate[];
}

async function fetchHtml(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: {
      "user-agent": "intelligent-voting-bot/0.1 (https://github.com/intelligent-voting; contact: admin@example.com)",
      "accept": "text/html",
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`CalMatters ${res.status} for ${url}`);
  return res.text();
}

/**
 * Document-order traversal. Returns every element matching the selector in
 * the order they appear in the page, regardless of nesting depth.
 */
function docOrder($: cheerio.CheerioAPI, selector: string): Element[] {
  // A tag selector only ever matches elements, but cheerio types the result as AnyNode.
  return $(selector).toArray().filter((n): n is Element => n.type === "tag");
}

/**
 * For each candidate card on the page, identify the bounding pair of
 * elements (h3 = name, next h3 = boundary), then collect the text/lists
 * within that range.
 */
export function parseOfficePage(html: string, officeSlug: string, url: string): CalMattersOfficePage {
  const $ = cheerio.load(html);

  // All h3 elements in document order, indexed by their position in the flat
  // list so we can build a "next-h3 after position X" lookup.
  const allH3 = docOrder($, "h3");
  const allH4 = docOrder($, "h4");

  // Build doc-order index for every element by walking the whole DOM once.
  // Cheerio doesn't expose document position directly; the cheap trick is
  // to give each element a sequence number on first visit.
  const seq = new WeakMap<object, number>();
  let counter = 0;
  $("*").each((_, el) => {
    seq.set(el as unknown as object, counter++);
  });
  const seqOf = (el: Element): number => seq.get(el as unknown as object) ?? -1;

  // Anchor on every <h4> containing "Key Endorsements". Each marks one
  // candidate card. Skip nav/footer H3s by definition.
  const candidateH4s = allH4.filter((h) =>
    /key endorsements/i.test($(h).text()),
  );

  const candidates: CalMattersCandidate[] = [];

  for (const endorsementsH4 of candidateH4s) {
    const endoPos = seqOf(endorsementsH4);

    // Find the nearest preceding H3 (= candidate name).
    let nameH3: Element | null = null;
    for (const h of allH3) {
      const p = seqOf(h);
      if (p < endoPos && (!nameH3 || p > seqOf(nameH3))) nameH3 = h;
    }
    if (!nameH3) continue;
    const name = $(nameH3).text().replace(/\s+/g, " ").trim();
    if (!name || name.length > 80) continue;

    // Find the next H3 after `nameH3` (= boundary of this card).
    const namePos = seqOf(nameH3);
    let nextH3Pos = Number.POSITIVE_INFINITY;
    for (const h of allH3) {
      const p = seqOf(h);
      if (p > namePos && p < nextH3Pos) nextH3Pos = p;
    }

    // CRITICAL: narrow the "card body" range. The naive bound `(namePos,
    // nextH3Pos)` runs ALL the way to the next candidate's h3, but the
    // NEXT candidate's photo + party tag (rendered with `<img>` and a
    // small `<div>` label) sit BEFORE their h3 — so they're inside this
    // candidate's range. That caused parties and bios to bleed between
    // adjacent cards. Narrow the body to elements between this h3 and
    // THIS card's "Key Endorsements" h4 (the first one in the wider range).
    const bodyEndPos = endoPos; // endorsements h4 = end of this card's body
    const inCardBody = (el: Element): boolean => {
      const p = seqOf(el);
      return p > namePos && p < bodyEndPos;
    };
    // Wider range — used for finding the "Related Links" h4 and Endorsements
    // UL, both of which intentionally live AFTER the body but before the
    // next card.
    const inRange = (el: Element): boolean => {
      const p = seqOf(el);
      return p > namePos && p < nextH3Pos;
    };

    // Collect TEXT-BEARING elements (not just <p>). The party tag is
    // sometimes a <div>, sometimes a <p> — be liberal in what we scan.
    type Snippet = { text: string; tag: string };
    const snippets: Snippet[] = [];
    $("p, div, span, h5, h6, button").each((_, el) => {
      if (!inCardBody(el)) return;
      const t = $(el).text().replace(/\s+/g, " ").trim();
      if (!t) return;
      const tag = (el as Element).name;
      snippets.push({ text: t, tag });
    });

    // Party — first snippet whose ENTIRE text is a party label (catches
    // tag elements like "D Democratic"), with a fallback to "any snippet
    // containing a party word" for older layouts.
    let party = "UNAFFILIATED";
    for (const s of snippets) {
      const strict = s.text.match(/^(?:[DR]\s+)?(Democratic|Democrat|Republican|Independent|No Party Preference|Green|Libertarian)\.?$/);
      if (strict) { party = PARTY_MAP[strict[1]!] ?? "OTHER"; break; }
    }
    if (party === "UNAFFILIATED") {
      for (const s of snippets) {
        const m = s.text.match(/\b(Democratic|Democrat|Republican|Independent|No Party Preference|Green|Libertarian)\b/);
        if (m) { party = PARTY_MAP[m[1]!] ?? "OTHER"; break; }
      }
    }
    // Final fallback — concatenate the entire card body's text and scan
    // for ANY single-letter party shortcode at the start (a real "D" or
    // "R" sitting in the party-tag chip), or a bare party word. This
    // catches cases where CalMatters wraps "D" and "Democratic" in
    // separate spans whose concatenated text becomes "D Democratic".
    if (party === "UNAFFILIATED") {
      let bodyText = "";
      $("*").each((_, el: AnyNode) => {
        if (el.type !== "tag" || !inCardBody(el)) return;
        // Only collect from text-leaves to avoid duplication.
        if ($(el).children().length === 0) {
          const t = $(el).text().trim();
          if (t) bodyText += t + " ";
        }
      });
      bodyText = bodyText.replace(/\s+/g, " ").trim();
      // Match patterns like "D Democratic" or "R Republican" at word
      // boundaries — these are CalMatters' party chip shorthand.
      const chip = bodyText.match(/\b([DR])\s+(Democratic|Democrat|Republican)\b/);
      if (chip) party = PARTY_MAP[chip[2]!] ?? "OTHER";
    }

    // Title — short non-party snippet from a <p> (CalMatters uses <p> for
    // the one-line role under the party tag). 4-150 chars.
    let currentTitle: string | null = null;
    for (const s of snippets) {
      if (currentTitle) break;
      if (s.tag !== "p") continue;
      if (/^(D |R |Democratic|Republican|Independent|Green|Libertarian|No Party)/i.test(s.text)) continue;
      if (s.text.length >= 4 && s.text.length <= 150) currentTitle = s.text;
    }

    // Bio — longest <p> in the card body, ignoring the title we just picked.
    let bio = "";
    for (const s of snippets) {
      if (s.tag !== "p") continue;
      if (s.text === currentTitle) continue;
      if (s.text.length > bio.length) bio = s.text;
    }

    // Photo — match by alt text, NOT by position. CalMatters sets
    // alt="<Candidate Name>" on each portrait, and the portrait actually
    // appears in the DOM BEFORE that candidate's h3, so a positional walk
    // would mis-assign each photo to the next candidate down the list.
    let photoUrl: string | null = null;
    const nameNorm = name.toLowerCase().normalize("NFKD").replace(/[^\w\s]/g, "").replace(/\s+/g, " ").trim();
    $("img").each((_, img) => {
      if (photoUrl) return;
      const alt = ($(img).attr("alt") ?? "").toLowerCase().normalize("NFKD").replace(/[^\w\s]/g, "").replace(/\s+/g, " ").trim();
      if (!alt) return;
      // Match if the candidate name appears in alt (handles "Portrait of X"
      // and "X campaign photo" variations) — but skip the page-level hero
      // and logos by requiring a meaningful match length.
      if (alt === nameNorm || (alt.includes(nameNorm) && nameNorm.length >= 6)) {
        const src = $(img).attr("src");
        if (src && /^https?:\/\//.test(src)) photoUrl = src;
      }
    });

    // Endorsements — the first <ul> after the "Key Endorsements" h4
    // (still within this candidate's range).
    const endorsements: string[] = [];
    let endoUl: Element | null = null;
    $("ul").each((_, ul) => {
      if (endoUl) return;
      const p = seqOf(ul);
      if (p > endoPos && p < nextH3Pos) endoUl = ul;
    });
    if (endoUl) {
      $(endoUl).find("li").each((_, li) => {
        const t = $(li).text().replace(/\s+/g, " ").trim();
        if (t) endorsements.push(t);
      });
    }

    // Related links — the first <ul> after a "Related Links" h4 in range.
    const relatedLinks: { label: string; url: string }[] = [];
    let relatedH4: Element | null = null;
    for (const h of allH4) {
      if (inRange(h) && /related links/i.test($(h).text())) { relatedH4 = h; break; }
    }
    if (relatedH4) {
      const relPos = seqOf(relatedH4);
      let relUl: Element | null = null;
      $("ul").each((_, ul) => {
        if (relUl) return;
        const p = seqOf(ul);
        if (p > relPos && p < nextH3Pos) relUl = ul;
      });
      if (relUl) {
        $(relUl).find("a").each((_, a) => {
          const url = $(a).attr("href");
          const label = $(a).text().replace(/\s+/g, " ").trim();
          if (url && label) relatedLinks.push({ label, url });
        });
      }
    }

    if (bio && bio.length >= 60) {
      candidates.push({ name, party, currentTitle, bio, endorsements, relatedLinks, photoUrl });
    }
  }

  return { officeSlug, url, candidates };
}

export async function fetchOfficePage(officeSlug: string): Promise<CalMattersOfficePage> {
  const url = `${VOTER_GUIDE_BASE}/${officeSlug}/`;
  const html = await fetchHtml(url);
  return parseOfficePage(html, officeSlug, url);
}

export async function fetchAllOffices(slugs: string[] = Object.keys(OFFICE_TO_DB_NAMES)): Promise<CalMattersOfficePage[]> {
  const out: CalMattersOfficePage[] = [];
  for (const slug of slugs) {
    try {
      const page = await fetchOfficePage(slug);
      out.push(page);
      await new Promise((r) => setTimeout(r, 1000));
    } catch (e) {
      console.warn(`[calmatters] ${slug} failed:`, e instanceof Error ? e.message : e);
    }
  }
  return out;
}
