export type EventType =
  | "transporte"
  | "voo"
  | "uber"
  | "hospedagem"
  | "comida"
  | "passeio"
  | "lembrete"
  | "outro";

export type StayType = "airbnb" | "hotel" | "pousada" | "outro";
export type PayMethod = "pix" | "credito" | "debito" | "dinheiro" | "outro";
export type ExtraCat = EventType | "casa";

export type Link = { label: string; url: string };

/** null = segue o horário (conclusão automática); true/false = marcado na mão */
export type DoneFlag = boolean | null;

export type TripEvent = {
  id: string;
  type: EventType;
  /** nome próprio opcional; vazio = título vem do tipo */
  title: string;
  /** De / Para (deslocamentos) · lugar (hospedagem e outros) — vira a pílula */
  from: string;
  to: string;
  sub: StayType | "";
  subName: string;
  date: string; // yyyy-mm-dd
  time: string; // hh:mm ou ""
  endDate: string;
  endTime: string;
  place: string;
  notes: string;
  links: Link[];
  done: DoneFlag;
  doneEnd: DoneFlag;
  createdAt: number;
  updatedAt: number;
};

export type TripInfo = { id: string; name: string; start: string; end: string; createdAt: number; updatedAt: number };

/** Uma viagem: roteiro compartilhável pelo código da viagem */
export type TripDoc = {
  trip: TripInfo;
  events: Record<string, TripEvent>;
  deleted: Record<string, number>;
};

export type Cost = {
  amount: number;
  est: boolean;
  qty?: number;
  unit?: number;
  method?: PayMethod;
  methodName?: string;
  card?: string;
  parc?: number;
  /** yyyy-mm: mês do pagamento ou da 1ª parcela (vazio = mês do evento) */
  month?: string;
  updatedAt: number;
};

/** Gasto fora da linha do tempo (pet sitter, seguro...) */
export type Extra = Cost & { id: string; tripId: string; title: string; cat: ExtraCat; date: string };

/** Documento privado de cada pessoa: valores e gastos extras de todas as viagens */
/** Viagem ligada ao código pessoal: o código dela, pra os seus aparelhos acharem. */
export type MyTrip = { code: string; updatedAt: number };

export type PersonalDoc = {
  costs: Record<string, Cost>;
  extras: Record<string, Extra>;
  /** suas viagens (id da viagem → código dela) */
  trips: Record<string, MyTrip>;
  deleted: Record<string, number>;
};

export type Entry = {
  id: string;
  ev: TripEvent;
  kind: "start" | "end";
  date: string;
  time: string;
  at: number;
  until: number;
};

export type SyncKind = "trip" | "personal";
