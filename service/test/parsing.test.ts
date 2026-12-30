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

describe("bbva", () => {
  it("reads a debit card purchase", () => {
    expect(bbva.parse(samples.purchase)).toEqual({
      kind: "purchase",
      amountMinor: 4_590_000,
      currency: "COP",
      counterparty: "TIENDA EJEMPLO",
      instrument: "debit_card",
      instrumentLast4: "1234",
      occurredAt: "2026-12-28T10:15:00-05:00",
    });
  });

  it("keeps a credit card purchase apart, in its own currency", () => {
    expect(bbva.parse(samples.creditPurchase)).toMatchObject({
      amountMinor: 1_250,
      currency: "USD",
      instrument: "credit_card",
      instrumentLast4: "4321",
    });
  });

  it("reads a withdrawal", () => {
    expect(bbva.parse(samples.withdrawal)).toMatchObject({
      kind: "withdrawal",
      amountMinor: 20_000_000,
      counterparty: "CAJERO EJEMPLO",
    });
  });

  it("reads a transfer", () => {
    expect(bbva.parse(samples.transfer)).toMatchObject({
      kind: "transfer",
      amountMinor: 8_000_000,
      counterparty: "PERSONA EJEMPLO",
      instrument: "account",
      occurredAt: "2026-12-26T09:07:00-05:00",
    });
  });

  it("ignores other messages", () => expect(bbva.parse(samples.marketing)).toBeNull());

  it("does not invent an impossible date", () => {
    const text = samples.purchase.replace("28/12/2026", "31/02/2026");
    expect(bbva.parse(text)?.occurredAt).toBeNull();
  });
});
