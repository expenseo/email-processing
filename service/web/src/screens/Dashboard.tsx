import { useState } from "preact/hooks";
import { addDays, addMonths, capital, dayName, dayOfMonth, monthName } from "../../../shared/dates";
import { money, percent } from "../../../shared/format";
import { accumulated, goalProgress, sum, type Summary } from "../../../shared/summary";
import type { State } from "../../../shared/types";
import dawn from "../img/dawn.jpg";
import { Icon, transactionIcon } from "../icons";
import { Roll } from "../motion";
import { Link } from "../router";
import { useStore } from "../store";
import { METHOD_NAME, MonthPicker, Segments, signed, subtitle } from "../ui";
import { compare } from "./Expenses";
import { Bell, CardStack, DayBar, Glow, Legend, QuietNotice, TodayTile, TopCategories } from "./Home";
import { dueText, homeData, wallets } from "./home-data";
import { leftText } from "./Budget";

const PANEL = "border-radius:34px;padding:26px;box-sizing:border-box;box-shadow:inset 0 0 0 1px var(--rim),inset 0 1px 0 var(--rim2);";

/** Inicio on a wide screen. */
export function Dashboard({ state }: { state: State }) {
  const { setMonth, now } = useStore();
  const [front, setFront] = useState(0);
  const data = homeData(state);
  const { summary, quiet, next } = data;
  const items = wallets(state, summary);
  const wallet = items[front]!;
  const goals = state.goals.map((goal) => ({ ...goal, saved: goalProgress(state, goal.id).saved }));
  const goal = goals.find((item) => item.saved < item.target) ?? goals[0];
  const amount = money(data.hero);

  return (
    <div style="display:flex;flex-direction:column;gap:12px">
      <header style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;padding:4px 4px 4px 12px">
        <h1 style="font-size:26px;font-weight:550;letter-spacing:-.035em"><MonthPicker long size={20} month={state.month} today={state.today} onChange={setMonth} /></h1>
        <div style="display:flex;gap:8px;align-items:center">
          <Link class="b p" href="/anotar" style="height:52px;padding:0 24px 0 18px;border-radius:26px;display:flex;align-items:center;gap:8px;font-weight:550;font-size:16px"><Icon name="plus" size={20} />Anotar gasto</Link>
          <Bell state={now} size={52} />
        </div>
      </header>
      {quiet && <QuietNotice since={dayName(quiet.since).split(" ")[0]!} />}
      <div class="bento">
        <div style="grid-column:span 4;display:flex;flex-direction:column;gap:12px">
          <section style={`${PANEL}position:relative;overflow:hidden;background:linear-gradient(180deg,#120B30,#33237F)`}>
            <Glow small />
            <h2 style="font-size:19px;font-weight:500">{data.title}</h2>
            <div class="d" style={`font-size:${amount.length > 11 ? 40 : 54}px;margin-top:10px`}><Roll text={amount} /></div>
            {summary.budget > 0 ? <div><div style="margin-top:22px"><DayBar data={data} height={30} /></div><div style="margin-top:10px;font-size:14px">{data.pace || data.detail}</div><Legend data={data} /></div>
              : <div style="margin-top:22px"><Link class="b lg cta second" href="/presupuesto/limites">Poner mi presupuesto</Link></div>}
          </section>
          <section class="gr" style="--card:rgba(66,22,30,.66);flex:1;border-radius:34px;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;gap:20px;padding-top:24px;background:var(--grain),linear-gradient(180deg,#170B1E,#54202F 46%,#B9592A);box-shadow:inset 0 0 0 1px var(--rim),inset 0 1px 0 var(--rim2)">
            <div style="padding:0 26px">
              <div class="between" style="gap:10px"><h2 style="font-size:19px;font-weight:500">{wallet.name}</h2><Link class="b more" style="color:inherit;white-space:nowrap" href={`/gastos?medio=${wallet.method}`} aria-label={wallet.link}>Ver compras</Link></div>
              <div class="d" style="font-size:44px;margin-top:10px"><Roll text={money(wallet.amount)} /></div><div style="margin-top:8px;font-size:14px;min-height:40px;text-wrap:pretty">{wallet.detail}</div>
            </div>
            <div style="padding:0 26px"><CardStack front={front} onFront={setFront} items={items.map((item) => ({ name: item.name, sub: item.number, label: `Ver ${item.name}, ${money(item.amount)}` }))} /></div>
          </section>
        </div>
        <Spending state={state} />
        <Link class="b w na" href="/pagos" style="grid-column:span 2;min-height:214px;display:flex;flex-direction:column;justify-content:space-between">
          <span class="t17" style="white-space:nowrap">Próximo pago</span>
          {next ? <span class="block" style="min-width:0"><span class="d block" style={`font-size:${money(next.payment.amount).length > 8 ? 24 : 30}px;white-space:nowrap`}>{money(next.payment.amount)}</span><span class="e block" style="font-size:16px;margin-top:6px">{next.payment.name}</span><span class="block" style="font-size:13px">{dueText(next.day, state.today)}</span></span>
            : <span>{summary.current ? "Agrega tus pagos fijos." : "Ver los pagos"}</span>}
        </Link>
        <TodayTile data={data} style=";grid-column:span 2;min-height:214px;padding:24px" />
        {data.top.length > 0 ? <TopCategories data={data} style="grid-column:span 4;display:flex;flex-direction:column;justify-content:space-between" /> : <section class="w az" style="grid-column:span 4"><h2 class="t17">Gastos principales</h2><p style="margin-top:12px">Aparecerán cuando clasifiques tus compras.</p></section>}
        <Link class="b" href="/ahorro" style="grid-column:span 4;position:relative;overflow:hidden;border-radius:30px;min-height:214px;color:#F4FBFA;display:flex;flex-direction:column;justify-content:space-between;padding:20px 22px;box-sizing:border-box;box-shadow:inset 0 0 0 1px var(--rim)">
          <img src={dawn} alt="" style="position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover;object-position:50% 47%" /><span aria-hidden="true" style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(18,10,40,.78),rgba(18,10,40,.1) 38%,rgba(16,8,32,.86))" />
          <span class="t17" style="position:relative">{goal ? goal.name : "Ahorro"}</span>
          {goal ? <span class="block" style="position:relative"><span class="between" style="align-items:baseline;gap:10px"><span class="d" style="font-size:36px">{money(goal.saved)}</span><span style="font-size:14px">{percent(goal.saved, goal.target)} % de {money(goal.target)}</span></span><span class="hbar block" style="height:8px;background:rgba(255,255,255,.28);margin-top:14px"><span style={`width:${Math.min(100, percent(goal.saved, goal.target))}%;background:#fff`} /></span></span>
            : <span style="position:relative;font-size:16px">Crea tu primera meta</span>}
        </Link>
        <section class="g gl" style="grid-column:span 8;border-radius:34px;padding:22px 26px 10px;box-sizing:border-box;min-width:0">
          <div class="between"><h2 style="font-size:23px;font-weight:550;letter-spacing:-.03em">Movimientos recientes</h2><Link class="b more" style="margin:0" href="/gastos">Ver todos</Link></div>
          {summary.rows.length ? <Table state={state} rows={summary.rows.slice(0, 6)} /> : <p class="s" style="padding:28px 0">No hay movimientos en {data.name}. Las compras que avise tu banco aparecerán aquí solas.</p>}
        </section>
        <div style="grid-column:span 4;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">
          {tiles(summary.byCategory).map((item) => {
            const over = item.limit > 0 && item.amount > item.limit;
            return (
              <Link key={item.name} class="b g q" href="/presupuesto" style="border-radius:28px;padding:17px 18px;display:flex;flex-direction:column;justify-content:space-between;gap:16px;min-width:0">
                <span class="between" style="gap:8px;font-weight:500"><span class="e">{item.name}</span><Icon name={item.icon} size={20} /></span>
                <span><span class="block" style={`font-size:${money(item.amount).length > 9 ? 22 : 26}px;font-weight:500;letter-spacing:-.04em`}>{money(item.amount)}</span>
                  <span class="block" style={`font-size:13px;line-height:1.3;text-wrap:balance;color:${over ? "var(--mal)" : "var(--ink2)"}`}>{(!over && compare(item.amount, item.before, `en ${monthName(summary.previousMonth)}`)) || leftText(item)}</span></span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Six fit beside the movements: the ones with the most spent. */
const tiles = (items: Summary["byCategory"]) =>
  items.length <= 6 ? items : [...items].sort((a, b) => b.amount - a.amount).slice(0, 6);

function Table({ state, rows }: { state: State; rows: State["transactions"] }) {
  const date = (day: string) => (day === state.today ? "Hoy" : day === addDays(state.today, -1) ? "Ayer" : dayOfMonth(day));
  return (
    <div style="overflow-x:auto">
      <table class="table">
        <thead><tr class="s"><th scope="col" style="width:36%">Comercio</th><th scope="col">Categoría</th><th scope="col">Medio</th><th scope="col">Fecha</th><th scope="col">Valor</th></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <th scope="row"><Link class="b" href={`/gasto/${row.id}`} style="display:flex;align-items:center;gap:12px;font-weight:500"><span class="disc" style="width:40px;height:40px"><Icon name={transactionIcon(row, state.categories)} size={19} /></span><span class="e" style="max-width:280px">{row.name}</span></Link></th>
              <td style={row.counts && !row.category ? "color:#C9B8FF;font-weight:550" : undefined}>{!row.counts ? subtitle(row).split(",")[0] : row.category ?? "Elegir categoría"}</td>
              <td>{capital(METHOD_NAME[row.method])}</td><td>{date(row.day)}</td><td style="font-weight:500">{signed(row)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Round top for the axis: 1, 2, 2,5, 4, 5 or 8 times a power of ten, always split in four. */
function axisTop(value: number): number {
  const power = 10 ** Math.floor(Math.log10(Math.max(value, 1)));
  return ([1, 2, 4, 8, 10].find((step) => step * power >= value) ?? 10) * power;
}
const axisText = (minor: number) => (minor === 0 ? "$0" : minor >= 1e8 ? `$${String(Math.round(minor / 1e6) / 100).replace(".", ",")} M` : `$${Math.round(minor / 1e5)} k`);

function Spending({ state }: { state: State }) {
  const [range, setRange] = useState<"Mes" | "Año">("Mes");
  const [hover, setHover] = useState<number | null>(null);
  const { summary, name } = homeData(state);
  const { budget, day, length, previousMonth, spent, previousByNow, current } = summary;
  const byMonth = range === "Año";
  const last = accumulated(state, previousMonth);
  const lastAt = (index: number) => last[Math.min(index, last.length - 1)]!;
  const before = monthName(previousMonth);

  const months = Array.from({ length: 12 }, (_, index) => addMonths(state.today.slice(0, 7), index - 11));
  const values = byMonth ? months.map((month) => state.totals[month] ?? 0) : accumulated(state, state.month).map((value, index) => (index < day ? value : null));
  const top = axisTop(Math.max(budget, ...values.map((value) => value ?? 0), byMonth ? 0 : summary.previousTotal) * 1.02);
  const selected = hover ?? (byMonth ? 11 : day - 1);
  const value = values[selected] ?? null;
  const previous = byMonth ? 0 : lastAt(selected);
  const high = Math.max(value ?? 0, previous) / top;
  const over = months.filter((month) => budget && (state.totals[month] ?? 0) > budget).length;
  const count = values.length;
  const tag = (index: number) => (byMonth ? capital(monthName(months[index]!)).slice(0, 3) : [1, 5, 10, 15, 20, 25, length].includes(index + 1) && !(index + 1 === 25 && length < 28) ? String(index + 1) : "");
  const tip = byMonth ? `${capital(monthName(months[selected]!))}${selected === 11 ? ", hasta hoy" : ""}`
    : value === null ? `${selected + 1} de ${before}` : `${selected + 1} de ${name}${summary.previousTotal ? `. En ${before}, ${money(previous)}` : ""}`;

  return (
    <section class="gr" style={`${PANEL}grid-column:span 8;background:var(--grain),linear-gradient(180deg,#0E0A22,#1A1042 55%,#33217F)`}>
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:14px">
        <div>
          <h2 style="font-size:19px;font-weight:500">{byMonth ? "Gastado en 12 meses" : `Gastado en ${name}`}</h2>
          <div class="d" style="font-size:54px;margin-top:10px"><Roll text={money(byMonth ? sum(values.map((item) => item ?? 0)) : spent)} /></div>
          <div style="margin-top:10px;min-height:1.4em">{byMonth ? (!budget ? "" : over ? `${over} ${over === 1 ? "mes" : "meses"} por encima del presupuesto` : "Ningún mes por encima del presupuesto") : compare(spent, previousByNow, current ? `${before} a esta altura` : before)}</div>
        </div>
        <div style="width:210px"><Segments label="Periodo" options={["Mes", "Año"]} value={range} onChange={(next) => { setRange(next); setHover(null); }} /></div>
      </div>
      <div style="display:flex;justify-content:flex-end;flex-wrap:wrap;gap:6px 22px;margin-top:10px;font-size:13px;letter-spacing:0">
        {!byMonth && summary.previousTotal > 0 && <span style="display:flex;align-items:center;gap:6px"><span style="width:14px;height:2px;background:#C9B8FF" />{capital(before)}</span>}
        {budget > 0 && <span style="display:flex;align-items:center;gap:6px"><span class="dash" />Presupuesto, {money(budget)}</span>}
      </div>
      <div style="display:grid;grid-template-columns:52px minmax(0,1fr);margin-top:14px">
        <div aria-hidden="true" style="position:relative;height:320px;font-size:13px;letter-spacing:0">
          {[0, 1, 2, 3, 4].map((line) => <span key={line} style={`position:absolute;left:0;bottom:${line * 25}%;transform:translateY(50%)`}>{axisText((top / 4) * line)}</span>)}
        </div>
        <div
          role="img" aria-label={byMonth ? `Gasto de los últimos 12 meses, ${money(sum(values.map((item) => item ?? 0)))} en total` : `Gasto acumulado: ${money(spent)} al ${day} de ${name}; en ${before} iba en ${money(previousByNow)} el mismo día`}
          onPointerMove={(event) => { const box = event.currentTarget.getBoundingClientRect(); setHover(Math.max(0, Math.min(count - 1, Math.floor(((event.clientX - box.left) / box.width) * count)))); }}
          onPointerLeave={() => setHover(null)} style="position:relative;height:320px;touch-action:pan-y"
        >
          {budget > 0 && <div class="limit" style={`bottom:${(budget / top) * 100}%`} />}
          <div style="position:absolute;inset:0;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);align-items:end;justify-items:center">
            {values.map((item, index) => <span key={`${range}${index}`} class="column" style={`--i:${index};width:${byMonth ? 26 : 7}px;max-width:80%;border-radius:4px 4px 0 0;transition:background-color .15s;height:${item ? `${(item / top) * 100}%` : "3px"};background:${!item ? "var(--track)" : index === selected ? "var(--ink)" : "color-mix(in srgb,var(--ink) 46%,transparent)"}`} />)}
          </div>
          {!byMonth && summary.previousTotal > 0 && (
            <svg class="wipe" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible"><polyline points={values.map((_, index) => `${((index + 0.5) / count) * 100},${100 - (lastAt(index) / top) * 100}`).join(" ")} fill="none" stroke="#C9B8FF" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" /></svg>
          )}
          <div style={`position:absolute;z-index:2;left:${((selected + 0.5) / count) * 100}%;bottom:${high * 100}%;transform:translate(${selected / count > 0.4 ? "-100%" : "-8%"},${high > 0.75 ? "70px" : "-14px"});width:max-content;border-radius:18px;padding:12px 16px;background:var(--ng),rgba(44,36,78,.72);backdrop-filter:var(--blur);-webkit-backdrop-filter:var(--blur);pointer-events:none;transition:left .18s cubic-bezier(.22,1,.36,1),bottom .18s cubic-bezier(.22,1,.36,1);box-shadow:var(--edge),var(--shade)`}>
            <div style="font-size:19px;font-weight:550;letter-spacing:-.03em">{money(value ?? previous)}</div><div style="font-size:13px;margin-top:2px">{tip}</div>
          </div>
        </div>
        <span /><div aria-hidden="true" style="display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);justify-items:center;font-size:13px;letter-spacing:0;margin-top:10px">{values.map((_, index) => <span key={index} style="white-space:nowrap;height:18px">{tag(index)}</span>)}</div>
      </div>
    </section>
  );
}
