/** An error the client caused. Anything else becomes a 500. */
export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export type Body = Record<string, unknown>;

export async function readBody(request: Request): Promise<Body> {
  const text = await request.text();
  if (text.length > 20_000) throw new HttpError(413, "Message too large");
  try {
    const body: unknown = JSON.parse(text);
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Body;
  } catch {
    // Answered below.
  }
  throw new HttpError(400, "The body must be a JSON object");
}

export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new HttpError(400, message);
}

export function text(value: unknown, field: string, max = 60): string {
  const clean = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  check(clean && clean.length <= max, `${field} must be text of up to ${max} characters`);
  return clean;
}

/** Cents. The top is a trillion pesos, far from losing precision. */
export function amount(value: unknown, field = "amount"): number {
  check(Number.isSafeInteger(value) && (value as number) > 0 && (value as number) <= 1e14, `${field} must be a positive number of cents`);
  return value as number;
}
