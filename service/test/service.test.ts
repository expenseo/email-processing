import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { isSignedByBank } from "../src/email";
import { sha256Hex } from "../src/hash";
import worker from "../src/index";
import { declinedPurchase, marketing, purchase as sample } from "./fixtures/bbva";

const purchase = sample.body;
const ADDRESS = "u-ana@mail.example";
const SIGNED = "mx.cloudflare.net; dkim=pass header.d=bbvanet.com.co; spf=pass";

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("INSERT INTO users (id) VALUES ('ana'), ('luis')"),
    env.DB.prepare("INSERT INTO ingest_addresses (address, user_id) VALUES (?, 'ana'), ('u-luis@mail.example', 'luis')").bind(ADDRESS),
    env.DB.prepare("INSERT INTO device_keys (key_hash, user_id, label) VALUES (?, 'ana', 'iPhone')").bind(await sha256Hex("ana-key")),
  ]);
});

const transactions = async () => (await env.DB.prepare("SELECT * FROM transactions").all()).results;
const notices = async () => (await env.DB.prepare("SELECT * FROM notices").all()).results;

interface MailOptions {
  to?: string;
  id?: string;
  subject?: string;
  auth?: string;
  body?: string;
  type?: string;
}

async function sendEmail({ to = ADDRESS, id = "1", subject = sample.subject, auth = SIGNED, body = purchase, type = "text/plain" }: MailOptions = {}) {
  const mime = [
    `Authentication-Results: ${auth}`,
    "From: BBVA <BBVA@bbvanet.com.co>",
    `To: ${to}`,
    `Subject: ${subject}`,
    `Message-ID: <${id}@bbva.com.co>`,
    `Content-Type: ${type}; charset=utf-8`,
    "",
    body,
  ].join("\r\n");
  let rejected: string | null = null;
  const message = {
    from: "BBVA@bbvanet.com.co",
    to,
    headers: new Headers(),
    raw: new Response(mime).body!,
    rawSize: mime.length,
    setReject: (reason: string) => { rejected = reason; },
  } as unknown as ForwardableEmailMessage;
  const ctx = createExecutionContext();
  await worker.email(message, env, ctx);
  await waitOnExecutionContext(ctx);
  return rejected;
}

function sendDevice(payload: unknown, key = "ana-key") {
  const request = new Request("https://expenseo.example/v1/notices", {
    method: "POST",
    headers: { authorization: `Bearer ${key}` },
    body: typeof payload === "string" ? payload : JSON.stringify(payload),
  });
  return worker.fetch(request as never, env, createExecutionContext());
}

describe("email", () => {
  it("turns a signed bank email into a transaction", async () => {
    expect(await sendEmail()).toBeNull();
    expect(await transactions()).toMatchObject([
      {
        user_id: "ana",
        bank: "bbva",
        amount_minor: 4_590_000,
        counterparty: "Tienda ejemplo*sr uno",
        occurred_at: "2026-12-29T03:15:00.000Z",
        instrument: "card",
        needs_review: 0,
      },
    ]);
  });

  it("reads HTML emails", async () => {
    const html = `<html><head><style>p{}</style></head><body><p>${purchase.replace("$", "&#36;").replace("operación", "operaci&oacute;n").replace("Valor:", "</b><td>Valor:&nbsp;")}</td></p></body></html>`;
    await sendEmail({ body: html, type: "text/html" });
    expect(await transactions()).toMatchObject([{ counterparty: "Tienda ejemplo*sr uno", needs_review: 0 }]);
  });

  it("does not duplicate a repeated delivery", async () => {
    await sendEmail();
    await sendEmail();
    expect(await notices()).toHaveLength(1);
    expect(await transactions()).toHaveLength(1);
  });

  it("completes a notice that was stored but not extracted", async () => {
    await sendEmail();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM transactions"),
      env.DB.prepare("UPDATE notices SET status = 'received'"),
    ]);
    await sendEmail();
    expect(await transactions()).toHaveLength(1);
  });

  it("marks unsigned mail for review", async () => {
    await sendEmail({ auth: "mx.cloudflare.net; dkim=fail header.d=bbvanet.com.co" });
    expect(await transactions()).toMatchObject([{ needs_review: 1 }]);
  });

  it("keeps mail it cannot read", async () => {
    await sendEmail(marketing);
    expect(await notices()).toMatchObject([{ status: "unrecognized", body: expect.stringContaining("tarjeta") }]);
    expect(await transactions()).toHaveLength(0);
  });

  it("keeps a declined purchase without counting it", async () => {
    await sendEmail(declinedPurchase);
    expect(await notices()).toMatchObject([{ status: "declined" }]);
    expect(await transactions()).toHaveLength(0);
  });

  it("rejects unknown and revoked addresses", async () => {
    expect(await sendEmail({ to: "nobody@mail.example" })).toBe("Unknown address");
    await env.DB.prepare("UPDATE ingest_addresses SET revoked_at = '2026-12-29' WHERE user_id = 'ana'").run();
    expect(await sendEmail()).toBe("Unknown address");
    expect(await notices()).toHaveLength(0);
  });

  it("keeps the same email separate for two users", async () => {
    await sendEmail();
    await sendEmail({ to: "u-luis@mail.example" });
    expect((await transactions()).map((row) => row.user_id).sort()).toEqual(["ana", "luis"]);
  });
});

