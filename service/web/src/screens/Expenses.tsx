import { useEffect, useState } from "preact/hooks";
import { addDays, addMonths, capital, dayName, monthName, monthOf } from "../../../shared/dates";
import { money, percent } from "../../../shared/format";
import { dailySpending, spentIn, sum, summarize } from "../../../shared/summary";
import type { State, Transaction } from "../../../shared/types";
import { Icon } from "../icons";
import { Roll } from "../motion";
import { arrival } from "../router";
import { call, useStore } from "../store";
import { BarChart, Round, Segments, TransactionDays } from "../ui";

const RANGES = ["Semana", "Mes", "6 meses", "Año"] as const;
const METHODS = ["Todos", "Débito", "Crédito", "Efectivo"] as const;
type Range = (typeof RANGES)[number];

interface Part { key: string; tag: string; name: string; amount: number }

/** "12 % menos que la semana anterior" */
export function compare(now: number, before: number, than: string): string {
  if (!before) return "";
  const change = percent(now - before, before);
  return change === 0 ? `Igual que ${than}` : `${Math.abs(change)} % ${change < 0 ? "menos" : "más"} que ${than}`;
}

function rangeOf(state: State, range: Range) {
  const { spent, budget, day, length, previousByNow, previousMonth } = summarize(state);
  const { today, month } = state;
  if (range === "Semana") {
    const parts = dailySpending(state, today, 7).map(({ day, amount }): Part => ({
      key: day, tag: capital(dayName(day)).slice(0, 3), name: day === today ? "Hoy" : capital(dayName(day)), amount,
    }));
    const before = sum(dailySpending(state, addDays(today, -7), 7).map((item) => item.amount));
    const limit = budget / length;
    return { title: "Últimos 7 días", parts, note: compare(sum(parts.map((part) => part.amount)), before, "la semana anterior"), limit, limitText: `Tu ritmo por día, ${money(limit)}` };
  }
  if (range === "Mes") {
    const daily = dailySpending(state, today, day);
    const parts = Array.from({ length: Math.ceil(day / 7) }, (_, index): Part => {
      const from = index * 7 + 1;
      const to = Math.min(day, from + 6);
      return {
        key: String(from), tag: from === to ? String(from) : `${from} al ${to}`, name: from === to ? `El ${from}` : `Del ${from} al ${to}`,
        amount: sum(daily.slice(from - 1, to).map((item) => item.amount)),
      };
    });
    const limit = (budget / length) * 7;
    return { title: `${capital(monthName(month))}, hasta hoy`, parts, note: compare(spent, previousByNow, `${monthName(previousMonth)} a esta altura`), limit, limitText: `Tu ritmo por semana, ${money(limit)}` };
  }
  const count = range === "Año" ? 12 : 6;
  const parts = Array.from({ length: count }, (_, index): Part => {
    const key = addMonths(month, index - count + 1);
    const name = capital(monthName(key));
    return { key, tag: range === "Año" ? name.slice(0, 1) : name.slice(0, 3), name: key === month ? `${name}, hasta hoy` : name, amount: state.totals[key] ?? 0 };
  });
  const over = parts.filter((part) => part.amount > budget).length;
  return {
    title: `De ${monthName(parts[0]!.key)} a ${monthName(month)}`, parts, limit: budget, limitText: `Presupuesto, ${money(budget)}`,
    note: !budget ? "" : over ? `${over} ${over === 1 ? "mes" : "meses"} sobre el presupuesto` : "Ningún mes sobre el presupuesto",
  };
}

interface Left { range: Range; picked: number | null; method: (typeof METHODS)[number]; search: string | null }
const FRESH: Left = { range: "Semana", picked: null, method: "Todos", search: null };
let left = FRESH;

