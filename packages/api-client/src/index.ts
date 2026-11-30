/**
 * Typed fetch client. Used by `apps/web` today and by the future Expo
 * mobile app. Knows nothing about Next.js — works in any JS runtime that
 * has `fetch`.
 */
import type {
  CandidateRecommendation,
  CandidateSummary,
  PreferenceItemInputT,
  SubmissionSideT,
  SubmissionsResponse,
} from "@iv/types";

/** Deadlines for one state's next election — see apps/api/src/data/state-deadlines.ts. */
export interface StateDeadlinesView {
  state: string;
  electionName: string;
  electionType: "primary" | "general" | "special" | "runoff" | "other";
  electionDay: string;
  /** Headline: last day to register by any method before Election Day. */
  voterRegistrationDeadline: string;
  mailBallotRequestDeadline: string | null;
  earlyVotingStart: string | null;
  officialSourceUrl: string;
  registration: { online: string | null; byMail: string | null; inPerson: string | null; sameDay: boolean; note?: string };
  mailBallot: { allMail: boolean; requestBy: string | null; returnBy: string; note?: string };
  earlyVoting: { starts: string | null; ends: string | null; note?: string };
  lastReviewed: string;
  /** The next date that hasn't passed yet, for banners. */
  next: { label: string; date: string } | null;
}

export interface ApiClientOptions {
  baseUrl: string;
  // Either a static token or a function that resolves one (e.g. session-cookie exchange).
  getAuthToken?: () => string | Promise<string | null> | null;
  fetchImpl?: typeof fetch;
}

export class ApiClient {
  constructor(private readonly opts: ApiClientOptions) {}

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = (await this.opts.getAuthToken?.()) ?? null;
    const headers: Record<string, string> = {
      "content-type": "application/json",
      ...(init.headers as Record<string, string> | undefined),
    };
    if (token) headers.authorization = `Bearer ${token}`;

