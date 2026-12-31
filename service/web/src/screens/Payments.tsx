import { useState } from "preact/hooks";
import { addMonths, dayName, dueDay, monthName, monthOf } from "../../../shared/dates";
import { money } from "../../../shared/format";
import { type DuePayment, nextPayment, spentIn, summarize } from "../../../shared/summary";
import type { State } from "../../../shared/types";
import { Icon } from "../icons";
import { Roll } from "../motion";
import { goBack, Link } from "../router";
import { useStore } from "../store";
import { DateBadge, joinClass, MoneyInput, Round, SubPage, Submit, Switch } from "../ui";
import { LoansLink } from "./Loans";
import { creditDue, dueText } from "./home-data";

const shortDay = (day: string) => dayName(day).slice(0, 3);

export function Payments({ state }: { state: State }) {
  const { due, pending } = summarize(state);
  const name = monthName(state.month);
  const open = due.filter((item) => !item.mark || item.mark.manual);
  const confirmed = due.filter((item) => item.mark && !item.mark.manual);
  const waiting = due.filter((item) => !item.mark).length;
  const next = nextPayment(state);
  return (
    <div class="page">
      <header class="head"><h1>Pagos</h1><Round icon="plus" label="Agregar un pago fijo" href="/pagos/nuevo" /></header>
      <section class="w na" style="margin:18px 20px 0;min-height:176px;display:flex;flex-direction:column;justify-content:space-between;gap:20px">
        <div class="t17">{!due.length ? "Tus pagos fijos" : waiting ? `Te falta pagar en ${name}` : `Ya pagaste todo lo de ${name}`}</div>
        <div>
          <div class="d" style={`font-size:${money(pending).length > 10 ? 44 : 52}px`}><Roll text={money(pending)} /></div>
          <div style="margin-top:10px;text-wrap:pretty">
            {!due.length ? "Agrega el arriendo, los servicios o tus suscripciones. Se descuentan de lo que te queda libre."
              : waiting ? `${waiting} ${waiting === 1 ? "pago pendiente" : "pagos pendientes"}. Cuando llegue el aviso del banco, se marca solo.`
                : next ? `El próximo es ${next.payment.name}, el ${dueText(next.day, state.today).toLowerCase()}.` : "No tienes más pagos por ahora."}
          </div>
        </div>
      </section>
      {!due.length && <div style="padding:16px 20px 0"><Link class="b p cta second" href="/pagos/nuevo"><Icon name="plus" size={20} />Agregar un pago</Link></div>}
      {open.length > 0 && (
        <section style="padding:22px 20px 0">
          <h2 class="s" style="margin-bottom:4px;font-size:14px;font-weight:400">Vencen en {name}</h2>
          {open.map((item) => <OpenPayment key={item.payment.id} item={item} today={state.today} />)}
        </section>
      )}
      <CreditCards state={state} />
      <LoansLink state={state} style="margin:20px 20px 0" />
      {confirmed.length > 0 && (
        <section style="padding:22px 20px 0">
          <h2 class="s" style="margin-bottom:4px;font-size:14px;font-weight:400">Pagado</h2>
          {confirmed.map(({ payment, mark }) => (
            <Link key={payment.id} class="b row" href={`/pagos/${payment.id}`} style="gap:14px;min-height:64px">
              <DateBadge day={mark!.day} tag={shortDay(mark!.day)} />
              <span class="two"><span class="e">{payment.name}</span><span class="e">Confirmado por el banco</span></span>
              <span class="amount">{money(mark!.amount)}</span>
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}

function OpenPayment({ item: { payment, day, mark }, today }: { item: DuePayment; today: string }) {
  const { save } = useStore();
  // Shown at once; the answer of the server replaces it.
  const [wanted, setWanted] = useState<boolean | null>(null);
  const paid = wanted ?? mark !== null;
  const note = paid ? "Ya lo pagaste" : day < today ? dueText(day, today) : payment.estimated ? "Valor estimado" : payment.repeats ? "Se repite cada mes" : "Solo este mes";
  return (
    <div class="row" style="gap:14px;min-height:72px">
      <Link class="b row grow" href={`/pagos/${payment.id}`} style="gap:14px">
        <DateBadge day={day} tag={shortDay(day)} />
        <span class="two"><span class="e">{payment.name}</span><span class="e" style={!paid && day < today ? "color:var(--na)" : undefined}>{note}</span></span>
        <span class="amount">{money(mark?.amount ?? payment.amount)}</span>
      </Link>
      <button
        type="button" class="b" aria-pressed={paid} aria-label={`${paid ? "Desmarcar" : "Marcar como pagado:"} ${payment.name}`}
        style="width:44px;height:44px;margin-right:-8px;display:grid;place-items:center;flex:none"
        onClick={async () => {
          if (wanted !== null) return;
          setWanted(!paid);
          await save("PUT", `payments/${payment.id}/paid`, { month: monthOf(day), paid: !paid });
          setWanted(null);
        }}
      >
        <span class={joinClass("tickbox", paid && "draw", wanted && "paid")} style={`width:28px;height:28px;border-radius:50%;display:grid;place-items:center;transition:background-color .2s,box-shadow .2s;${paid ? "background:var(--ag);color:#04211E" : "color:transparent;box-shadow:inset 0 0 0 1.5px var(--ink2)"}`}><Icon name="check" size={17} /></span>
      </button>
    </div>
  );
}

function CreditCards({ state }: { state: State }) {
  const rows = summarize(state).rows.filter((row) => row.method === "credit");
  const known = state.cards.filter((card) => card.type === "credit");
  // What was written by hand does not say which card it was.
  const loose = rows.filter((row) => !known.some((card) => card.last4 === row.last4));
  const panels = known.map((card, index) => ({
    last4: card.last4 as string | null, payDay: card.payDay,
    amount: spentIn(rows.filter((row) => row.last4 === card.last4)) + (known.length === 1 && index === 0 ? spentIn(loose) : 0),
  }));
  if (known.length !== 1 && loose.length) panels.push({ last4: null, payDay: null, amount: spentIn(loose) });
  return (
    <>
      {panels.map((panel) => (
        <section key={panel.last4} class="w az" style="margin:20px 20px 0">
          <div class="between"><h2 class="t17">Tarjeta de crédito</h2>{panel.last4 && <span style="font-size:14px">•• {panel.last4}</span>}</div>
          <div class="d" style="font-size:38px;margin-top:22px">{money(panel.amount)}</div>
          <p style="margin-top:10px;font-size:14px;text-wrap:pretty">
            {panel.payDay ? creditDue(state.month, panel.payDay) : `Es lo que compraste en ${monthName(state.month)}`}. Estas compras ya cuentan en tu presupuesto, así que pagar la tarjeta no las suma otra vez.
          </p>
        </section>
      ))}
    </>
  );
}

export function PaymentForm({ state, id }: { state: State; id?: string }) {
  const { save } = useStore();
  const old = state.payments.find((payment) => payment.id === id);
  const month = monthOf(state.today);
  const [name, setName] = useState(old?.name ?? "");
  const [amount, setAmount] = useState(old?.amount ?? 0);
  const [day, setDay] = useState(old?.day ?? Number(state.today.slice(8)));
  const [category, setCategory] = useState(old?.category ?? "");
  const [estimated, setEstimated] = useState(old?.estimated ?? false);
  const [repeats, setRepeats] = useState(old?.repeats ?? true);
  const ready = name.trim() !== "" && amount > 0;
  const text = money(amount);
  const leave = () => goBack("/pagos");
  return (
    <SubPage title={old ? "Editar pago" : "Pago fijo"} back="/pagos">
      <label class="block" style="text-align:center;padding:36px 0 34px">
        <span class="s block" style="font-size:16px">¿Cuánto pagas?</span>
        <MoneyInput class="d bigin" value={amount} onChange={setAmount} style={`font-size:${text.length > 11 ? 46 : 62}px`} />
      </label>
      <div class="g fields">
        <label class="field"><span>Nombre</span><input value={name} maxLength={60} placeholder="Internet" onInput={(event) => setName(event.currentTarget.value)} /></label>
        <label class="field"><span>Día del mes</span>
          <select value={day} onChange={(event) => setDay(Number(event.currentTarget.value))}>
            {Array.from({ length: 31 }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
          </select>
        </label>
        <label class="field"><span>Categoría</span>
          <select value={category} onChange={(event) => setCategory(event.currentTarget.value)}>
            <option value="">Elegir</option>
            {state.categories.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}
          </select>
        </label>
        <div class="field"><span>Se repite cada mes</span><Switch label="Se repite cada mes" on={repeats} onChange={setRepeats} /></div>
        <div class="field"><span>El valor cambia cada mes</span><Switch label="El valor cambia cada mes" on={estimated} onChange={setEstimated} /></div>
      </div>
      <p class="s" style="margin:14px 4px 0;font-size:14px;text-wrap:pretty">
        El próximo vence el {dayName(dueDay(day < Number(state.today.slice(8)) ? addMonths(month, 1) : month, day))}. Hasta que lo pagues, se descuenta de lo que te queda libre.
      </p>
      <div class="push" />
      <Submit
        text={!amount ? "Escribe el valor" : !name.trim() ? "Escribe el nombre" : old ? "Guardar cambios" : `Agregar ${text}`} disabled={!ready}
        onSubmit={async () => {
          const body = { name, amount, day, estimated, repeats, category: category || null };
          if (await (old ? save("PUT", `payments/${old.id}`, body) : save("POST", "payments", body))) leave();
        }}
      />
      {old && <button type="button" class="b quiet" onClick={async () => { if (await save("DELETE", `payments/${old.id}`)) leave(); }}>Quitar este pago</button>}
    </SubPage>
  );
}
