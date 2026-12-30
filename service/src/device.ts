import type { Env } from "./env";
import { sha256Hex } from "./hash";
import { notifyExtracted, processNotice } from "./notices";

const MAX_REQUEST_CHARS = 10_000;

function error(status: number, message: string): Response {
  return Response.json({ error: message }, { status });
}

/** Receives an SMS or app notification from an iPhone automation. */
export async function handleDeviceNotice(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const key = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  const device =
    key &&
    (await env.DB.prepare("SELECT user_id FROM device_keys WHERE key_hash = ? AND revoked_at IS NULL")
      .bind(await sha256Hex(key))
      .first<{ user_id: string }>());
  if (!device) return error(401, "Invalid device key");

  const raw = await request.text();
  if (raw.length > MAX_REQUEST_CHARS) return error(413, "Message too large");
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return error(400, "The body must be JSON");
  }
  const { source, text, sender, receivedAt } = (payload ?? {}) as Record<string, unknown>;
  if (source !== "sms" && source !== "notification") return error(400, "source must be sms or notification");
  if (typeof text !== "string" || !text.trim()) return error(400, "text is required");
  if (sender !== undefined && typeof sender !== "string") return error(400, "sender must be text");
  const received = receivedAt === undefined ? new Date() : new Date(String(receivedAt));
  if (Number.isNaN(received.getTime())) return error(400, "receivedAt must be an ISO 8601 date");

  const result = await processNotice(env, {
    userId: device.user_id,
    source,
    // receivedAt tells two identical purchases apart from one repeated request.
    dedupeSeed: JSON.stringify([receivedAt ?? null, sender ?? null, text]),
    sender: sender ?? null,
    subject: null,
    body: text,
    // The key identifies the phone, but anyone can send that phone a message.
    senderVerified: false,
    receivedAt: received.toISOString(),
  });
  ctx.waitUntil(notifyExtracted(env, device.user_id, result));
  return Response.json(result);
}
