import { useState } from "preact/hooks";
import { addDays, capital, dayName, dayOfMonth, daysBetween, localDay } from "../../../shared/dates";
import { silence } from "../../../shared/summary";
import type { State } from "../../../shared/types";
import { Link } from "../router";
import { useStore } from "../store";
import { SubPage } from "../ui";

const NUMBERS = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"];
const count = (value: number) => NUMBERS[value] ?? String(value);

export function Silent({ state }: { state: State }) {
  const { save } = useStore();
  const [answered, setAnswered] = useState(false);
  const { lastNoticeAt, noticeDays } = state.bank;
  const quiet = silence(state);
  if (!lastNoticeAt) {
    return (
      <SubPage title="Avisos de BBVA" back="/">
        <div style="flex:1;display:flex;flex-direction:column;justify-content:center;text-align:center"><h2 class="lead">Todavía no llega ningún aviso</h2><p class="s">Conecta el correo de tu banco para que tus compras se anoten solas.</p></div>
        <Link class="b p cta" href="/conectar/banco">Conectar mi banco</Link>
      </SubPage>
    );
  }
  const last = localDay(lastNoticeAt);
  const days = daysBetween(last, state.today);
  const recent = Array.from({ length: 14 }, (_, index) => addDays(state.today, index - 13)).map((day) => ({ day, arrived: noticeDays[day] ?? 0 }));
  const most = Math.max(1, ...recent.map((item) => item.arrived));
  const usual = quiet?.usual ? `Casi siempre ${quiet.usual === 1 ? "recibes uno al día" : `llega uno cada ${count(quiet.usual)} días`} y llevas ${count(days)} sin ninguno.`
    : days === 0 ? "Llegó hoy." : `Llevas ${days === 1 ? "un día" : `${count(days)} días`} sin ninguno.`;

  return (
    <SubPage title="Avisos de BBVA" back="/">
      <section class="w na" style="margin-top:24px"><h2 class="t17">Último aviso</h2><div class="d" style="font-size:46px;margin-top:12px">{capital(dayName(last))}</div><p style="margin-top:12px;text-wrap:pretty">{usual}</p></section>
      <section style="margin-top:28px">
        <h2 style="font-size:17px;font-weight:550">Avisos de las últimas dos semanas</h2>
        <div role="img" aria-label={`Avisos recibidos por día del ${dayOfMonth(recent[0]!.day)} a hoy. El último, el ${dayName(last)}.`} style="display:grid;grid-template-columns:repeat(14,minmax(0,1fr));gap:6px;height:78px;align-items:end;margin-top:16px">
          {recent.map(({ day, arrived }) => <span key={day} style={`border-radius:4px;height:${arrived ? `${(arrived / most) * 100}%` : "4px"};background:${arrived ? "var(--ink)" : day > last ? "var(--na)" : "var(--track)"}`} />)}
        </div>
        <div class="s between" aria-hidden="true" style="font-size:13px;margin-top:8px"><span>{dayOfMonth(recent[0]!.day)}</span><span>Hoy</span></div>
      </section>
      <div class="push" />
      {quiet && !answered ? (
        <section>
          <h2 class="t21">¿Compraste algo desde entonces?</h2><p class="s" style="margin:8px 0 20px;text-wrap:pretty">Si es así, el reenvío pudo detenerse y a tu presupuesto le faltan gastos.</p>
          <Link class="b p cta" href="/conectar/direccion">Sí, revisar el reenvío</Link>
          <button type="button" class="b g cta second" style="margin-top:10px" onClick={async () => { if (await save("POST", "silence")) setAnswered(true); }}>No compré nada</button>
          <Link class="b quiet" href="/anotar">Anotar un gasto que falta</Link>
        </section>
      ) : (
        <section role="status">
          <h2 class="t21">{answered ? "Entonces todo está al día" : "Todo está al día"}</h2>
          <p class="s" style="margin:8px 0 20px;text-wrap:pretty">{answered ? "Te volveremos a preguntar si pasan otros días sin avisos." : "Te preguntaremos aquí si pasan más días de lo normal sin avisos."}</p>
          <Link class="b p cta" href="/">Volver a Inicio</Link>
        </section>
      )}
    </SubPage>
  );
}
