import { useEffect, useState } from "preact/hooks";
import { addDays, capital, dayName, dayOfMonth, monthOf } from "../../../shared/dates";
import { money } from "../../../shared/format";
import { openLoans, owed, sum } from "../../../shared/summary";
import type { Loan, State, Transaction } from "../../../shared/types";
import { Icon } from "../icons";
import { Roll } from "../motion";
import { goBack, Link, navigate } from "../router";
import { call, useStore } from "../store";
import { dayTitle, MoneyInput, Round, Segments, SubPage, Submit } from "../ui";

/** "viernes 15", or with its month when it is another one. */
const dayText = (day: string, today: string) => `${dayName(day)}${monthOf(day) === monthOf(today) ? "" : ` de ${dayOfMonth(day).split(" de ")[1]}`}`;

function dueNote({ due }: Loan, today: string): string {
  if (!due) return "Sin fecha de pago";
  if (due < today) return `Quedó de pagarte el ${dayText(due, today)}`;
  return due === today ? "Te paga hoy" : due === addDays(today, 1) ? "Te paga mañana" : `Te paga el ${dayText(due, today)}`;
}

/** "María Pérez" from the capitals of the bank. */
const personName = (name: string) => name.toLowerCase().split(/\s+/).map(capital).join(" ").trim();

export function Loans({ state }: { state: State }) {
  const open = openLoans(state);
  const paid = state.loans.filter((loan) => owed(loan) <= 0);
  const people = new Set(open.map((loan) => loan.person.toLowerCase())).size;
  const total = money(sum(open.map(owed)));
  return (
    <SubPage title="Préstamos" back="/pagos" aside={<Round icon="plus" label="Agregar un préstamo" href="/prestamos/nuevo" />}>
      <section class="w vi" style="margin-top:22px;min-height:176px;display:flex;flex-direction:column;justify-content:space-between;gap:20px">
        <h2 class="t17">{open.length ? "Te deben" : "Nadie te debe"}</h2>
        <div>
          <div class="d" style={`font-size:${total.length > 10 ? 44 : 52}px`}><Roll text={total} /></div>
          <p style="margin-top:10px;text-wrap:pretty">
            {open.length ? `${people} ${people === 1 ? "persona" : "personas"}. ` : ""}Lo que prestas no cuenta en tu presupuesto ni en tus gastos.
          </p>
        </div>
      </section>
      {!open.length && <Link class="b p cta second" style="margin-top:16px" href="/prestamos/nuevo"><Icon name="plus" size={20} />Agregar un préstamo</Link>}
      {open.length > 0 && <LoanList title="Por cobrar" loans={open} state={state} />}
      {paid.length > 0 && <LoanList title="Ya te pagaron" loans={paid} state={state} />}
    </SubPage>
  );
}

function LoanList({ title, loans, state: { today } }: { title: string; loans: Loan[]; state: State }) {
  return (
    <section style="padding-top:22px">
      <h2 class="s" style="margin-bottom:4px;font-size:14px;font-weight:400">{title}</h2>
      {loans.map((loan) => {
        const left = owed(loan);
        const late = left > 0 && loan.due !== null && loan.due < today;
        return (
          <Link key={loan.id} class="b row" href={`/prestamos/${loan.id}`} style="gap:14px;min-height:72px">
            <span class="disc"><Icon name={left > 0 ? "person" : "check"} /></span>
            <span class="two">
              <span class="e">{loan.person}</span>
              <span class="e" style={late ? "color:var(--na)" : undefined}>{left > 0 ? dueNote(loan, today) : `Prestado el ${dayText(loan.day, today)}`}</span>
            </span>
            <span class="amount">{money(left > 0 ? left : loan.amount)}</span>
          </Link>
        );
      })}
    </section>
  );
}

/** Way in from other pages. */
export function LoansLink({ state, style }: { state: State; style: string }) {
  const open = openLoans(state);
  const first = open[0];
  return (
    <Link class="b g" href="/prestamos" style={`border-radius:30px;padding:16px 20px 16px 16px;display:flex;align-items:center;gap:14px;${style}`}>
      <span class="disc"><Icon name="person" /></span>
      <span class="two">
        <span class="e">{!first ? "Préstamos" : open.length === 1 ? `${first.person} te debe` : `Te deben ${open.length} préstamos`}</span>
        <span class="e">{first ? dueNote(first, state.today) : "Lo que le prestas a otras personas"}</span>
      </span>
      {first && <span class="amount">{money(sum(open.map(owed)))}</span>}
      <Icon name="right" size={17} />
    </Link>
  );
}

const WHEN = ["Sin fecha", "Mañana", "Otro día"] as const;

