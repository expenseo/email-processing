import { useEffect, useState } from "preact/hooks";
import { localDay, daysBetween, dayName, toLocal } from "../../../shared/dates";
import { silence } from "../../../shared/summary";
import type { State } from "../../../shared/types";
import { Icon } from "../icons";
import { Link } from "../router";
import { call, useStore } from "../store";
import { SubPage } from "../ui";

interface InstallEvent extends Event { prompt(): Promise<unknown> }
let install: InstallEvent | null = null;
addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  install = event as InstallEvent;
});
const installed = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

/** "Último aviso, 10:21", or its day when it was not today. */
export function lastNotice(state: State): string {
  const { lastNoticeAt } = state.bank;
  if (!lastNoticeAt) return "Aún no llega ningún aviso";
  const days = daysBetween(localDay(lastNoticeAt), state.today);
  return `Último aviso, ${days === 0 ? toLocal(lastNoticeAt).slice(11) : days === 1 ? "ayer" : dayName(localDay(lastNoticeAt))}`;
}

export function Account({ state }: { state: State }) {
  const { save, signedOut } = useStore();
  const connected = state.bank.lastNoticeAt !== null;
  const quiet = silence(state) !== null;
  return (
    <SubPage title="Tu cuenta" back="/">
      <div style="text-align:center;padding:30px 0 28px">
        <span class="lgv" style="width:76px;height:76px;border-radius:50%;display:inline-grid;place-items:center;font-size:24px;font-weight:600">{state.user.name.slice(0, 2).toUpperCase()}</span>
        <div style="margin-top:14px;font-size:21px;font-weight:550;letter-spacing:-.03em">{state.user.name}</div>
      </div>
      <Link class="b g row" href={connected ? "/sin-avisos" : "/conectar/banco"} style="gap:14px;border-radius:24px;padding:12px 18px;box-sizing:border-box">
        <Icon name={quiet ? "warning" : "mail"} style={quiet ? "color:var(--na)" : undefined} />
        <span class="two"><span>{connected ? "BBVA conectado" : "Conectar tu banco"}</span><span>{lastNotice(state)}</span></span><Icon name="right" size={17} />
      </Link>
      {connected && <Link class="b quiet" style="margin:0" href="/conectar/direccion">Repasar los pasos del reenvío</Link>}
      {state.cards.length > 0 && (
        <section style="margin-top:20px">
          <h2 class="t17" style="font-weight:550;margin-bottom:12px">Tus tarjetas</h2>
          <div class="g fields">
            {state.cards.map((card) => (
              <div key={card.last4} class="field">
                <span>•• {card.last4}</span>
                <select aria-label={`Tipo de la tarjeta terminada en ${card.last4}`} value={card.type} onChange={(event) => void save("PUT", `cards/${card.last4}`, { type: event.currentTarget.value, payDay: card.payDay })}>
                  <option value="debit">Débito</option><option value="credit">Crédito</option>
                </select>
                {card.type === "credit" && (
                  <select aria-label={`Día de pago de la tarjeta terminada en ${card.last4}`} value={card.payDay ?? ""} onChange={(event) => void save("PUT", `cards/${card.last4}`, { type: "credit", payDay: Number(event.currentTarget.value) || null })}>
                    <option value="">Día de pago</option>{Array.from({ length: 31 }, (_, index) => <option key={index} value={index + 1}>Se paga el {index + 1}</option>)}
                  </select>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
      <Link class="b g row" href="/presupuesto/categorias" style="gap:14px;border-radius:24px;padding:12px 18px;box-sizing:border-box;margin-top:20px">
        <Icon name="pie" /><span class="two"><span>Tus categorías</span><span class="e">{state.categories.map((category) => category.name).join(", ")}</span></span><Icon name="right" size={17} />
      </Link>
      <Install />
      <div class="push" />
      <button type="button" class="b quiet" onClick={async () => { await call("POST", "auth/logout").catch(() => {}); signedOut(); }}>Cerrar sesión</button>
    </SubPage>
  );
}

function Install() {
  const [ready, setReady] = useState(install !== null);
  useEffect(() => {
    const listen = () => setReady(true);
    addEventListener("beforeinstallprompt", listen);
    return () => removeEventListener("beforeinstallprompt", listen);
  }, []);
  if (installed()) return null;
  const apple = /iPhone|iPad/.test(navigator.userAgent);
  if (!ready && !apple) return null;
  return (
    <section class="g" style="border-radius:24px;padding:18px;margin-top:20px">
      <h2 style="font-size:16px;font-weight:550">Instala Expenseo</h2>
      <p class="s" style="margin-top:4px;text-wrap:pretty">{apple ? "En Safari, toca Compartir y luego Agregar a inicio. Se abre como cualquier app y puede avisarte." : "Se abre como cualquier app y puede avisarte."}</p>
      {ready && <button type="button" class="b copy" style="margin-top:12px" onClick={async () => { await install?.prompt(); install = null; setReady(false); }}>Instalar</button>}
    </section>
  );
}
