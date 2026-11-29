"use client";

import { useEffect, useRef, useState } from "react";
import {
  LuCalendar,
  LuCalendarRange,
  LuCar,
  LuCheck,
  LuLink,
  LuLock,
  LuLogIn,
  LuLuggage,
  LuMapPin,
  LuMessageSquare,
  LuPartyPopper,
  LuPlaneTakeoff,
  LuPlus,
  LuReceipt,
  LuSandwich,
} from "react-icons/lu";
import {
  BRL,
  CAT_LABEL,
  TYPES,
  TYPE_KEYS,
  WD,
  dayLabel,
  entries,
  entryTitle,
  host,
  isDone,
  isNow,
  mk,
  nParc,
  pad,
  parcels,
  payGroup,
  payLabel,
  rangeLabel,
  rel,
  safeUrl,
  tagOf,
  tripDays,
  tripRange,
  tripStatus,
  ymLabel,
  ymd,
} from "@/lib/logic";
import type { Cost, Entry, EventType, Extra, ExtraCat, PersonalDoc, TripDoc } from "@/lib/types";
import type { Actions } from "./Rumo";
import { Money, PayIcon, Tag, TypeIcon } from "./ui";

type TripProps = { doc: TripDoc; personal: PersonalDoc; now: number; auto: boolean; actions: Actions };

/* ---------- viagens ---------- */

function tripTotal(doc: TripDoc, personal: PersonalDoc) {
  let t = 0;
  for (const id of Object.keys(doc.events)) t += personal.costs[id]?.amount || 0;
  for (const x of Object.values(personal.extras)) if (x.tripId === doc.trip.id) t += x.amount;
  return t;
}

function TripCard({ doc, personal, now, big, onOpen }: { doc: TripDoc; personal: PersonalDoc; now: number; big?: boolean; onOpen: () => void }) {
  const r = tripRange(doc);
  const st = tripStatus(doc, now);
  const n = Object.keys(doc.events).length;
  const tot = tripTotal(doc, personal);
  return (
    <button className={`tcard glass ${big ? "big" : ""}`} onClick={onOpen}>
      <div className="flex justify-between gap-2.5 items-start">
        <div className="min-w-0">
          <div className="tn">{doc.trip.name || "Sem nome"}</div>
          <div className="muted text-[13px] mt-0.5 inline-flex items-center gap-1">
            <LuCalendarRange className="ico" /> {rangeLabel(r)}
          </div>
        </div>
        {st === "now" && <span className="tbadge now">acontecendo</span>}
        {st === "prox" && <span className="tbadge">{rel(mk(r.start) - mk(ymd(new Date(now))))}</span>}
        {st === "past" && <span className="tbadge dim">concluída</span>}
      </div>
      <div className="dim text-xs mt-2.5 inline-flex items-center gap-1">
        {n} {n === 1 ? "evento" : "eventos"}
        {tot > 0 && (
          <>
            {" · "}
            <LuLock className="ico" /> {BRL(tot)}
          </>
        )}
      </div>
    </button>
  );
}

export function TripsView({ trips, personal, now, actions }: { trips: Record<string, TripDoc>; personal: PersonalDoc; now: number; actions: Actions }) {
  const docs = Object.values(trips);
  const by = (st: string) => docs.filter((d) => tripStatus(d, now) === st).sort((a, b) => tripRange(a).start.localeCompare(tripRange(b).start));
  const live = by("now");
  const next = [...by("prox"), ...by("sem")];
  const past = by("past").reverse();
  const card = (d: TripDoc, big?: boolean) => <TripCard key={d.trip.id} doc={d} personal={personal} now={now} big={big} onOpen={() => actions.openTrip(d.trip.id)} />;

  return (
    <>
      {!docs.length && (
        <div className="empty glass" style={{ marginTop: 18 }}>
          <LuLuggage className="bigic" />
          <div className="font-semibold mt-1.5">Nenhuma viagem ainda</div>
          <div className="muted text-sm">Crie a primeira ou entre numa viagem com o convite de alguém.</div>
        </div>
      )}
      {live.length > 0 && (
        <>
          <div className="sec" style={{ marginTop: 18 }}>
            Acontecendo agora
          </div>
          {live.map((d) => card(d, true))}
        </>
      )}
      {next.length > 0 && (
        <>
          <div className="sec" style={{ marginTop: 18 }}>
            Próximas
          </div>
          {next.map((d, i) => card(d, !live.length && i === 0))}
        </>
      )}
      {past.length > 0 && (
        <>
          <div className="sec" style={{ marginTop: 18 }}>
            Passadas
          </div>
          {past.map((d) => card(d))}
        </>
      )}
      <button className="btn p w-full" style={{ marginTop: 18, padding: 15 }} onClick={() => actions.openSheet("newTrip")}>
        <LuPlus className="ico" /> Nova viagem
      </button>
      <button className="btn g w-full" style={{ marginTop: 8 }} onClick={() => actions.openSheet("join")}>
        <LuLogIn className="ico" /> Entrar com convite
      </button>
    </>
  );
}

