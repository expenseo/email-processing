import { parseAmountToCents } from "../money";
import type { BankParser, Instrument, ParsedTransaction, TransactionKind } from "./types";

// ASSUMPTION: these patterns and domains come from invented samples. Check them
// against real, anonymised notices before trusting the results.
const AMOUNT = String.raw`(?:(COP|USD)\s*)?\$?\s*(\d[\d.,]*\d|\d)`;
const PATTERNS: [TransactionKind, RegExp][] = [
  ["purchase", new RegExp(String.raw`\bcompra\s+por\s+${AMOUNT}\s+en\s+(.{1,120}?)\s+con\s+tu\s`, "i")],
  ["withdrawal", new RegExp(String.raw`\bretiro\s+por\s+${AMOUNT}\s+en\s+(.{1,120}?)\s+(?:de|con)\s+tu\s`, "i")],
  ["transfer", new RegExp(String.raw`\btransferencia\s+por\s+${AMOUNT}\s+a\s+(.{1,120}?)\s+desde\s+tu\s`, "i")],
];

const INSTRUMENTS: [Instrument, RegExp][] = [
  ["credit_card", /\btu\s+tarjeta\s+(?:de\s+)?cr[eé]dito\b/i],
  ["debit_card", /\btu\s+tarjeta\s+(?:de\s+)?d[eé]bito\b/i],
  ["account", /\btu\s+cuenta\b/i],
];

/** Colombia has a fixed UTC-05:00 offset, with no daylight saving time. */
function parseDateTime(text: string): string | null {
  const date = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(text);
  const time = /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(text);
  if (!date || !time) return null;
  const pad = (value = "") => value.padStart(2, "0");
  const day = `${date[3]}-${pad(date[2])}-${pad(date[1])}`;
  const parsed = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) return null;
  return `${day}T${pad(time[1])}:${time[2]}:00-05:00`;
}

export const bbva: BankParser = {
  bank: "bbva",
  emailDomains: ["bbva.com.co", "bbva.com"],
  matches: (text) => /bbva/i.test(text),
  parse(text): ParsedTransaction | null {
    const normalized = text.normalize("NFC").replace(/\s+/g, " ");
    for (const [kind, pattern] of PATTERNS) {
      const match = pattern.exec(normalized);
      if (!match) continue;
      const amountMinor = parseAmountToCents(match[2] ?? "");
      if (amountMinor === null) return null;
      // Only look near the transaction, so dates in a footer are not used.
      const context = normalized.slice(match.index, match.index + 300);
      return {
        kind,
        amountMinor,
        currency: (match[1] ?? "COP").toUpperCase(),
        counterparty: (match[3] ?? "").trim(),
        instrument: INSTRUMENTS.find(([, words]) => words.test(context))?.[0] ?? null,
        instrumentLast4: /\*+(\d{4})\b/.exec(context.slice(match[0].length))?.[1] ?? null,
        occurredAt: parseDateTime(context),
      };
    }
    return null;
  },
};
