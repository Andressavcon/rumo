import type { Cost, Entry, EventType, ExtraCat, PayMethod, StayType, TripDoc, TripEvent } from "./types";

export const TYPES: Record<EventType, { label: string; short: string; placeholder: string }> = {
  transporte: { label: "Ônibus/Trem", short: "Ônibus", placeholder: "Ônibus" },
  voo: { label: "Voo", short: "Voo", placeholder: "Voo" },
  uber: { label: "Uber/Táxi", short: "Uber", placeholder: "Uber" },
  hospedagem: { label: "Hospedagem", short: "Hospedagem", placeholder: "Airbnb" },
  comida: { label: "Comida", short: "Comida", placeholder: "Lanche" },
  passeio: { label: "Passeio", short: "Passeio", placeholder: "Pão de Açúcar" },
  lembrete: { label: "Lembrete", short: "Lembrete", placeholder: "Acordar" },
  outro: { label: "Outro", short: "Outro", placeholder: "O que vai acontecer?" },
};
export const TYPE_KEYS = Object.keys(TYPES) as EventType[];
export const CAT_LABEL: Record<ExtraCat, string> = { ...Object.fromEntries(TYPE_KEYS.map((k) => [k, TYPES[k].label])), casa: "Casa/Pet" } as Record<ExtraCat, string>;
export const CAT_KEYS = Object.keys(CAT_LABEL) as ExtraCat[];

/** Tipos com De/Para */
export const ROUTE = new Set<EventType>(["transporte", "voo", "uber"]);
export const STAY: Record<StayType, string> = { airbnb: "Airbnb", hotel: "Hotel", pousada: "Pousada", outro: "Outro" };

/** Evento sem hora de fim é concluído sozinho 15 min depois do início */
export const GRACE = 15 * 60_000;
const DAY = 864e5;

export const pad = (n: number) => String(n).padStart(2, "0");
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const mk = (date: string, time?: string) => new Date(`${date}T${time || "00:00"}:00`).getTime();

export const WD = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const MO = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const dayLabel = (date: string) => {
  const d = new Date(mk(date));
  return `${WD[d.getDay()]}, ${d.getDate()} ${MO[d.getMonth()]}`;
};

export const BRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function rel(ms: number) {
  const m = Math.round(Math.abs(ms) / 60000);
  if (m < 1) return "agora";
  let t: string;
  if (m < 60) t = `${m} min`;
  else if (m < 1440) {
    const h = Math.floor(m / 60);
    const r = m % 60;
    t = `${h}h${r ? ` ${r}min` : ""}`;
  } else {
    const d = Math.round(m / 1440);
    t = `${d} ${d > 1 ? "dias" : "dia"}`;
  }
  return ms > 0 ? `em ${t}` : `há ${t}`;
}

export function safeUrl(u: string) {
  let s = (u || "").trim();
  if (!s) return "";
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  try {
    const x = new URL(s);
    return /^https?:$/.test(x.protocol) ? x.href : "";
  } catch {
    return "";
  }
}
export const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};

/* ---------- títulos e tags ---------- */

export function baseTitle(ev: TripEvent) {
  if (ev.title) return ev.title;
  if (ev.type === "hospedagem") return ev.sub === "outro" ? ev.subName || "Hospedagem" : ev.sub ? STAY[ev.sub] : "Hospedagem";
  return ev.type === "outro" ? "Evento" : TYPES[ev.type].short;
}
export function tagOf(ev: TripEvent) {
  const f = ev.from.trim();
  const t = ev.to.trim();
  return f && t ? `${f} → ${t}` : f || t;
}
export function entryTitle(en: Entry) {
  const t = baseTitle(en.ev);
  if (en.ev.type === "hospedagem") return (en.kind === "end" ? "Check-out · " : "Check-in · ") + t;
  return en.kind === "end" ? "Fim · " + t : t;
}

/* ---------- linha do tempo ---------- */

/**
 * Transforma eventos em entradas da linha do tempo. Evento de vários dias vira início + fim.
 * Evento sem horário herda o horário do evento com hora anterior no mesmo dia
 * (na ordem em que foram criados), então segue a ordem em que o roteiro foi montado.
 */
export function entries(events: Record<string, TripEvent>): Entry[] {
  type Raw = { id: string; ev: TripEvent; kind: "start" | "end"; date: string; time: string; seq: number; endSame: string; eff?: string };
  const raw: Raw[] = [];
  for (const ev of Object.values(events)) {
    if (!ev.date) continue;
    const multi = !!ev.endDate && ev.endDate > ev.date;
    const endSame = !multi && ev.time && ev.endTime && ev.endTime > ev.time ? ev.endTime : "";
    raw.push({ id: ev.id, ev, kind: "start", date: ev.date, time: ev.time, seq: ev.createdAt, endSame });
    if (multi) raw.push({ id: ev.id, ev, kind: "end", date: ev.endDate, time: ev.endTime, seq: ev.endTime ? ev.createdAt : -1, endSame: "" });
  }
  const byDay: Record<string, Raw[]> = {};
  raw.forEach((e) => (byDay[e.date] ||= []).push(e));
  for (const list of Object.values(byDay)) {
    list.sort((a, b) => a.seq - b.seq);
    let last = "00:00";
    for (const e of list) {
      if (e.time) last = e.time;
      e.eff = e.time || last;
    }
  }
  const out = raw.map((e) => {
    const at = mk(e.date, e.eff);
    const until = !e.time ? mk(e.date) + DAY : e.endSame ? mk(e.date, e.endSame) : at + GRACE;
    return { id: e.id, ev: e.ev, kind: e.kind, date: e.date, time: e.time, at, until, seq: e.seq };
  });
  out.sort((a, b) => a.at - b.at || (a.time ? 0 : 1) - (b.time ? 0 : 1) || a.seq - b.seq);
  return out.map(({ seq: _, ...e }) => e);
}