/* ---------- item da linha do tempo ---------- */

function Item({ en, personal, now, auto, actions }: { en: Entry; personal: PersonalDoc; now: number; auto: boolean; actions: Actions }) {
  const ev = en.ev;
  const done = isDone(en, now, auto);
  const live = isNow(en, now, auto);
  return (
    <div className={`it ${done ? "done" : ""} ${live ? "now" : ""}`}>
      <div className="tm">{en.time || "—"}</div>
      <div className="ax">
        <div className="dot" />
      </div>
      <div className="cardx glass" role="button" tabIndex={0} onClick={() => actions.openDetail(en.id, en.kind)}>
        <div className="flex justify-between gap-2 items-start">
          <div className="min-w-0">
            <div className="t">
              <TypeIcon type={ev.type} /> <span className="min-w-0">{entryTitle(en)}</span>
            </div>
            <Tag ev={ev} />
            {live && (
              <div className="text-[13px] mt-0.5" style={{ color: "var(--acc2)" }}>
                Agora
              </div>
            )}
            {(ev.place || ev.links.length > 0 || ev.notes) && (
              <div className="ic dim">
                {ev.place && (
                  <span>
                    <LuMapPin className="ico" /> {ev.place}
                  </span>
                )}
                {ev.links.length > 0 && (
                  <span>
                    <LuLink className="ico" /> {ev.links.length}
                  </span>
                )}
                {ev.notes && (
                  <span>
                    <LuMessageSquare className="ico" />
                  </span>
                )}
              </div>
            )}
          </div>
          <div className="flex gap-2 items-center">
            {en.kind === "start" && <Money cost={personal.costs[en.id]} />}
            <button
              className={`chk ${done ? "on" : ""}`}
              aria-label={done ? "Reabrir" : "Concluir"}
              onClick={(e) => {
                e.stopPropagation();
                actions.setDone(en.id, en.kind, !done);
              }}
            >
              {done && <LuCheck className="ico" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- Agora ---------- */

export function AgoraView({ doc, personal, now, auto, actions, onQuick }: TripProps & { onQuick: (t: EventType, title: string) => void }) {
  const all = entries(doc.events);
  const nx = all.find((e) => !isDone(e, now, auto));
  const today = ymd(new Date(now));
  const r = tripRange(doc);
  const live = nx ? isNow(nx, now, auto) : false;

  let day = today;
  let lab = "Hoje";
  if (!all.some((e) => e.date === today) && nx) {
    day = nx.date;
    lab = nx.date === ymd(new Date(now + 864e5)) ? "Amanhã" : "Próximo dia";
  }
  const list = all.filter((e) => e.date === day);
  const daysLeft = r.start && today < r.start ? Math.ceil((mk(r.start) - mk(today)) / 864e5) : 0;

  return (
    <>
      {daysLeft > 0 && (
        <div className="pill glass">
          <LuPlaneTakeoff className="ico" /> {daysLeft === 1 ? "A viagem começa amanhã" : `Faltam ${daysLeft} dias pra viagem`}
        </div>
      )}

      {nx ? (
        <section className="hero glass">
          <div className="lbl">{live ? "Acontecendo agora" : "Próximo"}</div>
          <div className="ttl">
            <TypeIcon type={nx.ev.type} /> {entryTitle(nx)}
          </div>
          <Tag ev={nx.ev} />
          <div className="cd">{live ? "Agora" : nx.time ? rel(nx.at - now) : nx.date === today ? "A seguir" : rel(mk(nx.date) - mk(today))}</div>
          <div className="meta muted">
            {dayLabel(nx.date)}
            {nx.time ? ` · ${nx.time}` : " · sem horário"}
            {nx.kind === "start" && nx.ev.endTime && !nx.ev.endDate && ` – ${nx.ev.endTime}`}
            {nx.ev.place && ` · ${nx.ev.place}`}
          </div>
          {nx.ev.notes && <div className="notes">{nx.ev.notes}</div>}
          {nx.ev.links.length > 0 && (
            <div className="chips mt-3">
              {nx.ev.links.map((l, i) => {
                const u = safeUrl(l.url);
                return u ? (
                  <a key={i} className="chip" href={u} target="_blank" rel="noopener noreferrer">
                    <LuLink className="ico" /> {l.label || host(u)}
                  </a>
                ) : null;
              })}
            </div>
          )}
          <div className="btns">
            <button className="btn p" onClick={() => actions.setDone(nx.id, nx.kind, true)}>
              <LuCheck className="ico" /> Concluir
            </button>
            <button className="btn g" onClick={() => actions.openDetail(nx.id, nx.kind)}>
              Detalhes
            </button>
          </div>
        </section>
      ) : all.length ? (
        <div className="empty glass">
          <LuPartyPopper className="bigic" />
          <div className="font-semibold mt-1.5">Tudo concluído</div>
          <div className="muted text-sm">Nenhum evento pendente.</div>
        </div>
      ) : (
        <div className="empty glass">
          <LuLuggage className="bigic" />
          <div className="font-semibold mt-1.5">Roteiro vazio</div>
          <div className="muted text-sm">Toque em + pra adicionar o primeiro evento.</div>
        </div>
      )}

      <div className="quick">
        <button className="glass" onClick={() => onQuick("comida", "Lanche")}>
          <LuSandwich className="ico" />
          Lanche
        </button>
        <button className="glass" onClick={() => onQuick("uber", "")}>
          <LuCar className="ico" />
          Uber
        </button>
        <button className="glass" onClick={() => actions.openForm()}>
          <LuPlus className="ico" />
          Evento
        </button>
      </div>

      {list.length > 0 && (
        <>
          <div className="sec">
            {lab}
            <span>{dayLabel(day)}</span>
          </div>
          {list.map((en) => (
            <Item key={en.id + en.kind} en={en} personal={personal} now={now} auto={auto} actions={actions} />
          ))}
        </>
      )}
    </>
  );
}

/* ---------- Roteiro ---------- */

export function RoteiroView({ doc, personal, now, auto, actions, day, setDay }: TripProps & { day: string | null; setDay: (d: string) => void }) {
  const ds = tripDays(doc, now);
  const today = ymd(new Date(now));
  const sel = day && ds.includes(day) ? day : ds.includes(today) ? today : ds[0];
  const list = entries(doc.events).filter((e) => e.date === sel);
  const total = list.filter((e) => e.kind === "start").reduce((s, e) => s + (personal.costs[e.id]?.amount || 0), 0);
  const chips = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chips.current?.querySelector(".on")?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [sel]);

  return (
    <>
      <div className="sec" style={{ marginTop: 18 }}>
        Roteiro
        <span>
          {ds.length} {ds.length > 1 ? "dias" : "dia"}
        </span>
      </div>
      <div className="chips" ref={chips}>
        {ds.map((d, i) => {
          const dt = new Date(mk(d));
          return (
            <button key={d} className={`chip daychip ${d === sel ? "on" : ""}`} onClick={() => setDay(d)}>
              <small>{d === today ? "hoje" : `dia ${i + 1}`}</small>
              {WD[dt.getDay()]} {dt.getDate()}/{pad(dt.getMonth() + 1)}
            </button>
          );
        })}
      </div>
      <div className="sec">
        {dayLabel(sel)}
        <span>
          {list.length} {list.length === 1 ? "evento" : "eventos"}
          {total ? ` · ${BRL(total)}` : ""}
        </span>
      </div>
      {list.length ? (
        list.map((en) => <Item key={en.id + en.kind} en={en} personal={personal} now={now} auto={auto} actions={actions} />)
      ) : (
        <div className="empty glass muted text-sm">
          Nada neste dia.{" "}
          <button className="acc" onClick={() => actions.openForm({ date: sel })}>
            Adicionar evento
          </button>
        </div>
      )}
    </>
  );
}

/* ---------- Listas: gastos, pagamento, meses, extras ---------- */

type Spend = { c: Cost; cat: ExtraCat; date: string };

export function ListasView({ doc, personal, extras, now, auto, actions }: TripProps & { extras: Extra[] }) {
  const [filter, setFilter] = useState<EventType | "todos">("todos");
  const [onlyCost, setOnlyCost] = useState(false);
  const all = entries(doc.events).filter((e) => e.kind === "start");
  const c = (id: string) => personal.costs[id];

  const items: Spend[] = [
    ...all.filter((e) => c(e.id)).map((e) => ({ c: c(e.id), cat: e.ev.type as ExtraCat, date: e.date })),
    ...extras.map((x) => ({ c: x, cat: x.cat, date: x.date })),
  ];
  const real = items.filter((i) => !i.c.est).reduce((s, i) => s + i.c.amount, 0);
  const est = items.filter((i) => i.c.est).reduce((s, i) => s + i.c.amount, 0);
  const byCat: Partial<Record<ExtraCat, number>> = {};
  items.forEach((i) => (byCat[i.cat] = (byCat[i.cat] || 0) + i.c.amount));
  const max = Math.max(1, ...Object.values(byCat).map(Number));

  // forma de pagamento
  const groups: Record<string, { t: number; n: number; par: number; parcN: number; cost: Cost }> = {};
  items.forEach((i) => {
    const k = payGroup(i.c);
    const g = (groups[k] ||= { t: 0, n: 0, par: 0, parcN: 0, cost: i.c });
    g.t += i.c.amount;
    g.n++;
    if (nParc(i.c) > 1) {
      g.par++;
      g.parcN += nParc(i.c);
    }
  });

  // por mês, com as parcelas espalhadas nas faturas
  const months: Record<string, { t: number; g: Record<string, number> }> = {};
  let parcelados = 0;
  let lastYm = "";
  items.forEach((i) => {
    const ps = parcels(i.c, i.date);
    if (ps.length > 1) {
      parcelados++;
      if (ps[ps.length - 1].ym > lastYm) lastYm = ps[ps.length - 1].ym;
    }
    ps.forEach((p) => {
      const m = (months[p.ym] ||= { t: 0, g: {} });
      m.t += p.v;
      const k = payGroup(i.c);
      m.g[k] = (m.g[k] || 0) + p.v;
    });
  });

  const present = TYPE_KEYS.filter((k) => all.some((e) => e.ev.type === k));
  let list = all.filter((e) => filter === "todos" || e.ev.type === filter);
  if (onlyCost) list = list.filter((e) => c(e.id));
  const subtotal = list.reduce((s, e) => s + (c(e.id)?.amount || 0), 0);

  return (
    <>
      <div className="sec" style={{ marginTop: 18 }}>
        Gastos da viagem
        <span className="inline-flex items-center gap-1">
          <LuLock className="ico" /> só você vê
        </span>
      </div>
      <div className="sum glass">
        <div className="muted text-[13px]">Total gasto</div>
        <div className="big">{BRL(real)}</div>
        {est > 0 && (
          <div className="muted text-[13px]">
            + {BRL(est)} estimado · total previsto {BRL(real + est)}
          </div>
        )}
        {Object.keys(byCat).length ? (
          (Object.entries(byCat) as [ExtraCat, number][])
            .sort((a, b) => b[1] - a[1])
            .map(([k, v]) => (
              <div className="cat" key={k}>
                <div className="flex justify-between">
                  <span className="inline-flex gap-1.5 items-center">
                    <TypeIcon type={k} /> {CAT_LABEL[k]}
                  </span>
                  <b>{BRL(v)}</b>
                </div>
                <div className="bar">
                  <i style={{ width: `${(v / max) * 100}%` }} />
                </div>
              </div>
            ))
        ) : (
          <div className="dim text-[13px] mt-2">Nenhum valor lançado ainda.</div>
        )}
      </div>

      {items.length > 0 && (
        <>
          <div className="sec">Forma de pagamento</div>
          <div className="list glass">
            {Object.entries(groups)
              .sort((a, b) => b[1].t - a[1].t)
              .map(([k, g]) => (
                <div className="lrow" key={k}>
                  <div className="e">{g.cost.method ? <PayIcon cost={g.cost} /> : <LuReceipt className="ico" />}</div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium">{k}</div>
                    <div className="dim text-xs">
                      {g.n} {g.n > 1 ? "gastos" : "gasto"}
                      {g.par > 0 && ` · ${g.par} parcelado${g.par > 1 ? "s" : ""} (${g.parcN} parcelas)`}
                    </div>
                  </div>
                  <span className="money">{BRL(g.t)}</span>
                </div>
              ))}
          </div>

          <div className="sec">
            Por mês
            <span>{parcelados ? `${parcelados} parcelado${parcelados > 1 ? "s" : ""} · até ${ymLabel(lastYm)}` : "sem parcelamentos"}</span>
          </div>
          <div className="list glass">
            {Object.keys(months)
              .sort()
              .map((ym) => (
                <div className="lrow items-start" key={ym}>
                  <div className="e">
                    <LuCalendar className="ico" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium">{ymLabel(ym)}</div>
                    {Object.entries(months[ym].g)
                      .sort((a, b) => b[1] - a[1])
                      .map(([k, v]) => (
                        <div key={k} className="dim text-xs flex justify-between gap-2">
                          <span>{k}</span>
                          <span>{BRL(v)}</span>
                        </div>
                      ))}
                  </div>
                  <span className="money">{BRL(months[ym].t)}</span>
                </div>
              ))}
          </div>
          {est > 0 && <div className="priv">Os totais incluem os valores estimados.</div>}
        </>
      )}

      <div className="sec">
        Gastos extras<span>fora do roteiro</span>
      </div>
      {extras.length > 0 && (
        <div className="list glass">
          {[...extras]
            .sort((a, b) => a.date.localeCompare(b.date))
            .map((x) => (
              <button key={x.id} className="lrow" onClick={() => actions.openExtra(x.id)}>
                <div className="e">
                  <TypeIcon type={x.cat} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-medium">{x.title}</div>
                  <div className="dim text-xs">
                    {x.date && dayLabel(x.date)}
                    {x.qty && x.qty > 1 && x.unit != null ? ` · ${x.qty} × ${BRL(x.unit)}` : ""}
                    {x.method ? ` · ${payLabel(x)}` : ""}
                  </div>
                </div>
                <Money cost={x} />
              </button>
            ))}
        </div>
      )}
      <button className="btn g w-full" style={{ marginTop: 8 }} onClick={() => actions.openExtra()}>
        <LuPlus className="ico" /> Gasto extra (pet sitter, seguro...)
      </button>

      <div className="sec">Listas</div>
      <div className="chips">
        <button className={`chip ${filter === "todos" ? "on" : ""}`} onClick={() => setFilter("todos")}>
          Todos
        </button>
        {present.map((k) => (
          <button key={k} className={`chip ${filter === k ? "on" : ""}`} onClick={() => setFilter(k)}>
            <TypeIcon type={k} /> {TYPES[k].label}
          </button>
        ))}
      </div>
      <label className="tog">
        <input type="checkbox" checked={onlyCost} onChange={(e) => setOnlyCost(e.target.checked)} /> Só os que têm valor
      </label>
      <div className="sec" style={{ marginTop: 14 }}>
        {list.length} {list.length === 1 ? "item" : "itens"}
        <span>{subtotal ? BRL(subtotal) : ""}</span>
      </div>
      {list.length ? (
        <div className="list glass">
          {list.map((e) => (
            <button key={e.id} className="lrow" onClick={() => actions.openDetail(e.id, "start")}>
              <div className="e">
                <TypeIcon type={e.ev.type} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-medium">{entryTitle(e)}</div>
                <div className="dim text-xs">
                  {tagOf(e.ev) && `${tagOf(e.ev)} · `}
                  {dayLabel(e.date)}
                  {e.time && ` · ${e.time}`}
                  {isDone(e, now, auto) && " · concluído"}
                  {c(e.id)?.method && ` · ${payLabel(c(e.id))}`}
                </div>
              </div>
              {c(e.id) ? <Money cost={c(e.id)} /> : <span className="dim">—</span>}
            </button>
          ))}
        </div>
      ) : (
        <div className="empty glass muted text-sm">Nada por aqui.</div>
      )}
    </>
  );
}
