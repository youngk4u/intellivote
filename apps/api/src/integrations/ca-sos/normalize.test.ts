import { describe, expect, it } from "vitest";
import { parseCandidatesHtml } from "./index.js";

describe("CA SoS HTML parser", () => {
  it("extracts office + candidate rows from a table layout", () => {
    const html = `
      <html><body>
        <h2>Governor of California</h2>
        <table>
          <tr><td>Eleni Kounalakis (Democratic)</td></tr>
          <tr><td>Steve Hilton (Republican)</td></tr>
        </table>
        <h2>Attorney General of California</h2>
        <table>
          <tr><td>Rob Bonta (Democratic)</td></tr>
        </table>
        <h2>Some other section that should be ignored</h2>
        <table><tr><td>Not a candidate</td></tr></table>
      </body></html>
    `;
    const races = parseCandidatesHtml(html);
    expect(races).toHaveLength(2);
    expect(races[0]!.office).toBe("Governor of California");
    expect(races[0]!.candidates).toHaveLength(2);
    expect(races[0]!.candidates[0]!.name).toBe("Eleni Kounalakis");
    expect(races[0]!.candidates[0]!.party).toBe("DEMOCRATIC");
    expect(races[1]!.office).toBe("Attorney General of California");
  });

  it("returns empty when no recognizable structure", () => {
    expect(parseCandidatesHtml("<html><body><p>nothing here</p></body></html>")).toEqual([]);
  });

  it("ignores headings unrelated to statewide offices", () => {
    const html = "<h2>About this page</h2><table><tr><td>Not a candidate</td></tr></table>";
    expect(parseCandidatesHtml(html)).toEqual([]);
  });
});
