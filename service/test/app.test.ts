import { createExecutionContext, env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, addMonths, localDay, monthOf } from "../shared/dates";
import type { State } from "../shared/types";
import { googleConfirmation } from "../src/email";
import { sha256Hex } from "../src/hash";
import worker from "../src/index";
import { matchPayment } from "../src/matching";
import { processNotice } from "../src/notices";
import { isPushEndpoint, publicKey, pushAlerts } from "../src/push";
import { declinedPurchase, purchase, received, sent } from "./fixtures/bbva";

const ORIGIN = "https://expenseo.example";
const TOKEN = { ana: "a".repeat(64), luis: "b".repeat(64) };
const today = localDay(Date.now());
const month = monthOf(today);

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("INSERT INTO users (id, name) VALUES ('ana', 'Ana'), ('luis', 'Luis')"),
    ...(await Promise.all(Object.entries(TOKEN).map(async ([user, token]) =>
      env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, '2099-01-01')").bind(await sha256Hex(token), user)))),
  ]);
});
afterEach(() => vi.restoreAllMocks());

async function api(method: string, path: string, body?: unknown, { user = "ana", origin = ORIGIN }: { user?: "ana" | "luis" | null; origin?: string } = {}) {
  const headers: Record<string, string> = { origin };
  if (user) headers.cookie = `other=1; __Host-session=${TOKEN[user]}`;
  const request = new Request(`${ORIGIN}/api/${path}`, { method, headers, body: method === "GET" || method === "DELETE" ? undefined : JSON.stringify(body ?? {}) });
  const response = await worker.fetch(request as never, env, createExecutionContext());
  return { status: response.status, data: (await response.json()) as any };
}
const state = async (user: "ana" | "luis" = "ana") => (await api("GET", "state", undefined, { user })).data as State;

/** A bank notice for a purchase made today. */
const notice = (counterparty: string, pesos: string, { verified = true, id = counterparty + pesos } = {}) =>
  processNotice(env, {
    userId: "ana", source: "email", dedupeSeed: id, sender: "BBVA@bbvanet.com.co", subject: purchase.subject, senderVerified: verified,
    receivedAt: new Date().toISOString(),
    body: purchase.body.replace("Tienda ejemplo*sr uno", counterparty).replace("45,900.00", pesos).replace("2026-12-28", today).replace("22:15", "00:01"),
  });

/** BBVA sends the same mail for a purchase that failed and for a charge it gives back. */
const declined = (counterparty: string, pesos: string, { verified = true, time = "00:20", last4 = "1234" } = {}) =>
  processNotice(env, {
    userId: "ana", source: "email", dedupeSeed: `declined ${counterparty}${pesos}${time}`, sender: "BBVA@bbvanet.com.co",
    subject: declinedPurchase.subject, senderVerified: verified, receivedAt: new Date().toISOString(),
    body: declinedPurchase.body.replace("Tienda ejemplo", counterparty).replace("3,500.00", pesos).replace("2026-12-28", today)
      .replace("12:05", time).replace("*1234", `*${last4}`),
  });

const expense = { amount: 1_710_000, method: "cash", category: "Transporte", day: today, name: "Taxi" };
const bill = { name: "Internet", amount: 9_500_000, estimated: false, day: 20, category: "Hogar", repeats: true };

