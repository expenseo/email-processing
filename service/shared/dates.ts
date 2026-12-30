/** Colombia is UTC-05:00 all year. Days and months are local text: "2027-01-18", "2027-01". */
const OFFSET_MS = 5 * 3_600_000;
const DAY_MS = 86_400_000;

export const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];
export const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

const two = (value: number) => String(value).padStart(2, "0");
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Local "YYYY-MM-DDTHH:MM" of an instant. */
export const toLocal = (instant: string | number) => new Date(new Date(instant).getTime() - OFFSET_MS).toISOString().slice(0, 16);
export const localDay = (instant: string | number) => toLocal(instant).slice(0, 10);
/** Instant when a local day starts. */
export const startOfDay = (day: string) => new Date(utc(day) + OFFSET_MS).toISOString();

export const addDays = (day: string, count: number) => new Date(utc(day) + count * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((utc(to) - utc(from)) / DAY_MS);
export const weekday = (day: string) => new Date(utc(day)).getUTCDay();

export const monthOf = (day: string) => day.slice(0, 7);
export const dayOf = (day: string) => Number(day.slice(8, 10));
export const daysIn = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
export const firstDay = (month: string) => `${month}-01`;
export const lastDay = (month: string) => `${month}-${two(daysIn(month))}`;
export function addMonths(month: string, count: number): string {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + count;
  return `${Math.floor(index / 12)}-${two((index % 12) + 1)}`;
}
/** The day a monthly payment falls on: the 31st becomes the 28th in February. */
export const dueDay = (month: string, day: number) => `${month}-${two(Math.min(day, daysIn(month)))}`;

export const isDay = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(utc(value)) && addDays(value, 0) === value;
export const isMonth = (value: unknown): value is string => typeof value === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(value);

export const monthName = (month: string) => MONTHS[Number(month.slice(5, 7)) - 1]!;
/** "viernes 15" */
export const dayName = (day: string) => `${WEEKDAYS[weekday(day)]} ${dayOf(day)}`;
/** "15 de enero" */
export const dayOfMonth = (day: string) => `${dayOf(day)} de ${monthName(day)}`;
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
