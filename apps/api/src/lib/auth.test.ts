import { describe, expect, it } from "vitest";
import { signTokenForTesting, verifyToken } from "./auth.js";

describe("API JWT round-trip", () => {
  it("issues a token that the API can verify", () => {
    const token = signTokenForTesting({ sub: "user-123", email: "a@b.c", ageVerified: true, iss: "iv-web" });
    const claims = verifyToken(token);
    expect(claims.sub).toBe("user-123");
    expect(claims.ageVerified).toBe(true);
  });

  it("rejects a tampered token", () => {
    const token = signTokenForTesting({ sub: "user-123" }) + "x";
    expect(() => verifyToken(token)).toThrow();
  });
});
