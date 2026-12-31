import { useEffect, useState } from "preact/hooks";
import { capital, dayName, monthName } from "../../../shared/dates";
import type { Transaction } from "../../../shared/types";
import { Icon } from "../icons";
import { goBack, Link } from "../router";
import { ApiError, call, useStore } from "../store";
import { METHOD_NAME, Segments, signed, SubPage, Submit, Switch } from "../ui";
import { CategoryChips } from "./Categories";
import { LoanOf, RepaymentPicker } from "./Loans";

const TITLES: Record<Transaction["kind"], string> = {
  purchase: "Compra", payment: "Pago", transfer: "Transferencia", withdrawal: "Retiro", income: "Ingreso", refund: "Reembolso",
};

/** "6:42 p. m." */
function clock(time: string): string {
  const [hour, minute] = time.split(":").map(Number) as [number, number];
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "a. m." : "p. m."}`;
}

export function when(row: Transaction): string {
  const time = row.manual ? "" : `, ${clock(row.time)}`;
  const method = `${capital(METHOD_NAME[row.method])}${row.last4 ? ` •• ${row.last4}` : ""}`;
  return `${capital(dayName(row.day))} de ${monthName(row.day)}${time}${time.endsWith(".") ? "" : "."} ${method}`;
}

/** The part of the mail that describes the purchase, without greetings. */
function excerpt(notice: string): string {
  const [subject = ""] = notice.split(". ", 1);
  const details = /Detalles de la (?:operaci[oó]n|transferencia)\s*:?\s*[.\s]*([\s\S]*)/i.exec(notice)?.[1];
  const text = (details ? `${subject}. ${details}` : notice).split(/Gracias por utilizar/i)[0]!.replace(/\s+/g, " ").trim();
  return text.length > 400 ? `${text.slice(0, 400)}…` : text;
}

export function Expense({ id }: { id: string }) {
  const { save, say, find } = useStore();
  // The notice arrives later; the rest is already known.
  const [found, setFound] = useState<{ transaction: Transaction; notice: string | null } | null>(() => {
    const transaction = find(id);
    return transaction && { transaction, notice: null };
  });
  const [missing, setMissing] = useState(false);
  const [category, setCategory] = useState<string | null>(found?.transaction.category ?? null);
  const [always, setAlways] = useState(true);
  const [done, setDone] = useState<string | null>(null);
  const load = () => call<NonNullable<typeof found>>("GET", `transactions/${id}`).then((result) => {
    setFound(result);
    setCategory((chosen) => chosen ?? result.transaction.category);
  }, (error) => {
    if (error instanceof ApiError && error.status === 404) setMissing(true);
    else say("No se pudo cargar. Revisa tu conexión.");
  });
  useEffect(() => void load(), [id]);

  if (missing) return <SubPage title="Movimiento" back="/gastos"><p class="s" style="padding:60px 0;text-align:center">Este movimiento ya no existe.</p></SubPage>;
  if (!found) return <SubPage title="Movimiento" back="/gastos"><p class="s" style="padding:60px 0;text-align:center">Cargando…</p></SubPage>;
  const { transaction: row, notice } = found;
  const income = row.kind === "income" || row.kind === "refund";
  const reversed = row.reversed && !row.counts;
  // Nothing to classify in what came in, was given back or was lent.
  const settled = income || reversed || row.loan !== null;
  const text = signed(row);

  const finish = async (result: unknown, message: string) => {
    if (!result) return;
    setDone(message);
    setTimeout(() => goBack("/gastos"), 900);
  };

  return (
    <SubPage title={TITLES[row.kind]} back="/gastos">
      <div style="text-align:center;padding:30px 0 32px">
        <div class="d shared" style={`font-size:${text.length > 11 ? 44 : 58}px`}>{text}</div>
        <div style="margin-top:14px;font-size:19px;font-weight:500;overflow-wrap:anywhere">{row.name}</div>
        <div class="s" style="margin-top:4px;font-size:14px">{when(row)}</div>
        {!row.counts && <div style="margin-top:10px;font-size:14px">{reversed ? "El banco la reversó. No cuenta en tu presupuesto" : "No cuenta en tu presupuesto"}</div>}
      </div>
      {row.method === "card" && row.last4 && <CardType last4={row.last4} onSaved={load} />}
      {row.loan ? <LoanOf row={row} /> : row.kind === "income" && <RepaymentPicker row={row} onSaved={load} />}
      {!settled && (
        <>
          <CategoryChips legend="¿En qué categoría va?" value={category} onChange={(value) => { setCategory(value); setDone(null); }} />
          {!row.manual && (
            <div class="between" style="min-height:60px;margin-top:10px;gap:14px">
              <span style="min-width:0;overflow-wrap:anywhere">Usarla siempre en {row.name}</span>
              <Switch label={`Usarla siempre en ${row.name}`} on={always} onChange={setAlways} />
            </div>
          )}
        </>
      )}
      {notice && (
        <section class="g in" style="border-radius:22px;padding:16px;margin-top:10px">
          <h2 style="font-size:14px;font-weight:550;display:flex;gap:8px;align-items:center"><Icon name="mail" size={18} />Aviso original de {(row.bank ?? "tu banco").toUpperCase()}</h2>
          <p class="s" style="margin-top:8px;font-size:14px;line-height:1.5;overflow-wrap:anywhere">{excerpt(notice)}</p>
          {row.review && <p style="margin-top:8px;font-size:14px">No pudimos comprobar que lo envió tu banco. Revisa que el valor sea correcto.</p>}
        </section>
      )}
      <div class="push" />
      {!settled && (
        <Submit
          text={category ? `Guardar en ${category}` : "Elige una categoría"} done={done} disabled={!category}
          onSubmit={async () => finish(await save("PATCH", `transactions/${id}`, { category, always: always && !row.manual }), `Guardado en ${category}`)}
        />
      )}
      {!settled && <Link class="b quiet" href={`/prestamos/nuevo?de=${row.id}`}>Fue un préstamo</Link>}
      {row.loan ? null : row.manual ? (
        <button type="button" class="b quiet" onClick={async () => { if (await save("DELETE", `transactions/${id}`)) goBack("/gastos"); }}>Borrar este gasto</button>
      ) : !income && (
        <button type="button" class="b quiet" onClick={async () => { if (await save("PATCH", `transactions/${id}`, { counts: !row.counts })) goBack("/gastos"); }}>
          {row.counts ? "No contar como gasto" : "Contar como gasto"}
        </button>
      )}
    </SubPage>
  );
}

/** The bank does not say it, so it is asked once for each card. */
function CardType({ last4, onSaved }: { last4: string; onSaved: () => void }) {
  const { save } = useStore();
  const [type, setType] = useState<"Débito" | "Crédito" | "">("");
  const [payDay, setPayDay] = useState("");
  const store = async (body: object) => { if (await save("PUT", `cards/${last4}`, body)) onSaved(); };
  const day = Number(payDay);
  return (
    <section class="g" style="border-radius:24px;padding:18px;margin-bottom:24px">
      <h2 style="font-size:16px;font-weight:550;margin-bottom:12px">¿La tarjeta •• {last4} es débito o crédito?</h2>
      <Segments label="Tipo de tarjeta" options={["Débito", "Crédito"]} value={type as "Débito"} onChange={(value) => { setType(value); if (value === "Débito") void store({ type: "debit" }); }} />
      {type === "Crédito" && (
        <div class="between in" style="margin-top:12px">
          <label class="between grow"><span>Día en que la pagas</span>
            <input inputMode="numeric" value={payDay} maxLength={2} placeholder="5" onInput={(event) => setPayDay(event.currentTarget.value.replace(/\D/g, ""))} style="width:52px;height:44px;border:0;border-radius:14px;background:var(--glass);color:inherit;font:inherit;font-size:16px;text-align:center" />
          </label>
          <button type="button" class="b copy" onClick={() => void store({ type: "credit", payDay: day >= 1 && day <= 31 ? day : null })}>Guardar</button>
        </div>
      )}
    </section>
  );
}
