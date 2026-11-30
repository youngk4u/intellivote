import { MAX_VIDEO_BYTES } from "@iv/types";

// Check the container header in addition to the browser's declared type.
// Moderators decide whether the contents can be published.
export function decodeVideo(encoded: string) {
  if (!encoded.length || encoded.length > Math.ceil(MAX_VIDEO_BYTES / 3) * 4 ||
      encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return null;
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.length < 16 || bytes.length > MAX_VIDEO_BYTES) return null;
  const mp4Brands = ["isom", "iso2", "mp41", "mp42", "avc1", "M4V ", "MSNV", "dash"];
  if (bytes.toString("ascii", 4, 8) === "ftyp" && mp4Brands.includes(bytes.toString("ascii", 8, 12)))
    return { bytes, contentType: "video/mp4" };
  if (bytes.readUInt32BE(0) === 0x1a45dfa3 && bytes.subarray(4, 256).includes(Buffer.from("webm")))
    return { bytes, contentType: "video/webm" };
  return null;
}
