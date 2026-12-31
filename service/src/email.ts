import PostalMime, { type Email } from "postal-mime";
import type { Env } from "./env";
import { notifyExtracted, processNotice } from "./notices";
import { parsers } from "./parsers";

const MAX_EMAIL_BYTES = 2 * 1024 * 1024;
const MAX_BODY_CHARS = 100_000;

const ENTITIES: Record<string, string> = {
  nbsp: " ", amp: "&", dollar: "$", quot: '"', apos: "'", lt: "<", gt: ">",
  aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", ntilde: "ñ", uuml: "ü",
  Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú", Ntilde: "Ñ", Uuml: "Ü",
};

function decodeEntity(entity: string, name: string): string {
  if (!name.startsWith("#")) return ENTITIES[name] ?? entity;
  const code = /^#x/i.test(name) ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : " ";
}

export function htmlToText(html: string): string {
  return html
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, decodeEntity)
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * True when Cloudflare confirmed a DKIM signature from one of the domains. Only the
 * first Authentication-Results header is trusted: Cloudflare prepends its own,
 * and any later one may have been written by the sender.
 */
function isSignedBy(domains: string[], email: Pick<Email, "headers">): boolean {
  const header = email.headers.find(({ key }) => key === "authentication-results");
  if (!header) return false;
  const [server = "", ...results] = header.value.replace(/\([^)]*\)/g, " ").split(";");
  if (server.trim().toLowerCase() !== "mx.cloudflare.net") return false;
  return results.some((result) => {
    if (!/^\s*dkim\s*=\s*pass\b/i.test(result)) return false;
    const signer = /\bheader\.(?:d\s*=\s*|i\s*=\s*[^\s@]*@)([a-z0-9.-]+)/i.exec(result)?.[1]?.toLowerCase();
    return domains.some((domain) => signer === domain || signer?.endsWith(`.${domain}`));
  });
}

const BANK_DOMAINS = parsers.flatMap((parser) => parser.emailDomains);
export const isSignedByBank = (email: Pick<Email, "headers">) => isSignedBy(BANK_DOMAINS, email);

/**
 * The link that confirms a forwarding address in Gmail, or null for any other
 * mail. It is shown as a button, so both the signature and the host must be Google's.
 */
export function googleConfirmation(email: Pick<Email, "headers" | "from" | "subject" | "text" | "html">) {
  if (email.from?.address?.toLowerCase() !== "forwarding-noreply@google.com" || !isSignedBy(["google.com"], email)) return null;
  // "uf-" links cancel the request; only "vf-" confirms it.
  const url = /https:\/\/mail(?:-settings)?\.google\.com\/mail\/(?:u\/\d+\/)?vf-[^\s"'<>]+/.exec(email.text ?? email.html ?? "")?.[0];
  if (!url) return null;
  return { url: url.replaceAll("&amp;", "&"), requestedBy: /[^\s<>()]+@[^\s<>()]+/.exec(email.subject ?? "")?.[0] ?? null };
}

export async function handleEmail(message: ForwardableEmailMessage, env: Env, ctx: ExecutionContext): Promise<void> {
  const owner = await env.DB.prepare(
    "SELECT user_id FROM ingest_addresses WHERE address = ? AND revoked_at IS NULL",
  )
    .bind(message.to.toLowerCase())
    .first<{ user_id: string }>();
  if (!owner) {
    message.setReject("Unknown address");
    return;
  }
  if (message.rawSize > MAX_EMAIL_BYTES) {
    message.setReject("Message too large");
    return;
  }

  const email = await PostalMime.parse(message.raw);
  const confirmation = googleConfirmation(email);
  if (confirmation) {
    await env.DB.prepare(
      `INSERT INTO forwarding_requests (user_id, url, requested_by, received_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET url = excluded.url, requested_by = excluded.requested_by, received_at = excluded.received_at`,
    ).bind(owner.user_id, confirmation.url, confirmation.requestedBy, new Date().toISOString()).run();
    return;
  }
  const body = (email.html ? htmlToText(email.html) : (email.text ?? "")).slice(0, MAX_BODY_CHARS);
  const sender = email.from?.address ?? message.from;
  // Errors are not caught: Cloudflare then answers with a temporary failure and
  // the sending server tries again.
  const notice = await processNotice(env, {
    userId: owner.user_id,
    source: "email",
    dedupeSeed: email.messageId ?? `${sender}\n${email.date ?? ""}\n${body}`,
    sender,
    subject: email.subject ?? null,
    body,
    senderVerified: isSignedByBank(email),
    receivedAt: new Date().toISOString(),
  });
  ctx.waitUntil(notifyExtracted(env, owner.user_id, notice));
}
