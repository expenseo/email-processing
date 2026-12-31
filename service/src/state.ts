import { addDays, addMonths, firstDay, lastDay, localDay, monthOf, startOfDay, toLocal } from "../shared/dates";
import type { Card, Goal, Kind, Loan, Method, Payment, State, Transaction } from "../shared/types";
import type { Env } from "./env";
import { publicKey } from "./push";

interface TransactionRow {
  id: string; occurred_at: string; counterparty: string; kind: Kind; instrument: string | null;
  instrument_last4: string | null; card_type: "credit" | "debit" | null; amount_minor: number;
  category: Transaction["category"]; counts: number; notice_id: string | null; needs_review: number;
  bank: string | null; created_at: string; reversed_by: string | null;
  loan_id: string | null; loan_person: string | null;
}

function methodOf(row: TransactionRow): Method {
  if (row.instrument === "credit_card") return "credit";
  if (row.instrument === "cash") return "cash";
  if (row.instrument === "card") return row.card_type ?? "card";
  return "debit";
}

export function toTransaction(row: TransactionRow): Transaction {
  const local = toLocal(row.occurred_at);
  return {
    id: row.id,
    day: local.slice(0, 10),
    time: local.slice(11),
    name: row.counterparty,
    kind: row.kind,
    method: methodOf(row),
    last4: row.instrument_last4,
    amount: row.amount_minor,
    category: row.category,
    counts: row.counts === 1,
    manual: row.notice_id === null,
    review: row.needs_review === 1,
    reversed: row.reversed_by !== null,
    bank: row.bank,
    createdAt: row.created_at,
    loan: row.loan_id ? { id: row.loan_id, person: row.loan_person! } : null,
  };
}

/** The type of its card and its loan, whether it gave it or paid it back. */
const EXTRA = "c.type AS card_type, l.id AS loan_id, l.person AS loan_person";
const EXTRA_JOINS = `LEFT JOIN cards c ON c.user_id = t.user_id AND c.last4 = t.instrument_last4
  LEFT JOIN loan_repayments r ON r.transaction_id = t.id
  LEFT JOIN loans given ON given.transaction_id = t.id
  LEFT JOIN loans l ON l.id = COALESCE(given.id, r.loan_id)`;
const TRANSACTIONS = `SELECT t.*, ${EXTRA} FROM transactions t ${EXTRA_JOINS}
  WHERE t.user_id = ?`;

/** In the user's own order. */
export const categoriesOf = (env: Env, userId: string) =>
  env.DB.prepare("SELECT id, name, icon FROM categories WHERE user_id = ? ORDER BY position, rowid").bind(userId);

