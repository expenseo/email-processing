import { addMonths, capital, isDay, isMonth, localDay, monthOf, startOfDay } from "../shared/dates";
import { type Category, CATEGORY_ICONS, GOAL_ICONS, MAX_CATEGORIES, MAX_CATEGORY_NAME, sameName } from "../shared/types";
import { handleAuth, sessionUser, signOut } from "./auth";
import type { Env } from "./env";
import { amount, type Body, check, HttpError, readBody, text } from "./http";
import { merchantKey } from "./matching";
import { isPushEndpoint, recentAlerts } from "./push";
import { categoriesOf, findTransactions, loadState, loadTransaction } from "./state";

const INSTRUMENTS = { cash: "cash", debit: "debit_card", credit: "credit_card" } as const;
const isInstrument = (value: unknown): value is keyof typeof INSTRUMENTS => typeof value === "string" && Object.hasOwn(INSTRUMENTS, value);
const thisMonth = () => monthOf(localDay(Date.now()));

/** Noon for a past day, now for today: a hand-written expense only has a date. */
const instantOf = (day: string) =>
  day === localDay(Date.now()) ? new Date().toISOString() : new Date(Date.parse(startOfDay(day)) + 12 * 3_600_000).toISOString();

interface Context {
  env: Env;
  userId: string;
  /** Path parameter. */
  id: string;
  url: URL;
  body: Body;
}

/** Fails with 404 when the row is missing or belongs to someone else. */
async function run(statement: D1PreparedStatement): Promise<void> {
  const { meta } = await statement.run();
  if (!meta.changes) throw new HttpError(404, "Not found");
}

const isOwn = async (env: Env, table: "payments" | "goals" | "loans" | "transactions", userId: string, id: string) => {
  const row = await env.DB.prepare(`SELECT * FROM ${table} WHERE id = ? AND user_id = ?`).bind(id, userId).first<Record<string, any>>();
  if (!row) throw new HttpError(404, "Not found");
  return row;
};

const listCategories = async (env: Env, userId: string) => (await categoriesOf(env, userId).all<Category>()).results;

/** The name of a category the user has. */
async function categoryName(env: Env, userId: string, name: unknown): Promise<string> {
  check(typeof name === "string", "Unknown category");
  const row = await env.DB.prepare("SELECT 1 FROM categories WHERE user_id = ? AND name = ?").bind(userId, name).first();
  check(row, "Unknown category");
  return name;
}

function categoryFields(body: Body, others: Category[]) {
  const name = capital(text(body.name, "name", MAX_CATEGORY_NAME));
  check(CATEGORY_ICONS.includes(body.icon as never), "Unknown icon");
  check(body.limit === 0 || amount(body.limit, "limit"), "limit");
  if (others.some((other) => sameName(other.name, name))) throw new HttpError(409, "There is another category with that name");
  return { name, icon: body.icon as string, limit: body.limit as number };
}

/** Limit in force in a month, for a statement whose first value is the user. */
const LIMIT_IN = (category: string, month: string) => `COALESCE((
  SELECT limit_minor FROM category_limits WHERE user_id = ?1 AND category = ${category} AND from_month <= ${month}
  ORDER BY from_month DESC LIMIT 1), 0)`;

/** From this month on. Nothing is written while the limit stays the same. */
const setLimit = (env: Env, userId: string, category: string, limit: number) =>
  env.DB.prepare(
    `INSERT INTO category_limits (user_id, category, from_month, limit_minor)
     SELECT ?1, ?2, ?3, ?4 WHERE ${LIMIT_IN("?2", "?3")} <> ?4
     ON CONFLICT (user_id, category, from_month) DO UPDATE SET limit_minor = excluded.limit_minor`,
  ).bind(userId, category, thisMonth(), limit);

async function paymentFields(env: Env, userId: string, body: Body) {
  check(Number.isInteger(body.day) && (body.day as number) >= 1 && (body.day as number) <= 31, "day must be from 1 to 31");
  const category = body.category === null ? null : await categoryName(env, userId, body.category);
  return [text(body.name, "name"), amount(body.amount), body.estimated === true ? 1 : 0, body.day as number, category] as const;
}