export function LoanForm({ state, loan, from = null }: { state: State; loan?: Loan; /** Movement the money left with. */ from?: string | null }) {
  const { save, find } = useStore();
  const { today, transactions } = state;
  const tomorrow = addDays(today, 1);
  const [row, setRow] = useState<Transaction | null>(() => (from ? find(from) : null));
  const [person, setPerson] = useState(loan?.person ?? (row ? personName(row.name) : ""));
  const [amount, setAmount] = useState(loan?.amount ?? 0);
  const [day, setDay] = useState(loan?.day ?? today);
  const [when, setWhen] = useState<(typeof WHEN)[number]>(!loan?.due ? "Sin fecha" : loan.due === tomorrow ? "Mañana" : "Otro día");
  const [other, setOther] = useState(loan?.due ?? addDays(today, 2));
  const choose = (chosen: Transaction) => {
    setRow(chosen);
    if (!person.trim()) setPerson(personName(chosen.name));
  };
  // A movement of another month is not on this device yet.
  useEffect(() => {
    if (from && !row) void call<{ transaction: Transaction }>("GET", `transactions/${from}`).then((found) => choose(found.transaction), () => {});
  }, [from]);

  const value = row?.amount ?? amount;
  const start = row?.day ?? day;
  const due = when === "Sin fecha" ? null : when === "Mañana" ? tomorrow : other;
  const text = money(value);
  const size = `font-size:${text.length > 11 ? 46 : 62}px`;
  const recent = loan || row || from ? [] : transactions.filter((item) => item.kind === "transfer" && !item.loan && item.day >= addDays(today, -7)).slice(0, 3);
  return (
    <SubPage title={loan ? "Editar préstamo" : "Nuevo préstamo"} back={loan ? `/prestamos/${loan.id}` : "/prestamos"}>
      {loan || row ? (
        <div style="text-align:center;padding:36px 0 34px">
          <div class="s" style="font-size:16px">Prestaste</div>
          <div class="d" style={`margin-top:14px;${size}`}>{text}</div>
          {row && <div class="s" style="margin-top:12px;font-size:14px;overflow-wrap:anywhere">Transferencia a {row.name}</div>}
          {row && !from && <button type="button" class="b" style="min-height:44px;font-size:14px;font-weight:550" onClick={() => setRow(null)}>Escribir otro valor</button>}
        </div>
      ) : (
        <label class="block" style="text-align:center;padding:36px 0 34px">
          <span class="s block" style="font-size:16px">¿Cuánto prestaste?</span>
          <MoneyInput class="d bigin" value={amount} onChange={setAmount} style={size} />
        </label>
      )}
      {recent.length > 0 && (
        <section style="margin-bottom:24px">
          <h2 class="t17" style="margin-bottom:4px">¿Fue uno de estos envíos?</h2>
          {recent.map((item) => (
            <button key={item.id} type="button" class="b row" onClick={() => choose(item)}>
              <span class="two"><span class="e">{item.name}</span><span class="e">{dayTitle(item.day, today)}</span></span><span class="amount">{money(item.amount)}</span>
            </button>
          ))}
        </section>
      )}
      <div class="g fields" style="margin-bottom:24px">
        <label class="field"><span>A quién</span><input value={person} maxLength={60} placeholder="Nombre" autoComplete="off" onInput={(event) => setPerson(event.currentTarget.value)} /></label>
        {!loan && !row && <label class="field"><span>Cuándo</span><input type="date" value={day} max={today} min="2020-01-01" required onChange={(event) => setDay(event.currentTarget.value || today)} /></label>}
      </div>
      <h2 class="t17" style="margin-bottom:12px">¿Cuándo te paga?</h2>
      <Segments label="Cuándo te paga" options={WHEN} value={when} onChange={setWhen} />
      {when === "Otro día" && (
        <div class="g fields in" style="margin-top:12px">
          <label class="field"><span>Fecha</span><input type="date" value={other} min={start} required onChange={(event) => setOther(event.currentTarget.value || tomorrow)} /></label>
        </div>
      )}
      <p class="s" style="margin:14px 4px 0;font-size:14px;text-wrap:pretty">No cuenta en tu presupuesto ni en tus gastos.</p>
      <div class="push" />
      <Submit
        text={!value ? "Escribe el valor" : !person.trim() ? "Escribe a quién" : loan ? "Guardar cambios" : `Guardar préstamo de ${text}`}
        disabled={!value || !person.trim() || (due !== null && due < start)}
        onSubmit={async () => {
          const body = { person, due, ...(row ? { transactionId: row.id } : { amount, day }) };
          if (await (loan ? save("PUT", `loans/${loan.id}`, body) : save("POST", "loans", body))) goBack("/prestamos");
        }}
      />
    </SubPage>
  );
}

