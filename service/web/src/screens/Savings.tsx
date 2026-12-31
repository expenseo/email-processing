import { useEffect, useRef, useState } from "preact/hooks";
import { addMonths, monthName, monthOf } from "../../../shared/dates";
import { money, percent } from "../../../shared/format";
import { goalMonth, goalProgress, sum, summarize } from "../../../shared/summary";
import { GOAL_ICONS, type Goal, type GoalIcon, type State } from "../../../shared/types";
import { GOAL_ICON_NAMES, Icon } from "../icons";
import lake from "../img/lake.jpg";
import { Roll } from "../motion";
import { goBack, Link, navigate } from "../router";
import { call, useStore } from "../store";
import { Arc, Chips, MoneyInput, Round, SubPage, Submit } from "../ui";

const STEP = 1_000_000; // $10.000
const roundUp = (value: number) => Math.ceil(value / STEP) * STEP;
/** Enough to get there in half a year, for someone who has not saved yet. */
const suggested = (remaining: number) => roundUp(remaining / 6);

/** "en junio", or "en junio de 2028" when it is another year. */
const inMonth = (month: string, today: string) => `en ${monthName(month)}${month.slice(0, 4) === today.slice(0, 4) || month <= addMonths(monthOf(today), 11) ? "" : ` de ${month.slice(0, 4)}`}`;

export function Savings({ state }: { state: State }) {
  const goals = state.goals.map((goal) => ({ ...goal, ...goalProgress(state, goal.id) }));
  const main = goals.find((goal) => goal.saved < goal.target) ?? goals[0];
  const others = goals.filter((goal) => goal !== main);
  const remaining = main ? main.target - main.saved : 0;
  const pace = main ? main.pace || suggested(remaining) : 0;
  const reached = main && goalMonth(state.today, remaining, pace);
  return (
    <div class="page">
      <section class="hero" style="position:relative;height:640px;overflow:hidden;border-radius:var(--hero-r, 0 0 40px 40px);color:#F4FBFA;background:var(--fade)">
        <img class="drift" src={lake} alt="" style="position:absolute;left:0;top:-70px;width:100%;height:844px;object-fit:cover" />
        <div aria-hidden="true" style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(4,20,26,.45) 0,rgba(4,20,26,0) 22%,rgba(4,20,26,0) 34%,rgba(5,18,24,.72) 58%,var(--fade) 94%)" />
        <header class="head" style="position:relative"><h1>Ahorro</h1><Round icon="plus" label="Crear una meta" href="/ahorro/nueva" glass="lg" /></header>
        <div style="position:absolute;left:0;right:0;bottom:26px;text-align:center;padding:0 24px">
          {main ? (
            <>
              <div style="position:relative;max-width:342px;margin:0 auto">
                <Arc part={main.saved / main.target} count={49} width={342} height={172} outer={163} inner={146} stroke={3} on="#fff" off={0.3} label={`Llevas el ${percent(main.saved, main.target)} % de la meta`} />
                <div style="position:absolute;left:0;right:0;bottom:6px">
                  <Link class="b e block" href={`/ahorro/${main.id}`} style="font-size:17px;font-weight:500;text-align:center;padding:10px 40px 0">{main.name}</Link>
                  <div class="d" style={`font-size:${money(main.saved).length > 11 ? 36 : 45}px;margin-top:10px`}><Roll text={money(main.saved)} /></div>
                </div>
              </div>
              <div style="margin-top:12px">{percent(main.saved, main.target)} % de {money(main.target)}</div>
              <p style="margin:18px auto 20px;font-size:17px;line-height:1.38;max-width:290px;text-wrap:balance">
                {remaining > 0 ? `Si apartas ${money(pace)} cada mes, llegas ${inMonth(reached!, state.today)}.` : "Llegaste a tu meta."}
              </p>
              {remaining > 0
                ? <Link class="b lg cta second" href={`/ahorro/${main.id}/apartar`}>Apartar para esta meta</Link>
                : <Link class="b lg cta second" href="/ahorro/nueva">Crear otra meta</Link>}
            </>
          ) : (
            <>
              <h2 class="lead">¿Para qué quieres ahorrar?</h2>
              <p style="margin:12px auto 24px;font-size:17px;line-height:1.38;max-width:300px;text-wrap:balance">Pon una meta y aparta un poco cada mes. Se descuenta de lo que te queda libre.</p>
              <Link class="b lg cta second" href="/ahorro/nueva">Crear mi primera meta</Link>
            </>
          )}
        </div>
      </section>
      {goals.length > 0 && (
        <section style="padding:26px 20px 0">
          {others.length > 0 && <h2 class="t21" style="margin-bottom:8px">Otras metas</h2>}
          {others.map((goal) => (
            <Link key={goal.id} class="b row" href={goal.saved < goal.target ? `/ahorro/${goal.id}/apartar` : `/ahorro/${goal.id}`} style="gap:14px;min-height:84px">
              <span class="g round" style="width:48px;height:48px"><Icon name={goal.icon} size={22} /></span>
              <span class="grow">
                <span class="between" style="gap:10px;font-weight:500"><span class="e">{goal.name}</span><span>{money(goal.saved)}</span></span>
                <span class="hbar block" style="height:7px;margin:9px 0 7px"><span style={`background:var(--ag);width:${Math.min(100, percent(goal.saved, goal.target))}%`} /></span>
                <span class="s block" style="font-size:13px">{percent(goal.saved, goal.target)} % de {money(goal.target)}</span>
              </span>
            </Link>
          ))}
          <div class="between" style="margin-top:10px;padding-top:16px;border-top:1px solid var(--rim)"><span class="s">Ahorrado en total</span><span style="font-weight:550">{money(sum(goals.map((goal) => goal.saved)))}</span></div>
        </section>
      )}
    </div>
  );
}