describe("access", () => {
  it("needs a session", async () => {
    expect((await api("GET", "state", undefined, { user: null })).status).toBe(401);
    await env.DB.prepare("UPDATE sessions SET expires_at = '2020-01-01'").run();
    expect((await api("GET", "state")).status).toBe(401);
  });
  it("refuses changes from another site", async () =>
    expect((await api("POST", "transactions", expense, { origin: "https://evil.example" })).status).toBe(403));
  it("ends the session when signing out", async () => {
    expect((await api("POST", "auth/logout")).status).toBe(200);
    expect((await api("GET", "state")).status).toBe(401);
  });
  it("needs an invitation to create a passkey, and it expires", async () => {
    await env.DB.prepare("INSERT INTO invites VALUES (?, 'ana', '2099-01-01'), (?, 'ana', '2020-01-01')").bind(await sha256Hex("good"), await sha256Hex("old")).run();
    expect((await api("POST", "auth/invite", { token: "good" }, { user: null })).data).toEqual({ name: "Ana" });
    expect((await api("POST", "auth/register/options", { token: "good", name: "Ana" }, { user: null })).data).toMatchObject({ rp: { id: "expenseo.example" } });
    for (const token of ["old", "none", undefined]) expect((await api("POST", "auth/register/options", { token, name: "Ana" }, { user: null })).status).toBe(404);
  });
  it("does not accept a made-up passkey", async () => {
    expect((await api("POST", "auth/login", { response: { id: "x" } }, { user: null })).status).toBe(401);
    expect((await api("POST", "auth/login", {}, { user: null })).status).toBe(400);
  });
  it("keeps users apart", async () => {
    const transaction = (await api("POST", "transactions", expense)).data.id;
    const payment = (await api("POST", "payments", bill)).data.id;
    const goal = (await api("POST", "goals", { name: "Viaje", icon: "flag", target: 100 })).data.id;
    const luis = { user: "luis" } as const;
    const attempts = [
      ["GET", `transactions/${transaction}`], ["PATCH", `transactions/${transaction}`, { counts: false }], ["DELETE", `transactions/${transaction}`],
      ["PUT", `payments/${payment}`, bill], ["PUT", `payments/${payment}/paid`, { month, paid: true }], ["DELETE", `payments/${payment}`],
      ["PUT", `goals/${goal}`, { name: "x", icon: "flag", target: 1 }], ["POST", `goals/${goal}/deposits`, { amount: 1 }], ["DELETE", `goals/${goal}`],
    ] as const;
    for (const [method, path, body] of attempts) expect([path, (await api(method, path, body, luis)).status]).toEqual([path, 404]);
    expect(await state("luis")).toMatchObject({ transactions: [], payments: [], goals: [] });
    expect(await state()).toMatchObject({ transactions: [{ counts: true }], payments: [{ name: "Internet" }], goals: [{ name: "Viaje" }] });
  });
});

describe("expenses", () => {
  it("adds one by hand and deletes it", async () => {
    const { id } = (await api("POST", "transactions", expense)).data;
    expect((await state()).transactions).toMatchObject([{ name: "Taxi", day: today, method: "cash", amount: 1_710_000, manual: true, counts: true }]);
    expect((await state()).totals).toEqual({ [month]: 1_710_000 });
    expect((await api("DELETE", `transactions/${id}`)).status).toBe(200);
    expect((await state()).transactions).toEqual([]);
  });
  it.each([{ amount: 0 }, { amount: 1.5 }, { method: "toString" }, { category: "Viajes" }, { day: addDays(today, 1) }, { day: "2026-02-31" }, { name: "x".repeat(61) }])(
    "refuses %j", async (change) => expect((await api("POST", "transactions", { ...expense, ...change })).status).toBe(400));

  it("remembers the category of a place, also when the bank writes it differently", async () => {
    await notice("Café Río", "10,000.00");
    const { id } = (await state()).transactions[0]!;
    await api("PATCH", `transactions/${id}`, { category: "Restaurantes", always: true });
    await notice("CAFE RIO", "12,000.00");
    expect((await state()).transactions.map((row) => row.category)).toEqual(["Restaurantes", "Restaurantes"]);
  });
  it("shows the bank's words and does not delete them", async () => {
    await notice("Tienda", "10,000.00");
    const { id } = (await state()).transactions[0]!;
    expect((await api("GET", `transactions/${id}`)).data.notice).toContain("Establecimiento: Tienda");
    expect((await api("DELETE", `transactions/${id}`)).status).toBe(404);
    await api("PATCH", `transactions/${id}`, { counts: false });
    expect(await state()).toMatchObject({ transactions: [{ counts: false }], totals: {} });
  });
  it("separates credit once the user says what the card is", async () => {
    await notice("Tienda", "10,000.00");
    expect((await state()).transactions[0]!.method).toBe("card");
    await api("PUT", "cards/1234", { type: "credit", payDay: 5 });
    expect(await state()).toMatchObject({ transactions: [{ method: "credit" }], cards: [{ last4: "1234", type: "credit", payDay: 5 }] });
  });
  it("finds by name and treats % as text", async () => {
    await api("POST", "transactions", expense);
    expect((await api("GET", "transactions?q=tax")).data).toHaveLength(1);
    expect((await api("GET", "transactions?q=%25")).data).toHaveLength(0);
  });
});

