import { addDays, weekday, WEEKDAYS } from "../shared/dates";
import { money } from "../shared/format";
import { type Alert, alertsOf } from "../shared/summary";
import type { State } from "../shared/types";
import type { Env } from "./env";
import { loadState } from "./state";

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const fromBase64url = (text: string) =>
  Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));
const encode = (value: unknown) => base64url(new TextEncoder().encode(JSON.stringify(value)));

/** Key the browser needs to subscribe, or null when push is not set up. */
export function publicKey(env: Env): string | null {
  if (!env.VAPID_JWK) return null;
  const { x, y } = JSON.parse(env.VAPID_JWK) as { x: string; y: string };
  return base64url(new Uint8Array([4, ...fromBase64url(x), ...fromBase64url(y)]));
}

async function authorization(env: Env, endpoint: string, origin: string): Promise<string> {
  const key = await crypto.subtle.importKey("jwk", JSON.parse(env.VAPID_JWK!), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: origin };
  const unsigned = `${encode({ typ: "JWT", alg: "ES256" })}.${encode(claims)}`;
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(unsigned));
  return `vapid t=${unsigned}.${base64url(new Uint8Array(signature))}, k=${publicKey(env)}`;
}

/** Only the services browsers use, so the Worker cannot be pointed at other hosts. */
export function isPushEndpoint(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 1000 || !URL.canParse(value)) return false;
  const { protocol, hostname, port } = new URL(value);
  return protocol === "https:" && !port &&
    /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/.test(hostname);
}

interface Message { key: string; title: string; body: string; href: string }

function messageOf(alert: Alert, state: State): Message | null {
  const { prefs } = state.user;
  if (alert.kind === "over" && prefs.over) {
    return {
      key: alert.key, title: `Te pasaste en ${alert.category}`, href: "/presupuesto",
      body: `Llevas ${money(alert.amount)} y tu límite es ${money(alert.limit!)}.`,
    };
  }
  if (alert.kind === "near" && prefs.near) {
    return {
      key: alert.key, title: `Ya usaste el 80 % de ${alert.category}`, href: "/presupuesto",
      body: `Llevas ${money(alert.amount)} de ${money(alert.limit!)}.`,
    };
  }
  if (alert.kind === "payment" && prefs.payment && alert.payment!.day === addDays(state.today, 1)) {
    return {
      key: alert.key, title: `Mañana ${WEEKDAYS[weekday(alert.payment!.day)]} se paga ${alert.payment!.payment.name}`, href: "/pagos",
      body: `${money(alert.amount)}. Ya está descontado de lo que te queda libre.`,
    };
  }
  return null;
}

/**
 * Pushes what became true since the last time. A push carries no text: the phone
 * wakes up and asks for it, so no amount goes through Apple or Google.
 */
export async function pushAlerts(env: Env, userId: string, noticeId?: string): Promise<void> {
  if (!env.VAPID_JWK) return;
  const { results: devices } = await env.DB.prepare("SELECT endpoint, origin FROM push_subscriptions WHERE user_id = ?")
    .bind(userId).all<{ endpoint: string; origin: string }>();
  if (!devices.length) return;

  const state = await loadState(env, userId);
  const messages = alertsOf(state).map((alert) => messageOf(alert, state)).filter((message) => message !== null);
  if (noticeId && state.user.prefs.purchase) {
    const row = await env.DB.prepare("SELECT id, counterparty, amount_minor FROM transactions WHERE notice_id = ? AND user_id = ? AND counts = 1")
      .bind(noticeId, userId).first<{ id: string; counterparty: string; amount_minor: number }>();
    if (row) messages.push({ key: `purchase:${row.id}`, title: row.counterparty, body: money(row.amount_minor), href: `/gasto/${row.id}` });
  }
  if (!messages.length) return;
  const sentAt = new Date().toISOString();
  const inserted = await env.DB.batch(messages.map((message) =>
    env.DB.prepare(
      `INSERT INTO sent_alerts (user_id, key, title, body, href, sent_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, key) DO NOTHING`,
    ).bind(userId, message.key, message.title, message.body, message.href, sentAt)));
  if (!inserted.some((result) => result.meta.changes > 0)) return;

  await Promise.all(devices.map(async ({ endpoint, origin }) => {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { authorization: await authorization(env, endpoint, origin), ttl: "86400", urgency: "normal" },
    });
    if (response.status === 404 || response.status === 410) {
      await env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").bind(endpoint).run();
    } else if (!response.ok) {
      console.error("push failed", new URL(endpoint).hostname, response.status);
    }
  }));
}

/** The latest alerts sent, for the phone to show. Repeating one replaces it. */
export async function recentAlerts(env: Env, userId: string): Promise<Message[]> {
  const { results } = await env.DB.prepare(
    "SELECT key, title, body, href FROM sent_alerts WHERE user_id = ? AND sent_at = (SELECT MAX(sent_at) FROM sent_alerts WHERE user_id = ?)",
  ).bind(userId, userId).all<Message>();
  return results;
}

/** Runs every morning: only a payment becomes due without a new notice. */
export async function pushDaily(env: Env): Promise<void> {
  const { results } = await env.DB.prepare("SELECT DISTINCT user_id FROM push_subscriptions").all<{ user_id: string }>();
  for (const { user_id } of results) await pushAlerts(env, user_id);
}
