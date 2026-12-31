import { useEffect, useState } from "preact/hooks";
import { dayName, daysBetween, monthName, WEEKDAYS, weekday } from "../../../shared/dates";
import { money } from "../../../shared/format";
import { type Alert, alertsOf, paymentText } from "../../../shared/summary";
import type { Prefs, State, Transaction } from "../../../shared/types";
import { Icon, type IconName } from "../icons";
import { Link } from "../router";
import { call, useStore } from "../store";
import { SubPage, Switch } from "../ui";

function crossed(row: Transaction | undefined, today: string): string {
  if (!row) return "";
  const days = daysBetween(row.day, today);
  return ` Fue ${days === 0 ? "hoy" : days === 1 ? "ayer" : `el ${dayName(row.day)}`}, con ${row.name}.`;
}

function item(alert: Alert, state: State): { icon: IconName; title: string; text: string; href: string } {
  const row = alert.transaction;
  if (alert.kind === "near") {
    return { icon: "warning", title: `Ya usaste el 80 % de ${alert.category}`, text: `Llevas ${money(alert.amount)} de ${money(alert.limit!)}.`, href: "/presupuesto" };
  }
  if (alert.kind === "payment") {
    const { payment, day } = alert.payment!;
    const days = daysBetween(state.today, day);
    const when = days < 0 ? `El ${dayName(day)} venció` : days === 0 ? "Hoy se paga" : days === 1 ? "Mañana se paga" : `El ${WEEKDAYS[weekday(day)]} se paga`;
    return { icon: "calendar", title: `${when} ${payment.name}`, text: paymentText(alert.payment!, state), href: "/pagos" };
  }
  if (alert.kind === "loan") {
    const { id, person, due } = alert.loan!;
    return { icon: "person", title: due === state.today ? `Hoy te paga ${person}` : `${person} aún no te paga`, text: `Te debe ${money(alert.amount)}. ${due === state.today ? "" : `Quedó de pagarte el ${dayName(due!)}.`}`.trim(), href: `/prestamos/${id}` };
  }
  if (alert.kind === "card") {
    return { icon: "card", title: `¿La tarjeta •• ${row!.last4} es débito o crédito?`, text: "El aviso del banco no lo dice. Solo lo preguntamos una vez.", href: `/gasto/${row!.id}` };
  }
  return { icon: "ask", title: `Falta clasificar ${row!.name}`, text: `${money(row!.amount)}, ${dayName(row!.day)} de ${monthName(row!.day)}`, href: `/gasto/${row!.id}` };
}

const OPTIONS: [keyof Prefs, string][] = [
  ["over", "Cuando me pase de un límite"], ["near", "Cuando llegue al 80 %"], ["payment", "Un día antes de cada pago"], ["purchase", "En cada compra"],
];

export function Alerts({ state }: { state: State }) {
  const { refresh } = useStore();
  const alerts = alertsOf(state);
  const over = alerts.filter((alert) => alert.kind === "over");
  const rest = alerts.filter((alert) => alert.kind !== "over");
  // Reading them turns off the dot of the bell, on leaving.
  useEffect(() => () => { if (alerts.length) void call("POST", "alerts/seen").then(refresh, () => {}); }, []);
  return (
    <SubPage title="Avisos" back="/">
      {over.map((alert) => (
        <Link key={alert.key} class="b w ma block" href="/presupuesto" style="margin-top:22px">
          <span style="display:flex;align-items:center;gap:9px;font-size:17px;font-weight:550"><span style="color:var(--mal);display:flex"><Icon name="warning" /></span>Te pasaste en {alert.category}</span>
          <span class="d block" style="font-size:42px;margin-top:22px">{money(alert.amount - alert.limit!)}</span>
          <span class="block" style="font-size:14px;margin-top:10px">Llevas {money(alert.amount)} y tu límite es {money(alert.limit!)}.{crossed(alert.transaction, state.today)}</span>
        </Link>
      ))}
      {rest.length > 0 && (
        <section style="padding-top:14px">
          {rest.map((alert) => {
            const { icon, title, text, href } = item(alert, state);
            return (
              <Link key={alert.key} class="b" href={href} style="display:flex;gap:14px;align-items:flex-start;padding:14px 0">
                <span class="g round" style="width:44px;height:44px"><Icon name={icon} /></span>
                <span class="grow"><span class="block" style="font-weight:550">{title}</span><span class="s block" style="font-size:14px;margin-top:2px">{text}</span></span>
              </Link>
            );
          })}
        </section>
      )}
      {!alerts.length && (
        <div style="padding:64px 0 48px;text-align:center"><h2 class="t21">Todo está al día</h2><p class="s" style="margin:8px auto 0;max-width:270px;text-wrap:balance">Aquí verás los límites que pases, los pagos que se acercan y lo que falte clasificar.</p></div>
      )}
      <Preferences state={state} />
    </SubPage>
  );
}

const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function subscribe(key: string): Promise<boolean> {
  if (await Notification.requestPermission() !== "granted") return false;
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await call("PUT", "push", { endpoint: subscription.endpoint });
  return true;
}

function Preferences({ state }: { state: State }) {
  const { save, say } = useStore();
  const { pushKey, prefs } = state.user;
  const [shown, setShown] = useState(prefs);
  const [active, setActive] = useState<boolean | null>(null);
  useEffect(() => {
    if (!supported || !pushKey) return setActive(false);
    void navigator.serviceWorker.getRegistration().then((registration) => registration?.pushManager.getSubscription()).then((subscription) => setActive(Boolean(subscription)));
  }, [pushKey]);
  const activate = async () => {
    const done = pushKey !== null && await subscribe(pushKey).catch(() => false);
    setActive(done);
    if (!done) say("El celular no dio permiso. Actívalo en los ajustes de notificaciones.");
  };
  return (
    <section class="g" style="border-radius:26px;padding:18px 18px 8px;margin-top:16px">
      <h2 style="margin-bottom:4px;font-size:17px;font-weight:550">Avisarme</h2>
      {OPTIONS.map(([name, text]) => (
        <div key={name} class="between" style="gap:14px;min-height:54px">
          <span>{text}</span>
          <Switch
            label={text} on={shown[name]}
            onChange={async (on) => {
              const next = { ...shown, [name]: on };
              setShown(next);
              if (!await save("PUT", "prefs", next)) return setShown(shown);
              if (on && !active && supported && pushKey) await activate();
            }}
          />
        </div>
      ))}
      {active === false && (
        <div style="padding:10px 0 12px;border-top:1px solid var(--rim)">
          {supported && pushKey
            ? <button type="button" class="b" style="min-height:44px;font-weight:550;color:var(--vi)" onClick={activate}>Activar las notificaciones en este dispositivo</button>
            : <p class="s" style="font-size:14px;text-wrap:pretty">{pushKey ? "Para recibirlos aquí, instala la app: toca Compartir y luego Agregar a inicio." : "Por ahora los verás aquí, dentro de la app."}</p>}
        </div>
      )}
    </section>
  );
}