describe("reversed purchases", () => {
  it("stops counting a charge the bank gives back, and keeps the final one", async () => {
    await notice("Uber rides*dl", "16,000.00");
    await notice("Uber rides*dl", "20,000.00");
    await declined("UBER RIDES*DL", "16,000.00");
    const { transactions, totals } = await state();
    expect(totals).toEqual({ [month]: 2_000_000 });
    expect(transactions.map(({ amount, counts, reversed }) => ({ amount, counts, reversed })).sort((a, b) => a.amount - b.amount))
      .toEqual([{ amount: 1_600_000, counts: false, reversed: true }, { amount: 2_000_000, counts: true, reversed: false }]);
  });
  it("undoes one of two equal charges per notice", async () => {
    await notice("Uber", "16,000.00", { id: "1" });
    await notice("Uber", "16,000.00", { id: "2" });
    await declined("Uber", "16,000.00");
    expect((await state()).totals).toEqual({ [month]: 1_600_000 });
    await declined("Uber", "16,000.00", { time: "00:21" });
    expect((await state()).totals).toEqual({});
  });
  it.each([
    ["another amount", "Uber", "16,001.00", {}],
    ["another place", "Rappi", "16,000.00", {}],
    ["another card", "Uber", "16,000.00", { last4: "9876" }],
    ["an attempt before it", "Uber", "16,000.00", { time: "00:00" }],
    ["an attempt hours later", "Uber", "16,000.00", { time: "03:02" }],
    ["an unverified notice", "Uber", "16,000.00", { verified: false }],
  ])("keeps the purchase after %s", async (_, counterparty, pesos, options) => {
    await notice("Uber", "16,000.00");
    expect(await declined(counterparty, pesos, options)).toMatchObject({ status: "declined" });
    expect(await state()).toMatchObject({ totals: { [month]: 1_600_000 }, transactions: [{ counts: true, reversed: false }] });
  });
  it("leaves the payment it had settled as unpaid", async () => {
    await api("POST", "payments", bill);
    await notice("Internet", "95,000.00");
    expect((await state()).marks).toHaveLength(1);
    await declined("Internet", "95,000.00");
    expect(await state()).toMatchObject({ marks: [], totals: {} });
  });
  it("lets the user count it anyway", async () => {
    await notice("Uber", "16,000.00");
    await declined("Uber", "16,000.00");
    const { id } = (await state()).transactions[0]!;
    await api("PATCH", `transactions/${id}`, { counts: true });
    expect((await state()).totals).toEqual({ [month]: 1_600_000 });
  });
});

