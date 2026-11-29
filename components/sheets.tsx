"use client";

import { useState } from "react";
import { LuCheck, LuCopy, LuLink, LuLock, LuMapPin, LuPencil, LuRefreshCw, LuRotateCcw, LuTrash2, LuX } from "react-icons/lu";
import {
  BRL,
  CAT_KEYS,
  CAT_LABEL,
  PAY,
  PAY_KEYS,
  ROUTE,
  STAY,
  TYPES,
  TYPE_KEYS,
  dayLabel,
  entries,
  entryTitle,
  host,
  isDone,
  newId,
  parcels,
  parseMoney,
  payGroup,
  safeUrl,
  ymLabel,
  ymOf,
} from "@/lib/logic";
import { CODE_RE, formatCodeInput, newCode, normalizeCode, sanitizePersonal, sanitizeTrip } from "@/lib/merge";
import { SyncError, fetchExisting, syncErrorText } from "@/lib/sync";
import type { Cost, EventType, Extra, ExtraCat, Link, PayMethod, PersonalDoc, StayType, TripDoc, TripEvent } from "@/lib/types";
import type { Actions, CostInput } from "./Rumo";
import { PayIcon, Sheet, Tag, TypeIcon } from "./ui";

export type FormPre = Partial<Pick<TripEvent, "type" | "title" | "date" | "time">>;

/* ---------- detalhe ---------- */

function PayDetail({ cost, date }: { cost: Cost; date: string }) {
  const ps = parcels(cost, date);
  return (
    <div className="dl">
      <div className="k">
        Valor <LuLock className="ico" />
      </div>
      <div className="v">
        <b>{BRL(cost.amount)}</b>
        {cost.qty && cost.qty > 1 && cost.unit != null && (
          <span className="dim">
            {" "}
            ({cost.qty} × {BRL(cost.unit)})
          </span>
        )}
        {cost.est && <span className="dim"> (estimado)</span>}
      </div>
      {cost.method && (
        <div className="v muted text-sm mt-1 inline-flex items-center gap-1.5">
          <PayIcon cost={cost} /> {payGroup(cost)}
          {ps.length > 1 ? ` · ${ps.length}x de ${BRL(ps[ps.length - 1].v)} · ${ymLabel(ps[0].ym)} a ${ymLabel(ps[ps.length - 1].ym)}` : ` · ${ymLabel(ps[0].ym)}`}
        </div>
      )}
    </div>
  );
}

