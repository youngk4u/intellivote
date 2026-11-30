export interface ExternalElection {
  externalId: string;
  source: string;
  name: string;
  date: string; // ISO
  jurisdictionOcdId: string;
}

export interface ExternalCandidate {
  externalId: string;
  source: string;
  fullName: string;
  party: string;
  incumbent?: boolean;
  campaignUrl?: string;
  photoUrl?: string;
  raceKey: { office: string; district?: string; jurisdictionOcdId: string };
}

export interface DataSourceAdapter {
  name: string;
  listElections(jurisdictionOcdId: string): Promise<ExternalElection[]>;
  listCandidatesForRace(externalRaceId: string): Promise<ExternalCandidate[]>;
  getCandidate(externalId: string): Promise<ExternalCandidate | null>;
}
