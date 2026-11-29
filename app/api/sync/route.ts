import { Redis } from "@upstash/redis";
import { NextResponse } from "next/server";
import { CODE_RE, emptyPersonal, mergePersonal, mergeTrip, sanitizePersonal, sanitizeTrip } from "@/lib/merge";

export const dynamic = "force-dynamic";

const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const redis = url && token ? new Redis({ url, token }) : null;

const MAX_BYTES = 512 * 1024;

/** Só grava quando o resultado mudou: economiza comandos no Upstash. */
const same = (a: unknown, b: unknown) => a != null && JSON.stringify(a) === JSON.stringify(b);

/**
 * POST /api/sync  { kind: "trip" | "personal", code: "ABCD-EF23", data?: {...} }
 * Junta o que o aparelho mandou com o que está salvo e devolve o resultado.
 * Sem `data`, só devolve o que está salvo (usado para entrar com um código).
 */
export async function POST(req: Request) {
  if (!redis) return NextResponse.json({ error: "no-db" }, { status: 503 });

  const text = await req.text();
  if (text.length > MAX_BYTES) return NextResponse.json({ error: "too-large" }, { status: 413 });

  let body: { kind?: string; code?: string; data?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "bad-json" }, { status: 400 });
  }

  const { kind, code } = body;
  if ((kind !== "trip" && kind !== "personal") || typeof code !== "string" || !CODE_RE.test(code)) {
    return NextResponse.json({ error: "bad-request" }, { status: 400 });
  }

  const key = `rumo:${kind}:${code}`;
  const stored = await redis.get<unknown>(key);

  if (kind === "trip") {
    const saved = stored ? sanitizeTrip(stored) : null;
    if (body.data === undefined) {
      return saved ? NextResponse.json({ data: saved, exists: true }) : NextResponse.json({ exists: false });
    }
    const incoming = sanitizeTrip(body.data);
    if (!incoming) return NextResponse.json({ error: "bad-data" }, { status: 400 });
    // um código pertence a uma viagem só
    if (saved && saved.trip.id !== incoming.trip.id) return NextResponse.json({ error: "code-taken" }, { status: 409 });
    const doc = saved ? mergeTrip(saved, incoming) : incoming;
    if (!same(saved, doc)) await redis.set(key, doc);
    return NextResponse.json({ data: doc, exists: true });
  }

  const saved = stored ? sanitizePersonal(stored) : null;
  if (body.data === undefined) {
    return saved ? NextResponse.json({ data: saved, exists: true }) : NextResponse.json({ exists: false });
  }
  const doc = mergePersonal(saved || emptyPersonal(), sanitizePersonal(body.data));
  if (!same(saved, doc)) await redis.set(key, doc);
  return NextResponse.json({ data: doc, exists: true });
}
