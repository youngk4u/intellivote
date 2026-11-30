# External data adapters

Each adapter implements the `DataSourceAdapter` interface so the ingestion
pipeline (BullMQ jobs, see ARCHITECTURE.md §5) can fan out to all of them
identically.

```ts
export interface DataSourceAdapter {
  name: string;
  listElections(jurisdictionOcdId: string): Promise<ExternalElection[]>;
  listCandidatesForRace(externalRaceId: string): Promise<ExternalCandidate[]>;
  getCandidate(externalId: string): Promise<ExternalCandidate | null>;
}
```

Stubs in this folder satisfy the interface but return empty arrays — they
let the API compile and the seed flow run with zero external API keys
configured. Replace each `// TODO` block with the live HTTP call.

- `civic/` — Google Civic Information API. Best source for ballot lookup
  by address (returns races + candidates per OCDID).
- `fec/` — Federal Election Commission. Authoritative for federal
  candidate financial filings and campaign committees.
- `openstates/` — OpenStates. Best source for state legislators and
  voting records.

## Why adapters and not direct HTTP calls in routes?

So we can:
1. Re-derive normalized data from raw cached responses without re-fetching.
2. Run a unit test on the normalizer with a fixture, no network needed.
3. Add a fourth source (Ballotpedia, Vote Smart) without touching the routes.
