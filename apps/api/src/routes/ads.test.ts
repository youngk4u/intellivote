import Fastify from "fastify";
import { describe, expect, it, vi } from "vitest";
import { adsRoutes } from "./ads.js";

const db = vi.hoisted(() => ({
  $queryRaw: vi.fn(), campaignMessage: { findMany: vi.fn() },
  adImpression: {groupBy:vi.fn(), create:vi.fn()},
}));
vi.mock("@iv/db", () => ({ prisma: { $transaction: (f: (tx: typeof db) => unknown) => f(db) } }));

describe("campaign placement responses", () => {
  it("logs only a delivered, eligible message and rotates to the least served candidate", async () => {
    const app = Fastify();
    await app.register(adsRoutes);
    const request = () => app.inject({ method:"POST", url:"/ads/race-slot/serve" });
    db.$queryRaw.mockResolvedValueOnce([]).mockResolvedValue([{raceId:"race"}]);
    expect((await request()).statusCode).toBe(404);
    db.campaignMessage.findMany.mockResolvedValueOnce([]);
    expect((await request()).statusCode).toBe(204);
    expect(db.adImpression.create).not.toHaveBeenCalled();
    db.campaignMessage.findMany.mockResolvedValue(["a","b"].map(id => ({
      candidateId:id,candidate:{fullName:id},message:"Our public platform",url:"https://example.org",sponsor:"Sample committee",
    })));
    db.adImpression.groupBy.mockResolvedValue([{candidateId:"a",_count:{_all:1}}]);
    const response = await request();
    expect(response.json()).toMatchObject({candidateId:"b",sponsor:"Sample committee"});
    expect(db.adImpression.create).toHaveBeenCalledWith({data:{slotId:"race-slot",candidateId:"b",sponsored:true}});
    await app.close();
  });
});
