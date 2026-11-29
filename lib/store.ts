import { emptyPersonal, sanitizePersonal, sanitizeTrip } from "./merge";
import type { PersonalDoc, TripDoc } from "./types";

/** Tudo fica salvo no aparelho primeiro; a sincronização só leva e traz. */

export type Codes = { trips: Record<string, string>; personal: string };
export type Prefs = { auto: boolean };

const K = { trips: "rumo-trips", personal: "rumo-personal", codes: "rumo-codes", prefs: "rumo-prefs" };

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* armazenamento cheio ou bloqueado */
  }
}

export function loadTrips(): Record<string, TripDoc> {
  const raw = read<Record<string, unknown>>(K.trips, {});
  const out: Record<string, TripDoc> = {};
  for (const v of Object.values(raw)) {
    const t = sanitizeTrip(v);
    if (t) out[t.trip.id] = t;
  }
  return out;
}
export const saveTrips = (d: Record<string, TripDoc>) => write(K.trips, d);
export const loadPersonal = (): PersonalDoc => sanitizePersonal(read(K.personal, emptyPersonal()));
export const savePersonal = (d: PersonalDoc) => write(K.personal, d);
export const loadCodes = (): Codes => {
  const c = read<Partial<Codes>>(K.codes, {});
  return { trips: c.trips || {}, personal: c.personal || "" };
};
export const saveCodes = (c: Codes) => write(K.codes, c);
export const loadPrefs = (): Prefs => ({ auto: true, ...read<Partial<Prefs>>(K.prefs, {}) });
export const savePrefs = (p: Prefs) => write(K.prefs, p);
