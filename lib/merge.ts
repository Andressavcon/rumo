import type { Cost, EventType, Extra, ExtraCat, Link, MyTrip, PayMethod, PersonalDoc, StayType, TripDoc, TripEvent, TripInfo } from "./types";

export const emptyPersonal = (): PersonalDoc => ({ costs: {}, extras: {}, trips: {}, deleted: {} });

export function newTripDoc(info: Omit<TripInfo, "createdAt" | "updatedAt">): TripDoc {
  const t = Date.now();
  return { trip: { ...info, createdAt: t, updatedAt: t }, events: {}, deleted: {} };
}

/**
 * Junta dois mapas item a item: vence a versão com updatedAt mais recente.
 * Itens excluídos ficam marcados em `deleted` (com a hora da exclusão) para
 * a exclusão não "ressuscitar" quando outro aparelho sincronizar.
 */
function mergeMap<T extends { updatedAt: number }>(a: Record<string, T>, b: Record<string, T>, deleted: Record<string, number>) {
  const out: Record<string, T> = {};
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[id];
    const y = b[id];
    const pick = !x ? y : !y ? x : y.updatedAt > x.updatedAt ? y : x;
    if (!pick) continue;
    if (deleted[id] && deleted[id] >= pick.updatedAt) continue;
    out[id] = pick;
  }
  return out;
}

function mergeDeleted(a: Record<string, number>, b: Record<string, number>) {
  const out = { ...a };
  for (const [id, t] of Object.entries(b)) out[id] = Math.max(out[id] || 0, t);
  return out;
}

export function mergeTrip(a: TripDoc, b: TripDoc): TripDoc {
  const deleted = mergeDeleted(a.deleted, b.deleted);
  return {
    trip: b.trip.updatedAt > a.trip.updatedAt ? b.trip : a.trip,
    events: mergeMap(a.events, b.events, deleted),
    deleted,
  };
}

export function mergePersonal(a: PersonalDoc, b: PersonalDoc): PersonalDoc {
  const deleted = mergeDeleted(a.deleted, b.deleted);
  return { costs: mergeMap(a.costs, b.costs, deleted), extras: mergeMap(a.extras, b.extras, deleted), trips: mergeMap(a.trips, b.trips, deleted), deleted };
}

/* ---------- validação (servidor e importação de backup) ---------- */

const TYPES: EventType[] = ["transporte", "voo", "uber", "hospedagem", "comida", "passeio", "lembrete", "outro"];
const STAYS: StayType[] = ["airbnb", "hotel", "pousada", "outro"];
const PAYS: PayMethod[] = ["pix", "credito", "debito", "dinheiro", "outro"];
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const date = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
const time = (v: unknown) => (typeof v === "string" && /^\d{2}:\d{2}$/.test(v) ? v : "");
const month = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}$/.test(v) ? v : "");
const flag = (v: unknown) => (v === true || v === false ? v : null);
export const isId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

function cleanDeleted(v: unknown) {
  const out: Record<string, number> = {};
  for (const [k, t] of Object.entries(obj(v)).slice(0, 5000)) if (isId(k)) out[k] = num(t);
  return out;
}

export function sanitizeEvent(k: string, v: unknown): TripEvent | null {
  const e = obj(v);
  if (!isId(k) || !date(e.date)) return null;
  const links: Link[] = (Array.isArray(e.links) ? e.links : [])
    .slice(0, 10)
    .map((l) => ({ label: str(obj(l).label, 60), url: str(obj(l).url, 1000) }))
    .filter((l) => l.url);
  const type = TYPES.includes(e.type as EventType) ? (e.type as EventType) : "outro";
  return {
    id: k,
    type,
    title: str(e.title, 80),
    from: str(e.from, 60),
    to: str(e.to, 60),
    sub: type === "hospedagem" && STAYS.includes(e.sub as StayType) ? (e.sub as StayType) : "",
    subName: str(e.subName, 60),
    date: date(e.date),
    time: time(e.time),
    endDate: date(e.endDate),
    endTime: time(e.endTime),
    place: str(e.place, 200),
    notes: str(e.notes, 2000),
    links,
    done: flag(e.done),
    doneEnd: flag(e.doneEnd),
    createdAt: num(e.createdAt),
    updatedAt: num(e.updatedAt),
  };
}

