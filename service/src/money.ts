/**
 * Parses an amount written with either "." or "," as separators into cents.
 * A final group of one or two digits is the decimal part ("45.900,00"); groups
 * of three are thousands ("45.900"). Returns null when the text is ambiguous.
 */
export function parseAmountToCents(text: string): number | null {
  const match = /^(\d{1,3}(?:([.,])\d{3})(?:\2\d{3})*|\d+)(?:([.,])(\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  const [, whole = "", thousands, decimal, cents = ""] = match;
  if (thousands && decimal === thousands) return null;
  const value = Number(whole.replace(/[.,]/g, "")) * 100 + Number(cents.padEnd(2, "0"));
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}
