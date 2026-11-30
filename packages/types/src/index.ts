import { z } from "zod";

// Shared validation schemas. Used by the API for request validation and by
// the web/mobile clients for typed requests.

export const StanceScore = z.number().min(-1).max(1);
export const Weight = z.number().min(0).max(1);

export const Party = z.enum([
  "DEMOCRATIC",
  "REPUBLICAN",
  "INDEPENDENT",
  "LIBERTARIAN",
  "GREEN",
  "OTHER",
  "UNAFFILIATED",
]);
export type PartyT = z.infer<typeof Party>;

export const SubmissionSide = z.enum(["SUPPORT", "OPPOSE"]);
export type SubmissionSideT = z.infer<typeof SubmissionSide>;

// ---- API payload shapes --------------------------------------------------

export const PreferenceItem = z.object({
  topicId: z.string(),
  stance: StanceScore,
  weight: Weight,
  dealbreaker: z.boolean().optional().default(false),
});
/** Parsed shape (dealbreaker always present). */
export type PreferenceItemT = z.infer<typeof PreferenceItem>;
/** What clients send (dealbreaker optional) — use this for request bodies. */
export type PreferenceItemInputT = z.input<typeof PreferenceItem>;

export const SetPreferencesBody = z.object({
  preferences: z.array(PreferenceItem).min(1),
});

export const MediaKind = z.enum(["YOUTUBE", "VIMEO", "VIDEO", "AUDIO", "IMAGE", "LINK"]);
export type MediaKindT = z.infer<typeof MediaKind>;

export const MAX_VIDEO_BYTES = 8 * 1024 * 1024;

export const CreateSubmissionBody = z.object({
  candidateId: z.string(),
  side: SubmissionSide,
  body: z.string().trim().min(20).max(2000),
  citations: z.array(z.string().url().regex(/^https:\/\//i)).max(5).default([]),
  // Optional video/audio/image LINK (YouTube, Vimeo, or a direct https file).
  // Classified server-side with `classifyMediaUrl`; see media.ts.
  mediaUrl: z.string().url().max(2048).optional(),
  videoBase64: z.string().min(1).max(Math.ceil(MAX_VIDEO_BYTES / 3) * 4).optional(),
}).refine(input => !(input.mediaUrl && input.videoBase64), "Choose one media attachment");
export type CreateSubmissionBodyT = z.input<typeof CreateSubmissionBody>;

/** One pro/con argument as returned by GET /submissions. */
export interface SubmissionView {
  id: string;
  body: string;
  upvotes: number;
  downvotes: number;
  citations: string[];
  mediaUrl: string | null;
  mediaKind: MediaKindT | null;
  createdAt: string;
  /** The requesting user's own vote, when signed in. */
  myVote: 1 | -1 | null;
}

export interface SubmissionsResponse {
  support: SubmissionView[];
  oppose: SubmissionView[];
  /** min(sides)/max(sides) — 1 means perfectly balanced. */
  balanceScore: number;
  totals: { support: number; oppose: number; pending: number };
}

export const VoteSubmissionBody = z.object({
  value: z.union([z.literal(1), z.literal(-1)]),
});

// ---- API response shapes -------------------------------------------------

export interface CandidateSummary {
  id: string;
  fullName: string;
  party: PartyT;
  incumbent: boolean;
  declared?: boolean;
  photoUrl: string | null;
  currentTitle?: string | null;
}

export interface TopicScoreBreakdown {
  topicId: string;
  topicTitle: string;
  userStance: number;
  userWeight: number;
  candidateStance: number;
  agreement: number;     // 0..1
  contribution: number;  // weighted contribution to total
  citationUrls: string[];
  // True if the user flagged this topic as a dealbreaker AND the candidate
  // disagreed enough (agreement < 0.5) to trigger the score cap.
  dealbreakerViolated?: boolean;
}

export interface CandidateRecommendation {
  candidate: CandidateSummary;
  score: number;          // 0..100
  perTopic: TopicScoreBreakdown[];
}

// Extensionless on purpose: this package is consumed both by tsx (API) and by
// Next.js/webpack (web, via transpilePackages); both resolve "./media" to media.ts.
export * from "./media";
export { US_JURISDICTIONS } from "./states";