describe("payments", () => {
  const add = async (change = {}) => (await api("POST", "payments", { ...bill, ...change })).data.id as string;

  it("counts a payment once: marked by hand, then confirmed by the bank", async () => {
    const id = await add();
    await api("PUT", `payments/${id}/paid`, { month, paid: true });
    await api("PUT", `payments/${id}/paid`, { month, paid: true });
    expect((await state()).totals).toEqual({ [month]: 9_500_000 });
    await notice("INTERNET HOGAR SA", "94,000.00");
    expect(await state()).toMatchObject({
      totals: { [month]: 9_400_000 }, marks: [{ paymentId: id, manual: false }], transactions: [{ name: "INTERNET HOGAR SA", category: "Hogar" }],
    });
  });
  it("undoes a mark", async () => {
    const id = await add();
    await api("PUT", `payments/${id}/paid`, { month, paid: true });
    await api("PUT", `payments/${id}/paid`, { month, paid: false });
    expect(await state()).toMatchObject({ totals: {}, marks: [], transactions: [] });
  });
  it("does not trust an unverified notice to settle one", async () => {
    await add();
    await notice("Internet", "95,000.00", { verified: false });
    expect(await state()).toMatchObject({ marks: [], transactions: [{ review: true }] });
  });
  it("only settles one payment per notice, and does not repeat the paid one", async () => {
    await add();
    await notice("Internet", "95,000.00", { id: "1" });
    await notice("Internet", "95,000.00", { id: "2" });
    expect(await state()).toMatchObject({ marks: [{}], totals: { [month]: 19_000_000 } });
  });
  it("stops from this month on, and keeps the history", async () => {
    const id = await add();
    await env.DB.prepare("UPDATE payments SET from_month = ?").bind(addMonths(month, -2)).run();
    await api("DELETE", `payments/${id}`);
    expect((await state()).payments).toMatchObject([{ untilMonth: addMonths(month, -1) }]);
  });

  const candidate = { id: "p", name: "Gimnasio", amount_minor: 11_000_000, estimated: 0, day: 15, merchant_key: null, category: null };
  it.each([
    ["the same name", {}, "gimnasio norte", 11_000_000, "2027-01-28", "p"],
    ["the same name but another amount", {}, "gimnasio norte", 2_000_000, "2027-01-15", undefined],
    ["the exact amount near its day", {}, "smart sas", 11_000_000, "2027-01-17", "p"],
    ["the exact amount far from its day", {}, "smart sas", 11_000_000, "2027-01-28", undefined],
    ["an estimate by amount alone", { estimated: 1 }, "smart sas", 11_000_000, "2027-01-15", undefined],
    ["a place already known", { merchant_key: "smart sas" }, "smart sas", 13_000_000, "2027-01-28", "p"],
  ])("matches %s", (_name, change, key, cents, day, expected) =>
    expect(matchPayment([{ ...candidate, ...change }], key, cents, day, "2027-01")?.id).toBe(expected));
});

it("does not count paying the credit card again", async () => {
  await processNotice(env, {
    userId: "ana", source: "email", dedupeSeed: "pse", sender: "BBVA@bbvanet.com.co", subject: "BBVA Net - Pagos PSE", senderVerified: true,
    receivedAt: new Date().toISOString(),
    body: `Cuenta terminada en: *5678 Fecha de la operación: ${today} Establecimiento: PAGO TARJETA DE CRÉDITO Valor: $300,000.00 Hora: 00:01`,
  });
  expect(await state()).toMatchObject({ transactions: [{ kind: "payment", counts: false }], totals: {} });
});

describe("budget and savings", () => {
  const limits = { Mercado: 90_000_000, Hogar: 0, Restaurantes: 0, Transporte: 0, Salud: 0, Otros: 0 };
  it("keeps the limits of earlier months", async () => {
    await env.DB.prepare("INSERT INTO category_limits VALUES ('ana', 'Mercado', ?, 50)").bind(addMonths(month, -3)).run();
    await api("PUT", "limits", { limits });
    expect((await state()).limits.Mercado).toBe(90_000_000);
    expect((await api("GET", `state?month=${addMonths(month, -1)}`)).data.limits).toEqual({ Mercado: 50 });
  });
  it("needs every category", async () => expect((await api("PUT", "limits", { limits: { Mercado: 1 } })).status).toBe(400));
  it("adds and takes back a deposit", async () => {
    const goal = (await api("POST", "goals", { name: "Viaje", icon: "flag", target: 400_000_000 })).data.id;
    const deposit = (await api("POST", `goals/${goal}/deposits`, { amount: 29_000_000 })).data.id;
    expect((await state()).deposits).toEqual([{ goalId: goal, month, amount: 29_000_000 }]);
    expect((await api("DELETE", `deposits/${deposit}`, undefined, { user: "luis" })).status).toBe(404);
    await api("DELETE", `deposits/${deposit}`);
    expect((await state()).deposits).toEqual([]);
  });
});

