import type { PersonalDoc, SyncKind, TripDoc } from "./types";

export class SyncError extends Error {
  constructor(public reason: "no-db" | "offline" | "not-found" | "code-taken" | "server") {
    super(reason);
  }
}

type Doc<K extends SyncKind> = K extends "trip" ? TripDoc : PersonalDoc;

/** Manda o documento do aparelho; o servidor junta com o salvo e devolve o resultado. */
export async function syncDoc<K extends SyncKind>(kind: K, code: string, data?: Doc<K>): Promise<{ data?: Doc<K>; exists: boolean }> {
  let res: Response;
  try {
    res = await fetch("/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, code, data }),
      cache: "no-store",
    });
  } catch {
    throw new SyncError("offline");
  }
  if (res.status === 503) throw new SyncError("no-db");
  if (res.status === 409) throw new SyncError("code-taken");
  if (!res.ok) throw new SyncError("server");
  return res.json();
}

/** Entrar com um código que já existe (sem mandar nada antes de confirmar). */
export async function fetchExisting<K extends SyncKind>(kind: K, code: string): Promise<Doc<K>> {
  const r = await syncDoc(kind, code);
  if (!r.exists || !r.data) throw new SyncError("not-found");
  return r.data;
}

export function syncErrorText(e: unknown) {
  const r = e instanceof SyncError ? e.reason : "server";
  return {
    "not-found": "Não encontrei esse código",
    offline: "Sem internet",
    "no-db": "Servidor sem banco configurado",
    "code-taken": "Esse convite já pertence a outra viagem",
    server: "Erro ao conectar",
  }[r];
}