function goalFields(body: Body) {
  check(GOAL_ICONS.includes(body.icon as never), "Unknown icon");
  return [text(body.name, "name"), body.icon as string, amount(body.target, "target")] as const;
}

function dueDate(value: unknown, from: string): string | null {
  if (value === null) return null;
  check(isDay(value) && value >= from && value < "2100-01-01", "due must be a day after the loan");
  return value;
}

const routes: Record<string, (context: Context) => Promise<unknown>> = {
  async "GET state"({ env, userId, url }) {
    const month = url.searchParams.get("month") ?? thisMonth();
    check(isMonth(month) && month <= thisMonth(), "month must be YYYY-MM and not in the future");
    return loadState(env, userId, month);
  },

  async "GET transactions"({ env, userId, url }) {
    return findTransactions(env, userId, text(url.searchParams.get("q"), "q"));
  },

  async "GET transactions/:id"({ env, userId, id }) {
    const found = await loadTransaction(env, userId, id);
    if (!found) throw new HttpError(404, "Not found");
    return found;
  },

  async "POST transactions"({ env, userId, body }) {
    const { day, method } = body;
    check(isDay(day) && day <= localDay(Date.now()) && day >= "2020-01-01", "day must be a past date");
    check(isInstrument(method), "Unknown method");
    const category = await categoryName(env, userId, body.category);
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO transactions (id, user_id, kind, instrument, amount_minor, currency, counterparty, occurred_at, needs_review, category, counts)
       VALUES (?, ?, 'purchase', ?, ?, 'COP', ?, ?, 0, ?, 1)`,
    ).bind(id, userId, INSTRUMENTS[method], amount(body.amount), body.name ? text(body.name, "name") : category, instantOf(day), category).run();
    return { id };
  },

  async "PATCH transactions/:id"({ env, userId, id, body }) {
    const row = await env.DB.prepare("SELECT counterparty FROM transactions WHERE id = ? AND user_id = ?")
      .bind(id, userId).first<{ counterparty: string }>();
    if (!row) throw new HttpError(404, "Not found");
    if (await env.DB.prepare("SELECT 1 FROM loans WHERE transaction_id = ?").bind(id).first()) throw new HttpError(409, "It is a loan");
    const statements = [];
    if (body.category !== undefined) {
      const category = await categoryName(env, userId, body.category);
      statements.push(env.DB.prepare("UPDATE transactions SET category = ?, counts = 1, needs_review = 0 WHERE id = ?").bind(category, id));
      const key = merchantKey(row.counterparty);
      if (body.always === true && key) {
        statements.push(
          env.DB.prepare(
            `INSERT INTO merchant_rules (user_id, merchant_key, category) VALUES (?, ?, ?)
             ON CONFLICT (user_id, merchant_key) DO UPDATE SET category = excluded.category`,
          ).bind(userId, key, category),
          // Also the earlier ones that were still waiting for a category.
          env.DB.prepare("UPDATE transactions SET category = ? WHERE user_id = ? AND counterparty = ? AND category IS NULL AND counts = 1")
            .bind(category, userId, row.counterparty),
        );
      }
    }
    if (body.counts !== undefined) {
      check(typeof body.counts === "boolean", "counts must be true or false");
      statements.push(env.DB.prepare("UPDATE transactions SET counts = ?, needs_review = 0 WHERE id = ?").bind(body.counts ? 1 : 0, id));
    }
    check(statements.length, "Nothing to change");
    await env.DB.batch(statements);
  },

  /** Only what was written by hand and is not a loan: a bank notice is marked as not counting instead. */
  async "DELETE transactions/:id"({ env, userId, id }) {
    await run(env.DB.prepare(
      "DELETE FROM transactions WHERE id = ? AND user_id = ? AND notice_id IS NULL AND NOT EXISTS (SELECT 1 FROM loans WHERE transaction_id = transactions.id)",
    ).bind(id, userId));
  },

  async "PUT cards/:id"({ env, userId, id, body }) {
    const { type, payDay = null } = body;
    check(/^\d{4}$/.test(id), "The card is its last four digits");
    check(type === "credit" || type === "debit", "type must be credit or debit");
    check(payDay === null || (Number.isInteger(payDay) && (payDay as number) >= 1 && (payDay as number) <= 31), "payDay must be from 1 to 31");
    await env.DB.prepare(
      `INSERT INTO cards (user_id, last4, type, pay_day) VALUES (?, ?, ?, ?)
       ON CONFLICT (user_id, last4) DO UPDATE SET type = excluded.type, pay_day = excluded.pay_day`,
    ).bind(userId, id, type, type === "credit" ? payDay : null).run();
  },

  async "PUT limits"({ env, userId, body }) {
    const limits = Object.entries((body.limits ?? {}) as Body);
    const names = (await listCategories(env, userId)).map((category) => category.name);
    check(limits.length === names.length, "Every category needs a limit");
    for (const [category, limit] of limits) {
      check(names.includes(category), "Unknown category");
      check(limit === 0 || amount(limit, category), "limit");
    }
    await env.DB.batch(limits.map(([category, limit]) =>
      env.DB.prepare(
        `INSERT INTO category_limits (user_id, category, from_month, limit_minor) VALUES (?, ?, ?, ?)
         ON CONFLICT (user_id, category, from_month) DO UPDATE SET limit_minor = excluded.limit_minor`,
      ).bind(userId, category, thisMonth(), limit)));
  },

  async "POST categories"({ env, userId, body }) {
    const all = await listCategories(env, userId);
    check(all.length < MAX_CATEGORIES, `No more than ${MAX_CATEGORIES} categories`);
    const { name, icon, limit } = categoryFields(body, all);
    const id = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO categories (id, user_id, name, icon, position)
         SELECT ?1, ?2, ?3, ?4, COALESCE(MAX(position), 0) + 1 FROM categories WHERE user_id = ?2`,
      ).bind(id, userId, name, icon),
      setLimit(env, userId, name, limit),
    ]);
    return { id, name };
  },

  async "PUT categories/order"({ env, userId, body }) {
    const all = await listCategories(env, userId);
    const ids = Array.isArray(body.ids) ? body.ids : [];
    check(ids.length === all.length && all.every((category) => ids.includes(category.id)), "ids must have every category once");
    await env.DB.batch(ids.map((id, index) => env.DB.prepare("UPDATE categories SET position = ? WHERE id = ?").bind(index, id)));
  },

  /** A new name reaches everything that had the old one. */
  async "PUT categories/:id"({ env, userId, id, body }) {
    const all = await listCategories(env, userId);
    const old = all.find((category) => category.id === id);
    if (!old) throw new HttpError(404, "Not found");
    const { name, icon, limit } = categoryFields(body, all.filter((category) => category !== old));
    const rename = (table: string) =>
      env.DB.prepare(`UPDATE ${table} SET category = ? WHERE user_id = ? AND category = ?`).bind(name, userId, old.name);
    await env.DB.batch([
      env.DB.prepare("UPDATE categories SET name = ?, icon = ? WHERE id = ?").bind(name, icon, id),
      ...(name === old.name ? [] : [
        // An expense written without a place is called like its category.
        env.DB.prepare("UPDATE transactions SET counterparty = ? WHERE user_id = ? AND category = ? AND counterparty = category AND kind = 'purchase' AND notice_id IS NULL")
          .bind(name, userId, old.name),
        ...["transactions", "merchant_rules", "category_limits", "payments"].map(rename),
      ]),
      setLimit(env, userId, name, limit),
    ]);
    return { id, name };
  },

  /** Everything it had goes to another one, limit included, so no month changes its total. */
  async "POST categories/:id/remove"({ env, userId, id, body }) {
    const all = await listCategories(env, userId);
    const old = all.find((category) => category.id === id);
    const target = all.find((category) => category.id === body.moveTo);
    if (!old) throw new HttpError(404, "Not found");
    check(target && target !== old, "moveTo must be another category");
    const move = (table: string) =>
      env.DB.prepare(`UPDATE ${table} SET category = ? WHERE user_id = ? AND category = ?`).bind(target.name, userId, old.name);
    await env.DB.batch([
      ...["transactions", "merchant_rules", "payments"].map(move),
      env.DB.prepare(
        `INSERT INTO category_limits (user_id, category, from_month, limit_minor)
         SELECT ?1, ?3, months.month, ${LIMIT_IN("?2", "months.month")} + ${LIMIT_IN("?3", "months.month")}
         FROM (SELECT DISTINCT from_month AS month FROM category_limits WHERE user_id = ?1 AND category IN (?2, ?3)) AS months WHERE true
         ON CONFLICT (user_id, category, from_month) DO UPDATE SET limit_minor = excluded.limit_minor`,
      ).bind(userId, old.name, target.name),
      env.DB.prepare("DELETE FROM category_limits WHERE user_id = ? AND category = ?").bind(userId, old.name),
      env.DB.prepare("DELETE FROM categories WHERE id = ?").bind(id),
    ]);
  },

  async "POST payments"({ env, userId, body }) {
    const id = crypto.randomUUID();
    const month = thisMonth();
    await env.DB.prepare(
      `INSERT INTO payments (id, user_id, name, amount_minor, estimated, day, category, from_month, until_month)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(id, userId, ...await paymentFields(env, userId, body), month, body.repeats === false ? month : null).run();
    return { id };
  },

  async "PUT payments/:id"({ env, userId, id, body }) {
    const payment = await isOwn(env, "payments", userId, id);
    await env.DB.prepare(
      "UPDATE payments SET name = ?, amount_minor = ?, estimated = ?, day = ?, category = ?, until_month = ? WHERE id = ?",
    ).bind(...await paymentFields(env, userId, body), body.repeats === false ? (payment.until_month ?? thisMonth()) : null, id).run();
  },

  /** Stops asking for it from this month on. Months already paid keep it. */
  async "DELETE payments/:id"({ env, userId, id }) {
    await isOwn(env, "payments", userId, id);
    const month = thisMonth();
    const paid = await env.DB.prepare("SELECT 1 FROM payment_marks WHERE payment_id = ? AND month = ?").bind(id, month).first();
    await env.DB.prepare("UPDATE payments SET until_month = ? WHERE id = ?").bind(paid ? month : addMonths(month, -1), id).run();
  },

  /**
   * Marking a payment writes its transaction, so what is spent goes up by what
   * stops being pending. If the bank notice arrives later, it takes its place.
   */
  async "PUT payments/:id/paid"({ env, userId, id, body }) {
    const payment = await isOwn(env, "payments", userId, id);
    const { month, paid } = body;
    check(isMonth(month) && month === thisMonth(), "month must be the current one");
    check(typeof paid === "boolean", "paid must be true or false");
    const mark = await env.DB.prepare("SELECT transaction_id FROM payment_marks WHERE payment_id = ? AND month = ?")
      .bind(id, month).first<{ transaction_id: string }>();
    if (paid === (mark !== null)) return;
    if (mark) {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM payment_marks WHERE payment_id = ? AND month = ?").bind(id, month),
        env.DB.prepare("DELETE FROM transactions WHERE id = ? AND notice_id IS NULL").bind(mark.transaction_id),
      ]);
      return;
    }
    const transactionId = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO transactions (id, user_id, kind, instrument, amount_minor, currency, counterparty, occurred_at, needs_review, category, counts)
         VALUES (?, ?, 'payment', 'account', ?, 'COP', ?, ?, 0, ?, 1)`,
      ).bind(transactionId, userId, payment.amount_minor, payment.name, new Date().toISOString(), payment.category),
      env.DB.prepare("INSERT INTO payment_marks (payment_id, month, transaction_id) VALUES (?, ?, ?)").bind(id, month, transactionId),
    ]);
  },

  async "POST goals"({ env, userId, body }) {
    const id = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO goals (id, user_id, name, icon, target_minor) VALUES (?, ?, ?, ?, ?)")
      .bind(id, userId, ...goalFields(body)).run();
    return { id };
  },

  async "PUT goals/:id"({ env, userId, id, body }) {
    await run(env.DB.prepare("UPDATE goals SET name = ?, icon = ?, target_minor = ? WHERE id = ? AND user_id = ?").bind(...goalFields(body), id, userId));
  },

  async "DELETE goals/:id"({ env, userId, id }) {
    await run(env.DB.prepare("UPDATE goals SET archived_at = ? WHERE id = ? AND user_id = ?").bind(new Date().toISOString(), id, userId));
  },

  async "POST goals/:id/deposits"({ env, userId, id, body }) {
    await isOwn(env, "goals", userId, id);
    const depositId = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO goal_deposits (id, goal_id, month, amount_minor) VALUES (?, ?, ?, ?)")
      .bind(depositId, id, thisMonth(), amount(body.amount)).run();
    return { id: depositId };
  },

  async "DELETE deposits/:id"({ env, userId, id }) {
    await run(env.DB.prepare("DELETE FROM goal_deposits WHERE id = ? AND goal_id IN (SELECT id FROM goals WHERE user_id = ?)").bind(id, userId));
  },

  /** From a movement, which stops counting, or by hand. */
  async "POST loans"({ env, userId, body }) {
    const id = crypto.randomUUID();
    const person = text(body.person, "person");
    if (body.transactionId === undefined) {
      const { day } = body;
      check(isDay(day) && day <= localDay(Date.now()) && day >= "2020-01-01", "day must be a past date");
      await env.DB.prepare("INSERT INTO loans (id, user_id, person, amount_minor, day, due_day) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(id, userId, person, amount(body.amount), day, dueDate(body.due, day)).run();
      return { id };
    }
    check(typeof body.transactionId === "string", "transactionId");
    const row = await isOwn(env, "transactions", userId, body.transactionId);
    check(row.kind !== "income" && row.kind !== "refund", "Money that came in is not a loan");
    if (await env.DB.prepare("SELECT 1 FROM loans WHERE transaction_id = ?").bind(row.id).first()) throw new HttpError(409, "It is already a loan");
    const day = localDay(row.occurred_at);
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO loans (id, user_id, person, amount_minor, day, due_day, transaction_id, counted) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      ).bind(id, userId, person, row.amount_minor, day, dueDate(body.due, day), row.id, row.counts),
      env.DB.prepare("UPDATE transactions SET counts = 0, needs_review = 0 WHERE id = ?").bind(row.id),
      // The payment it had settled is due again.
      env.DB.prepare("DELETE FROM payment_marks WHERE transaction_id = ?").bind(row.id),
    ]);
    return { id };
  },

  async "PUT loans/:id"({ env, userId, id, body }) {
    const loan = await isOwn(env, "loans", userId, id);
    await env.DB.prepare("UPDATE loans SET person = ?, due_day = ? WHERE id = ?")
      .bind(text(body.person, "person"), dueDate(body.due, loan.day), id).run();
  },

  /** It was not a loan: its movement counts again as it did before. */
  async "DELETE loans/:id"({ env, userId, id }) {
    const loan = await isOwn(env, "loans", userId, id);
    await env.DB.batch([
      env.DB.prepare("UPDATE transactions SET counts = ? WHERE id = ? AND reversed_by IS NULL").bind(loan.counted, loan.transaction_id),
      env.DB.prepare("DELETE FROM loans WHERE id = ?").bind(id),
    ]);
  },

  /** With the income it arrived in, or an amount for what came another way. */
  async "POST loans/:id/repayments"({ env, userId, id, body }) {
    const loan = await isOwn(env, "loans", userId, id);
    const paid = await env.DB.prepare("SELECT COALESCE(SUM(amount_minor), 0) AS total FROM loan_repayments WHERE loan_id = ?")
      .bind(id).first<{ total: number }>();
    const missing = loan.amount_minor - paid!.total;
    check(missing > 0, "It is already paid");
    let [value, day, transactionId]: [number, string, string | null] = [0, localDay(Date.now()), null];
    if (body.transactionId === undefined) {
      value = amount(body.amount);
      check(value <= missing, "It is more than what is missing");
    } else {
      check(typeof body.transactionId === "string", "transactionId");
      const row = await isOwn(env, "transactions", userId, body.transactionId);
      check(row.kind === "income", "Only money that came in pays a loan");
      if (await env.DB.prepare("SELECT 1 FROM loan_repayments WHERE transaction_id = ?").bind(row.id).first()) throw new HttpError(409, "It already pays a loan");
      [value, day, transactionId] = [Math.min(row.amount_minor, missing), localDay(row.occurred_at), row.id];
    }
    const repaymentId = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO loan_repayments (id, loan_id, amount_minor, day, transaction_id) VALUES (?, ?, ?, ?, ?)")
      .bind(repaymentId, id, value, day, transactionId).run();
    return { id: repaymentId };
  },

  async "DELETE repayments/:id"({ env, userId, id }) {
    await run(env.DB.prepare("DELETE FROM loan_repayments WHERE id = ? AND loan_id IN (SELECT id FROM loans WHERE user_id = ?)").bind(id, userId));
  },

  async "PUT prefs"({ env, userId, body }) {
    const values = ["over", "near", "payment", "purchase"].map((name) => {
      check(typeof body[name] === "boolean", `${name} must be true or false`);
      return body[name] ? 1 : 0;
    });
    await env.DB.prepare("UPDATE users SET notify_over = ?, notify_near = ?, notify_payment = ?, notify_purchase = ? WHERE id = ?")
      .bind(...values, userId).run();
  },

  async "POST alerts/seen"({ env, userId }) {
    await env.DB.prepare("UPDATE users SET alerts_seen_at = ? WHERE id = ?").bind(new Date().toISOString(), userId).run();
  },

  /** "No compré nada": the silence of the bank is normal. */
  async "POST silence"({ env, userId }) {
    await env.DB.prepare("UPDATE users SET silence_ack_at = ? WHERE id = ?").bind(new Date().toISOString(), userId).run();
  },

  async "PUT push"({ env, userId, url, body }) {
    check(isPushEndpoint(body.endpoint), "Unknown push service");
    await env.DB.prepare(
      `INSERT INTO push_subscriptions (endpoint, user_id, origin) VALUES (?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, origin = excluded.origin`,
    ).bind(body.endpoint, userId, url.origin).run();
  },

  async "GET push"({ env, userId }) {
    return recentAlerts(env, userId);
  },
};

