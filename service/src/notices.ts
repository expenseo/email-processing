import type { Env } from "./env";
import { sha256Hex } from "./hash";
import { parsers } from "./parsers";

export interface IncomingNotice {
  userId: string;
  source: "email" | "sms" | "notification";
  /** Same value for every delivery of the same notice. */
  dedupeSeed: string;
  sender: string | null;
  subject: string | null;
  body: string;
  senderVerified: boolean;
  receivedAt: string;
}

export interface NoticeResult {
  id: string;
  status: "extracted" | "declined" | "unrecognized";
}

/**
 * Stores the notice, then extracts its transaction. Safe to call again with the
 * same notice: a repeat changes nothing, and an interrupted one is completed.
 */
export async function processNotice(env: Env, notice: IncomingNotice): Promise<NoticeResult> {
  const dedupeKey = await sha256Hex(`${notice.source}\n${notice.dedupeSeed}`);
  const stored = await env.DB.prepare(
    `INSERT INTO notices
       (id, user_id, source, dedupe_key, sender, subject, body, sender_verified, received_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id, dedupe_key) DO UPDATE SET dedupe_key = excluded.dedupe_key
     RETURNING id, status, sender, subject, body, sender_verified, received_at`,
  )
    .bind(
      crypto.randomUUID(),
      notice.userId,
      notice.source,
      dedupeKey,
      notice.sender,
      notice.subject,
      notice.body,
      notice.senderVerified ? 1 : 0,
      notice.receivedAt,
    )
    .first<{
      id: string;
      status: "received" | NoticeResult["status"];
      sender: string | null;
      subject: string | null;
      body: string;
      sender_verified: number;
      received_at: string;
    }>();
  if (!stored) throw new Error("The notice was not stored");
  if (stored.status !== "received") return { id: stored.id, status: stored.status };

  const parser = parsers.find((candidate) => candidate.matches([stored.sender, stored.subject, stored.body].join("\n")));
  const parsed = parser?.parse([stored.subject, stored.body].filter(Boolean).join("\n")) ?? null;
  if (!parser || !parsed || parsed === "declined") {
    const status = parsed === "declined" ? "declined" : "unrecognized";
    await env.DB.prepare("UPDATE notices SET status = ? WHERE id = ?").bind(status, stored.id).run();
    return { id: stored.id, status };
  }

  const needsReview = stored.sender_verified === 0 || parsed.occurredAt === null;
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO transactions
         (id, user_id, notice_id, bank, kind, amount_minor, currency, counterparty,
          instrument, instrument_last4, occurred_at, needs_review)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (notice_id) DO NOTHING`,
    ).bind(
      crypto.randomUUID(),
      notice.userId,
      stored.id,
      parser.bank,
      parsed.kind,
      parsed.amountMinor,
      parsed.currency,
      parsed.counterparty,
      parsed.instrument,
      parsed.instrumentLast4,
      // Stored in UTC so that dates sort and compare correctly as text.
      new Date(parsed.occurredAt ?? stored.received_at).toISOString(),
      needsReview ? 1 : 0,
    ),
    env.DB.prepare("UPDATE notices SET status = 'extracted' WHERE id = ?").bind(stored.id),
  ]);
  return { id: stored.id, status: "extracted" };
}
