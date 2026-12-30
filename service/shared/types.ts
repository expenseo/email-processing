export const CATEGORIES = ["Mercado", "Hogar", "Restaurantes", "Transporte", "Salud", "Otros"] as const;
export type Category = (typeof CATEGORIES)[number];
export const isCategory = (value: unknown): value is Category => CATEGORIES.includes(value as Category);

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
  category: Category | null;
  counts: boolean;
  /** Written by hand, so it has no bank notice. */
  manual: boolean;
  review: boolean;
  bank: string | null;
  createdAt: string;
}

export interface Payment {
  id: string;
  name: string;
  amount: number;
  estimated: boolean;
  day: number;
  category: Category | null;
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
  /** From the month before `month` to its end. */
  transactions: Transaction[];
  /** Spent in each of the last twelve months that has any, up to the current one. */
  totals: Record<string, number>;
  /** Limits in force in `month`. Their sum is the budget. */
  limits: Partial<Record<Category, number>>;
  payments: Payment[];
  /** For `month` and the one after. */
  marks: PaymentMark[];
  cards: Card[];
  goals: Goal[];
  deposits: { goalId: string; month: string; amount: number }[];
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
