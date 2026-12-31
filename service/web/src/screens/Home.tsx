import type { TargetedPointerEvent } from "preact";
import { useRef, useState } from "preact/hooks";
import { dayName } from "../../../shared/dates";
import { money, shortMoney } from "../../../shared/format";
import { goalProgress, hasNewAlerts, openLoans } from "../../../shared/summary";
import type { State } from "../../../shared/types";
import glow from "../img/glow.webp";
import { Icon } from "../icons";
import { Roll } from "../motion";
import { Link } from "../router";
import { useStore } from "../store";
import { Arc, joinClass, MonthPicker, Round, TransactionRow } from "../ui";
import { LoansLink } from "./Loans";
import { dueText, homeData, todayPosition, wallets } from "./home-data";

export const Glow = ({ small = false }: { small?: boolean }) => (
  <div class={joinClass("fl", small && "k")} aria-hidden="true"><img src={glow} alt="" /><img src={glow} alt="" /><i /><b /></div>
);

const bySize = (text: string, steps: [number, number][], base: number) => steps.find(([length]) => text.length > length)?.[1] ?? base;

export function Home({ state, loading = false }: { state: State; loading?: boolean }) {
  const { setMonth, now } = useStore();
  const [full, setFull] = useState(false);
  const data = homeData(state);
  const { summary, quiet, next } = data;
  const { current, budget, rows } = summary;
  const goal = state.goals.find((item) => goalProgress(state, item.id).saved < item.target);
  const exact = money(data.hero);
  const payment = next && money(next.payment.amount).slice(1);

  return (
    <div class={joinClass("page", loading && "cargando")} aria-busy={loading}>
      <section class="hero" style="border-radius:0 0 40px 40px;position:relative;overflow:hidden;background:linear-gradient(180deg,var(--h1) 0%,#150D38 52%,#33237F 100%);padding-top:calc(22px + var(--top))">
        <Glow />
        <header class="between" style="padding:0 20px">
          <Round href="/cuenta" label="Tu cuenta" glass="lg">
            <span style="font-weight:600;font-size:16px;letter-spacing:0">{state.user.name.slice(0, 2).toUpperCase()}</span>
          </Round>
          <MonthPicker month={state.month} today={state.today} onChange={setMonth} />
          <Bell state={now} />
        </header>
        <div class="sink" style="text-align:center;padding:26px 20px 0;display:flex;flex-direction:column;align-items:center;gap:9px">
          <h1 class="s" style="font-size:16px;font-weight:400">{data.title}</h1>
          <button
            type="button" class="b d n" onClick={() => setFull(!full)} aria-label={`${exact}, ${full ? "ver abreviado" : "ver completo"}`}
            style={`font-size:${full ? bySize(exact, [[11, 46], [10, 52]], 62) : 62}px;white-space:nowrap;text-align:center`}
          >
            <Roll text={full ? exact : shortMoney(data.hero)} />
          </button>
          <div class="n">{data.detail}</div>
        </div>
        {budget ? <Blocks data={data} /> : (
          <div style="padding:26px 20px 0">
            <Link class="b lg cta second" href="/presupuesto/limites">Poner mi presupuesto</Link>
          </div>
        )}
        <Wallets state={state} data={data} />
      </section>

      <div style="display:grid;grid-template-columns:minmax(0,1fr) 54px minmax(0,1fr);gap:8px;padding:14px 20px 0">
        <Link class="b p" href="/anotar" style={ACTION}><Icon name="plus" size={20} />Gasto</Link>
        <Link class="b g" href="/pagos" aria-label="Pagos pendientes" style="height:54px;border-radius:27px;display:grid;place-items:center"><Icon name="calendar" /></Link>
        <Link class="b g" href={goal ? `/ahorro/${goal.id}/apartar` : "/ahorro"} style={ACTION}><Icon name="flag" size={20} />Ahorrar</Link>
      </div>

      {quiet && <QuietNotice since={dayName(quiet.since).split(" ")[0]!} style="margin:14px 20px 0" />}

      <div style="padding:14px 20px 0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">
        <Link class="b w na" href="/pagos" style={TILE}>
          <span class="t17" style="white-space:nowrap">Próximo pago</span>
          {next && payment ? (
            <span class="block" style="min-width:0">
              <span class="d n block" style={`font-size:${bySize(payment, [[9, 22], [7, 25], [6, 29]], 33)}px;white-space:nowrap`}><span style="font-size:.55em;letter-spacing:0;margin-right:2px">$</span>{payment}</span>
              <span class="e n block" style="font-size:16px;margin-top:6px">{next.payment.name}</span>
              <span class="n block" style="font-size:13px">{dueText(next.day, state.today)}</span>
            </span>
          ) : <span>{current ? "Agrega tus pagos fijos para descontarlos de lo que te queda." : "Ver los pagos de este mes"}</span>}
        </Link>
        <TodayTile data={data} />
      </div>

      {data.top.length > 0 && <TopCategories data={data} style="margin:12px 20px 0" />}
      {current && openLoans(state).length > 0 && <LoansLink state={state} style="margin:12px 20px 0" />}

      {rows.length > 0 || loading ? (
        <section style="padding:26px 20px 0">
          <div class="between" style="margin-bottom:6px"><h2 class="t21">Movimientos recientes</h2><Link class="b more" style="margin:0" href="/gastos">Ver todos</Link></div>
          {rows.slice(0, 5).map((row) => <TransactionRow key={row.id} row={row} />)}
        </section>
      ) : (
        <section style="padding:28px 20px 0">
          <h2 class="t21">{current ? `Aún no hay gastos en ${data.name}` : `No hay gastos en ${data.name}`}</h2>
          {current && (
            <>
              <p class="s" style="margin:8px 0 18px;text-wrap:pretty">Cuando tu banco te avise de una compra por correo, aparecerá aquí sola. También puedes anotar lo que pagues en efectivo.</p>
              <Link class="b g" href={state.bank.lastNoticeAt ? "/pagos" : "/conectar/banco"} style="display:flex;align-items:center;gap:12px;padding:12px 16px 12px 18px;border-radius:24px;min-height:44px">
                <Icon name={state.bank.lastNoticeAt ? "calendar" : "mail"} />
                <span class="grow">{state.bank.lastNoticeAt ? `Revisar los pagos fijos de ${data.name}` : "Conectar los avisos de tu banco"}</span><Icon name="right" size={17} />
              </Link>
            </>
          )}
        </section>
      )}
    </div>
  );
}