/** Everything the app shows for one month, read in a single trip to the database. */
export async function loadState(env: Env, userId: string, month?: string): Promise<State> {
  const now = new Date().toISOString();
  const today = localDay(now);
  const shown = month ?? monthOf(today);
  const db = env.DB;
  const [users, transactions, totals, limits, payments, marks, cards, goals, deposits, noticeDays, addresses, confirmations, categories, loans, repayments] =
    await db.batch<any>([
      db.prepare("SELECT * FROM users WHERE id = ?").bind(userId),
      db.prepare(`${TRANSACTIONS} AND t.occurred_at >= ? AND t.occurred_at < ? ORDER BY t.occurred_at DESC, t.created_at DESC`)
        .bind(userId, startOfDay(firstDay(addMonths(shown, -1))), startOfDay(addDays(lastDay(shown), 1))),
      db.prepare(
        `SELECT strftime('%Y-%m', occurred_at, '-5 hours') AS month, SUM(amount_minor) AS total FROM transactions
         WHERE user_id = ? AND counts = 1 AND occurred_at >= ? GROUP BY 1`,
      ).bind(userId, startOfDay(firstDay(addMonths(monthOf(today), -11)))),
      // SQLite takes limit_minor from the row that holds MAX(from_month).
      db.prepare(
        `SELECT category, limit_minor, MAX(from_month) FROM category_limits
         WHERE user_id = ? AND from_month <= ? GROUP BY category`,
      ).bind(userId, shown),
      db.prepare("SELECT * FROM payments WHERE user_id = ? ORDER BY day, name").bind(userId),
      db.prepare(
        `SELECT m.*, t.notice_id, t.occurred_at, t.amount_minor FROM payment_marks m
         JOIN payments p ON p.id = m.payment_id JOIN transactions t ON t.id = m.transaction_id
         WHERE p.user_id = ? AND m.month IN (?, ?, ?, ?)`,
      ).bind(userId, shown, addMonths(shown, 1), monthOf(today), addMonths(monthOf(today), 1)),
      db.prepare("SELECT last4, type, pay_day FROM cards WHERE user_id = ? ORDER BY last4").bind(userId),
      db.prepare("SELECT id, name, icon, target_minor FROM goals WHERE user_id = ? AND archived_at IS NULL ORDER BY created_at").bind(userId),
      db.prepare(
        `SELECT d.goal_id, d.month, SUM(d.amount_minor) AS amount FROM goal_deposits d JOIN goals g ON g.id = d.goal_id
         WHERE g.user_id = ? AND g.archived_at IS NULL GROUP BY 1, 2`,
      ).bind(userId),
      db.prepare(
        `SELECT date(received_at, '-5 hours') AS day, COUNT(*) AS count, MAX(received_at) AS last FROM notices
         WHERE user_id = ? AND source = 'email' AND sender_verified = 1 AND received_at >= ? GROUP BY 1`,
      ).bind(userId, startOfDay(addDays(today, -60))),
      db.prepare("SELECT address FROM ingest_addresses WHERE user_id = ? AND revoked_at IS NULL LIMIT 1").bind(userId),
      db.prepare("SELECT * FROM forwarding_requests WHERE user_id = ?").bind(userId),
      categoriesOf(env, userId),
      db.prepare("SELECT * FROM loans WHERE user_id = ? ORDER BY day DESC, created_at DESC").bind(userId),
      db.prepare(
        "SELECT r.* FROM loan_repayments r JOIN loans l ON l.id = r.loan_id WHERE l.user_id = ? ORDER BY r.day DESC, r.created_at DESC",
      ).bind(userId),
    ]);

  const user = users!.results[0];
  const days = noticeDays!.results as { day: string; count: number; last: string }[];
  const confirmation = confirmations!.results[0];
  return {
    now,
    today,
    month: shown,
    user: {
      name: user.name,
      prefs: {
        over: user.notify_over === 1,
        near: user.notify_near === 1,
        payment: user.notify_payment === 1,
        purchase: user.notify_purchase === 1,
      },
      pushKey: publicKey(env),
      alertsSeenAt: user.alerts_seen_at,
    },
    categories: categories!.results,
    transactions: transactions!.results.map(toTransaction),
    totals: Object.fromEntries(totals!.results.map((row) => [row.month, row.total])),
    limits: Object.fromEntries(limits!.results.map((row) => [row.category, row.limit_minor])),
    payments: payments!.results.map((row): Payment => ({
      id: row.id, name: row.name, amount: row.amount_minor, estimated: row.estimated === 1, day: row.day,
      category: row.category, repeats: row.until_month !== row.from_month, fromMonth: row.from_month, untilMonth: row.until_month,
    })),
    marks: marks!.results.map((row) => ({
      paymentId: row.payment_id, month: row.month, transactionId: row.transaction_id,
      manual: row.notice_id === null, day: localDay(row.occurred_at), amount: row.amount_minor,
    })),
    cards: cards!.results.map((row): Card => ({ last4: row.last4, type: row.type, payDay: row.pay_day })),
    goals: goals!.results.map((row): Goal => ({ id: row.id, name: row.name, icon: row.icon, target: row.target_minor })),
    deposits: deposits!.results.map((row) => ({ goalId: row.goal_id, month: row.month, amount: row.amount })),
    loans: loans!.results.map((row): Loan => ({
      id: row.id, person: row.person, amount: row.amount_minor, day: row.day, due: row.due_day, transactionId: row.transaction_id,
      repayments: repayments!.results.filter((item) => item.loan_id === row.id)
        .map((item) => ({ id: item.id, amount: item.amount_minor, day: item.day, transactionId: item.transaction_id })),
    })),
    bank: {
      address: addresses!.results[0]?.address ?? null,
      noticeDays: Object.fromEntries(days.map(({ day, count }) => [day, count])),
      lastNoticeAt: days.map(({ last }) => last).sort().at(-1) ?? null,
      silenceAckAt: user.silence_ack_at,
      confirmation: confirmation
        ? { url: confirmation.url, requestedBy: confirmation.requested_by, receivedAt: confirmation.received_at }
        : null,
    },
  };
}

export async function findTransactions(env: Env, userId: string, text: string): Promise<Transaction[]> {
  const pattern = `%${text.replace(/[\\%_]/g, "\\$&")}%`;
  const { results } = await env.DB.prepare(
    `${TRANSACTIONS} AND (t.counterparty LIKE ? ESCAPE '\\' OR t.category LIKE ? ESCAPE '\\') ORDER BY t.occurred_at DESC LIMIT 60`,
  ).bind(userId, pattern, pattern).all<TransactionRow>();
  return results.map(toTransaction);
}

/** One transaction with the bank's own words. */
export async function loadTransaction(env: Env, userId: string, id: string) {
  const row = await env.DB.prepare(
    `SELECT t.*, ${EXTRA}, n.subject, n.body
     FROM transactions t LEFT JOIN notices n ON n.id = t.notice_id ${EXTRA_JOINS}
     WHERE t.user_id = ? AND t.id = ?`,
  ).bind(userId, id).first<TransactionRow & { subject: string | null; body: string | null }>();
  return row && { transaction: toTransaction(row), notice: row.body === null ? null : [row.subject, row.body].filter(Boolean).join(". ") };
}
