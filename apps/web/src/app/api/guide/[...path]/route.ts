import { apiToken, getSessionUser } from "@/auth";

export const dynamic = "force-dynamic";

// Only the web container is internet-facing. The Fastify listener is loopback-only.
async function proxy(req: Request, { params }: { params: { path: string[] } }) {
  const base = process.env.IV_API_INTERNAL_URL;
  if (!base) return new Response(null, { status: 404 });
  if (!await getSessionUser()) return new Response(null, { status: 401 });
  const hasBody = !["GET", "HEAD"].includes(req.method);
  if (hasBody && req.headers.get("origin") !== new URL(process.env.NEXTAUTH_URL!).origin) {
    return new Response(null, { status: 403 });
  }
  if (!params.path.every(part => part && part !== "." && part !== ".." && !/[\\/]/.test(part))) {
    return new Response(null, { status: 400 });
  }
  const path = params.path.map(encodeURIComponent).join("/");
  const target = new URL("/" + path, base);
  target.search = new URL(req.url).search;
  const headers = new Headers();
  const type = req.headers.get("content-type");
  if (type) headers.set("content-type", type);
  if (!/^ads\/[^/]+\/serve$/.test(path)) {
    const token = await apiToken();
    if (!token) return new Response(null, { status: 401 });
    headers.set("authorization", "Bearer " + token);
  }
  const options: RequestInit & { duplex: "half" } = {
    method: req.method, headers, body: hasBody ? req.body : undefined,
    cache: "no-store", redirect: "error", duplex: "half",
  };
  const res = await fetch(target, options);
  const resultHeaders = new Headers({ "cache-control": "private, no-store" });
  for (const name of ["content-type", "content-disposition", "retry-after"]) {
    const value = res.headers.get(name);
    if (value) resultHeaders.set(name, value);
  }
  return new Response(res.body, { status: res.status, headers: resultHeaders });
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
