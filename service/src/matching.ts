import { addDays, daysBetween, dueDay, localDay, monthOf } from "../shared/dates";
import type { Env } from "./env";
import type { Declined, ParsedTransaction } from "./parsers/types";

/** The same place or person, however the bank writes it. */
export const merchantKey = (name: string) =>
  name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Paying a credit card does not count: each purchase already did on its day. */
const CARD_PAYMENT = /\b(tarjeta de credito|tarjeta credito|tdc|rappicard|pago tarjeta)\b/;

export interface PaymentCandidate {
  id: string;
  name: string;
  amount_minor: number;
  estimated: number;
  day: number;
  merchant_key: string | null;
  category: string | null;
}

const words = (text: string) => merchantKey(text).split(" ").filter((word) => word.length >= 4);

/** The payment this notice settles, if one clearly fits. */
export function matchPayment(candidates: PaymentCandidate[], key: string, amountMinor: number, day: string, month: string) {
  const known = candidates.find((payment) => payment.merchant_key === key);
  if (known) return known;
  const named = candidates.filter((payment) => {
    const found = words(key);
    const near = Math.abs(payment.amount_minor - amountMinor) <= payment.amount_minor * (payment.estimated ? 0.5 : 0.1);
    return near && words(payment.name).some((word) => found.includes(word));
  });
  if (named.length === 1) return named[0]!;
  const exact = candidates.filter((payment) =>
    !payment.estimated && payment.amount_minor === amountMinor && Math.abs(daysBetween(dueDay(month, payment.day), day)) <= 5);
  return exact.length === 1 ? exact[0]! : null;
}

/**
 * Long enough for a ride between its first charge and the final one. Not longer, so
 * that a failed attempt does not undo an equal purchase made earlier that day.
 */
const REVERSAL_WINDOW_MS = 3 * 3_600_000;

/** The latest purchase that a declined notice gives back, if there is one. */
export async function findReversed(env: Env, userId: string, declined: NonNullable<Declined["purchase"]>): Promise<string | null> {
  const at = Date.parse(declined.occurredAt);
  const { results } = await env.DB.prepare(
    `SELECT id, counterparty FROM transactions
     WHERE user_id = ? AND kind = 'purchase' AND notice_id IS NOT NULL AND reversed_by IS NULL
       AND amount_minor = ? AND instrument_last4 = ? AND occurred_at BETWEEN ? AND ?
     ORDER BY occurred_at DESC, created_at DESC`,
  ).bind(
    userId, declined.amountMinor, declined.instrumentLast4,
    new Date(at - REVERSAL_WINDOW_MS).toISOString(), new Date(at).toISOString(),
  ).all<{ id: string; counterparty: string }>();
  const key = merchantKey(declined.counterparty);
  return results.find((row) => merchantKey(row.counterparty) === key)?.id ?? null;
}

/**
 * The loan written by hand that this transfer gave: same value, a day apart at
 * most, and a name that the person's bank name also has.
 */
export async function findLoan(env: Env, userId: string, parsed: ParsedTransaction, occurredAt: string): Promise<string | null> {
  if (parsed.kind !== "transfer") return null;
  const day = localDay(occurredAt);
  const { results } = await env.DB.prepare(
    `SELECT id, person FROM loans
     WHERE user_id = ? AND transaction_id IS NULL AND amount_minor = ? AND day BETWEEN ? AND ? ORDER BY created_at`,
  ).bind(userId, parsed.amountMinor, addDays(day, -1), addDays(day, 1)).all<{ id: string; person: string }>();
  const names = merchantKey(parsed.counterparty).split(" ");
  return results.find(({ person }) => merchantKey(person).split(" ").some((name) => name.length >= 3 && names.includes(name)))?.id ?? null;
}

/** What the user already decided about a transaction like this one. */
export async function classify(env: Env, userId: string, parsed: ParsedTransaction, occurredAt: string) {
  const key = merchantKey(parsed.counterparty);
  const spending = parsed.kind === "purchase" || parsed.kind === "payment" || parsed.kind === "transfer";
  const counts = spending && !(parsed.kind === "payment" && CARD_PAYMENT.test(key));
  if (!counts) return { counts, category: null, payment: null, month: null, replaces: null };

  const day = localDay(occurredAt);
  const month = monthOf(day);
  const [rules, candidates] = await env.DB.batch<any>([
    env.DB.prepare("SELECT category FROM merchant_rules WHERE user_id = ? AND merchant_key = ?").bind(userId, key),
    env.DB.prepare(
      `SELECT p.*, m.transaction_id AS manual_id FROM payments p
       LEFT JOIN payment_marks m ON m.payment_id = p.id AND m.month = ?
       LEFT JOIN transactions t ON t.id = m.transaction_id
       WHERE p.user_id = ? AND p.from_month <= ? AND (p.until_month IS NULL OR p.until_month >= ?)
         AND t.notice_id IS NULL`,
    ).bind(month, userId, month, month),
  ]);
  const payment = matchPayment(candidates!.results, key, parsed.amountMinor, day, month) as (PaymentCandidate & { manual_id: string | null }) | null;
  return {
    counts,
    category: (rules!.results[0]?.category ?? payment?.category ?? null) as string | null,
    payment: payment?.id ?? null,
    month,
    /** Transaction the user wrote by marking the payment; the notice takes its place. */
    replaces: payment?.manual_id ?? null,
  };
}
