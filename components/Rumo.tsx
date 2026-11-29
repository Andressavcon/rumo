"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LuCalendarDays, LuChevronLeft, LuClock, LuListChecks, LuMenu, LuPlus, LuSettings, LuX } from "react-icons/lu";
import { MO, WD, hm, newId, tripStatus, ymd } from "@/lib/logic";
import { emptyPersonal, mergePersonal, mergeTrip, newCode, newTripDoc } from "@/lib/merge";
import * as store from "@/lib/store";
import { SyncError, fetchExisting, syncDoc } from "@/lib/sync";
import type { Cost, EventType, Extra, PersonalDoc, TripDoc, TripEvent } from "@/lib/types";
import { EventDetail, EventForm, ExtraForm, GlobalSettings, JoinTrip, NewTrip, TripSettings, type FormPre } from "./sheets";
import { Splash, StatusDot, Toast, type SyncState } from "./ui";
import { AgoraView, ListasView, RoteiroView, TripsView } from "./views";

type Tab = "agora" | "roteiro" | "listas";
type SheetState =
  | { kind: "form"; pre?: FormPre; editId?: string }
  | { kind: "detail"; id: string; entryKind: "start" | "end" }
  | { kind: "extra"; id?: string }
  | { kind: "tripSettings" }
  | { kind: "newTrip" }
  | { kind: "join" }
  | { kind: "settings" }
  | null;

export type CostInput = Omit<Cost, "updatedAt">;
export type TripInput = { name: string; start: string; end: string };

export type Actions = {
  saveEvent: (ev: TripEvent, cost: CostInput | null) => void;
  deleteEvent: (id: string) => void;
  setDone: (id: string, kind: "start" | "end", value: boolean) => void;
  saveTripInfo: (t: TripInput) => void;
  createTrip: (t: TripInput) => void;
  deleteTrip: (id: string) => void;
  saveExtra: (x: Omit<Extra, "updatedAt">) => void;
  deleteExtra: (id: string) => void;
  openForm: (pre?: FormPre, editId?: string) => void;
  openDetail: (id: string, kind: "start" | "end") => void;
  openExtra: (id?: string) => void;
  openTrip: (id: string) => void;
  openSheet: (kind: "newTrip" | "join" | "settings" | "tripSettings") => void;
  toast: (t: string) => void;
};