function find(method: string, path: string) {
  const parts = path.split("/");
  const exact = routes[`${method} ${path}`];
  if (exact) return { handler: exact, id: "" };
  const [collection, id = "", ...rest] = parts;
  const handler = routes[[`${method} ${collection}/:id`, ...rest].join("/")];
  return handler && id ? { handler, id } : null;
}

export async function handleApi(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.slice("/api/".length);
  try {
    let body: Body = {};
    if (request.method !== "GET") {
      // Together with the SameSite cookie, keeps other sites from acting for the user.
      if (request.headers.get("origin") !== url.origin) throw new HttpError(403, "Wrong origin");
      if (request.method !== "DELETE") body = await readBody(request);
    }
    if (path === "auth/logout" && request.method === "POST") return await signOut(request, env);
    if (path.startsWith("auth/") && request.method === "POST") return await handleAuth(path.slice(5), request, env, body);

    const userId = await sessionUser(request, env);
    if (!userId) throw new HttpError(401, "Sign in first");
    const route = find(request.method, path);
    if (!route) throw new HttpError(404, "Not found");
    const result = await route.handler({ env, userId, id: route.id, url, body });
    return Response.json(result ?? { ok: true }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status });
    console.error("request failed", request.method, path, error);
    return Response.json({ error: "Something failed" }, { status: 500 });
  }
}
