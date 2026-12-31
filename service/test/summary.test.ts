import { describe, expect, it } from "vitest";
import { addMonths, dueDay, isDay, localDay } from "../shared/dates";
import { money, shortMoney } from "../shared/format";
import { alertsOf, goalMonth, hasNewAlerts, nextPayment, openLoans, paymentText, silence, summarize } from "../shared/summary";
import type { State, Transaction } from "../shared/types";

let next = 0;
const tx = (day: string, pesos: number, more: Partial<Transaction> = {}): Transaction => ({
  id: `t${next++}`, day, time: "12:00", name: "Tienda", kind: "purchase", method: "debit", last4: "1234", amount: pesos * 100,
  category: "Mercado", counts: true, manual: false, review: false, reversed: false, bank: "bbva", createdAt: `${day}T17:00:00.000Z`, loan: null, ...more,
});

const state = (more: Partial<State> = {}): State => ({
  now: "2027-01-18T20:00:00.000Z", today: "2027-01-18", month: "2027-01",
  user: { name: "Ana", prefs: { over: true, near: true, payment: true, purchase: false }, pushKey: null, alertsSeenAt: null },
  categories: [{ id: "c1", name: "Mercado", icon: "cart" }, { id: "c2", name: "Restaurantes", icon: "fork" }],
  transactions: [], totals: {}, limits: { Mercado: 90_000_000, Restaurantes: 40_000_000 },
  payments: [], marks: [], cards: [], goals: [], deposits: [], loans: [],
  bank: { address: null, noticeDays: {}, lastNoticeAt: null, silenceAckAt: null, confirmation: null },
  ...more,
});
const internet = { id: "p1", name: "Internet", amount: 9_500_000, estimated: false, day: 20, category: null, repeats: true, fromMonth: "2026-12", untilMonth: null };

describe("dates and money", () => {
  it("uses the day in Colombia", () => expect(localDay("2027-01-18T04:59:00.000Z")).toBe("2027-01-17"));
  it("moves across years", () => {
    expect(addMonths("2027-01", -1)).toBe("2026-12");
    expect(addMonths("2026-12", 14)).toBe("2028-02");
  });
  it("keeps the 31st inside short months", () => expect(dueDay("2027-02", 31)).toBe("2027-02-28"));
  it.each(["2027-02-30", "2027-1-1", "ayer", null])("refuses %s as a day", (value) => expect(isDay(value)).toBe(false));
  it.each([[117_400_000, "$1,17 M"], [120_000_000, "$1,2 M"], [100_000_000, "$1 M"], [99_999_900, "$999.999"], [123_456_789_000, "$1.234,56 M"]])(
    "shortens %d to %s", (minor, text) => expect(shortMoney(minor)).toBe(text));
  it("writes a debt with its sign", () => expect(money(-4_590_000)).toBe("-$45.900"));
});

describe("summary", () => {
  it("splits the budget into spent, pending, saved and free", () => {
    const result = summarize(state({
      transactions: [tx("2027-01-18", 28_500), tx("2027-01-03", 100_000, { method: "credit" }), tx("2027-01-04", 50_000, { counts: false }), tx("2026-12-10", 70_000)],
      payments: [internet],
      goals: [{ id: "g", name: "Viaje", icon: "flag", target: 1 }],
      deposits: [{ goalId: "g", month: "2027-01", amount: 20_000_000 }, { goalId: "g", month: "2026-12", amount: 1 }],
    }));
    expect(result).toMatchObject({
      budget: 130_000_000, spent: 12_850_000, credit: 10_000_000, debit: 2_850_000, pending: 9_500_000, saved: 20_000_000,
      left: 97_150_000, free: 87_650_000, spentToday: 2_850_000, previousByNow: 7_000_000,
    });
    // (876.500 + 28.500) over the 14 days left, today included.
    expect(result.dayBudget).toBe(6_400_000);
  });

  it("does not ask for a payment that is marked, or in a past month", () => {
    const marks = [{ paymentId: "p1", month: "2027-01", transactionId: "t", manual: false, day: "2027-01-05", amount: 1 }];
    expect(summarize(state({ payments: [internet], marks })).pending).toBe(0);
    expect(nextPayment(state({ payments: [internet], marks }))?.day).toBe("2027-02-20");
    expect(summarize(state({ payments: [internet], month: "2026-12" })).pending).toBe(0);
  });
});

