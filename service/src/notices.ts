import type { Env } from "./env";
import { sha256Hex } from "./hash";
import { classify, findLoan, findReversed, merchantKey } from "./matching";
import { parsers } from "./parsers";
import { pushAlerts } from "./push";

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
  const verified = stored.sender_verified === 1;
  if (!parser || !parsed || parsed.kind === "declined") {
    const status = parsed ? "declined" : "unrecognized";
    const statements = [env.DB.prepare("UPDATE notices SET status = ? WHERE id = ?").bind(status, stored.id)];
    // Anyone could write an unverified notice, so it never undoes a purchase.
    const reversed = parsed?.kind === "declined" && parsed.purchase && verified ? await findReversed(env, notice.userId, parsed.purchase) : null;
    if (reversed) {
      statements.push(
        env.DB.prepare("UPDATE transactions SET reversed_by = ?, counts = 0 WHERE id = ?").bind(stored.id, reversed),
        // The payment it had settled is due again.
        env.DB.prepare("DELETE FROM payment_marks WHERE transaction_id = ?").bind(reversed),
      );
    }
    await env.DB.batch(statements);
    return { id: stored.id, status };
  }

  // Stored in UTC so that dates sort and compare correctly as text.
  const occurredAt = new Date(parsed.occurredAt ?? stored.received_at).toISOString();
  const { counts, category, payment, month, replaces } = await classify(env, notice.userId, parsed, occurredAt);
  // Anyone could write an unverified notice, so it never takes the place of a loan.
  const loan = verified ? await findLoan(env, notice.userId, parsed, occurredAt) : null;
  const id = crypto.randomUUID();
  const statements = [
    env.DB.prepare(
      `INSERT INTO transactions
         (id, user_id, notice_id, bank, kind, amount_minor, currency, counterparty,
          instrument, instrument_last4, occurred_at, needs_review, category, counts)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (notice_id) DO NOTHING`,
    ).bind(
      id, notice.userId, stored.id, parser.bank, parsed.kind, parsed.amountMinor, parsed.currency, parsed.counterparty,
      parsed.instrument, parsed.instrumentLast4, occurredAt, verified && parsed.occurredAt !== null ? 0 : 1, category, counts && !loan ? 1 : 0,
    ),
    env.DB.prepare("UPDATE notices SET status = 'extracted' WHERE id = ?").bind(stored.id),
  ];
  if (loan) {
    statements.push(env.DB.prepare("UPDATE loans SET transaction_id = ?, counted = ? WHERE id = ?").bind(id, counts ? 1 : 0, loan));
  }
  // Anyone could write an unverified notice, so it never settles a payment.
  if (payment && verified && !loan) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO payment_marks (payment_id, month, transaction_id) VALUES (?, ?, ?)
         ON CONFLICT (payment_id, month) DO UPDATE SET transaction_id = excluded.transaction_id`,
      ).bind(payment, month, id),
      env.DB.prepare("UPDATE payments SET merchant_key = ? WHERE id = ?").bind(merchantKey(parsed.counterparty), payment),
      env.DB.prepare("DELETE FROM transactions WHERE id = ? AND notice_id IS NULL").bind(replaces),
    );
  }
  await env.DB.batch(statements);
  return { id: stored.id, status: "extracted" };
}

/** Tells the user's phones. The notice is already saved, so a failure is only logged. */
export async function notifyExtracted(env: Env, userId: string, notice: NoticeResult): Promise<void> {
  if (notice.status !== "extracted") return;
  await pushAlerts(env, userId, notice.id).catch((error) => console.error("push failed", error));
}
