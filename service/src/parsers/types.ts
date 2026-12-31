export type TransactionKind = "purchase" | "withdrawal" | "transfer" | "payment" | "income" | "refund";
/** "card" when the notice does not say whether it is credit or debit. */
export type Instrument = "credit_card" | "debit_card" | "card" | "account";

export interface ParsedTransaction {
  kind: TransactionKind;
  amountMinor: number;
  currency: string;
  counterparty: string;
  /** What was charged, or null when the notice does not say. */
  instrument: Instrument | null;
  instrumentLast4: string | null;
  /** ISO 8601 with offset, or null when the notice has no complete, valid date and time. */
  occurredAt: string | null;
}

/** The bank says that no money moved. */
export interface Declined {
  kind: "declined";
  /**
   * What was refused. It may be a purchase already announced as successful, because
   * the bank sends the same notice when a merchant releases a charge. Null when the
   * notice cannot undo one, or lacks a detail needed to find it.
   */
  purchase: { amountMinor: number; counterparty: string; instrumentLast4: string; occurredAt: string } | null;
}

export interface BankParser {
  bank: string;
  /** Domains the bank signs its mail with. */
  emailDomains: string[];
  /** Whether the sender, subject or body names this bank. */
  matches(text: string): boolean;
  /**
   * Reads the subject and body, joined by a line break. Returns null when the
   * format is not known.
   */
  parse(text: string): ParsedTransaction | Declined | null;
}