describe("silence", () => {
  const bank = (days: string[], more = {}) => state({
    bank: { ...state().bank, noticeDays: Object.fromEntries(days.map((day) => [day, 1])), lastNoticeAt: `${days.at(-1)}T17:00:00.000Z`, ...more },
  });
  const daily = ["2027-01-11", "2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15"];

  it("warns after three days without the usual daily notice", () =>
    expect(silence(bank(daily))).toEqual({ since: "2027-01-15", days: 3, usual: 1 }));
  it("waits longer for someone who buys once a week", () =>
    expect(silence(bank(["2026-12-14", "2026-12-21", "2026-12-28", "2027-01-04", "2027-01-11"]))).toBeNull());
  it("starts again after 'no compré nada'", () => {
    expect(silence(bank(daily, { silenceAckAt: "2027-01-18T15:00:00.000Z" }))).toBeNull();
    expect(silence({ ...bank(daily, { silenceAckAt: "2027-01-18T15:00:00.000Z" }), today: "2027-01-21" })).toMatchObject({ days: 6 });
  });
  it("says nothing before the first notice", () => expect(silence(state())).toBeNull());
});

describe("alerts", () => {
  it("asks once for the type of each card, only while it is unknown", () => {
    const rows = [tx("2027-01-05", 10, { method: "card" }), tx("2027-01-06", 10, { method: "card" }), tx("2027-01-08", 10, { method: "card", last4: "9876" }), tx("2027-01-07", 10)];
    expect(alertsOf(state({ transactions: rows })).map((alert) => alert.key)).toEqual(["card:9876", "card:1234"]);
  });
  it("names the purchase that went over the limit", () => {
    const over = tx("2027-01-17", 84_000, { category: "Restaurantes", name: "Asadero" });
    const alerts = alertsOf(state({ transactions: [tx("2027-01-18", 28_500, { category: "Restaurantes" }), over, tx("2027-01-02", 324_300, { category: "Restaurantes" })] }));
    expect(alerts).toMatchObject([{ kind: "over", category: "Restaurantes", amount: 43_680_000, transaction: { name: "Asadero" } }]);
  });
  it("warns from 80 %, and not twice", () => {
    expect(alertsOf(state({ transactions: [tx("2027-01-02", 720_000)] }))).toMatchObject([{ kind: "near" }]);
    expect(alertsOf(state({ transactions: [tx("2027-01-02", 719_999)] }))).toEqual([]);
  });
  it("lists payments due in three days and purchases without a category", () => {
    const current = state({ payments: [internet], transactions: [tx("2027-01-16", 1000, { category: null })] });
    expect(alertsOf(current).map((alert) => alert.kind)).toEqual(["payment", "category"]);
    expect(hasNewAlerts(current)).toBe(true);
    expect(hasNewAlerts({ ...current, user: { ...current.user, alertsSeenAt: "2027-01-18T19:00:00.000Z" } })).toBe(false);
  });
  it("lists on the 31st what is due on the 1st, without saying it is already taken away", () => {
    const payments = [{ ...internet, day: 1, fromMonth: "2027-01" }];
    const paid = { paymentId: "p1", month: "2027-01", transactionId: "t", manual: false, day: "2027-01-01", amount: 1 };
    const last = state({ now: "2027-01-31T14:00:00.000Z", today: "2027-01-31", payments, marks: [paid] });
    const [alert, ...others] = alertsOf(last);
    expect(others).toEqual([]);
    expect(alert).toMatchObject({ key: "payment:2027-02:p1", kind: "payment", payment: { day: "2027-02-01" } });
    expect(paymentText(alert!.payment!, last)).toBe("$95.000.");
    expect(alertsOf({ ...last, marks: [paid, { ...paid, month: "2027-02" }] })).toEqual([]);
  });
});

it("says when a goal is reached", () => {
  expect(goalMonth("2027-01-18", 145_000_000, 29_000_000)).toBe("2027-06");
  expect(goalMonth("2027-01-18", 145_000_000, 0)).toBeNull();
});

describe("loans", () => {
  const loan = (id: string, due: string | null, paid = 0) => ({
    id, person: "Ricardo", amount: 2_400_000, day: "2027-01-10", due, transactionId: null,
    repayments: paid ? [{ id: "r", amount: paid, day: "2027-01-12", transactionId: null }] : [],
  });
  it("reminds from the day the person said, of what is missing", () => {
    const loans = [loan("none", null), loan("later", "2027-01-19"), loan("today", "2027-01-18", 400_000), loan("paid", "2027-01-15", 2_400_000), loan("late", "2027-01-16")];
    expect(openLoans(state({ loans })).map(({ id }) => id)).toEqual(["late", "today", "later", "none"]);
    expect(alertsOf(state({ loans })).map(({ loan, amount }) => [loan!.id, amount]).sort()).toEqual([["late", 2_400_000], ["today", 2_000_000]]);
  });
});
