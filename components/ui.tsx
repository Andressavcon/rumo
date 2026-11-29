"use client";

import { useEffect } from "react";
import { LuX } from "react-icons/lu";
import { PAY_ICON, TYPE_ICON } from "@/lib/icons";
import { BRL, hm, tagOf } from "@/lib/logic";
import type { Cost, ExtraCat, TripEvent } from "@/lib/types";

export type SyncState = "local" | "syncing" | "ok" | "offline" | "no-db" | "error";

export function TypeIcon({ type }: { type: ExtraCat }) {
  const I = TYPE_ICON[type] || TYPE_ICON.outro;
  return <I className="ico" aria-hidden />;
}

export function PayIcon({ cost }: { cost?: Cost }) {
  if (!cost?.method) return null;
  const I = PAY_ICON[cost.method];
  return <I className="ico" aria-hidden />;
}

export function Tag({ ev }: { ev: TripEvent }) {
  const t = tagOf(ev);
  return t ? <div className="tagp">{t}</div> : null;
}

export function Money({ cost }: { cost?: Cost }) {
  if (!cost) return null;
  return (
    <span className={`money ${cost.est ? "est" : ""}`}>
      {cost.est ? "~" : ""}
      {BRL(cost.amount)}
    </span>
  );
}

export function Sheet({ title, onClose, children }: { title?: React.ReactNode; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);
  return (
    <div className="sheet" onClick={onClose}>
      <div className="glass" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="sh">
          <div className="min-w-0">{typeof title === "string" ? <h3>{title}</h3> : title}</div>
          <button className="round glass" onClick={onClose} aria-label="Fechar">
            <LuX className="ico" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const LABEL: Record<SyncState, [string, string]> = {
  local: ["", "Só neste aparelho"],
  syncing: ["wait", "Sincronizando…"],
  ok: ["ok", "Sincronizado"],
  offline: ["bad", "Sem internet · salvo no aparelho"],
  "no-db": ["bad", "Servidor sem banco configurado"],
  error: ["bad", "Erro ao sincronizar · salvo no aparelho"],
};

export function StatusDot({ state, at }: { state: SyncState; at?: number }) {
  const [cls, txt] = LABEL[state];
  return (
    <span className={`status dim ${cls}`}>
      <i />
      {txt}
      {state === "ok" && at ? ` às ${hm(new Date(at))}` : ""}
    </span>
  );
}

export function Toast({ text }: { text: string }) {
  return (
    <div className="toast" role="status">
      {text}
    </div>
  );
}

/** Abertura: "Rumo." + "Qual é o Rumo?" enquanto os dados carregam */
export function Splash({ leaving }: { leaving: boolean }) {
  return (
    <div className={`splash ${leaving ? "out" : ""}`} aria-hidden>
      <div>
        <div className="eyebrow">
          Rumo<span>.</span>
        </div>
        <div className="splash-t">Qual é o Rumo?</div>
      </div>
    </div>
  );
}