const ACTION = "height:54px;border-radius:27px;display:flex;align-items:center;justify-content:center;gap:8px;font-weight:550;font-size:16px";
const TILE = "min-height:206px;padding:22px 20px;display:flex;flex-direction:column;justify-content:space-between";

export function Bell({ state, size = 46 }: { state: State | null; size?: number }) {
  const fresh = state !== null && hasNewAlerts(state);
  return (
    <Link class={joinClass("b g round", fresh && "fresh")} href="/avisos" aria-label={fresh ? "Avisos, hay nuevos" : "Avisos"} style={`width:${size}px;height:${size}px`}>
      <Icon name="bell" />{fresh && <span class="dot" style={size > 46 ? "top:13px;right:14px" : undefined} />}
    </Link>
  );
}

type Data = ReturnType<typeof homeData>;

function Blocks({ data }: { data: Data }) {
  const at = todayPosition(data.summary);
  return (
    <div style="padding:26px 20px 0">
      <DayBar data={data} />
      {data.summary.current && (
        <div aria-hidden="true" style="position:relative;height:20px;font-size:12px;letter-spacing:0">
          <span style={`position:absolute;top:4px;left:${at}%;transform:translateX(${at < 4 ? "0" : at > 96 ? "-100%" : "-50%"})`}>Hoy</span>
        </div>
      )}
      {data.pace && <p class="n" style="margin-top:4px;font-size:14px;text-wrap:balance">{data.pace}</p>}
      <Legend data={data} />
    </div>
  );
}