describe("categories", () => {
  const pets = { name: "Mascotas", icon: "paw", limit: 20_000_000 };
  const idOf = async (name: string, user: "ana" | "luis" = "ana") => (await state(user)).categories.find((category) => category.name === name)!.id;

  it("starts with six and adds one to the end, with its limit", async () => {
    const { data } = await api("POST", "categories", { ...pets, name: "  mascotas " });
    expect(data.name).toBe("Mascotas");
    const { categories, limits } = await state();
    expect(categories.map((category) => category.name)).toEqual(["Mercado", "Hogar", "Restaurantes", "Transporte", "Salud", "Otros", "Mascotas"]);
    expect(limits).toEqual({ Mascotas: 20_000_000 });
    expect((await api("POST", "transactions", { ...expense, category: "Mascotas" })).status).toBe(200);
    expect((await state("luis")).categories).toHaveLength(6);
  });
  it.each([[{ name: "" }, 400], [{ name: "x".repeat(25) }, 400], [{ icon: "toString" }, 400], [{ limit: -1 }, 400], [{ limit: undefined }, 400], [{ name: "SALÚD" }, 409]])(
    "refuses %j", async (change, status) => {
      expect((await api("POST", "categories", { ...pets, ...change })).status).toBe(status);
      expect((await api("PUT", `categories/${await idOf("Hogar")}`, { ...pets, ...change })).status).toBe(status);
    });
  it("stops at twenty", async () => {
    for (let index = 0; index < 14; index++) expect((await api("POST", "categories", { ...pets, name: `C${index}` })).status).toBe(200);
    expect((await api("POST", "categories", pets)).status).toBe(400);
  });

  it("carries a new name to movements, rules, payments and every limit", async () => {
    await env.DB.prepare("INSERT INTO category_limits VALUES ('ana', 'Hogar', ?, 50), ('luis', 'Hogar', ?, 70)").bind(addMonths(month, -3), month).run();
    await api("POST", "payments", bill);
    await api("POST", "transactions", { ...expense, category: "Hogar", name: "" });
    await notice("Ferretería", "10,000.00");
    const shop = (await state()).transactions.find((row) => row.name === "Ferretería")!;
    await api("PATCH", `transactions/${shop.id}`, { category: "Hogar", always: true });
    await api("PUT", `categories/${await idOf("Hogar")}`, { name: "Casa", icon: "bulb", limit: 50 });
    await notice("Ferretería", "12,000.00");
    const after = await state();
    expect(after.transactions.map((row) => [row.name, row.category]).sort()).toEqual([["Casa", "Casa"], ["Ferretería", "Casa"], ["Ferretería", "Casa"]]);
    expect(after.payments[0]!.category).toBe("Casa");
    expect(after.categories[1]).toMatchObject({ name: "Casa", icon: "bulb" });
    expect(after.limits).toEqual({ Casa: 50 });
    expect((await api("GET", `state?month=${addMonths(month, -1)}`)).data.limits).toEqual({ Casa: 50 });
    expect((await state("luis")).limits).toEqual({ Hogar: 70 });
  });
  it("changes a limit from this month on", async () => {
    await env.DB.prepare("INSERT INTO category_limits VALUES ('ana', 'Hogar', ?, 50)").bind(addMonths(month, -3)).run();
    await api("PUT", `categories/${await idOf("Hogar")}`, { name: "hogar", icon: "house", limit: 0 });
    expect((await state()).limits).toEqual({ Hogar: 0 });
    expect((await api("GET", `state?month=${addMonths(month, -1)}`)).data.limits).toEqual({ Hogar: 50 });
  });

  it("removes one by moving all it had, without changing the budget of any month", async () => {
    const [first, middle] = [addMonths(month, -3), addMonths(month, -1)];
    await env.DB.prepare("INSERT INTO category_limits VALUES ('ana', 'Hogar', ?, 50), ('ana', 'Hogar', ?, 80), ('ana', 'Otros', ?, 7), ('luis', 'Hogar', ?, 70)")
      .bind(first, month, middle, first).run();
    await api("POST", "payments", bill);
    await api("POST", "transactions", { ...expense, category: "Hogar" });
    const removed = await api("POST", `categories/${await idOf("Hogar")}/remove`, { moveTo: await idOf("Otros") });
    expect(removed.status).toBe(200);
    expect(await state()).toMatchObject({ transactions: [{ category: "Otros" }], payments: [{ category: "Otros" }], categories: { length: 5 } });
    const limits = async (wanted: string) => (await api("GET", `state?month=${wanted}`)).data.limits;
    expect([await limits(first), await limits(addMonths(month, -2)), await limits(middle), await limits(month)])
      .toEqual([{ Otros: 50 }, { Otros: 50 }, { Otros: 57 }, { Otros: 87 }]);
    expect((await state("luis"))).toMatchObject({ limits: { Hogar: 70 }, categories: { length: 6 } });
  });
  it("keeps the order the user chose, with a new one at the end", async () => {
    const ids = (await state()).categories.map((category) => category.id).reverse();
    expect((await api("PUT", "categories/order", { ids })).status).toBe(200);
    await api("POST", "categories", pets);
    expect((await state()).categories.map((category) => category.name)).toEqual(["Otros", "Salud", "Transporte", "Restaurantes", "Hogar", "Mercado", "Mascotas"]);
    const theirs = (await state("luis")).categories.map((category) => category.id);
    for (const wrong of [ids, [...ids, ids[0]], theirs, undefined]) expect((await api("PUT", "categories/order", { ids: wrong })).status).toBe(400);
    expect((await state("luis")).categories[0]!.name).toBe("Mercado");
  });
  it("needs another category of the same user to move to", async () => {
    const [home, theirs] = [await idOf("Hogar"), await idOf("Hogar", "luis")];
    for (const moveTo of [home, theirs, "none", undefined]) expect((await api("POST", `categories/${home}/remove`, { moveTo })).status).toBe(400);
    expect((await api("POST", `categories/${theirs}/remove`, { moveTo: home })).status).toBe(404);
    expect((await api("PUT", `categories/${theirs}`, pets)).status).toBe(404);
    expect((await state("luis")).categories).toHaveLength(6);
  });
});

