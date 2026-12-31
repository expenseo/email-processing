import { parseAmountToCents } from "../money";
import type { BankParser, Declined, Instrument, TransactionKind } from "./types";

interface Format {
  /** Start of the subject. It is the only place that says what happened. */
  title: RegExp;
  kind: TransactionKind;
  instrument: Instrument;
  fields: Record<"amount" | "counterparty" | "date" | "last4", RegExp>;
}

const AMOUNT = String.raw`\s*\$\s*(\d[\d.,]*)(?=\s|$)`;
const label = (words: string, value: string) => new RegExp(`${words}${value}`, "i");

/** Shared by card purchases and PSE payments. */
const operation = (source: string): Format["fields"] => ({
  amount: label("Valor:", AMOUNT),
  counterparty: /Establecimiento:\s*(.{1,120}?)\s*Valor:/i,
  date: /Fecha de la operaci[oó]n:\s*(\S+.*?Hora:\s*\d{1,2}:\d{2})/i,
  last4: label(`${source} terminada en:`, String.raw`\s*\*+(\d{4})\b`),
});

// Taken from real BBVA Colombia emails received in November and December 2026.
const FORMATS: Format[] = [
  // The email does not say whether the card is credit or debit.
  { title: /^compra exitosa/i, kind: "purchase", instrument: "card", fields: operation("Tarjeta") },
  { title: /^bbva net\s*[-–]\s*pagos? pse/i, kind: "payment", instrument: "account", fields: operation("Cuenta") },
  {
    title: /^tu env[ií]o con llave fue exitoso/i,
    kind: "transfer",
    instrument: "account",
    fields: {
      amount: label("Valor enviado", AMOUNT),
      counterparty: /Persona que recibe\s*(.{1,120}?)\s*Entidad que recibe/i,
      date: /Fecha y hora\s*(.*?)\s*Valor enviado/i,
      last4: /Cuenta origen\s*\*+(\d{4})\b/i,
    },
  },
  {
    title: /^recibiste una transferencia/i,
    kind: "income",
    instrument: "account",
    fields: {
      amount: label("Valor", AMOUNT),
      counterparty: /Desde donde se env[ií]a\s*(.{1,120}?)\s*Donde lo recibiste/i,
      date: /Fecha y hora\s*(.*?)\s*Referencia/i,
      last4: /Donde lo recibiste\s*[^*]{0,40}\*+(\d{4})\b/i,
    },
  },
  {
    title: /^bbva retiro en cajero autom[aá]tico sin tarjeta/i,
    kind: "withdrawal",
    instrument: "account",
    fields: {
      amount: /por un valor de\s*\$\s*(\d[\d.,]*\d)/i,
      counterparty: /servicio de (cajeros autom[aá]ticos)/i,
      date: /el d[ií]a\s*(\S+ a las \d{1,2}:\d{2})/i,
      // The email shows only two digits, which are not enough to name an account.
      last4: /cuenta terminada en\s*\**(\d{4})\b/i,
    },
  },
];

const DECLINED = /^(?:compra no exitosa|pago rechazado)/i;
const DECLINED_PURCHASE: Format["fields"] = {
  ...operation("Tarjeta"),
  counterparty: /Tu compra en\s*(.{1,120}?)\s*no fue exitosa/i,
};

/** Colombia has a fixed UTC-05:00 offset, with no daylight saving time. */
function parseDateTime(text: string): string | null {
  const yearFirst = /\b(\d{4})[-/](\d{2})[-/](\d{2})\b/.exec(text);
  const dayFirst = /\b(\d{2})\/(\d{2})\/(\d{4})\b/.exec(text);
  const time = /\b(\d{1,2}):([0-5]\d)(?:\s*([ap])\.?\s*m\b)?/i.exec(text);
  if (!time || !(yearFirst || dayFirst)) return null;
  const day = yearFirst ? yearFirst.slice(1).join("-") : dayFirst!.slice(1).reverse().join("-");
  let hour = Number(time[1]);
  if (time[3]) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (time[3].toLowerCase() === "p" ? 12 : 0);
  }
  const parsed = new Date(`${day}T00:00:00Z`);
  if (hour > 23 || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) return null;
  return `${day}T${String(hour).padStart(2, "0")}:${time[2]}:00-05:00`;
}

type Read = (field: keyof Format["fields"]) => string | null;
const reader = (fields: Format["fields"], text: string): Read => (field) => fields[field].exec(text)?.[1] ?? null;

function declinedPurchase(text: string): Declined["purchase"] {
  const read = reader(DECLINED_PURCHASE, text);
  const amountMinor = parseAmountToCents(read("amount") ?? "");
  const counterparty = read("counterparty");
  const instrumentLast4 = read("last4");
  const occurredAt = parseDateTime(read("date") ?? "");
  return amountMinor && counterparty && instrumentLast4 && occurredAt ? { amountMinor, counterparty, instrumentLast4, occurredAt } : null;
}

export const bbva: BankParser = {
  bank: "bbva",
  // bbvanet.com.co is confirmed with real forwarded mail; the others are assumed.
  emailDomains: ["bbvanet.com.co", "bbva.com", "bbva.com.co"],
  matches: (text) => /bbva/i.test(text),
  parse(text) {
    const normalized = text
      .normalize("NFC")
      .replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^(?:(?:fwd?|rv|re):\s*)+/i, "");
    if (DECLINED.test(normalized)) return { kind: "declined", purchase: declinedPurchase(normalized) };
    const format = FORMATS.find(({ title }) => title.test(normalized));
    if (!format) return null;
    const read = reader(format.fields, normalized);
    const amountMinor = parseAmountToCents(read("amount") ?? "");
    const counterparty = read("counterparty");
    if (amountMinor === null || !counterparty) return null;
    return {
      kind: format.kind,
      amountMinor,
      currency: "COP",
      counterparty,
      instrument: format.instrument,
      instrumentLast4: read("last4"),
      occurredAt: parseDateTime(read("date") ?? ""),
    };
  },
};
