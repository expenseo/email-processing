export const CATEGORY_ICONS = [
  "cart", "bag", "shirt", "gift", "fork", "coffee", "glass", "house", "bulb", "wrench", "phone", "laptop", "car", "bus", "fuel",
  "plane", "heart", "pill", "dumbbell", "scissors", "smile", "paw", "leaf", "book", "ticket", "music", "game", "shield", "receipt", "dots",
] as const;
export type CategoryIcon = (typeof CATEGORY_ICONS)[number];
/** More than these do not fit in the charts. */
export const MAX_CATEGORIES = 20;
export const MAX_CATEGORY_NAME = 24;

/** Every user has their own. Movements, payments and limits refer to them by name. */
export interface Category {
  id: string;
  name: string;
  icon: CategoryIcon;
}
/** Same for two names that only differ in capitals or accents. */
export const sameName = (a: string, b: string) => plain(a) === plain(b);
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim().toLowerCase();

export type Kind = "purchase" | "withdrawal" | "transfer" | "payment" | "income" | "refund";
/** "card" until the user says whether it is credit or debit. */
export type Method = "credit" | "debit" | "cash" | "card";

export const GOAL_ICONS = ["flag", "shield", "laptop", "house", "car", "heart"] as const;
export type GoalIcon = (typeof GOAL_ICONS)[number];

/** Every amount is in cents. Every day and month is local to Colombia. */
export interface Transaction {
  id: string;
  day: string;
  time: string;
  name: string;
  kind: Kind;
  method: Method;
  last4: string | null;
  amount: number;
  category: string | null;
  counts: boolean;
  /** Written by hand, so it has no bank notice. */
  manual: boolean;
  review: boolean;
  /** The bank gave the money back. The user may still choose to count it. */
  reversed: boolean;
  bank: string | null;
  createdAt: string;
  /** The loan it gave, or the one it paid back when it is money that came in. */
  loan: { id: string; person: string } | null;
}

/** Money lent to someone. It never counts in the budget. */
export interface Loan {
  id: string;
  person: string;
  amount: number;
  day: string;
  /** Day the person said they would pay. */
  due: string | null;
  transactionId: string | null;
  repayments: { id: string; amount: number; day: string; transactionId: string | null }[];
}

export interface Payment {
  id: string;
  name: string;
  amount: number;
  estimated: boolean;
  day: number;
  category: string | null;
  repeats: boolean;
  fromMonth: string;
  untilMonth: string | null;
}

export interface PaymentMark {
  paymentId: string;
  month: string;
  transactionId: string;
  /** The user marked it; otherwise a bank notice did. */
  manual: boolean;
  day: string;
  amount: number;
}

export interface Card {
  last4: string;
  type: "credit" | "debit";
  payDay: number | null;
}

export interface Goal {
  id: string;
  name: string;
  icon: GoalIcon;
  target: number;
}

export interface Prefs {
  over: boolean;
  near: boolean;
  payment: boolean;
  purchase: boolean;
}

export interface State {
  now: string;
  today: string;
  /** Month on screen. */
  month: string;
  user: { name: string; prefs: Prefs; pushKey: string | null; alertsSeenAt: string | null };
  categories: Category[];
  /** From the month before `month` to its end. */
  transactions: Transaction[];
  /** Spent in each of the last twelve months that has any, up to the current one. */
  totals: Record<string, number>;
  /** Limits in force in `month`. Their sum is the budget. */
  limits: Record<string, number>;
  payments: Payment[];
  /** For `month` and the one after. */
  marks: PaymentMark[];
  cards: Card[];
  goals: Goal[];
  deposits: { goalId: string; month: string; amount: number }[];
  /** All of them, newest first. */
  loans: Loan[];
  bank: {
    address: string | null;
    /** Local days with bank mail in the last 60 days, with how many arrived. */
    noticeDays: Record<string, number>;
    lastNoticeAt: string | null;
    silenceAckAt: string | null;
    /** Google is waiting for the user to confirm the forwarding address. */
    confirmation: { url: string; requestedBy: string | null; receivedAt: string } | null;
  };
}