it("refuses a month in the future", async () => expect((await api("GET", `state?month=${addMonths(month, 1)}`)).status).toBe(400));

describe("Google's confirmation", () => {
  const mail = (change: object = {}) => ({
    headers: [{ key: "authentication-results", originalKey: "", value: "mx.cloudflare.net; dkim=pass header.d=google.com" }],
    from: { name: "Gmail Team", address: "forwarding-noreply@google.com" },
    subject: "(#123) Gmail Forwarding Confirmation - Receive Mail from ana@gmail.example",
    text: "To confirm: https://mail-settings.google.com/mail/vf-%5Babc%5D-xyz\nTo cancel: https://mail-settings.google.com/mail/uf-%5Babc%5D-xyz",
    ...change,
  }) as Parameters<typeof googleConfirmation>[0];

  it("reads the link and who asked", () =>
    expect(googleConfirmation(mail())).toEqual({ url: "https://mail-settings.google.com/mail/vf-%5Babc%5D-xyz", requestedBy: "ana@gmail.example" }));
  it.each([
    ["without Google's signature", { headers: [{ key: "authentication-results", originalKey: "", value: "mx.cloudflare.net; dkim=pass header.d=evil.example" }] }],
    ["from another sender", { from: { name: "", address: "x@google.com" } }],
    ["with a link elsewhere", { text: "https://mail-settings.google.com.evil.example/mail/vf-1 https://evil.example/mail/vf-1" }],
    ["that only cancels", { text: "https://mail-settings.google.com/mail/uf-1" }],
  ])("ignores one %s", (_name, change) => expect(googleConfirmation(mail(change))).toBeNull());
});

