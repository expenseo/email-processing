import { addDays, addMonths, dayOf, daysBetween, daysIn, dueDay, localDay, monthOf } from "./dates";
import { money } from "./format";
import type { Loan, Payment, PaymentMark, State, Transaction } from "./types";

export const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
export const spentIn = (rows: Transaction[]) => sum(rows.filter((row) => row.counts).map((row) => row.amount));

/** What is still missing of a loan. */
export const owed = (loan: Loan) => loan.amount - sum(loan.repayments.map((repayment) => repayment.amount));
/** Loans not paid yet: first the ones due sooner, and last the ones without a date. */
export const openLoans = (state: State) =>
  state.loans.filter((loan) => owed(loan) > 0).sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));

export interface DuePayment {
  payment: Payment;
  /** Day it is due in its month. */
  day: string;
  mark: PaymentMark | null;
}

/** Payments of a month, by due day. */
export function paymentsOf(state: State, month: string): DuePayment[] {
  return state.payments
    .filter((payment) => payment.fromMonth <= month && (!payment.untilMonth || month <= payment.untilMonth))
    .map((payment) => ({
      payment,
      day: dueDay(month, payment.day),
      mark: state.marks.find((mark) => mark.paymentId === payment.id && mark.month === month) ?? null,
    }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

export function summarize(state: State) {
  const { month, today } = state;
  const current = month === monthOf(today);
  const length = daysIn(month);
  const day = current ? dayOf(today) : length;
  const rows = state.transactions.filter((row) => monthOf(row.day) === month);
  const spent = spentIn(rows);
  const budget = sum(Object.values(state.limits));
  const due = paymentsOf(state, month);
  // A past month owes nothing: what was not marked is not a plan any more.
  const pending = current ? sum(due.filter((item) => !item.mark).map((item) => item.payment.amount)) : 0;
  const saved = sum(state.deposits.filter((deposit) => deposit.month === month).map((deposit) => deposit.amount));
  const left = budget - spent - saved;
  const free = left - pending;
  const spentToday = current ? spentIn(rows.filter((row) => row.day === today)) : 0;

  const previousMonth = addMonths(month, -1);
  const previous = state.transactions.filter((row) => monthOf(row.day) === previousMonth);
  const previousByNow = spentIn(previous.filter((row) => dayOf(row.day) <= day));

  const byCategory = state.categories.map(({ id, name, icon }) => ({
    id, name, icon,
    amount: spentIn(rows.filter((row) => row.category === name)),
    before: spentIn(previous.filter((row) => row.category === name && dayOf(row.day) <= day)),
    limit: state.limits[name] ?? 0,
  }));

  const byMethod = (methods: Transaction["method"][]) => spentIn(rows.filter((row) => methods.includes(row.method)));

  return {
    current, length, day, rows, spent, budget, due, pending, saved, left, free, spentToday,
    /** What can be spent today so that the free money lasts until the month ends. */
    dayBudget: Math.max(0, Math.floor((free + spentToday) / (length - day + 1) / 100_000) * 100_000),
    previousMonth, previousByNow, previousTotal: spentIn(previous),
    byCategory,
    credit: byMethod(["credit"]),
    debit: byMethod(["debit", "card"]),
    cash: byMethod(["cash"]),
    uncategorized: rows.filter((row) => row.counts && !row.category),
  };
}
export type Summary = ReturnType<typeof summarize>;

/** The next unpaid payment, in this month or the one after. */
export function nextPayment(state: State): DuePayment | null {
  const month = monthOf(state.today);
  return [...paymentsOf(state, month), ...paymentsOf(state, addMonths(month, 1))].find((item) => !item.mark) ?? null;
}

/** Spent on each of `count` days ending on `end`. */
export function dailySpending(state: State, end: string, count: number) {
  return Array.from({ length: count }, (_, index) => {
    const day = addDays(end, index - count + 1);
    return { day, amount: spentIn(state.transactions.filter((row) => row.day === day)) };
  });
}

/** Accumulated spending at the end of each day of a month. */
export function accumulated(state: State, month: string): number[] {
  let total = 0;
  return Array.from({ length: daysIn(month) }, (_, index) => {
    total += spentIn(state.transactions.filter((row) => monthOf(row.day) === month && dayOf(row.day) === index + 1));
    return total;
  });
}

const MIN_HISTORY = 5;
const MIN_SILENCE = 3;

/**
 * How long the bank has been silent, or null while that is normal. The usual gap
 * comes from the user's own days with mail, so someone who buys once a week is
 * not warned every weekend.
 */
export function silence(state: State): { since: string; days: number; usual: number | null } | null {
  const { lastNoticeAt, silenceAckAt, noticeDays } = state.bank;
  if (!lastNoticeAt) return null;
  const since = localDay(lastNoticeAt);
  const days = daysBetween(since, state.today);
  const arrivals = Object.keys(noticeDays).sort();
  const gaps = arrivals.slice(1).map((day, index) => daysBetween(arrivals[index]!, day)).sort((a, b) => a - b);
  const usual = arrivals.length >= MIN_HISTORY ? gaps[Math.floor(gaps.length / 2)]! : null;
  const limit = usual === null ? 5 : Math.max(MIN_SILENCE, usual * 3);
  const waited = silenceAckAt && silenceAckAt > lastNoticeAt ? daysBetween(localDay(silenceAckAt), state.today) : days;
  return waited >= limit ? { since, days, usual } : null;
}

export function goalProgress(state: State, goalId: string) {
  const mine = state.deposits.filter((deposit) => deposit.goalId === goalId);
  const months = [...new Set(mine.map((deposit) => deposit.month))].sort().slice(-3);
  const recent = sum(mine.filter((deposit) => months.includes(deposit.month)).map((deposit) => deposit.amount));
  return {
    saved: sum(mine.map((deposit) => deposit.amount)),
    /** Usual monthly deposit, to the nearest $10.000. */
    pace: months.length ? Math.round(recent / months.length / 1_000_000) * 1_000_000 : 0,
  };
}

/** Month a goal is reached with `monthly` more each month, starting next month. */
export function goalMonth(today: string, remaining: number, monthly: number): string | null {
  if (remaining <= 0) return monthOf(today);
  if (monthly <= 0) return null;
  return addMonths(monthOf(today), Math.ceil(remaining / monthly));
}

export interface Alert {
  key: string;
  kind: "over" | "near" | "payment" | "loan" | "category" | "card";
  /** When it became true, to tell new alerts apart. */
  at: string;
  amount: number;
  category?: string;
  limit?: number;
  payment?: DuePayment;
  loan?: Loan;
  transaction?: Transaction;
}

/** Alerts of the current month. `state.month` must be the current month. */
export function alertsOf(state: State): Alert[] {
  const { rows, byCategory, due, uncategorized } = summarize(state);
  const { month } = state;
  const alerts: Alert[] = [];
  for (const { id, name, amount, limit } of byCategory) {
    if (!limit || amount < limit * 0.8) continue;
    const kind = amount > limit ? "over" : "near";
    let total = 0;
    const crossing = rows
      .filter((row) => row.counts && row.category === name)
      .sort((a, b) => (a.day + a.time).localeCompare(b.day + b.time))
      .find((row) => {
        total += row.amount;
        return kind === "over" ? total > limit : total >= limit * 0.8;
      });
    alerts.push({
      key: `${kind}:${month}:${id}`, kind, at: crossing?.createdAt ?? state.now,
      amount, category: name, limit, transaction: crossing,
    });
  }
  const soon = addDays(state.today, 3);
  // The first days of the next month are also close at the end of this one.
  for (const item of [...due, ...paymentsOf(state, addMonths(month, 1))]) {
    if (item.mark || item.day > soon) continue;
    alerts.push({
      key: `payment:${monthOf(item.day)}:${item.payment.id}`, kind: "payment",
      at: `${addDays(item.day, -3)}T05:00:00.000Z`, amount: item.payment.amount, payment: item,
    });
  }
  for (const loan of openLoans(state)) {
    if (!loan.due || loan.due > state.today) continue;
    alerts.push({ key: `loan:${loan.id}:${loan.due}`, kind: "loan", at: `${loan.due}T05:00:00.000Z`, amount: owed(loan), loan });
  }
  for (const row of uncategorized) {
    alerts.push({ key: `category:${row.id}`, kind: "category", at: row.createdAt, amount: row.amount, transaction: row });
  }
  // The bank does not say whether a card is credit or debit, so it is asked once.
  const unknown = new Map(rows.filter((row) => row.method === "card" && row.last4).map((row) => [row.last4, row]));
  for (const [last4, row] of unknown) {
    alerts.push({ key: `card:${last4}`, kind: "card", at: row.createdAt, amount: row.amount, transaction: row });
  }
  const order = { over: 0, near: 1, payment: 2, loan: 3, card: 4, category: 5 };
  return alerts.sort((a, b) => order[a.kind] - order[b.kind] || b.at.localeCompare(a.at));
}

/** What is due next month is not taken from this month's free money. */
export const paymentText = (item: DuePayment, state: State) =>
  `${money(item.payment.amount)}.${monthOf(item.day) === state.month ? " Ya está descontado de lo que te queda libre." : ""}`;

export const hasNewAlerts = (state: State) =>
  alertsOf(state).some((alert) => !state.user.alertsSeenAt || alert.at > state.user.alertsSeenAt);
