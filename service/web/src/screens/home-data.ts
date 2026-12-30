import { capital, dayName, dueDay, addMonths, monthName, monthOf, dayOfMonth } from "../../../shared/dates";
import { money, percent } from "../../../shared/format";
import { nextPayment, silence, type Summary, summarize } from "../../../shared/summary";
import type { State } from "../../../shared/types";

/** Words and shapes that Inicio shows on the phone and on the desktop. */
export function homeData(state: State) {
  const summary = summarize(state);
  const { current, budget, spent, left, day, length } = summary;
  const name = monthName(state.month);
  const quiet = current ? silence(state) : null;
  return {
    summary, name, quiet,
    title: !budget ? `Llevas gastado en ${name}` : spent > budget ? `Te pasaste en ${name}` : left < 0 ? `Apartaste de más en ${name}` : current ? `Te quedan en ${name}` : `Te sobraron en ${name}`,
    hero: budget ? Math.abs(left) : spent,
    detail: !budget ? "Aún no tienes un presupuesto"
      : !spent ? `Nada gastado de ${money(budget)}` : `${current ? "Llevas gastado" : "Gastaste"} el ${percent(spent, budget)} % de ${money(budget)}`,
    pace: paceText(summary, quiet !== null),
    blocks: dayBlocks(summary),
    legend: legend(summary),
    next: current ? nextPayment(state) : null,
    top: summary.byCategory.filter((item) => item.amount > 0).sort((a, b) => b.amount - a.amount).slice(0, 3)
      .map((item) => ({ ...item, percent: percent(item.amount, item.limit || spent), over: item.limit > 0 && item.amount > item.limit })),
    average: Math.round(spent / (current ? day : length)),
  };
}

function paceText({ current, spent, budget, day, length }: Summary, quiet: boolean): string {
  if (quiet) return "Puede quedarte menos, porque faltan avisos del banco.";
  if (!current) return "";
  if (!spent) return "Cada bloque es un día de tu presupuesto.";
  if (spent >= budget) return `Ya usaste el presupuesto de los ${length} días y hoy es ${day}.`;
  const days = Math.round((spent / budget) * length);
  return days < 1 ? `Aún no gastas lo de un día y hoy es ${day}.` : `Ya gastaste lo de ${days} ${days === 1 ? "día" : "días"} y hoy es ${day}.`;
}

/** One block for each day the budget has to last. */
function dayBlocks({ spent, pending, saved, budget, length }: Summary) {
  const until = (amount: number) => (amount / budget) * length;
  return Array.from({ length }, (_, index) => {
    const middle = index + 0.5;
    if (middle < until(spent)) return "used";
    if (middle < until(spent + pending)) return "due";
    return middle < until(spent + pending + saved) ? "kept" : "";
  });
}

const legend = ({ spent, pending, saved, free }: Summary) => [
  { name: "Gastado", amount: spent, color: "var(--ink)" },
  { name: "Por pagar", amount: pending, color: "var(--na)" },
  // Only when there is something: it is the one place outside Ahorro with its colour.
  ...(saved ? [{ name: "Apartado", amount: saved, color: "var(--ag)" }] : []),
  { name: "Libre", amount: Math.max(0, free), color: "var(--track)" },
];

/** How each way of paying did this month, for the stacked cards. */
export function wallets(state: State, summary: Summary) {
  const name = monthName(state.month);
  const credit = state.cards.filter((card) => card.type === "credit");
  const payDay = credit.find((card) => card.payDay)?.payDay;
  const bbva = summary.rows.some((row) => row.bank === "bbva" && row.method !== "credit");
  const ending = (last4s: string[]) => (last4s.length === 1 ? `Terminada en ${last4s[0]}` : `Gastado en ${name}`);
  const debit = [...new Set(summary.rows.filter((row) => row.last4 && (row.method === "debit" || row.method === "card") && row.kind === "purchase").map((row) => row.last4!))];
  return [
    {
      name: "Tarjeta de crédito", amount: summary.credit, method: "Crédito",
      sub: payDay ? creditDue(state.month, payDay) : `Gastado en ${name}`,
      number: ending(credit.map((card) => card.last4)),
      detail: `${payDay ? `${creditDue(state.month, payDay)}. ` : ""}Ya cuenta en tu presupuesto.`,
      link: "Ver compras a crédito",
    },
    {
      name: "Tarjeta débito", amount: summary.debit, method: "Débito",
      sub: `${bbva ? "BBVA, gastado" : "Gastado"} en ${name}`, number: ending(debit),
      detail: `Lo que ha salido de tu cuenta en ${name}.`, link: "Ver compras con débito",
    },
    {
      name: "Efectivo", amount: summary.cash, method: "Efectivo",
      sub: "Lo que anotaste a mano", number: "Anotado a mano",
      detail: `Lo que anotaste a mano en ${name}.`, link: "Ver gastos en efectivo",
    },
  ];
}

/** What was bought in a month is paid in the next one. */
export const creditDue = (month: string, payDay: number) => `Se paga el ${dayOfMonth(dueDay(addMonths(month, 1), payDay))}`;

/** "Hoy", "Mañana", "Miércoles 20", or with its month when it is the next one. */
export function dueText(day: string, today: string): string {
  if (day < today) return `Venció el ${dayName(day)}`;
  if (day === today) return "Hoy";
  return `${capital(dayName(day))}${monthOf(day) === monthOf(today) ? "" : ` de ${monthName(day)}`}`;
}

export const todayPosition = ({ day, length }: Summary) => ((day - 0.5) / length) * 100;