describe("push", () => {
  it.each([["https://web.push.apple.com/abc", true], ["https://fcm.googleapis.com/fcm/send/x", true], ["https://evil.example/", false], ["https://push.apple.com.evil.example/", false], ["http://web.push.apple.com/", false]])(
    "%s", (endpoint, expected) => expect(isPushEndpoint(endpoint)).toBe(expected));

  it("sends each alert once, signed and without text", async () => {
    const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
    const withKey = { ...env, VAPID_JWK: JSON.stringify(await crypto.subtle.exportKey("jwk", pair.privateKey)) };
    expect(publicKey(withKey)).toHaveLength(87);
    const calls: Request[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      calls.push(new Request(input as string, init));
      return new Response(null, { status: 201 });
    });
    await api("PUT", "push", { endpoint: "https://web.push.apple.com/abc" });
    await env.DB.prepare("INSERT INTO category_limits VALUES ('ana', 'Transporte', '2026-01', 100)").run();
    await api("POST", "transactions", expense);
    await pushAlerts(withKey, "ana");
    await pushAlerts(withKey, "ana");
    expect(calls).toHaveLength(1);
    expect(await calls[0]!.text()).toBe("");
    const [, header, claims, signature] = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=/.exec(calls[0]!.headers.get("authorization")!)!;
    const bytes = Uint8Array.from(atob(signature!.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pair.publicKey, bytes, new TextEncoder().encode(`${header}.${claims}`))).toBe(true);
    expect((await api("GET", "push")).data).toMatchObject([{ title: "Te pasaste en Transporte", href: "/presupuesto" }]);
  });
});