export function sanitizeTrip(raw: unknown): TripDoc | null {
  const r = obj(raw);
  const t = obj(r.trip);
  if (!isId(t.id)) return null;
  const trip: TripInfo = {
    id: t.id,
    name: str(t.name, 80),
    start: date(t.start),
    end: date(t.end),
    createdAt: num(t.createdAt),
    updatedAt: num(t.updatedAt),
  };
  const events: Record<string, TripEvent> = {};
  for (const [k, v] of Object.entries(obj(r.events)).slice(0, 2000)) {
    const e = sanitizeEvent(k, v);
    if (e) events[k] = e;
  }
  return { trip, events, deleted: cleanDeleted(r.deleted) };
}

function sanitizeCost(v: unknown): Cost {
  const c = obj(v);
  const out: Cost = { amount: Math.max(0, num(c.amount)), est: c.est === true, updatedAt: num(c.updatedAt) };
  if (num(c.qty) > 1) {
    out.qty = Math.min(9999, Math.round(num(c.qty)));
    out.unit = Math.max(0, num(c.unit));
  }
  if (PAYS.includes(c.method as PayMethod)) {
    out.method = c.method as PayMethod;
    if (out.method === "credito" || out.method === "debito") out.card = str(c.card, 40);
    if (out.method === "credito") out.parc = Math.min(24, Math.max(1, Math.round(num(c.parc)) || 1));
    if (out.method === "outro") out.methodName = str(c.methodName, 40);
  }
  if (month(c.month)) out.month = month(c.month);
  return out;
}

export function sanitizePersonal(raw: unknown): PersonalDoc {
  const r = obj(raw);
  const costs: Record<string, Cost> = {};
  for (const [k, v] of Object.entries(obj(r.costs)).slice(0, 5000)) if (isId(k)) costs[k] = sanitizeCost(v);
  const extras: Record<string, Extra> = {};
  const cats: ExtraCat[] = [...TYPES, "casa"];
  for (const [k, v] of Object.entries(obj(r.extras)).slice(0, 2000)) {
    const x = obj(v);
    if (!isId(k) || !isId(x.tripId)) continue;
    extras[k] = {
      ...sanitizeCost(v),
      id: k,
      tripId: x.tripId,
      title: str(x.title, 80),
      cat: cats.includes(x.cat as ExtraCat) ? (x.cat as ExtraCat) : "outro",
      date: date(x.date),
    };
  }
  const trips: Record<string, MyTrip> = {};
  for (const [k, v] of Object.entries(obj(r.trips)).slice(0, 500)) {
    const x = obj(v);
    if (isId(k) && typeof x.code === "string" && CODE_RE.test(x.code)) trips[k] = { code: x.code, updatedAt: num(x.updatedAt) };
  }
  return { costs, extras, trips, deleted: cleanDeleted(r.deleted) };
}

/* ---------- códigos ---------- */

export const CODE_RE = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

export function newCode() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const rnd = new Uint32Array(8);
  crypto.getRandomValues(rnd);
  const s = Array.from(rnd, (n) => abc[n % abc.length]).join("");
  return s.slice(0, 4) + "-" + s.slice(4);
}

/** Formata enquanto a pessoa digita: maiúsculas e hífen depois do 4º caractere. */
export const formatCodeInput = (v: string) => {
  const s = v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  return s.length > 4 ? s.slice(0, 4) + "-" + s.slice(4) : s;
};

export const normalizeCode = (v: string) => {
  const s = v.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return s.length === 8 ? s.slice(0, 4) + "-" + s.slice(4) : s;
};