export function Expenses({ state, query }: { state: State; query: URLSearchParams }) {
  const store = useStore();
  // Coming back from a movement shows the list as it was left.
  const [was] = useState(() => (arrival() === "pop" ? left : FRESH));
  const [range, setRange] = useState<Range>(was.range);
  const [picked, setPicked] = useState<number | null>(was.picked);
  const initial = METHODS.find((method) => method === query.get("medio"));
  const [method, setMethod] = useState<(typeof METHODS)[number]>(initial ?? was.method);
  const [search, setSearch] = useState<string | null>(query.get("q") ?? was.search);
  left = { range, picked, method, search };

  const { title, parts, note, limit, limitText } = rangeOf(state, range);
  const byMonth = range === "6 meses" || range === "Año";
  const largest = parts.reduce((best, part, index) => (part.amount > parts[best]!.amount ? index : best), 0);
  // In months, the last bar is this one, whose movements are listed below.
  const selected = picked ?? (byMonth ? parts.length - 1 : largest);
  const top = Math.max(limit, ...parts.map((part) => part.amount), 1) * 1.04;

  const listed = byMonth ? parts[selected]!.key : null;
  const source = listed && listed !== state.month ? store.of(listed) : state;
  const from = range === "Semana" ? addDays(state.today, -6) : null;
  const rows = (source?.transactions ?? []).filter((row) =>
    (from ? row.day >= from : monthOf(row.day) === (listed ?? state.month)) &&
    (method === "Todos" || (method === "Crédito" ? row.method === "credit" : method === "Efectivo" ? row.method === "cash" : row.method === "debit" || row.method === "card")));

  if (search !== null) return <Search initial={search} today={state.today} onText={(text) => { left.search = text; }} onClose={() => setSearch(null)} />;
  return (
    <div class="page">
      <header class="head"><h1>Gastos</h1><Round icon="search" label="Buscar un movimiento" onClick={() => setSearch("")} /></header>
      <section class="w vi" style="margin:18px 20px 0">
        <Segments label="Periodo" options={RANGES} value={range} onChange={(value) => { setRange(value); setPicked(null); }} />
        <div class="s" style="font-size:14px;margin-top:20px">{title}</div>
        <div class="d" style="font-size:46px;margin-top:6px"><Roll text={money(sum(parts.map((part) => part.amount)))} /></div>
        <div style="font-size:14px;margin-top:8px;min-height:1.4em">{note}</div>
        {limit > 0 && <div class="s" style="display:flex;align-items:center;gap:7px;margin-top:20px;font-size:12px;letter-spacing:0"><span class="dash" />{limitText}</div>}
        <BarChart
          key={range} selected={selected} onSelect={setPicked} limit={limit > 0 ? limit / top : null}
          bars={parts.map((part) => ({ key: part.key, tag: part.tag, label: `${part.name}, ${money(part.amount)}`, size: part.amount / top }))}
        />
        <div class="between" style="margin-top:14px;padding-top:14px;border-top:1px solid var(--rim);font-weight:500"><span key={selected} class="swap">{parts[selected]!.name}</span><span key={`${selected}$`} class="swap">{money(parts[selected]!.amount)}</span></div>
      </section>
      <section style="padding:24px 20px 0">
        <Segments label="Medio de pago" options={METHODS} value={method} onChange={setMethod} />
        {rows.length ? <div key={`${method}${listed ?? range}`} class="in"><TransactionDays rows={rows} today={state.today} /></div> : (
          <p class="s" style="padding:28px 0;text-align:center">{source ? "No hay movimientos aquí." : "Cargando…"}</p>
        )}
      </section>
    </div>
  );
}

function Search({ initial, today, onText, onClose }: { initial: string; today: string; onText: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState(initial);
  const [found, setFound] = useState<Transaction[] | null>(null);
  const [failed, setFailed] = useState(false);
  const wanted = text.trim();
  useEffect(() => {
    if (!wanted) return setFound(null);
    let live = true;
    const timer = setTimeout(() => {
      call<Transaction[]>("GET", `transactions?q=${encodeURIComponent(wanted)}`).then(
        (rows) => { if (live) { setFound(rows); setFailed(false); } },
        () => { if (live) setFailed(true); },
      );
    }, 220);
    return () => { live = false; clearTimeout(timer); };
  }, [wanted]);
  const spent = spentIn(found ?? []);
  return (
    <div class="page in">
      <header class="head">
        <label class="g" style="flex:1;min-width:0;display:flex;align-items:center;gap:10px;height:46px;padding:0 16px;border-radius:23px">
          <Icon name="search" size={19} />
          <input
            type="search" placeholder="Comercio o categoría" aria-label="Buscar por comercio o categoría" value={text} maxLength={60} ref={(node) => { if (node && !initial) node.focus(); }}
            onInput={(event) => { setText(event.currentTarget.value); onText(event.currentTarget.value); }}
            style="flex:1;min-width:0;border:0;background:none;color:inherit;font:inherit;font-size:16px;outline:0"
          />
        </label>
        <Round icon="close" label="Cerrar la búsqueda" onClick={onClose} />
      </header>
      <section style="padding:4px 20px 0" aria-live="polite">
        {failed ? <p class="s" style="padding:28px 0;text-align:center">No se pudo buscar. Revisa tu conexión.</p>
          : found?.length ? (
            <>
              <p class="s" style="padding-top:18px;font-size:14px">{found.length === 60 ? "Los 60 más recientes" : `${found.length} ${found.length === 1 ? "movimiento" : "movimientos"}`}{spent ? `, ${money(spent)}` : ""}</p>
              <TransactionDays rows={found} today={today} />
            </>
          ) : found && wanted ? <p class="s" style="padding:28px 0;text-align:center">No hay nada con “{wanted}”.</p> : null}
      </section>
    </div>
  );
}