describe("loans", () => {
  const transfer = (counterparty: string, pesos: string, sample = sent, verified = true) =>
    processNotice(env, {
      userId: "ana", source: "email", dedupeSeed: counterparty + pesos, sender: "BBVA@bbvanet.com.co", subject: sample.subject, senderVerified: verified,
      receivedAt: new Date().toISOString(),
      body: sample.body.replace("PERSONA EJEMPLO", counterparty).replace("1.234.000,00", pesos).replace("2.345.678,00", pesos)
        .replace("2026/12/27 13:40", `${today.replaceAll("-", "/")} 00:01`).replace("28/12/2026 10:13 a.m.", `${today.split("-").reverse().join("/")} 00:02 a.m.`),
    });
  const byHand = { person: "Ricardo", amount: 2_400_000, day: today, due: addDays(today, 1) };

  it("takes a transfer out of the budget, and puts it back when it was not a loan", async () => {
    await transfer("RICARDO PEREZ", "24.000,00");
    const { id: transactionId } = (await state()).transactions[0]!;
    expect((await state()).totals).toEqual({ [month]: 2_400_000 });
    const { id } = (await api("POST", "loans", { person: "Ricardo", due: addDays(today, 1), transactionId })).data;
    expect(await state()).toMatchObject({
      totals: {}, transactions: [{ counts: false, loan: { id, person: "Ricardo" } }],
      loans: [{ id, person: "Ricardo", amount: 2_400_000, day: today, due: addDays(today, 1), transactionId, repayments: [] }],
    });
    expect((await api("POST", "loans", { person: "Ricardo", due: null, transactionId })).status).toBe(409);
    expect((await api("PATCH", `transactions/${transactionId}`, { counts: true })).status).toBe(409);
    await api("DELETE", `loans/${id}`);
    expect(await state()).toMatchObject({ totals: { [month]: 2_400_000 }, transactions: [{ loan: null }], loans: [] });
  });
  it("leaves the payment it had settled as unpaid", async () => {
    await api("POST", "payments", bill);
    await notice("Internet", "95,000.00");
    const { id: transactionId } = (await state()).transactions[0]!;
    await api("POST", "loans", { person: "Ricardo", due: null, transactionId });
    expect(await state()).toMatchObject({ marks: [], totals: {} });
  });
  it("does not delete the expense of a loan", async () => {
    const { id } = (await api("POST", "transactions", expense)).data;
    await api("POST", "loans", { person: "Ricardo", due: null, transactionId: id });
    expect((await api("DELETE", `transactions/${id}`)).status).toBe(404);
  });
  it.each([
    ["the same person", "RICARDO PEREZ", "24.000,00", true, {}],
    ["another person", "MARIA PEREZ", "24.000,00", true, { [month]: 2_400_000 }],
    ["another value", "RICARDO PEREZ", "25.000,00", true, { [month]: 2_500_000 }],
    ["an unverified notice", "RICARDO PEREZ", "24.000,00", false, { [month]: 2_400_000 }],
  ] as const)("with a loan written before its notice, looks at %s", async (_, counterparty, pesos, verified, totals) => {
    await api("POST", "loans", byHand);
    expect(await state()).toMatchObject({ totals: {}, transactions: [] });
    await transfer(counterparty, pesos, sent, verified);
    const after = await state();
    expect(after.totals).toEqual(totals);
    expect(after.loans).toHaveLength(1);
    expect(after.loans[0]!.transactionId !== null).toBe(!Object.keys(totals).length);
  });
  it("is paid in parts, by hand and with money that came in", async () => {
    const { id } = (await api("POST", "loans", byHand)).data;
    const { id: part } = (await api("POST", `loans/${id}/repayments`, { amount: 1_000_000 })).data;
    expect((await api("POST", `loans/${id}/repayments`, { amount: 1_400_001 })).status).toBe(400);
    await transfer("", "20.000,00", received);
    const { id: transactionId } = (await state()).transactions[0]!;
    expect((await api("POST", `loans/${id}/repayments`, { transactionId })).status).toBe(200);
    // Only what was missing, and it is not spending.
    expect(await state()).toMatchObject({
      totals: {}, transactions: [{ kind: "income", loan: { id } }],
      loans: [{ repayments: expect.arrayContaining([expect.objectContaining({ amount: 1_400_000, transactionId })]) }],
    });
    expect((await api("POST", `loans/${id}/repayments`, { amount: 1 })).status).toBe(400);
    await api("DELETE", `repayments/${part}`);
    expect((await state()).loans[0]!.repayments).toHaveLength(1);
    expect((await api("DELETE", `loans/${id}`)).status).toBe(200);
    expect(await state()).toMatchObject({ loans: [], transactions: [{ loan: null }] });
  });
  it.each([{ person: " " }, { amount: 0 }, { day: addDays(today, 1) }, { due: addDays(today, -1) }, { due: "ayer" }, { due: undefined }])(
    "refuses %j", async (change) => expect((await api("POST", "loans", { ...byHand, ...change })).status).toBe(400));
  it("belongs to its user", async () => {
    const { id } = (await api("POST", "loans", byHand)).data;
    const { id: part } = (await api("POST", `loans/${id}/repayments`, { amount: 1 })).data;
    const { id: transactionId } = (await api("POST", "transactions", expense)).data;
    const luis = { user: "luis" } as const;
    for (const [method, path, body] of [
      ["PUT", `loans/${id}`, byHand], ["DELETE", `loans/${id}`], ["POST", `loans/${id}/repayments`, { amount: 1 }],
      ["DELETE", `repayments/${part}`], ["POST", "loans", { ...byHand, transactionId }],
    ] as const) expect([path, (await api(method, path, body, luis)).status]).toEqual([path, 404]);
    expect((await state("luis")).loans).toEqual([]);
  });
});