export function isDone(en: Entry, now: number, auto: boolean) {
  const f = en.kind === "end" ? en.ev.doneEnd : en.ev.done;
  if (f === true || f === false) return f;
  return auto && now >= en.until;
}
/** Sem horário nunca fica "agora": você conclui na mão */
export const isNow = (en: Entry, now: number, auto: boolean) => !!en.time && !isDone(en, now, auto) && now >= en.at && now < en.until;

export function tripDays(doc: TripDoc, now: number) {
  const set = new Set<string>();
  for (const e of Object.values(doc.events)) {
    if (e.date) set.add(e.date);
    if (e.endDate) set.add(e.endDate);
  }
  const { start, end } = doc.trip;
  if (start && end && end >= start) {
    const d = new Date(mk(start));
    for (let g = 0; d.getTime() <= mk(end) && g < 120; g++) {
      set.add(ymd(d));
      d.setDate(d.getDate() + 1);
    }
  } else if (start) set.add(start);
  if (!set.size) set.add(ymd(new Date(now)));
  return [...set].sort();
}

/* ---------- viagens ---------- */

export function tripRange(doc: TripDoc) {
  const ds = Object.values(doc.events)
    .flatMap((e) => [e.date, e.endDate])
    .filter(Boolean)
    .sort();
  const start = doc.trip.start || ds[0] || "";
  return { start, end: doc.trip.end || ds[ds.length - 1] || start };
}
export type TripStatus = "now" | "prox" | "past" | "sem";
export function tripStatus(doc: TripDoc, now: number): TripStatus {
  const r = tripRange(doc);
  const today = ymd(new Date(now));
  if (!r.start) return "sem";
  if (today < r.start) return "prox";
  if (today > r.end) return "past";
  return "now";
}
export function rangeLabel(r: { start: string; end: string }) {
  if (!r.start) return "Sem datas";
  const a = new Date(mk(r.start));
  const b = new Date(mk(r.end || r.start));
  if (r.start === r.end) return `${a.getDate()} ${MO[a.getMonth()]} · ${a.getFullYear()}`;
  const mid = a.getMonth() === b.getMonth() ? `${a.getDate()} – ${b.getDate()} ${MO[b.getMonth()]}` : `${a.getDate()} ${MO[a.getMonth()]} – ${b.getDate()} ${MO[b.getMonth()]}`;
  return `${mid} · ${b.getFullYear()}`;
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- pagamento ---------- */

export const PAY: Record<PayMethod, string> = { pix: "Pix", credito: "Crédito", debito: "Débito", dinheiro: "Dinheiro", outro: "Outro" };
export const PAY_KEYS = Object.keys(PAY) as PayMethod[];
export const ymOf = (d?: string) => (d || ymd(new Date())).slice(0, 7);
export const ymLabel = (ym: string) => {
  const [y, m] = ym.split("-");
  return `${MO[+m - 1]}/${y.slice(2)}`;
};
export function addMonths(ym: string, n: number) {
  let [y, m] = ym.split("-").map(Number);
  m += n;
  y += Math.floor((m - 1) / 12);
  m = (((m - 1) % 12) + 12) % 12 + 1;
  return `${y}-${pad(m)}`;
}
export const nParc = (c?: Cost) => (c && c.method === "credito" ? Math.max(1, Math.min(24, c.parc || 1)) : 1);

/** Divide em parcelas (os centavos que sobram vão nas primeiras) */
export function parcels(c: Cost, date: string) {
  const n = nParc(c);
  const tot = Math.round(c.amount * 100);
  const base = Math.floor(tot / n);
  const rest = tot - base * n;
  const first = c.month || ymOf(date);
  return Array.from({ length: n }, (_, i) => ({ ym: addMonths(first, i), v: (base + (i < rest ? 1 : 0)) / 100, i: i + 1, n }));
}
export function payGroup(c?: Cost) {
  if (!c || !c.method) return "Sem forma de pagamento";
  if (c.method === "outro") return c.methodName || "Outro";
  if (c.method === "credito") return `${c.card || "Cartão"} · crédito`;
  if (c.method === "debito") return `${c.card || "Cartão"} · débito`;
  return PAY[c.method];
}
export function payLabel(c?: Cost) {
  if (!c || !c.method) return "";
  if (c.method === "outro") return c.methodName || "Outro";
  const g = c.method === "credito" || c.method === "debito" ? c.card || PAY[c.method] : PAY[c.method];
  return g + (nParc(c) > 1 ? ` · ${nParc(c)}x` : "");
}

export function parseMoney(v: string): number | null {
  const s = v.replace(/[R$\s]/g, "");
  if (!s) return null;
  const n = s.includes(",") ? parseFloat(s.replace(/\./g, "").replace(",", ".")) : parseFloat(s);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}
