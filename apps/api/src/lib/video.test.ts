import { describe, expect, it } from "vitest";
import { CreateSubmissionBody, MAX_VIDEO_BYTES } from "@iv/types";
import { decodeVideo } from "./video.js";

describe("video attachments", () => {
  it("recognizes supported video containers", () => {
    const mp4 = Buffer.from("000000186674797069736f6d0000020069736f6d6d703431", "hex");
    const webm = Buffer.from("1a45dfa39f4286810142f781014282847765626d", "hex");
    expect(decodeVideo(mp4.toString("base64"))).toEqual({bytes:mp4, contentType:"video/mp4"});
    expect(decodeVideo(webm.toString("base64"))).toEqual({bytes:webm, contentType:"video/webm"});
  });
  it("rejects unknown file types, malformed encodings and oversized requests", () => {
    for (const input of ["not base64", Buffer.from("This is plain text, not a video").toString("base64"),
      "A".repeat(Math.ceil(MAX_VIDEO_BYTES / 3) * 4 + 4)]) expect(decodeVideo(input)).toBeNull();
  });
  it("keeps text-only and linked submissions compatible and rejects dual attachments", () => {
    const input = { candidateId:"a", side:"SUPPORT", body:"An argument citing a candidate position." };
    expect(CreateSubmissionBody.safeParse(input).success).toBe(true);
    expect(CreateSubmissionBody.safeParse({...input,mediaUrl:"https://example.org/clip.mp4"}).success).toBe(true);
    expect(CreateSubmissionBody.safeParse({...input,mediaUrl:"https://example.org/clip.mp4",videoBase64:"AAAA"}).success).toBe(false);
  });
});
