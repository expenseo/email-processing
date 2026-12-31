import { useState } from "preact/hooks";
import { monthName } from "../../../shared/dates";
import { money, percent } from "../../../shared/format";
import { sum, summarize } from "../../../shared/summary";
import type { State } from "../../../shared/types";
import { Icon } from "../icons";
import { Roll } from "../motion";
import { goBack, Link } from "../router";
import { useStore } from "../store";
import { BarChart, MoneyInput, MonthPicker, SubPage, Submit } from "../ui";

export function Budget({ state }: { state: State }) {
  const { setMonth } = useStore();
  const { byCategory, spent, budget, current, uncategorized } = summarize(state);
  const name = monthName(state.month);
  // Each bar is the part of its own limit; without one, it fills up to the line.
  const parts = byCategory.map((item) => ({ ...item, part: item.limit ? item.amount / item.limit : item.amount ? 1 : 0 }));
  const top = Math.min(2, Math.max(1, ...parts.map((item) => item.part))) * 1.045;
  const largest = parts.reduce((best, item, index) => (item.part > parts[best]!.part ? index : best), 0);
  const [picked, setPicked] = useState<number | null>(null);
  const chosen = parts[picked ?? largest]!;

  return (
    <div class="page">
      <header class="head"><h1>Presupuesto</h1><MonthPicker month={state.month} today={state.today} onChange={setMonth} /></header>
      <section class="w vi" style="margin:18px 20px 0">
        <div class="s" style="font-size:14px">Gastado en {name}</div>
        <div class="d" style="font-size:46px;margin-top:6px"><Roll text={money(spent)} /></div>
        <div style="font-size:14px;margin-top:8px">{budget ? `${percent(spent, budget)} % de ${money(budget)}` : "Aún no tienes límites"}</div>
        {budget ? (
          <>
            <div class="s" style="display:flex;align-items:center;gap:7px;margin-top:20px;font-size:12px;letter-spacing:0"><span class="dash" />Límite de cada categoría</div>
            <BarChart
              selected={picked ?? largest} onSelect={setPicked} limit={1 / top}
              bars={parts.map((item) => {
                const size = Math.min(1, item.part / top);
                return {
                  key: item.name, tag: <Icon name={item.icon} size={parts.length > 16 ? 12 : parts.length > 11 ? 15 : 20} />, size,
                  over: item.part > 1 ? (size - 1 / top) / size : 0,
                  label: item.limit ? `${item.name}, ${percent(item.amount, item.limit)} % del límite` : `${item.name}, ${money(item.amount)}, sin límite`,
                };
              })}
            />
            <div class="between" style="margin-top:14px;padding-top:14px;border-top:1px solid var(--rim);font-weight:500">
              <span key={chosen.name} class="swap">{chosen.name}</span><span key={`${chosen.name}%`} class="swap">{chosen.limit ? `${percent(chosen.amount, chosen.limit)} % de ${money(chosen.limit)}` : "Sin límite"}</span>
            </div>
          </>
        ) : current && <Link class="b lg cta second" style="margin-top:22px" href="/presupuesto/limites">Poner mis límites</Link>}
      </section>
      <section style="padding:26px 20px 0">
        <div class="between"><h2 class="t21">Por categoría</h2>{current && budget > 0 && <Link class="b more" href="/presupuesto/limites">Cambiar límites</Link>}</div>
        <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:18px">
          {byCategory.map((item) => (
            <Link key={item.name} class="b g q" href={`/gastos?q=${encodeURIComponent(item.name)}`} style="border-radius:24px;padding:18px;min-width:0">
              <span class="between" style="gap:6px;font-size:14px"><span class="e">{item.name}</span><Icon name={item.icon} size={18} /></span>
              <span class="block" style="font-size:21px;font-weight:550;letter-spacing:-.035em;margin-top:14px">{money(item.amount)}</span>
              <span class="block" style={`font-size:13px;color:${item.limit && item.amount > item.limit ? "var(--mal)" : "var(--ink2)"}`}>{leftText(item)}</span>
            </Link>
          ))}
        </div>
        <Link class="b g cta second" style="margin-top:10px" href="/presupuesto/categorias">Editar categorías</Link>
        {uncategorized.length > 0 && (
          <Link class="b between" href={`/gasto/${uncategorized[0]!.id}`} style="padding:16px 0 4px;min-height:44px;box-sizing:border-box;font-size:14px">
            <span>{uncategorized.length} {uncategorized.length === 1 ? "compra" : "compras"} sin categoría, {money(sum(uncategorized.map((row) => row.amount)))}</span>
            <span style="color:var(--vi);font-weight:550">Clasificar</span>
          </Link>
        )}
      </section>
    </div>
  );
}

export function leftText({ amount, limit }: { amount: number; limit: number }): string {
  if (!limit) return "Sin límite";
  return amount > limit ? `Te pasaste ${money(amount - limit)}` : `Quedan ${money(limit - amount)}`;
}

export function Limits({ state }: { state: State }) {
  const { save } = useStore();
  const [limits, setLimits] = useState(() => Object.fromEntries(state.categories.map(({ name }) => [name, state.limits[name] ?? 0])));
  const [done, setDone] = useState<string | null>(null);
  const { byCategory, previousMonth } = summarize(state);
  const total = sum(Object.values(limits));
  return (
    <SubPage title="Límites del mes" back="/presupuesto">
      <div style="text-align:center;padding:30px 0 28px">
        <div class="s" style="font-size:16px">Tu presupuesto</div>
        <div class="d" style={`font-size:${money(total).length > 11 ? 44 : 54}px;margin-top:10px`} aria-live="polite"><Roll text={money(total)} /></div>
        <p class="s" style="margin-top:12px;font-size:14px;text-wrap:balance">Es la suma de tus límites. Rige desde {monthName(state.month)} hasta que los cambies.</p>
      </div>
      <div class="g fields">
        {byCategory.map(({ name, icon, amount }) => (
          <label key={name} class="field" style="min-height:64px">
            <Icon name={icon} />
            <span style="flex:1"><span class="block" style="font-weight:500">{name}</span><span class="s block" style="font-size:13px">{amount ? `Llevas ${money(amount)}` : "Sin gastos"}</span></span>
            <MoneyInput value={limits[name] ?? 0} placeholder="$0" onChange={(value) => { setLimits({ ...limits, [name]: value }); setDone(null); }} style="width:120px;flex:none;font-weight:550" aria-label={`Límite de ${name}`} />
          </label>
        ))}
      </div>
      {!Object.keys(state.limits).length && <p class="s" style="margin:14px 4px 0;font-size:14px;text-wrap:pretty">Si no sabes cuánto poner, mira lo que gastaste en {monthName(previousMonth)} y ajusta después.</p>}
      <div class="push" />
      <Submit
        text={total ? `Guardar ${money(total)}` : "Escribe al menos un límite"} disabled={!total} done={done}
        onSubmit={async () => {
          if (!await save("PUT", "limits", { limits })) return;
          setDone("Límites guardados");
          setTimeout(() => goBack("/presupuesto"), 900);
        }}
      />
    </SubPage>
  );
}