export function SetAside({ state, goal }: { state: State; goal: Goal }) {
  const { save, refresh, say } = useStore();
  const { saved, pace } = goalProgress(state, goal.id);
  const { free, budget } = summarize(state);
  const remaining = Math.max(0, goal.target - saved);
  const top = Math.min(roundUp(remaining), 500_000_000);
  const [amount, setAmount] = useState(Math.min(top, pace || suggested(remaining)));
  const [deposit, setDeposit] = useState<{ id: string; amount: number } | null>(null);
  // Once saved, the state already includes it.
  const value = deposit ? 0 : Math.min(amount, remaining);
  const reached = goalMonth(state.today, remaining - value, deposit?.amount ?? value);
  const far = reached && reached > addMonths(monthOf(state.today), 36);

  return (
    <SubPage title="Apartar" back="/ahorro">
      <section class="w ag" style="margin-top:22px;display:flex;flex-direction:column;flex:1;min-height:560px">
        <div class="between" style="padding:4px 4px 0">
          <h2 class="e" style="font-size:19px;font-weight:500">{goal.name}</h2>
          {state.goals.length > 1 && (
            <label class="pick" style="font-size:14px;font-weight:400;min-height:44px">
              <span>Cambiar</span>
              <select aria-label="Cambiar de meta" value={goal.id} onChange={(event) => navigate(`/ahorro/${event.currentTarget.value}/apartar`, { replace: true })}>
                {state.goals.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
          )}
        </div>
        <div style="margin:0 -24px;flex:1;display:flex;flex-direction:column;justify-content:center;text-align:center;overflow:hidden">
          <div style="font-size:16px">{deposit ? "Apartaste" : "Este mes aparto"}</div>
          <div class="d" style={`font-size:${money(deposit?.amount ?? value).length > 10 ? 46 : 58}px;margin:12px 0 34px`} aria-live="polite">{money(deposit?.amount ?? value)}</div>
          {!deposit && <Ruler value={amount} max={top} onChange={setAmount} />}
        </div>
        <div style="padding:20px 4px 4px;display:grid;gap:11px">
          <div role="img" aria-label={`Con este aporte llevas el ${percent(saved + value, goal.target)} % de la meta`} style="display:flex;height:12px;border-radius:6px;background:var(--track);overflow:hidden;margin-bottom:3px;gap:2px">
            <span style={`width:${(saved / goal.target) * 100}%;background:var(--ag)`} /><span style={`width:${(value / goal.target) * 100}%;background:var(--ink)`} />
          </div>
          <Line name={deposit ? "Llevas ahorrado" : "Llevarías ahorrado"} value={money(saved + value)} />
          <Line name="Llegas a la meta" value={!remaining ? "¡Ya llegaste!" : !reached ? "Sin fecha" : value >= remaining ? "Con este aporte" : far ? "En más de 3 años" : inMonth(reached, state.today).replace("en", "En")} />
          {budget > 0 && <Line name={`Te quedan libres en ${monthName(state.month)}`} value={money(free - value)} bad={free - value < 0} />}
        </div>
      </section>
      <div style="height:16px;flex:none" />
      {deposit ? (
        <>
          <button type="button" class="b p cta" onClick={() => goBack("/ahorro")}><Icon name="check" />Listo</button>
          <button type="button" class="b quiet" onClick={async () => { if (await save("DELETE", `deposits/${deposit.id}`)) setDeposit(null); }}>Deshacer</button>
        </>
      ) : (
        <Submit
          text={value ? `Apartar ${money(value)}` : "Elige un monto"} disabled={!value}
          onSubmit={async () => {
            // Both change together, so that the numbers never count it twice.
            const result = await call<{ id: string }>("POST", `goals/${goal.id}/deposits`, { amount: value }).catch(() => null);
            if (!result) return say("No se pudo guardar. Revisa tu conexión e intenta de nuevo.");
            setDeposit({ id: result.id, amount: value });
            await refresh();
          }}
        />
      )}
    </SubPage>
  );
}

const Line = ({ name, value, bad }: { name: string; value: string; bad?: boolean }) => (
  <div class="between"><span>{name}</span><span style={`font-weight:550;text-align:right;${bad ? "color:var(--mal)" : ""}`}>{value}</span></div>
);

const TICK = 9;
/** Slides under a fixed mark, keeps the speed of the finger and stops on a step. */
function Ruler({ value, max, onChange }: { value: number; max: number; onChange: (value: number) => void }) {
  const [position, setPosition] = useState(value);
  const drag = useRef<{ x: number; from: number; trail: [number, number][] } | null>(null);
  const live = useRef(value);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const clamp = (next: number) => Math.max(0, Math.min(max, next));
  const snap = (next: number) => clamp(Math.round(next / STEP) * STEP);
  const move = (next: number) => {
    live.current = clamp(next);
    setPosition(live.current);
    onChange(snap(live.current));
  };
  const release = () => {
    const last = drag.current;
    if (!last) return;
    drag.current = null;
    const [first, end] = [last.trail[0]!, last.trail.at(-1)!];
    const time = end[1] - first[1];
    const speed = time > 0 && performance.now() - end[1] < 60 ? (-(end[0] - first[0]) / time / TICK) * STEP : 0;
    const target = snap(live.current + speed * 180);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return move(target);
    // Critically damped spring from where the finger let go.
    const start = performance.now();
    const distance = live.current - target;
    const stiffness = 0.012;
    const momentum = speed + stiffness * distance;
    const tick = (now: number) => {
      const t = Math.max(0, now - start);
      const left = (distance + momentum * t) * Math.exp(-stiffness * t);
      if (t > 700 || (Math.abs(left) < STEP / 70 && t > 120)) return move(target);
      move(target + left);
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  };

  // Only the marks that can be seen are drawn.
  const center = Math.round(position / STEP);
  const first = Math.max(0, center - 50);
  const last = Math.min(max / STEP, center + 50);
  const marks = Array.from({ length: last - first + 1 }, (_, index) => first + index);
  const name = (tick: number) => (tick >= 100 ? `$${String(tick / 100).replace(".", ",")} M` : money(tick * STEP));
  return (
    <div
      onPointerDown={(event) => {
        cancelAnimationFrame(frame.current);
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, from: live.current, trail: [[event.clientX, performance.now()]] };
      }}
      onPointerMove={(event) => {
        if (!drag.current) return;
        drag.current.trail = [...drag.current.trail.slice(-4), [event.clientX, performance.now()]];
        move(drag.current.from - ((event.clientX - drag.current.x) / TICK) * STEP);
      }}
      onPointerUp={release} onPointerCancel={release}
      style="position:relative;height:104px;cursor:grab;touch-action:pan-y;user-select:none;-webkit-user-select:none;-webkit-mask-image:linear-gradient(90deg,transparent,#000 18%,#000 82%,transparent);mask-image:linear-gradient(90deg,transparent,#000 18%,#000 82%,transparent)"
    >
      <div aria-hidden="true" style={`position:absolute;left:50%;top:0;width:0;transform:translateX(${(-position / STEP) * TICK}px)`}>
        {marks.map((tick) => {
          const major = tick % 10 === 0;
          return (
            <span key={tick}>
              <span style={`position:absolute;left:${tick * TICK}px;top:${major ? 0 : 12}px;height:${major ? 60 : 36}px;width:2px;margin-left:-1px;border-radius:1px;background:var(--ink);opacity:${major ? 0.8 : 0.38}`} />
              {major && <span style={`position:absolute;left:${tick * TICK}px;top:74px;transform:translateX(-50%);font-size:13px;white-space:nowrap`}>{name(tick)}</span>}
            </span>
          );
        })}
      </div>
      <span aria-hidden="true" style="position:absolute;left:50%;top:0;width:3px;height:64px;margin-left:-1.5px;border-radius:2px;background:var(--na)" />
      <label class="hidden">Monto para apartar<input type="range" min={0} max={max} step={STEP} value={value} aria-valuetext={money(value)} onInput={(event) => { cancelAnimationFrame(frame.current); move(Number(event.currentTarget.value)); }} /></label>
    </div>
  );
}

const ICON_OPTIONS = GOAL_ICONS.map((value) => ({ value, icon: value, label: GOAL_ICON_NAMES[value] }));

export function GoalForm({ goal }: { goal?: Goal }) {
  const { save } = useStore();
  const [name, setName] = useState(goal?.name ?? "");
  const [target, setTarget] = useState(goal?.target ?? 0);
  const [icon, setIcon] = useState<GoalIcon>(goal?.icon ?? "flag");
  const [confirm, setConfirm] = useState(false);
  const text = money(target);
  return (
    <SubPage title={goal ? "Editar meta" : "Nueva meta"} back="/ahorro">
      <label class="block" style="text-align:center;padding:36px 0 34px">
        <span class="s block" style="font-size:16px">¿Cuánto necesitas?</span>
        <MoneyInput class="d bigin" value={target} onChange={setTarget} style={`font-size:${text.length > 11 ? 46 : 62}px`} />
      </label>
      <div class="g fields" style="margin-bottom:24px"><label class="field"><span>Para qué</span><input value={name} maxLength={60} placeholder="Un viaje" onInput={(event) => setName(event.currentTarget.value)} /></label></div>
      <Chips legend="Un ícono" options={ICON_OPTIONS} value={icon} onChange={setIcon} />
      <div class="push" />
      <Submit
        text={!target ? "Escribe el valor" : !name.trim() ? "Escribe para qué es" : goal ? "Guardar cambios" : "Crear la meta"} disabled={!target || !name.trim()}
        onSubmit={async () => {
          const body = { name, target, icon };
          if (await (goal ? save("PUT", `goals/${goal.id}`, body) : save("POST", "goals", body))) goBack("/ahorro");
        }}
      />
      {goal && (
        <button type="button" class="b quiet" onClick={async () => { if (!confirm) setConfirm(true); else if (await save("DELETE", `goals/${goal.id}`)) navigate("/ahorro", { replace: true }); }}>
          {confirm ? "Toca otra vez para borrar la meta y lo apartado" : "Borrar esta meta"}
        </button>
      )}
    </SubPage>
  );
}
