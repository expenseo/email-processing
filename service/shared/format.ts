const group = (value: number) => String(value).replace(/\B(?=(\d{3})+$)/g, ".");

/** Whole pesos from cents: 4590000 is "$45.900". */
export function money(minor: number): string {
  const pesos = Math.round(minor / 100);
  return `${pesos < 0 ? "-" : ""}$${group(Math.abs(pesos))}`;
}

/** "$1,17 M" from a million up. Rounds towards zero so it never promises more. */
export function shortMoney(minor: number): string {
  const pesos = Math.abs(minor) / 100;
  if (pesos < 1e6) return money(Math.abs(minor));
  const [millions, decimals] = String(Math.floor(pesos / 1e4) / 100).split(".");
  return `$${group(Number(millions))}${decimals ? `,${decimals}` : ""} M`;
}

export const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
