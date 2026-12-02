/**
 * BFF route — proxies the moderator's decision to the API. We do this on
 * the BFF (rather than calling the API straight from the browser) so the
 * short-lived JWT stays server-side.
 */
import { NextResponse } from "next/server";
import { apiToken, getSessionUser } from "@/auth";

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const token = await apiToken();
  const apiBase = process.env.IV_API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";
  const body = await req.text();
  const res = await fetch(`${apiBase}/admin/submissions/${params.id}/decide`, {
    method: "POST",
    body,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
  });
  const text = await res.text();
  return new NextResponse(text, {
    status: res.status,
    headers: { "content-type": "application/json" },
  });
}