describe("isSignedByBank", () => {
  const check = (...values: string[]) =>
    isSignedByBank({ headers: values.map((value) => ({ key: "authentication-results", originalKey: "", value })) });

  it.each([SIGNED, "mx.cloudflare.net; dkim=pass (ok) header.i=@alertas.bbva.com.co"])("accepts %s", (value) =>
    expect(check(value)).toBe(true));

  it.each([
    "mx.cloudflare.net; dkim=pass header.d=evil.example",
    "mx.cloudflare.net; dkim=pass header.d=notbbva.com.co",
    "mx.cloudflare.net; dkim=pass header.d=bbva.com.co.evil.example",
    "evil.example; dkim=pass header.d=bbva.com.co",
  ])("refuses %s", (value) => expect(check(value)).toBe(false));

  it("ignores a later header written by the sender", () =>
    expect(check("mx.cloudflare.net; dkim=none", SIGNED)).toBe(false));
});

describe("device notices", () => {
  const sms = { text: `${sample.subject}\n${purchase}`, sender: "BBVA", source: "sms", receivedAt: "2026-12-28T10:15:20-05:00" };

  it("stores the transaction and asks for review", async () => {
    const response = await sendDevice(sms);
    expect(await response.json()).toMatchObject({ status: "extracted" });
    expect(await transactions()).toMatchObject([{ user_id: "ana", amount_minor: 4_590_000, needs_review: 1 }]);
  });

  it("recognises a notification by its app when the text does not name the bank", async () => {
    await sendDevice({ ...sms, source: "notification", text: sms.text.replaceAll("BBVA", "") });
    expect(await transactions()).toMatchObject([{ bank: "bbva" }]);
  });

  it("does not duplicate a repeated request, but keeps two equal purchases", async () => {
    await sendDevice(sms);
    await sendDevice(sms);
    expect(await transactions()).toHaveLength(1);
    await sendDevice({ ...sms, receivedAt: "2026-12-28T10:15:50-05:00" });
    expect(await transactions()).toHaveLength(2);
  });

  it("refuses unknown and revoked keys", async () => {
    expect((await sendDevice(sms, "other")).status).toBe(401);
    await env.DB.prepare("UPDATE device_keys SET revoked_at = '2026-12-29'").run();
    expect((await sendDevice(sms)).status).toBe(401);
  });

  it.each(["not json", "null", { ...sms, text: "" }, { ...sms, text: 5 }, { ...sms, source: "email" }, { ...sms, receivedAt: "ayer" }])("refuses %j", async (payload) =>
    expect((await sendDevice(payload)).status).toBe(400));
});