export function EventDetail({
  ev,
  entryKind,
  cost,
  now,
  auto,
  actions,
  onClose,
}: {
  ev: TripEvent;
  entryKind: "start" | "end";
  cost?: Cost;
  now: number;
  auto: boolean;
  actions: Actions;
  onClose: () => void;
}) {
  const [arm, setArm] = useState(false);
  const list = entries({ [ev.id]: ev });
  const en = list.find((e) => e.kind === entryKind) || list[0];
  const done = isDone(en, now, auto);
  const multi = !!ev.endDate && ev.endDate > ev.date;

  return (
    <Sheet
      onClose={onClose}
      title={
        <div className="dim text-[13px] inline-flex gap-1.5 items-center">
          <TypeIcon type={ev.type} /> {TYPES[ev.type].label}
        </div>
      }
    >
      <h3 className="text-2xl font-semibold">{entryTitle(en)}</h3>
      <Tag ev={ev} />

      <div className="dl">
        <div className="k">Quando</div>
        <div className="v">
          {dayLabel(ev.date)}
          {ev.time ? ` · ${ev.time}` : " · sem horário"}
          {multi ? (
            <>
              <br />
              até {dayLabel(ev.endDate)}
              {ev.endTime && ` · ${ev.endTime}`}
            </>
          ) : (
            ev.endTime && ` – ${ev.endTime}`
          )}
        </div>
      </div>

      {ev.place && (
        <div className="dl">
          <div className="k">Local</div>
          <a className="lnk glass" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ev.place)}`} target="_blank" rel="noopener noreferrer">
            <LuMapPin className="ico" />
            <span>{ev.place}</span>
            <small className="dim">mapa</small>
          </a>
        </div>
      )}

      {ev.notes && (
        <div className="dl">
          <div className="k">Anotações</div>
          <div className="v">{ev.notes}</div>
        </div>
      )}

      {ev.links.length > 0 && (
        <div className="dl">
          <div className="k">Passagens, reservas e links</div>
          {ev.links.map((l, i) => {
            const u = safeUrl(l.url);
            return u ? (
              <a key={i} className="lnk glass" href={u} target="_blank" rel="noopener noreferrer">
                <LuLink className="ico" />
                <span>{l.label || host(u)}</span>
                <small className="dim">{host(u)}</small>
              </a>
            ) : null;
          })}
        </div>
      )}

      {cost && <PayDetail cost={cost} date={ev.date} />}

      <div className="btns" style={{ marginTop: 18 }}>
        <button className="btn p" onClick={() => actions.setDone(ev.id, en.kind, !done)}>
          {done ? <LuRotateCcw className="ico" /> : <LuCheck className="ico" />} {done ? "Reabrir" : "Concluir"}
        </button>
        <button className="btn g" onClick={() => actions.openForm(undefined, ev.id)}>
          <LuPencil className="ico" /> Editar
        </button>
        <button className="btn d" onClick={() => (arm ? actions.deleteEvent(ev.id) : setArm(true))}>
          <LuTrash2 className="ico" /> {arm ? "Toque de novo pra excluir" : "Excluir"}
        </button>
      </div>
    </Sheet>
  );
}

/* ---------- valor + forma de pagamento (evento e gasto extra) ---------- */

type CostDraft = { amount: string; qty: string; est: boolean; method: PayMethod | ""; methodName: string; card: string; parc: number; month: string };

const money2 = (n: number) => String(n).replace(".", ",");
function draftFrom(c?: Cost): CostDraft {
  return {
    amount: c ? money2(c.qty && c.qty > 1 && c.unit != null ? c.unit : c.amount) : "",
    qty: c?.qty && c.qty > 1 ? String(c.qty) : "",
    est: !!c?.est,
    method: c?.method || "",
    methodName: c?.methodName || "",
    card: c?.card || "",
    parc: c?.parc || 1,
    month: c?.month || "",
  };
}
/** null = sem valor; NaN no amount = valor inválido */
function draftToCost(d: CostDraft): CostInput | null | "invalid" {
  const u = parseMoney(d.amount);
  if (u === null) return null;
  if (Number.isNaN(u)) return "invalid";
  const n = parseInt(d.qty, 10);
  const out: CostInput = { amount: Math.round(u * (n > 1 ? n : 1) * 100) / 100, est: d.est };
  if (n > 1) {
    out.qty = n;
    out.unit = u;
  }
  if (d.method) {
    out.method = d.method;
    if (d.method === "credito" || d.method === "debito") out.card = d.card.trim();
    if (d.method === "credito") out.parc = d.parc || 1;
    if (d.method === "outro" && d.methodName.trim()) out.methodName = d.methodName.trim();
    if (d.month) out.month = d.month;
  }
  return out;
}

function CostFields({ draft, setDraft, date, knownCards }: { draft: CostDraft; setDraft: (d: CostDraft) => void; date: string; knownCards: string[] }) {
  const set = (p: Partial<CostDraft>) => setDraft({ ...draft, ...p });
  const unit = parseMoney(draft.amount);
  const qty = parseInt(draft.qty, 10);
  const total = unit && !Number.isNaN(unit) ? unit * (qty > 1 ? qty : 1) : 0;
  const card = draft.method === "credito" || draft.method === "debito";
  const cred = draft.method === "credito";

  return (
    <div className="f">
      <label className="lab">Valor</label>
      <div className="g2">
        <input inputMode="decimal" placeholder="R$ 0,00" value={draft.amount} onChange={(e) => set({ amount: e.target.value })} />
        <input inputMode="numeric" placeholder="× dias/qtd (opcional)" maxLength={4} value={draft.qty} onChange={(e) => set({ qty: e.target.value.replace(/\D/g, "") })} />
      </div>
      {qty > 1 && unit ? (
        <div className="priv">
          {qty} × {BRL(unit)} = {BRL(unit * qty)}
        </div>
      ) : null}
      <label className="tog">
        <input type="checkbox" checked={draft.est} onChange={(e) => set({ est: e.target.checked })} /> Ainda é estimado
      </label>

      <div className="sublab" style={{ marginTop: 12 }}>
        Forma de pagamento
      </div>
      <div className="chips">
        {PAY_KEYS.map((k) => (
          <button key={k} type="button" className={`chip ${draft.method === k ? "on" : ""}`} onClick={() => set({ method: draft.method === k ? "" : k })}>
            <PayIcon cost={{ amount: 0, est: false, updatedAt: 0, method: k }} /> {PAY[k]}
          </button>
        ))}
      </div>

      {draft.method === "outro" && (
        <input style={{ marginTop: 8 }} placeholder="Qual? (ex.: vale-refeição, PayPal)" maxLength={40} value={draft.methodName} onChange={(e) => set({ methodName: e.target.value })} />
      )}
      {card && (
        <div className={cred ? "g2" : ""} style={{ marginTop: 8 }}>
          <input list="cards" placeholder="Cartão (ex.: Nubank)" maxLength={40} value={draft.card} onChange={(e) => set({ card: e.target.value })} />
          {cred && (
            <select value={draft.parc} onChange={(e) => set({ parc: +e.target.value })}>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}x{i && total ? ` de ${BRL(total / (i + 1))}` : ""}
                </option>
              ))}
            </select>
          )}
          <datalist id="cards">
            {knownCards.map((k) => (
              <option key={k} value={k} />
            ))}
          </datalist>
        </div>
      )}
      {draft.method && (
        <>
          <div className="sublab" style={{ marginTop: 8 }}>
            {cred && draft.parc > 1 ? "1ª parcela na fatura de" : cred ? "Fatura de" : "Mês do pagamento"}
          </div>
          <input type="month" value={draft.month || ymOf(date)} onChange={(e) => set({ month: e.target.value })} />
        </>
      )}
      <div className="priv">
        <LuLock className="ico" /> Só você vê o valor e a forma de pagamento.
      </div>
    </div>
  );
}

/* ---------- formulário do evento ---------- */

export function EventForm({
  ev,
  pre,
  defaultDate,
  cost,
  knownCards,
  actions,
  onClose,
}: {
  ev?: TripEvent;
  pre?: FormPre;
  defaultDate?: string;
  cost?: Cost;
  knownCards: string[];
  actions: Actions;
  onClose: () => void;
}) {
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const [type, setType] = useState<EventType>(ev?.type || pre?.type || "transporte");
  const [title, setTitle] = useState(ev?.title ?? pre?.title ?? "");
  const [from, setFrom] = useState(ev?.from || "");
  const [to, setTo] = useState(ev?.to || "");
  const [sub, setSub] = useState<StayType>(ev?.sub || "airbnb");
  const [subName, setSubName] = useState(ev?.subName || "");
  const [date, setDate] = useState(ev?.date || pre?.date || defaultDate || todayStr);
  const [time, setTime] = useState(ev?.time ?? pre?.time ?? "");
  const [multi, setMulti] = useState(!!ev?.endDate && ev.endDate > ev.date);
  const [endDate, setEndDate] = useState(ev?.endDate || "");
  const [endTime, setEndTime] = useState(ev?.endTime || "");
  const [place, setPlace] = useState(ev?.place || "");
  const [notes, setNotes] = useState(ev?.notes || "");
  const [links, setLinks] = useState<Link[]>(ev?.links.map((l) => ({ ...l })) || []);
  const [draft, setDraft] = useState<CostDraft>(() => draftFrom(cost));
  const route = ROUTE.has(type);
  const hosp = type === "hospedagem";

  const pickType = (k: EventType) => {
    setType(k);
    if (k === "hospedagem") setMulti(true);
  };

  const save = () => {
    if (!date) return actions.toast("Escolha a data");
    if (type === "outro" && !title.trim()) return actions.toast("Dê um nome ao evento");
    if (hosp && sub === "outro" && !subName.trim()) return actions.toast("Diga onde vai ficar");
    const c = draftToCost(draft);
    if (c === "invalid") return actions.toast("Valor inválido");
    const t = Date.now();
    actions.saveEvent(
      {
        id: ev?.id || newId(),
        type,
        title: title.trim(),
        from: from.trim(),
        to: route ? to.trim() : "",
        sub: hosp ? sub : "",
        subName: hosp && sub === "outro" ? subName.trim() : "",
        date,
        time,
        endDate: multi && endDate > date ? endDate : "",
        endTime,
        place: place.trim(),
        notes: notes.trim(),
        links: links.filter((l) => l.url.trim()).map((l) => ({ label: l.label.trim(), url: l.url.trim() })),
        done: ev?.done ?? null,
        doneEnd: ev?.doneEnd ?? null,
        createdAt: ev?.createdAt || t,
        updatedAt: t,
      },
      c,
    );
  };

  return (
    <Sheet title={ev ? "Editar evento" : "Novo evento"} onClose={onClose}>
      <div className="types">
        {TYPE_KEYS.map((k) => (
          <button key={k} className={type === k ? "on" : ""} onClick={() => pickType(k)}>
            <TypeIcon type={k} />
            {TYPES[k].short}
          </button>
        ))}
      </div>

      {route && (
        <>
          <div className="f g2">
            <div>
              <label className="sublab">De</label>
              <input value={from} onChange={(e) => setFrom(e.target.value)} placeholder={type === "uber" ? "Airbnb" : "Jaraguá"} maxLength={60} />
            </div>
            <div>
              <label className="sublab">Para (opcional)</label>
              <input value={to} onChange={(e) => setTo(e.target.value)} placeholder={type === "uber" ? "Festa" : "Curitiba"} maxLength={60} />
            </div>
          </div>
          <div className="f">
            <label className="sublab">Nome (opcional)</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={TYPES[type].short} maxLength={80} />
          </div>
        </>
      )}

      {hosp && (
        <>
          <div className="f">
            <label className="lab">Onde vai ficar</label>
            <div className="chips">
              {(Object.keys(STAY) as StayType[]).map((k) => (
                <button key={k} type="button" className={`chip ${sub === k ? "on" : ""}`} onClick={() => setSub(k)}>
                  {STAY[k]}
                </button>
              ))}
            </div>
            {sub === "outro" && <input style={{ marginTop: 8 }} value={subName} onChange={(e) => setSubName(e.target.value)} placeholder="Qual? (ex.: Casa da mãe)" maxLength={60} />}
          </div>
          <div className="f">
            <label className="sublab">Cidade ou lugar</label>
            <input value={from} onChange={(e) => setFrom(e.target.value)} placeholder="Curitiba" maxLength={60} />
          </div>
          <div className="f">
            <label className="sublab">Nome (opcional)</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={sub === "outro" ? subName || "Casa da mãe" : STAY[sub]} maxLength={80} />
          </div>
        </>
      )}

      {!route && !hosp && (
        <>
          <div className="f">
            <label className="lab">{type === "outro" ? "Nome do evento" : "Título"}</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`Ex.: ${TYPES[type].placeholder}`} maxLength={80} />
          </div>
          <div className="f">
            <label className="sublab">Tag (opcional)</label>
            <input value={from} onChange={(e) => setFrom(e.target.value)} placeholder={type === "comida" ? "Rodoviária" : "Copacabana"} maxLength={60} />
          </div>
        </>
      )}

      <div className="f g2">
        <div>
          <label className="sublab">Data</label>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div>
          <label className="sublab">Hora</label>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
      </div>
      <label className="tog">
        <input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} />
        {hosp ? "Check-out em outro dia" : "Termina em outro dia"}
      </label>
      <div className="f">
        {multi ? (
          <div className="g2">
            <div>
              <label className="sublab">{hosp ? "Check-out" : "Data final"}</label>
              <input type="date" value={endDate} min={date} onChange={(e) => setEndDate(e.target.value)} />
            </div>
            <div>
              <label className="sublab">Hora</label>
              <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
            </div>
          </div>
        ) : (
          <>
            <label className="sublab">Até que horas? (opcional)</label>
            <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
          </>
        )}
      </div>

      <div className="f">
        <label className="lab">Local</label>
        <input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Endereço pro mapa (opcional)" maxLength={200} />
      </div>
      <div className="f">
        <label className="lab">Anotações</label>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Localizador, poltrona, código da porta, quem buscar..." maxLength={2000} />
      </div>
      <div className="f">
        <label className="lab">Passagens, reservas e links</label>
        {links.map((l, i) => (
          <div className="lk" key={i}>
            <input placeholder="Nome (ClickBus)" value={l.label} maxLength={60} onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            <input placeholder="https://..." inputMode="url" value={l.url} maxLength={1000} onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
            <button className="x" aria-label="Remover link" onClick={() => setLinks(links.filter((_, j) => j !== i))}>
              <LuX className="ico" />
            </button>
          </div>
        ))}
        <button className="add" onClick={() => setLinks([...links, { label: "", url: "" }])}>
          + Adicionar link
        </button>
      </div>

      <CostFields draft={draft} setDraft={setDraft} date={date} knownCards={knownCards} />

      <button className="btn p w-full" style={{ marginTop: 20, padding: 15 }} onClick={save}>
        {ev ? "Salvar alterações" : "Adicionar ao roteiro"}
      </button>
    </Sheet>
  );
}

/* ---------- gasto extra ---------- */

export function ExtraForm({
  extra,
  tripId,
  defaultDate,
  knownCards,
  actions,
  onClose,
}: {
  extra?: Extra;
  tripId: string;
  defaultDate: string;
  knownCards: string[];
  actions: Actions;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(extra?.title || "");
  const [cat, setCat] = useState<ExtraCat>(extra?.cat || "casa");
  const [date, setDate] = useState(extra?.date || defaultDate);
  const [draft, setDraft] = useState<CostDraft>(() => draftFrom(extra));
  const [arm, setArm] = useState(false);

  const save = () => {
    if (!title.trim()) return actions.toast("Diga o que foi");
    const c = draftToCost(draft);
    if (c === "invalid") return actions.toast("Valor inválido");
    if (!c) return actions.toast("Informe o valor");
    actions.saveExtra({ ...c, id: extra?.id || newId(), tripId: extra?.tripId || tripId, title: title.trim(), cat, date });
  };

  return (
    <Sheet title={extra ? "Editar gasto" : "Gasto extra"} onClose={onClose}>
      <div className="muted text-[13px]" style={{ marginTop: -6 }}>
        Gastos da viagem que não entram na linha do tempo, como pet sitter, seguro ou mala nova.
      </div>
      <div className="f">
        <label className="lab">O que foi</label>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Pet sitter" maxLength={80} />
      </div>
      <div className="f">
        <label className="lab">Categoria</label>
        <div className="types">
          {CAT_KEYS.map((k) => (
            <button key={k} type="button" className={cat === k ? "on" : ""} onClick={() => setCat(k)}>
              <TypeIcon type={k} />
              {CAT_LABEL[k].split("/")[0]}
            </button>
          ))}
        </div>
      </div>
      <div className="f">
        <label className="lab">Data</label>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <CostFields draft={draft} setDraft={setDraft} date={date} knownCards={knownCards} />
      <button className="btn p w-full" style={{ marginTop: 20, padding: 15 }} onClick={save}>
        {extra ? "Salvar" : "Adicionar gasto"}
      </button>
      {extra && (
        <button className="btn d w-full" style={{ marginTop: 8 }} onClick={() => (arm ? actions.deleteExtra(extra.id) : setArm(true))}>
          <LuTrash2 className="ico" /> {arm ? "Toque de novo pra excluir" : "Excluir gasto"}
        </button>
      )}
    </Sheet>
  );
}

/* ---------- viagens: nova, entrar com código, configurações ---------- */

function TripFields({ name, setName, start, setStart, end, setEnd }: { name: string; setName: (v: string) => void; start: string; setStart: (v: string) => void; end: string; setEnd: (v: string) => void }) {
  return (
    <>
      <div className="f">
        <label className="lab">Nome</label>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Rio de Janeiro" maxLength={80} />
      </div>
      <div className="f g2">
        <div>
          <label className="sublab">Ida</label>
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </div>
        <div>
          <label className="sublab">Volta</label>
          <input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
        </div>
      </div>
    </>
  );
}

export function NewTrip({ actions, onClose }: { actions: Actions; onClose: () => void }) {
  const [name, setName] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const create = () => {
    if (!name.trim()) return actions.toast("Dê um nome à viagem");
    if (start && end && end < start) return actions.toast("A volta é antes da ida");
    actions.createTrip({ name: name.trim(), start, end });
  };
  return (
    <Sheet title="Nova viagem" onClose={onClose}>
      <TripFields name={name} setName={setName} start={start} setStart={setStart} end={end} setEnd={setEnd} />
      <button className="btn p w-full" style={{ marginTop: 20, padding: 15 }} onClick={create}>
        Criar viagem
      </button>
    </Sheet>
  );
}

export function JoinTrip({ onJoin, actions, onClose }: { onJoin: (code: string, doc: TripDoc) => void; actions: Actions; onClose: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const join = async () => {
    const c = normalizeCode(code);
    if (!CODE_RE.test(c)) return actions.toast("O convite tem 8 letras e números");
    setBusy(true);
    try {
      onJoin(c, await fetchExisting("trip", c));
    } catch (e) {
      // digitou a chave pessoal no lugar do convite?
      const isKey = e instanceof SyncError && e.reason === "not-found" && (await fetchExisting("personal", c).then(() => true, () => false));
      actions.toast(isKey ? "Essa é uma chave pessoal: use em Configurações → Seus aparelhos" : syncErrorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet title="Entrar com convite" onClose={onClose}>
      <div className="muted text-sm">Digite o convite que a pessoa te mandou. Você vai ver e poder editar o roteiro da viagem. Os valores de cada um continuam privados.</div>
      <input className="mt-3 code-in" placeholder="ABCD-EF23" value={code} onChange={(e) => setCode(formatCodeInput(e.target.value))} autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={9} />
      <button className="btn p w-full" style={{ marginTop: 14, padding: 15 }} disabled={busy} onClick={join}>
        Entrar
      </button>
    </Sheet>
  );
}

function CodeShow({ code, toast }: { code: string; toast: (t: string) => void }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      toast("Copiado");
    } catch {
      toast("Não consegui copiar");
    }
  };
  return (
    <div className="flex items-center justify-between mt-3">
      <span className="code">{code}</span>
      <button className="round glass" onClick={copy} aria-label="Copiar">
        <LuCopy className="ico" />
      </button>
    </div>
  );
}

export function TripSettings({
  doc,
  code,
  setCode,
  syncNow,
  syncing,
  linked,
  actions,
  onClose,
}: {
  doc: TripDoc;
  /** aparelho com código pessoal: a viagem já vai pros seus aparelhos */
  linked: boolean;
  code: string;
  setCode: (c: string) => void;
  syncNow: () => void;
  syncing: boolean;
  actions: Actions;
  onClose: () => void;
}) {
  const [name, setName] = useState(doc.trip.name);
  const [start, setStart] = useState(doc.trip.start);
  const [end, setEnd] = useState(doc.trip.end);
  const [armOff, setArmOff] = useState(false);
  const [armDel, setArmDel] = useState(false);
  const changed = name !== doc.trip.name || start !== doc.trip.start || end !== doc.trip.end;
  const n = Object.keys(doc.events).length;

  return (
    <Sheet title="Viagem" onClose={onClose}>
      <TripFields name={name} setName={setName} start={start} setStart={setStart} end={end} setEnd={setEnd} />
      {changed && (
        <button
          className="btn p w-full mt-3"
          onClick={() => (name.trim() ? (start && end && end < start ? actions.toast("A volta é antes da ida") : actions.saveTripInfo({ name: name.trim(), start, end })) : actions.toast("Dê um nome à viagem"))}
        >
          Salvar viagem
        </button>
      )}

      <div className="f">
        <div className="flex items-center justify-between">
          <label className="lab">Convidar pra esta viagem</label>
          {code && (
            <button className="add inline-flex items-center gap-1" onClick={syncNow} disabled={syncing}>
              <LuRefreshCw className="ico" /> Sincronizar agora
            </button>
          )}
        </div>
        <div className="glass rounded-[20px] p-4">
          <div className="muted text-[13px]">Mande o convite pra quem viaja junto: a pessoa vê e edita o roteiro desta viagem. Os valores de cada pessoa continuam privados.</div>
          {code ? (
            <>
              <CodeShow code={code} toast={actions.toast} />
              {!linked && (
                <button className="add" onClick={() => (armOff ? (setCode(""), setArmOff(false)) : setArmOff(true))}>
                  {armOff ? "Toque de novo pra parar de sincronizar (os dados continuam aqui)" : "Parar de sincronizar neste aparelho"}
                </button>
              )}
            </>
          ) : (
            <button className="btn p w-full mt-3" onClick={() => setCode(newCode())}>
              Criar convite
            </button>
          )}
        </div>
      </div>

      <button className="btn d w-full" style={{ marginTop: 22 }} onClick={() => (armDel ? actions.deleteTrip(doc.trip.id) : setArmDel(true))}>
        <LuTrash2 className="ico" />{" "}
        {armDel ? `Toque de novo: apaga a viagem${n ? ` e ${n} ${n === 1 ? "evento" : "eventos"}` : ""} ${linked ? "dos seus aparelhos" : "deste aparelho"}` : "Excluir viagem"}
      </button>
      {code && <div className="priv">Quem entrou com o convite continua com a viagem no aparelho dela.</div>}
    </Sheet>
  );
}

export function GlobalSettings({
  trips,
  personal,
  code,
  auto,
  setAuto,
  setCode,
  importBackup,
  actions,
  onClose,
}: {
  trips: Record<string, TripDoc>;
  personal: PersonalDoc;
  code: string;
  auto: boolean;
  setAuto: (v: boolean) => void;
  setCode: (code: string, data?: PersonalDoc) => void;
  importBackup: (t: Record<string, TripDoc>, p: PersonalDoc) => void;
  actions: Actions;
  onClose: () => void;
}) {
  const [join, setJoin] = useState("");
  const [busy, setBusy] = useState(false);
  const [arm, setArm] = useState(false);
  const [backup, setBackup] = useState("");

  const enter = async () => {
    const c = normalizeCode(join);
    if (!CODE_RE.test(c)) return actions.toast("A chave tem 8 letras e números");
    setBusy(true);
    try {
      setCode(c, await fetchExisting("personal", c));
      actions.toast("Conectado");
    } catch (e) {
      actions.toast(syncErrorText(e));
    } finally {
      setBusy(false);
    }
  };
  const exportBackup = async () => {
    const text = JSON.stringify({ app: "rumo", trips, personal });
    setBackup(text);
    try {
      await navigator.clipboard.writeText(text);
      actions.toast("Backup copiado");
    } catch {
      actions.toast("Copie o texto do campo abaixo");
    }
  };
  const doImport = () => {
    try {
      const j = JSON.parse(backup);
      const t: Record<string, TripDoc> = {};
      for (const v of Object.values(j.trips || {})) {
        const d = sanitizeTrip(v);
        if (d) t[d.trip.id] = d;
      }
      importBackup(t, sanitizePersonal(j.personal));
      setBackup("");
    } catch {
      actions.toast("Backup inválido");
    }
  };

  return (
    <Sheet title="Configurações" onClose={onClose}>
      <div className="f">
        <label className="lab">Preferências</label>
        <label className="tog">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Concluir sozinho quando o horário passar
        </label>
        <div className="priv">Eventos sem hora de fim são concluídos 15 min depois do início. Eventos sem horário você conclui na mão.</div>
      </div>

      <div className="f">
        <label className="lab">Seus aparelhos</label>
        <div className="glass rounded-[20px] p-4">
          <div className="muted text-[13px]">Sua chave pessoal leva tudo pros seus outros aparelhos (celular, tablet, computador): viagens, valores, formas de pagamento e gastos extras. Funciona como uma senha: não mande pra ninguém. Pra viajar junto com alguém, use o convite da viagem.</div>
          {code ? (
            <>
              <CodeShow code={code} toast={actions.toast} />
              <button className="add" onClick={() => (arm ? (setCode(""), setArm(false)) : setArm(true))}>
                {arm ? "Toque de novo pra desconectar (os dados continuam aqui)" : "Desconectar este aparelho"}
              </button>
            </>
          ) : (
            <>
              <button className="btn p w-full mt-3" onClick={() => setCode(newCode())}>
                Criar minha chave
              </button>
              <div className="flex gap-2 mt-2">
                <input placeholder="Já tenho uma chave" value={join} onChange={(e) => setJoin(formatCodeInput(e.target.value))} autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={9} />
                <button className="btn g" disabled={busy} onClick={enter}>
                  Entrar
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="f">
        <label className="lab">Backup</label>
        <div className="flex gap-2">
          <button className="btn g flex-1" onClick={exportBackup}>
            Copiar backup
          </button>
          <button className="btn g flex-1" onClick={doImport} disabled={!backup.trim()}>
            Importar
          </button>
        </div>
        <textarea className="mt-2" value={backup} onChange={(e) => setBackup(e.target.value)} placeholder="Cole aqui um backup pra importar" />
      </div>
    </Sheet>
  );
}
