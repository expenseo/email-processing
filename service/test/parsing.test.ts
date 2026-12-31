import { describe, expect, it } from "vitest";
import { parseAmountToCents } from "../src/money";
import { bbva } from "../src/parsers/bbva";
import * as samples from "./fixtures/bbva";

describe("parseAmountToCents", () => {
  it.each([
    ["45.900,00", 4_590_000],
    ["45,900.00", 4_590_000],
    ["45.900", 4_590_000],
    ["1.234.567", 123_456_700],
    ["12.50", 1_250],
    ["12,5", 1_250],
    ["900", 90_000],
    ["1200000", 120_000_000],
  ])("reads %s", (text, cents) => expect(parseAmountToCents(text)).toBe(cents));

  it.each(["", "0", "1.23.456", "1.234.56", "1,234.567", "12.3456", "99999999999999999"])(
    "rejects %s",
    (text) => expect(parseAmountToCents(text)).toBeNull(),
  );
});

const text = ({ subject, body }: samples.Sample) => `${subject}\n${body}`;

describe("bbva", () => {
  it("reads a card purchase", () => {
    expect(bbva.parse(text(samples.purchase))).toEqual({
      kind: "purchase",
      amountMinor: 4_590_000,
      currency: "COP",
      counterparty: "Tienda ejemplo*sr uno",
      instrument: "card",
      instrumentLast4: "1234",
      occurredAt: "2026-12-28T22:15:00-05:00",
    });
  });

  it("reads a PSE payment", () => {
    expect(bbva.parse(text(samples.pse))).toEqual({
      kind: "payment",
      amountMinor: 7_500_000,
      currency: "COP",
      counterparty: "SERVICIOS EJEMPLO",
      instrument: "account",
      instrumentLast4: "5678",
      occurredAt: "2026-12-05T12:30:00-05:00",
    });
  });

  it("reads a transfer sent with a Bre-B key", () => {
    expect(bbva.parse(text(samples.sent))).toEqual({
      kind: "transfer",
      amountMinor: 123_400_000,
      currency: "COP",
      counterparty: "PERSONA EJEMPLO",
      instrument: "account",
      instrumentLast4: "5678",
      occurredAt: "2026-12-27T13:40:00-05:00",
    });
  });

  it("reads a received transfer as income", () => {
    expect(bbva.parse(text(samples.received))).toEqual({
      kind: "income",
      amountMinor: 234_567_800,
      currency: "COP",
      counterparty: "BANCO EJEMPLO",
      instrument: "account",
      instrumentLast4: "5678",
      occurredAt: "2026-12-28T10:13:00-05:00",
    });
  });

  it("reads a cardless withdrawal", () => {
    expect(bbva.parse(text(samples.withdrawal))).toEqual({
      kind: "withdrawal",
      amountMinor: 20_000_000,
      currency: "COP",
      counterparty: "Cajeros Automáticos",
      instrument: "account",
      // The email shows only two digits of the account.
      instrumentLast4: null,
      occurredAt: "2026-12-29T18:05:00-05:00",
    });
  });

  it.each([
    ["12:05 a.m.", "00:05"],
    ["12:05 p.m.", "12:05"],
    ["9:05 p. m.", "21:05"],
  ])("reads the time %s", (written, expected) => {
    const parsed = bbva.parse(text(samples.received).replace("10:13 a.m.", written));
    expect(parsed).toMatchObject({ occurredAt: `2026-12-28T${expected}:00-05:00` });
  });

  it("reads what a declined purchase may be undoing", () =>
    expect(bbva.parse(text(samples.declinedPurchase))).toEqual({
      kind: "declined",
      purchase: { amountMinor: 350_000, counterparty: "Tienda ejemplo", instrumentLast4: "1234", occurredAt: "2026-12-28T12:05:00-05:00" },
    }));

  it("does not count a rejected payment as spending", () =>
    expect(bbva.parse(text(samples.declinedPayment))).toEqual({ kind: "declined", purchase: null }));

  it("still sees a declined purchase as declined when a detail is missing", () =>
    expect(bbva.parse(text(samples.declinedPurchase).replace("Hora: 12:05", ""))).toEqual({ kind: "declined", purchase: null }));

  it("accepts a manually forwarded subject", () =>
    expect(bbva.parse(`Fwd: ${text(samples.purchase)}`)).toMatchObject({ kind: "purchase" }));

  it("ignores other messages", () => expect(bbva.parse(text(samples.marketing))).toBeNull());

  it("does not guess the kind when the subject is new", () =>
    expect(bbva.parse(text({ ...samples.purchase, subject: "Retiro exitoso" }))).toBeNull());

  it("does not guess an amount in another currency", () =>
    expect(bbva.parse(text(samples.purchase).replace("$45,900.00", "USD 45.90"))).toBeNull());

  it("does not invent an impossible date", () =>
    expect(bbva.parse(text(samples.purchase).replace("2026-12-28", "2026-02-31"))).toMatchObject({ occurredAt: null }));
});