export function DayBar({ data, height = 34 }: { data: Data; height?: number }) {
  const { spent, pending, budget } = data.summary;
  return (
    <div class="days" role="img" style={`height:${height}px`} aria-label={`Gastado ${money(spent)}, por pagar ${money(pending)}, de ${money(budget)}`}>
      {data.blocks.map((kind, index) => <span key={index} class={kind} style={`--i:${index}`} />)}
    </div>
  );
}

export function Legend({ data }: { data: Data }) {
  return (
    <dl style={`display:grid;grid-template-columns:repeat(${data.legend.length === 4 ? 2 : 3},minmax(0,1fr));gap:8px;margin-top:16px;font-size:13px`}>
      {data.legend.map((item) => (
        <div key={item.name}>
          <dt style="display:flex;align-items:center;gap:6px;color:var(--ink2)"><span style={`width:9px;height:9px;border-radius:3px;flex:none;background:${item.color}`} />{item.name}</dt>
          <dd class="n" style="margin-top:2px;font-weight:550;font-size:15px;letter-spacing:-.02em">{money(item.amount)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Three stacked cards. Touching or throwing the front one sends it to the back. */
export function CardStack({ items, front, onFront }: { items: { name: string; sub: string; amount?: string; label: string }[]; front: number; onFront: (index: number) => void }) {
  const drag = useRef<{ x: number; at: number; time: number; speed: number; moved: boolean } | null>(null);
  const moved = useRef(false);
  const pull = (event: TargetedPointerEvent<HTMLButtonElement>) => {
    const now = drag.current;
    if (!now) return;
    const far = event.clientX - now.x;
    if (!now.moved && Math.abs(far) < 8) return;
    now.moved = moved.current = true;
    now.speed = (far - now.at) / Math.max(1, event.timeStamp - now.time);
    now.at = far;
    now.time = event.timeStamp;
    event.currentTarget.style.translate = `${far}px`;
    event.currentTarget.style.rotate = `${far / 28}deg`;
  };
  const drop = (event: TargetedPointerEvent<HTMLButtonElement>) => {
    const last = drag.current;
    drag.current = null;
    if (!last?.moved) return;
    const card = event.currentTarget;
    const from = { translate: `${last.at}px`, rotate: `${last.at / 28}deg` };
    card.style.translate = card.style.rotate = "";
    // Where it would stop decides, so a short flick is enough.
    if (event.type === "pointerup" && Math.abs(last.at + last.speed * 160) > 90) onFront((front + 1) % items.length);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    card.animate([from, { translate: "0px", rotate: "0deg" }], { duration: 520, easing: "cubic-bezier(.22,1,.36,1)" });
  };
  return (
    <div style="position:relative;height:118px">
      {items.map((item, index) => {
        const depth = (index - front + items.length) % items.length;
        return (
          <button
            key={item.name} type="button" class="b" aria-label={item.label} onPointerDown={(event) => {
              moved.current = false;
              if (!depth) drag.current = { x: event.clientX, at: 0, time: event.timeStamp, speed: 0, moved: false };
            }}
            onPointerMove={pull} onPointerUp={drop} onPointerCancel={drop}
            onClick={() => { if (!moved.current) onFront(depth ? index : (front + 1) % items.length); }}
            style={`position:absolute;left:0;right:0;bottom:0;height:86px;width:100%;box-sizing:border-box;border-radius:22px 22px 0 0;padding:15px 18px;background:var(--ng),var(--card);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);box-shadow:inset 0 1px 0 var(--rim2),inset 0 0 0 1px var(--rim);transform-origin:50% 0;touch-action:pan-y;transition:transform .6s var(--spring),opacity .35s;transform:translateY(${-15 * depth}px) scale(${1 - 0.07 * depth});z-index:${items.length - depth}`}
          >
            <span style={`display:flex;justify-content:space-between;gap:12px;transition:opacity .3s;opacity:${depth ? 0 : 1}`}>
              <span style="min-width:0"><span class="e block" style="font-weight:550">{item.name}</span><span class="e block" style="font-size:13px">{item.sub}</span></span>
              {item.amount && <span class="n" style="font-size:19px;font-weight:550;letter-spacing:-.03em;white-space:nowrap">{item.amount}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Wallets({ state, data }: { state: State; data: Data }) {
  const [front, setFront] = useState(0);
  return (
    <div style="padding:26px 20px 0">
      <CardStack
        front={front} onFront={setFront}
        items={wallets(state, data.summary).map((wallet) => ({ ...wallet, amount: money(wallet.amount), label: `Ver ${wallet.name}, ${money(wallet.amount)}` }))}
      />
    </div>
  );
}

export function QuietNotice({ since, style }: { since: string; style?: string }) {
  return (
    <Link class="b g" href="/sin-avisos" style={`border-radius:30px;padding:16px 20px 16px 16px;display:flex;align-items:center;gap:14px;${style ?? ""}`}>
      <span style="width:46px;height:46px;border-radius:50%;flex:none;display:grid;place-items:center;background:var(--na);color:#2A0F04"><Icon name="warning" size={24} style="margin-top:-3px" /></span>
      <span class="grow"><span class="block" style="font-size:16px;font-weight:550">Sin avisos desde el {since}</span><span class="block" style="font-size:14px;margin-top:2px">Pueden faltar compras con BBVA</span></span>
      <Icon name="right" size={17} />
    </Link>
  );
}

export function TodayTile({ data, style = "" }: { data: Data; style?: string }) {
  const { current, spentToday, dayBudget, budget } = data.summary;
  const amount = money(current ? spentToday : data.average);
  const size = amount.length > 9 ? 14 : amount.length > 7 ? 18 : 21;
  return (
    <Link class="b w vi" href="/gastos" style={TILE + style}>
      <span class="t17">{current ? "Gasto de hoy" : "Gasto por día"}</span>
      {current && budget > 0 ? (
        <span class="block">
          <span class="block" style="position:relative">
            <Arc part={dayBudget ? Math.min(1, spentToday / dayBudget) : 1} count={27} width={132} height={70} outer={63} inner={52} stroke={2.4} on="var(--vi)" off={0.24} label={`Hoy llevas ${amount} de ${money(dayBudget)}`} />
            <span class="d" style={`position:absolute;left:0;right:0;bottom:-2px;display:flex;justify-content:center;white-space:nowrap;font-size:${size}px`}><span class="n"><Roll text={amount} /></span></span>
          </span>
          <span style="display:flex;justify-content:center;font-size:13px;margin-top:8px"><span class="n">de {money(dayBudget)}</span></span>
        </span>
      ) : <span class="d n block" style={`font-size:${bySize(amount, [[10, 22], [8, 25], [7, 29]], 33)}px`}>{amount}</span>}
    </Link>
  );
}

export function TopCategories({ data, style = "" }: { data: Data; style?: string }) {
  const names = data.top.some((item) => item.name.length > 12) ? 112 : 88;
  return (
    <section class="w az" style={`padding:22px 24px 26px;${style}`}>
      <div class="between" style="margin-bottom:14px"><h2 class="t17">Gastos principales</h2><Link class="b more" href="/presupuesto">Ver todos</Link></div>
      <div style="display:flex;flex-direction:column;gap:14px">
        {data.top.map((item) => (
          <div key={item.name} style={`display:grid;grid-template-columns:${names}px minmax(0,1fr) 46px;gap:10px;align-items:center;font-size:14px`}>
            <span class="e n">{item.name}</span>
            <span class="hbar"><span style={`width:${Math.min(100, item.percent)}%;background:${item.over ? "var(--mal)" : "linear-gradient(90deg,#2F80D0,#A9D6FF)"}`} /></span>
            <span class="n" style={`justify-self:end;white-space:nowrap;font-weight:500;color:${item.over ? "var(--mal)" : "var(--ink)"}`}>{item.percent} %</span>
          </div>
        ))}
      </div>
    </section>
  );
}