    const f = this.opts.fetchImpl ?? fetch;
    const res = await f(`${this.opts.baseUrl}${path}`, { ...init, headers });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`API ${res.status} ${path}: ${text}`);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  // ---- Public surface --------------------------------------------------

  listTopics() {
    return this.request<{ id: string; slug: string; title: string; description: string; leftAnchor: string; rightAnchor: string }[]>(
      "/topics",
    );
  }

  getComparison(id: string) {
    return this.request<{
      office: string; district: string | null; election: { name: string };
      candidates: (CandidateSummary & { stances: {
        topicId: string; summary: string; topic: { title: string };
        citations: { url: string; sourceLabel: string }[];
      }[] })[];
    }>(`/races/${encodeURIComponent(id)}/comparison`);
  }

  searchDirectory(params: URLSearchParams) {
    return this.request<{
      total: number; page: number; pageSize: number;
      candidates: (CandidateSummary & { race: { id: string; office: string; district: string | null;
        election: { name: string; date: string; level: string; jurisdictionOcdId: string } } })[];
    }>(`/directory?${params}`);
  }

  getRace(id: string) {
    return this.request<{
      id: string;
      office: string;
      district: string | null;
      election: { name: string; date: string; jurisdictionOcdId: string };
      adSlots: { id: string }[];
      candidates: CandidateSummary[];
    }>(`/races/${encodeURIComponent(id)}`);
  }

  listRaces(jurisdictionOcdId?: string, opts?: { all?: boolean; cd?: number | null; sldl?: number | null; sldu?: number | null }) {
    const params = new URLSearchParams();
    if (jurisdictionOcdId) params.set("jurisdiction", jurisdictionOcdId);
    if (opts?.all) params.set("all", "1");
    if (opts?.cd != null) params.set("cd", String(opts.cd));
    if (opts?.sldl != null) params.set("sldl", String(opts.sldl));
    if (opts?.sldu != null) params.set("sldu", String(opts.sldu));
    const q = params.toString();
    return this.request<{ id: string; office: string; district: string | null; election: { name: string; date: string; jurisdictionOcdId?: string }; candidates: CandidateSummary[] }[]>(
      `/races${q ? `?${q}` : ""}`,
    );
  }

  getAdminDataSummary() {
    return this.request<{
      sources: { source: string; races: number; candidates: number; declared: number; withBio: number; withPhoto: number; withCampaignUrl: number; withStances: number }[];
      offices: { office: string; races: number; declaredAny: number }[];
      lastSyncs: { source: string; jurisdiction: string; cycle: number | null; finishedAt: string; raceCount: number; candidateCount: number; durationMs: number | null; errors: string | null }[];
      totals: { races: number; candidates: number; candidatesWithBio: number; candidatesWithPhoto: number; candidatesWithCampaignUrl: number; candidatesWithStances: number };
    }>("/admin/data-summary");
  }

  getSyncStatus(jurisdiction?: string) {
    const q = jurisdiction ? `?jurisdiction=${encodeURIComponent(jurisdiction)}` : "";
    return this.request<{
      source: string;
      jurisdiction: string;
      cycle: number | null;
      finishedAt: string;
      raceCount: number;
      candidateCount: number;
      ok: boolean;
      error: string | null;
    }[]>(`/sync-status${q}`);
  }

  getMe() {
    return this.request<{
      id: string;
      email: string;
      name: string | null;
      zipCode: string | null;
      jurisdictionOcdId: string | null;
      congressionalDistrict: number | null;
      assemblyDistrict: number | null;
      senateDistrict: number | null;
      ageVerifiedAt: string | null;
    }>("/me");
  }

  setMyDistricts(d: { congressionalDistrict?: number | null; assemblyDistrict?: number | null; senateDistrict?: number | null }) {
    return this.request<{ congressionalDistrict: number | null; assemblyDistrict: number | null; senateDistrict: number | null }>(
      "/me/districts",
      { method: "POST", body: JSON.stringify(d) },
    );
  }

  getCandidate(id: string) {
    return this.request<{
      id: string;
      raceId: string; declared: boolean; fecCandidateId: string | null;
      fullName: string;
      party: string;
      bio: string | null;
      longBio: string | null;
      photoUrl: string | null;
      campaignUrl: string | null;
      birthYear: number | null;
      hometown: string | null;
      currentTitle: string | null;
      education: string | null;
      religion: string | null;
      priorOffices: string[];
      endorsements: string[];
      keyIssues: string[];
      stances: { topicId: string; topicSlug: string; topicTitle: string; stanceScore: number; summary: string; updatedAt: string; citations: { url: string; sourceLabel: string; retrievedAt: string }[] }[];
      surprises: {
        topicId: string;
        topicTitle: string;
        candidateStance: number;
        baselineStance: number;
        deviation: number;
        direction: "more-left" | "more-right";
        severity: "notable" | "strong";
      }[];
    }>(`/candidates/${encodeURIComponent(id)}`);
  }

  getBallot() {
    return this.request<{
      raceId: string;
      candidateId: string;
      savedAt: string;
      race: { office: string; district: string | null; election: { name: string; date: string } };
      candidate: { id: string; fullName: string; party: string; photoUrl: string | null; currentTitle: string | null };
    }[]>("/ballot");
  }

  pickCandidate(raceId: string, candidateId: string) {
    return this.request<{ ok: true }>("/ballot/pick", {
      method: "POST",
      body: JSON.stringify({ raceId, candidateId }),
    });
  }

  unpickRace(raceId: string) {
    return this.request<void>(`/ballot/pick/${encodeURIComponent(raceId)}`, { method: "DELETE" });
  }

  getMyDeadlines() {
    return this.request<StateDeadlinesView>("/deadlines/mine");
  }

  getDeadlinesByState(state: string) {
    return this.request<StateDeadlinesView>(`/deadlines?state=${encodeURIComponent(state)}`);
  }

  getNationalElection() {
    return this.request<{ electionName: string; electionType: StateDeadlinesView["electionType"]; electionDay: string }>("/deadlines/national");
  }

  listDeadlineStates() {
    return this.request<{ states: string[]; lastReviewed: string }>("/deadlines/states");
  }

  extractPreferencesFromText(text: string, save: boolean) {
    return this.request<{
      source: "claude" | "keyword";
      saved: boolean;
      prefs: { topicId: string; topicSlug: string; topicTitle: string; stance: number; weight: number; evidence: string }[];
    }>("/preferences/from-text", {
      method: "POST",
      body: JSON.stringify({ text, save }),
    });
  }

  setLocationFromZip(zip: string) {
    return this.request<{
      zip: string;
      ocdid: string;
      source: "zippopotam" | "civic" | "fixture";
      reason?: string;
      districts?: {
        assemblyDistrict: number | null;
        senateDistrict: number | null;
        congressionalDistrict: number | null;
        sources: { assembly?: string; senate?: string; cd?: string };
      };
    }>(
      "/location/from-zip",
      { method: "POST", body: JSON.stringify({ zip }) },
    );
  }

  replacePreferences(preferences: PreferenceItemInputT[]) {
    return this.request<{ ok: true }>("/preferences", {
      method: "PUT", body: JSON.stringify({ preferences }),
    });
  }

  setPreferences(prefs: PreferenceItemInputT[]) {
    return this.request<{ ok: true }>("/preferences", {
      method: "POST",
      body: JSON.stringify({ preferences: prefs }),
    });
  }

  getRecommendations(raceId: string) {
    return this.request<{
      weightedTopics: number;
      ranked: CandidateRecommendation[];
      unrated: { candidate: CandidateRecommendation["candidate"]; reason: string }[];
    }>(`/recommendations?raceId=${encodeURIComponent(raceId)}`);
  }

  getCandidateMatch(candidateId: string) {
    return this.request<{
      hasPreferences: boolean;
      score: number | null;
      perTopic: import("@iv/types").TopicScoreBreakdown[];
    }>(`/candidates/${encodeURIComponent(candidateId)}/match`);
  }

  getPreferences() {
    return this.request<{ topicId: string; stance: number; weight: number; dealbreaker: boolean; topic: { slug: string; title: string } }[]>(
      "/preferences",
    );
  }

  listSubmissions(candidateId: string, perSide = 5) {
    return this.request<SubmissionsResponse>(
      `/submissions?candidateId=${encodeURIComponent(candidateId)}&perSide=${perSide}`,
    );
  }

  createSubmission(input: { candidateId: string; side: SubmissionSideT; body: string; citations?: string[]; mediaUrl?: string; videoBase64?: string }) {
    return this.request<{ id: string; status: "PENDING"; mediaKind: string | null }>("/submissions", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  voteOnSubmission(id: string, value: 1 | -1) {
    return this.request<{ ok: true; upvotes: number; downvotes: number; myVote: 1 | -1 }>(
      `/submissions/${encodeURIComponent(id)}/vote`,
      { method: "POST", body: JSON.stringify({ value }) },
    );
  }

  retractVote(id: string) {
    return this.request<{ ok: true; upvotes: number; downvotes: number; myVote: null }>(
      `/submissions/${encodeURIComponent(id)}/vote`,
      { method: "DELETE" },
    );
  }

  getAd(slotId: string) {
    return this.request<{ candidateId: string; creativeUrl: string | null; disclosure: string }>(
      `/ads/${slotId}/serve`,
      { method: "POST" },
    );
  }
}
