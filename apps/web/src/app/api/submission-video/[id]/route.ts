import { privateBeta } from "@/lib/private-beta";
import { prisma } from "@iv/db";
import { getSessionUser } from "@/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: { id: string } }) {
  const session = await getSessionUser();
  if (privateBeta() && !session) return new Response(null, { status: 401 });
  const moderator = session && await prisma.moderator.findUnique({ where: { userId: session.id }, select: { active: true } });
  const video = await prisma.submissionVideo.findFirst({
    where: { submissionId: params.id, submission: { status: moderator?.active ? { in: ["APPROVED", "PENDING"] } : "APPROVED" } },
    select: { bytes: true, contentType: true },
  });
  if (!video) return new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  const size = video.bytes.length;
  const headers = new Headers({ "Content-Type": video.contentType, "X-Content-Type-Options": "nosniff",
    "Accept-Ranges": "bytes", "Cache-Control": "private, no-store", "Content-Security-Policy": "sandbox" });
  const range = request.headers.get("range");
  let start = 0;
  let end = size - 1;
  if (range) {
    const parts = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (parts?.[1]) {
      start = Number(parts[1]);
      end = parts[2] ? Math.min(end, Number(parts[2])) : end;
    } else if (parts?.[2]) {
      start = Math.max(0, size - Number(parts[2]));
    } else start = size;
    if (start >= size || end < start) {
      headers.set("Content-Range", `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  }
  headers.set("Content-Length", String(end-start+1));
  return new Response(new Uint8Array(video.bytes.subarray(start, end+1)), { status: range ? 206 : 200, headers });
}
