import type { IconType } from "react-icons";
import {
  LuAlarmClock,
  LuBanknote,
  LuBedDouble,
  LuBus,
  LuCamera,
  LuCarTaxiFront,
  LuCreditCard,
  LuPawPrint,
  LuPin,
  LuPlane,
  LuQrCode,
  LuReceipt,
  LuUtensils,
  LuWallet,
} from "react-icons/lu";
import type { ExtraCat, PayMethod } from "./types";

export const TYPE_ICON: Record<ExtraCat, IconType> = {
  transporte: LuBus,
  voo: LuPlane,
  uber: LuCarTaxiFront,
  hospedagem: LuBedDouble,
  comida: LuUtensils,
  passeio: LuCamera,
  lembrete: LuAlarmClock,
  outro: LuPin,
  casa: LuPawPrint,
};

export const PAY_ICON: Record<PayMethod, IconType> = {
  pix: LuQrCode,
  credito: LuCreditCard,
  debito: LuWallet,
  dinheiro: LuBanknote,
  outro: LuReceipt,
};