export function LoanDetail({ state, loan }: { state: State; loan: Loan }) {
  const { save } = useStore();
  const { today } = state;
  const left = owed(loan);
  const [amount, setAmount] = useState(left);
  const [confirm, setConfirm] = useState(false);
  // After a payment, or undoing one, the rest is offered.
  useEffect(() => setAmount(left), [left]);
  const text = money(left > 0 ? left : loan.amount);
  return (
    <SubPage title={`Préstamo a ${loan.person}`} back="/prestamos" aside={<Round icon="pencil" label="Editar el préstamo" href={`/prestamos/${loan.id}/editar`} />}>
      <div style="text-align:center;padding:30px 0 32px">
        <div class="s" style="font-size:16px">{left > 0 ? "Te debe" : "Te pagó todo"}</div>
        <div class="d shared" style={`margin-top:10px;font-size:${text.length > 11 ? 44 : 58}px`}><Roll text={text} /></div>
        <div style="margin-top:12px">{left > 0 ? dueNote(loan, today) : `Prestado el ${dayText(loan.day, today)}`}</div>
        {left > 0 && <div class="s" style="margin-top:4px;font-size:14px">Le prestaste {money(loan.amount)} el {dayText(loan.day, today)}</div>}
      </div>
      {left > 0 && (
        <div class="g fields">
          <label class="field"><span>Cuánto te pagó</span><MoneyInput value={amount} onChange={setAmount} /></label>
        </div>
      )}
      {loan.repayments.length > 0 && (
        <section style="padding-top:22px">
          <h2 class="s" style="margin-bottom:4px;font-size:14px;font-weight:400">Pagos</h2>
          {loan.repayments.map((repayment) => (
            <div key={repayment.id} class="row">
              <span class="two"><span>{money(repayment.amount)}</span><span>{dayTitle(repayment.day, today)}{repayment.transactionId ? ", llegó a tu cuenta" : ""}</span></span>
              <button type="button" class="b" style="min-height:44px;padding:0 4px;font-size:14px;font-weight:550" aria-label={`Quitar el pago de ${money(repayment.amount)}`} onClick={() => void save("DELETE", `repayments/${repayment.id}`)}>Quitar</button>
            </div>
          ))}
        </section>
      )}
      {loan.transactionId && <Link class="b between" href={`/gasto/${loan.transactionId}`} style="min-height:56px;margin-top:10px"><span>Ver el envío</span><Icon name="right" size={17} /></Link>}
      <div class="push" />
      {left > 0 && (
        <Submit
          text={!amount ? "Escribe cuánto te pagó" : amount > left ? `Solo te debe ${money(left)}` : `Me pagó ${money(amount)}`} disabled={!amount || amount > left}
          onSubmit={() => save("POST", `loans/${loan.id}/repayments`, { amount })}
        />
      )}
      <button type="button" class="b quiet" onClick={async () => { if (!confirm) setConfirm(true); else if (await save("DELETE", `loans/${loan.id}`)) navigate("/prestamos", { replace: true, back: true }); }}>
        {!confirm ? "Borrar este préstamo" : loan.transactionId ? "Toca otra vez y el envío vuelve a tus gastos" : "Toca otra vez para borrarlo"}
      </button>
    </SubPage>
  );
}

/** In the page of a movement: the loan it gave or paid back. */
export function LoanOf({ row }: { row: Transaction }) {
  const loan = useStore().now?.loans.find((item) => item.id === row.loan!.id);
  const left = loan ? owed(loan) : 0;
  return (
    <Link class="b g" href={`/prestamos/${row.loan!.id}`} style="border-radius:30px;padding:16px 20px 16px 16px;display:flex;align-items:center;gap:14px">
      <span class="disc"><Icon name="person" /></span>
      <span class="two"><span class="e">{row.kind === "income" ? `Pago de ${row.loan!.person}` : `Préstamo a ${row.loan!.person}`}</span><span>{left > 0 ? `Te debe ${money(left)}` : "Te pagó todo"}</span></span>
      <Icon name="right" size={17} />
    </Link>
  );
}

/** The bank does not say who sent the money, so the user chooses the loan. */
export function RepaymentPicker({ row, onSaved }: { row: Transaction; onSaved: () => void }) {
  const { now, save } = useStore();
  const open = now ? openLoans(now) : [];
  if (!open.length) return null;
  return (
    <section class="g" style="border-radius:24px;padding:18px 18px 8px;margin-bottom:10px">
      <h2 style="font-size:16px;font-weight:550">¿Alguien te pagó un préstamo?</h2>
      {open.map((loan) => (
        <button key={loan.id} type="button" class="b row" onClick={async () => { if (await save("POST", `loans/${loan.id}/repayments`, { transactionId: row.id })) onSaved(); }}>
          <span class="two"><span class="e">{loan.person}</span><span>Te debe {money(owed(loan))}</span></span><Icon name="right" size={17} />
        </button>
      ))}
    </section>
  );
}