export default function Rumo() {
  const [ready, setReady] = useState(false);
  const [splash, setSplash] = useState<"on" | "leaving" | "off">("on");
  const [trips, setTrips] = useState<Record<string, TripDoc>>({});
  const [personal, setPersonal] = useState<PersonalDoc>(emptyPersonal);
  const [codes, setCodes] = useState<store.Codes>({ trips: {}, personal: "" });
  const [prefs, setPrefs] = useState<store.Prefs>({ auto: true });
  const [sync, setSync] = useState<{ state: SyncState; at?: number }>({ state: "local" });
  const [now, setNow] = useState(() => Date.now());
  const [view, setView] = useState<"trips" | "trip">("trips");
  const [tripId, setTripId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("agora");
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menu]);
  const [day, setDay] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [toastMsg, setToastMsg] = useState("");

  // refs: a sincronização sempre usa o estado mais recente
  const tripsRef = useRef(trips);
  const personalRef = useRef(personal);
  const codesRef = useRef(codes);
  const busy = useRef(false);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toast = useCallback((t: string) => {
    setToastMsg(t);
    setTimeout(() => setToastMsg((m) => (m === t ? "" : m)), 2600);
  }, []);

  const putTrips = useCallback((next: Record<string, TripDoc>) => {
    tripsRef.current = next;
    setTrips(next);
    store.saveTrips(next);
  }, []);
  const putPersonal = useCallback((next: PersonalDoc) => {
    personalRef.current = next;
    setPersonal(next);
    store.savePersonal(next);
  }, []);
  const putCodes = useCallback((next: store.Codes) => {
    codesRef.current = next;
    setCodes(next);
    store.saveCodes(next);
  }, []);

  /* ---------- carregar do aparelho + abertura ---------- */
  useEffect(() => {
    const started = Date.now();
    const t = store.loadTrips();
    tripsRef.current = t;
    personalRef.current = store.loadPersonal();
    codesRef.current = store.loadCodes();
    setTrips(t);
    setPersonal(personalRef.current);
    setCodes(codesRef.current);
    setPrefs(store.loadPrefs());
    // durante a viagem, abre direto nela
    const live = Object.values(t).find((d) => tripStatus(d, Date.now()) === "now");
    if (live) {
      setTripId(live.trip.id);
      setView("trip");
    }
    setReady(true);
    const wait = Math.max(0, 900 - (Date.now() - started));
    const a = setTimeout(() => setSplash("leaving"), wait);
    const b = setTimeout(() => setSplash("off"), wait + 450);
    if ("serviceWorker" in navigator && location.hostname !== "localhost") navigator.serviceWorker.register("/sw.js").catch(() => {});
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  /* ---------- sincronização ---------- */
  const runSync = useCallback(async () => {
    const k0 = codesRef.current;
    const hasTripCodes = Object.keys(k0.trips).some((id) => tripsRef.current[id]);
    if (!hasTripCodes && !k0.personal) {
      setSync({ state: "local" });
      return;
    }
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    setSync((s) => ({ ...s, state: "syncing" }));
    let failed: SyncState | null = null;
    const fail = (e: unknown) => {
      failed = e instanceof SyncError && e.reason === "offline" ? "offline" : e instanceof SyncError && e.reason === "no-db" ? "no-db" : "error";
    };

    // 1. código pessoal: traz o que os seus outros aparelhos mandaram
    let personalOk = false;
    let pushPersonal = false;
    if (k0.personal) {
      try {
        const r = await syncDoc("personal", k0.personal, personalRef.current);
        if (r.data) putPersonal(mergePersonal(r.data, personalRef.current));
        personalOk = true;
      } catch (e) {
        fail(e);
      }
    }

    // 2. suas viagens: cada uma ganha um código e fica listada no código pessoal
    if (personalOk) {
      const p = personalRef.current;
      const myTrips = { ...p.trips };
      const codes = { ...codesRef.current.trips };
      const trips = { ...tripsRef.current };
      let changedP = false;
      let changedT = false;
      for (const id of Object.keys(trips)) {
        if (p.deleted[id] && !myTrips[id]) {
          // excluída em outro aparelho seu
          delete trips[id];
          delete codes[id];
          changedT = true;
        } else if (!myTrips[id]) {
          myTrips[id] = { code: codes[id] || newCode(), updatedAt: Date.now() };
          changedP = true;
        }
        if (myTrips[id] && codes[id] !== myTrips[id].code) codes[id] = myTrips[id].code;
      }
      // viagens que estão em outro aparelho seu e ainda não neste
      for (const [id, t] of Object.entries(myTrips)) {
        if (trips[id]) continue;
        try {
          const d = await fetchExisting("trip", t.code);
          trips[id] = d;
          codes[id] = t.code;
          changedT = true;
        } catch (e) {
          if (!(e instanceof SyncError && e.reason === "not-found")) fail(e);
        }
      }
      if (changedT) putTrips(trips);
      putCodes({ ...codesRef.current, trips: codes });
      if (changedP) {
        putPersonal({ ...personalRef.current, trips: myTrips });
        pushPersonal = true;
      }
    }

    // 3. roteiros
    const tripCodes = Object.entries(codesRef.current.trips).filter(([id]) => tripsRef.current[id]);
    for (const [id, code] of tripCodes) {
      try {
        const r = await syncDoc("trip", code, tripsRef.current[id]);
        const cur = tripsRef.current[id];
        if (r.data && cur) putTrips({ ...tripsRef.current, [id]: mergeTrip(r.data, cur) });
      } catch (e) {
        if (e instanceof SyncError && e.reason === "code-taken") {
          const { [id]: _, ...rest } = codesRef.current.trips;
          putCodes({ ...codesRef.current, trips: rest });
          const { [id]: __, ...myRest } = personalRef.current.trips;
          putPersonal({ ...personalRef.current, trips: myRest });
          pushPersonal = true;
          again.current = true; // gera outro código na próxima rodada
        } else fail(e);
      }
    }

    // 4. manda a lista de viagens atualizada (depois dos roteiros, pra os outros aparelhos já acharem)
    if (pushPersonal && personalOk && codesRef.current.personal) {
      try {
        const r = await syncDoc("personal", codesRef.current.personal, personalRef.current);
        if (r.data) putPersonal(mergePersonal(r.data, personalRef.current));
      } catch (e) {
        fail(e);
      }
    }

    setSync(failed ? (s) => ({ ...s, state: failed! }) : { state: "ok", at: Date.now() });
    busy.current = false;
    if (again.current) {
      again.current = false;
      setTimeout(runSync, 300);
    }
  }, [putTrips, putPersonal, putCodes]);

  const scheduleSync = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(runSync, 1500);
  }, [runSync]);

  useEffect(() => {
    if (!ready) return;
    runSync();
    const onVis = () => {
      if (document.visibilityState === "visible") {
        setNow(Date.now());
        runSync();
      }
    };
    const onOnline = () => runSync();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("online", onOnline);
    // traz as mudanças de quem viaja junto enquanto o app está aberto
    const poll = setInterval(() => document.visibilityState === "visible" && runSync(), 30_000);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("online", onOnline);
      clearInterval(poll);
    };
  }, [ready, runSync]);

  /* ---------- mudanças locais ---------- */
  const commitTrip = (doc: TripDoc) => {
    putTrips({ ...tripsRef.current, [doc.trip.id]: doc });
    scheduleSync();
  };
  const commitPersonal = (doc: PersonalDoc) => {
    putPersonal(doc);
    scheduleSync();
  };
  const cur = () => (tripId ? tripsRef.current[tripId] : undefined);

  const actions: Actions = {
    saveEvent(ev, cost) {
      const doc = cur();
      if (!doc) return;
      commitTrip({ ...doc, events: { ...doc.events, [ev.id]: ev } });
      const p = personalRef.current;
      const prev = p.costs[ev.id];
      if (cost) {
        const { updatedAt: _, ...prevNoTs } = prev || ({} as Cost);
        if (!prev || JSON.stringify(prevNoTs) !== JSON.stringify(cost)) commitPersonal({ ...p, costs: { ...p.costs, [ev.id]: { ...cost, updatedAt: Date.now() } } });
      } else if (prev) {
        const { [ev.id]: __, ...rest } = p.costs;
        commitPersonal({ ...p, costs: rest, deleted: { ...p.deleted, [ev.id]: Date.now() } });
      }
      setDay(ev.date);
      setSheet(null);
      toast("Salvo no roteiro");
    },
    deleteEvent(id) {
      const doc = cur();
      if (!doc) return;
      const { [id]: _, ...rest } = doc.events;
      commitTrip({ ...doc, events: rest, deleted: { ...doc.deleted, [id]: Date.now() } });
      const p = personalRef.current;
      if (p.costs[id]) {
        const { [id]: __, ...cr } = p.costs;
        commitPersonal({ ...p, costs: cr, deleted: { ...p.deleted, [id]: Date.now() } });
      }
      setSheet(null);
      toast("Evento excluído");
    },
    setDone(id, kind, value) {
      const doc = cur();
      const ev = doc?.events[id];
      if (!doc || !ev) return;
      commitTrip({ ...doc, events: { ...doc.events, [id]: { ...ev, [kind === "end" ? "doneEnd" : "done"]: value, updatedAt: Date.now() } } });
      setSheet(null);
    },
    saveTripInfo(info) {
      const doc = cur();
      if (!doc) return;
      commitTrip({ ...doc, trip: { ...doc.trip, ...info, updatedAt: Date.now() } });
      setSheet(null);
      toast("Salvo");
    },
    createTrip(info) {
      const doc = newTripDoc({ id: newId(), ...info });
      commitTrip(doc);
      setSheet(null);
      actions.openTrip(doc.trip.id);
      toast("Viagem criada");
    },
    deleteTrip(id) {
      const doc = tripsRef.current[id];
      if (!doc) return;
      const { [id]: _, ...rest } = tripsRef.current;
      putTrips(rest);
      const { [id]: __, ...codeRest } = codesRef.current.trips;
      putCodes({ ...codesRef.current, trips: codeRest });
      // apaga também os seus valores e gastos extras dessa viagem
      const p = personalRef.current;
      const t = Date.now();
      const costs = { ...p.costs };
      const extras = { ...p.extras };
      const deleted = { ...p.deleted };
      for (const eid of Object.keys(doc.events)) if (costs[eid]) (delete costs[eid], (deleted[eid] = t));
      for (const [xid, x] of Object.entries(extras)) if (x.tripId === id) (delete extras[xid], (deleted[xid] = t));
      // com código pessoal, sai também dos seus outros aparelhos
      const trips = { ...p.trips };
      if (trips[id]) (delete trips[id], (deleted[id] = t));
      commitPersonal({ costs, extras, trips, deleted });
      setSheet(null);
      setView("trips");
      toast(codesRef.current.personal ? "Viagem excluída dos seus aparelhos" : "Viagem excluída deste aparelho");
    },
    saveExtra(x) {
      const p = personalRef.current;
      commitPersonal({ ...p, extras: { ...p.extras, [x.id]: { ...x, updatedAt: Date.now() } } });
      setSheet(null);
      toast("Gasto salvo");
    },
    deleteExtra(id) {
      const p = personalRef.current;
      const { [id]: _, ...rest } = p.extras;
      commitPersonal({ ...p, extras: rest, deleted: { ...p.deleted, [id]: Date.now() } });
      setSheet(null);
      toast("Gasto excluído");
    },
    openForm: (pre, editId) => setSheet({ kind: "form", pre, editId }),
    openDetail: (id, entryKind) => setSheet({ kind: "detail", id, entryKind }),
    openExtra: (id) => setSheet({ kind: "extra", id }),
    openTrip(id) {
      setTripId(id);
      setView("trip");
      setTab("agora");
      setDay(null);
      window.scrollTo(0, 0);
    },
    openSheet: (kind) => setSheet({ kind }),
    toast,
  };

  /* ---------- códigos ---------- */
  const setTripCode = (id: string, code: string) => {
    const trips = { ...codesRef.current.trips };
    if (code) trips[id] = code;
    else delete trips[id];
    putCodes({ ...codesRef.current, trips });
    runSync();
  };
  const joinTrip = (code: string, doc: TripDoc) => {
    const existing = tripsRef.current[doc.trip.id];
    putTrips({ ...tripsRef.current, [doc.trip.id]: existing ? mergeTrip(existing, doc) : doc });
    putCodes({ ...codesRef.current, trips: { ...codesRef.current.trips, [doc.trip.id]: code } });
    setSheet(null);
    actions.openTrip(doc.trip.id);
    toast("Você entrou na viagem");
    runSync();
  };
  const setPersonalCode = (code: string, data?: PersonalDoc) => {
    putCodes({ ...codesRef.current, personal: code });
    if (data) putPersonal(mergePersonal(data, personalRef.current));
    runSync();
  };
  const setAuto = (auto: boolean) => {
    const p = { ...prefs, auto };
    setPrefs(p);
    store.savePrefs(p);
  };
  const importBackup = (t: Record<string, TripDoc>, p: PersonalDoc) => {
    const next = { ...tripsRef.current };
    for (const [id, d] of Object.entries(t)) next[id] = next[id] ? mergeTrip(next[id], d) : d;
    putTrips(next);
    commitPersonal(mergePersonal(personalRef.current, p));
    scheduleSync();
    toast("Backup importado");
  };

  const doc = view === "trip" && tripId ? trips[tripId] : undefined;
  const inTrip = !!doc;
  const d = new Date(now);
  const quickPre = (type: EventType, title: string) => {
    const r = new Date(now);
    r.setMinutes(Math.round(r.getMinutes() / 5) * 5, 0, 0);
    actions.openForm({ type, title, date: ymd(r), time: hm(r) });
  };
  const tripExtras = doc ? Object.values(personal.extras).filter((x) => x.tripId === doc.trip.id) : [];
  const detailEv = sheet?.kind === "detail" && doc ? doc.events[sheet.id] : undefined;
  const editEv = sheet?.kind === "form" && sheet.editId && doc ? doc.events[sheet.editId] : undefined;
  const knownCards = [...new Set([...Object.values(personal.costs), ...Object.values(personal.extras)].map((c) => c.card).filter(Boolean) as string[])].sort();

  return (
    <>
      {splash !== "off" && <Splash leaving={splash === "leaving"} />}
      {ready && (
        <main className="wrap">
          <header className="flex items-start justify-between mt-2 gap-3">
            <div className="min-w-0">
              {inTrip ? (
                <button className="back" onClick={() => setView("trips")}>
                  <LuChevronLeft className="ico" /> Viagens
                </button>
              ) : (
                <div className="eyebrow logo">
                  Rumo<span>.</span>
                </div>
              )}
              <h1 className="brand">Qual é o Rumo?</h1>
              <div className="muted text-sm mt-0.5">
                {inTrip && `${doc.trip.name || "Minha viagem"} · `}
                {WD[d.getDay()]}, {d.getDate()} {MO[d.getMonth()]} · {hm(d)}
              </div>
              <div className="mt-1">
                <StatusDot state={sync.state} at={sync.at} />
              </div>
            </div>
            {inTrip ? (
              <div className="flex items-center gap-2 flex-none">
              <button className="round glass" onClick={() => actions.openForm(day && tab === "roteiro" ? { date: day } : undefined)} aria-label="Adicionar evento">
                <LuPlus className="ico acc" />
              </button>
              <div className="menu-wrap">
                <button className="round glass" onClick={() => setMenu((m) => !m)} aria-label={menu ? "Fechar menu" : "Abrir menu"} aria-expanded={menu}>
                  {menu ? <LuX className="ico" /> : <LuMenu className="ico" />}
                </button>
                {menu && (
                  <div className="menu glass" role="menu">
                    {(
                      [
                        ["agora", "Agora", LuClock],
                        ["roteiro", "Roteiro", LuCalendarDays],
                        ["listas", "Listas", LuListChecks],
                      ] as const
                    ).map(([k, l, Icon]) => (
                      <button
                        key={k}
                        role="menuitem"
                        className={tab === k ? "on" : ""}
                        onClick={() => {
                          setTab(k);
                          setMenu(false);
                          window.scrollTo(0, 0);
                        }}
                      >
                        <Icon className="ico" /> {l}
                      </button>
                    ))}
                    <button
                      role="menuitem"
                      className="menu-sep"
                      onClick={() => {
                        setMenu(false);
                        setSheet({ kind: "tripSettings" });
                      }}
                    >
                      <LuSettings className="ico" /> Configurações
                    </button>
                  </div>
                )}
              </div>
              </div>
            ) : (
              <button className="round glass" onClick={() => setSheet({ kind: "settings" })} aria-label="Configurações">
                <LuSettings className="ico" />
              </button>
            )}
          </header>

          {!inTrip && <TripsView trips={trips} personal={personal} now={now} actions={actions} />}
          {inTrip && tab === "agora" && <AgoraView doc={doc} personal={personal} now={now} auto={prefs.auto} actions={actions} onQuick={quickPre} />}
          {inTrip && tab === "roteiro" && <RoteiroView doc={doc} personal={personal} now={now} auto={prefs.auto} actions={actions} day={day} setDay={setDay} />}
          {inTrip && tab === "listas" && <ListasView doc={doc} personal={personal} extras={tripExtras} now={now} auto={prefs.auto} actions={actions} />}
        </main>
      )}

      {inTrip && menu && <div className="menu-bg" onClick={() => setMenu(false)} />}

      {sheet?.kind === "detail" && detailEv && (
        <EventDetail ev={detailEv} entryKind={sheet.entryKind} cost={personal.costs[detailEv.id]} now={now} auto={prefs.auto} actions={actions} onClose={() => setSheet(null)} />
      )}
      {sheet?.kind === "form" && doc && (
        <EventForm
          key={sheet.editId || "new"}
          ev={editEv}
          pre={sheet.pre}
          defaultDate={tab === "roteiro" && day ? day : doc.trip.start && ymd(new Date(now)) < doc.trip.start ? doc.trip.start : undefined}
          cost={editEv ? personal.costs[editEv.id] : undefined}
          knownCards={knownCards}
          actions={actions}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === "extra" && doc && (
        <ExtraForm
          key={sheet.id || "new"}
          extra={sheet.id ? personal.extras[sheet.id] : undefined}
          tripId={doc.trip.id}
          defaultDate={doc.trip.start || ymd(new Date(now))}
          knownCards={knownCards}
          actions={actions}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === "tripSettings" && doc && (
        <TripSettings
          doc={doc}
          code={codes.trips[doc.trip.id] || ""}
          setCode={(c) => setTripCode(doc.trip.id, c)}
          linked={!!codes.personal}
          syncNow={runSync}
          syncing={sync.state === "syncing"}
          actions={actions}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === "settings" && (
        <GlobalSettings
          trips={trips}
          personal={personal}
          code={codes.personal}
          auto={prefs.auto}
          setAuto={setAuto}
          setCode={setPersonalCode}
          importBackup={importBackup}
          actions={actions}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === "newTrip" && <NewTrip actions={actions} onClose={() => setSheet(null)} />}
      {sheet?.kind === "join" && <JoinTrip onJoin={joinTrip} actions={actions} onClose={() => setSheet(null)} />}
      {toastMsg && <Toast text={toastMsg} />}
    </>
  );
}
