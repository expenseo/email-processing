import { useEffect, useRef, useState } from "preact/hooks";
import type { State, Transaction } from "../../../shared/types";
import { money } from "../../../shared/format";
import { Icon } from "../icons";
import { goBack, Link, navigate } from "../router";
import { useStore } from "../store";
import { joinClass, Segments, SubPage } from "../ui";
import { when } from "./Expense";

const SOON = ["Bancolombia", "Nu", "Lulo Bank", "RappiCard", "Davivienda", "Nequi"];
/** Domain that signs BBVA's mail, so one filter covers every kind of notice. */
const SENDER = "bbvanet.com.co";
const MAILS = ["Gmail", "Outlook", "iCloud", "Otro"] as const;
type Mail = (typeof MAILS)[number];
type Step = "banco" | "direccion" | "confirmar" | "filtro" | "espera" | "listo";

const RULE = [`Crea una regla para los correos que lleguen de ${SENDER}.`, "Elige la acción de reenviar, pega tu dirección y guarda."];
const STEPS: Record<Mail, string[]> = {
  Gmail: ["Abre Gmail en un computador. La app del celular no permite este paso.", "Entra a Configuración y luego a Reenvío y correo POP/IMAP.", "Pulsa Agregar una dirección de reenvío y pega la tuya."],
  Outlook: ["Abre Outlook en el navegador y entra a Configuración, Correo y Reglas.", ...RULE],
  iCloud: ["Entra a icloud.com/mail y abre Configuración y luego Reglas.", ...RULE],
  Otro: ["Busca en tu correo la opción de reglas o filtros.", ...RULE, "Si no permite reenviar, registra esta dirección en BBVA para recibir ahí los avisos."],
};
const FILTER = ["En Gmail, abre Filtros y direcciones bloqueadas y crea un filtro.", "Pega el remitente en De, deja lo demás vacío y pulsa Crear filtro.", "Marca Reenviar a, elige tu dirección y guarda."];

const saved = (): Mail => MAILS.find((mail) => mail === sessionStorage.getItem("correo")) ?? "Gmail";

function useCopy() {
  const { say } = useStore();
  const [copied, setCopied] = useState("");
  const timer = useRef(0);
  return {
    copied,
    async copy(name: string, text: string) {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(name);
        clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setCopied(""), 1800);
      } catch {
        say("No se pudo copiar. Mantén pulsada la dirección para copiarla.");
      }
    },
  };
}

/** Breaks only before the @, so an address stays readable in two lines. */
function Address({ text }: { text: string }) {
  const at = text.indexOf("@");
  return at < 0 ? <>{text}</> : <><span style="display:inline-block">{text.slice(0, at)}</span><span style="display:inline-block">{text.slice(at)}</span></>;
}

function CopyRow({ name, text, copied, onCopy }: { name: string; text: string; copied: boolean; onCopy: () => void }) {
  return (
    <div class="between" style="padding:12px 0">
      <span style="min-width:0"><span class="block" style="font-size:14px">{name}</span><span class="block" style="font-size:16.5px;font-weight:550;letter-spacing:-.025em;overflow-wrap:anywhere;user-select:all;-webkit-user-select:all"><Address text={text} /></span></span>
      <button type="button" class="b copy" onClick={onCopy} aria-label={`${copied ? "Copiado" : "Copiar"}: ${name.toLowerCase()}`}>{copied ? "Copiado" : "Copiar"}</button>
    </div>
  );
}

const Numbered = ({ steps }: { steps: string[] }) => (
  <ol style="margin-top:22px;display:flex;flex-direction:column;gap:16px">
    {steps.map((step, index) => <li key={step} style="display:flex;gap:14px"><span class="s" aria-hidden="true" style="width:14px;flex:none;font-weight:550">{index < 3 ? index + 1 : ""}</span><span class="grow" style="text-wrap:pretty">{step}</span></li>)}
  </ol>
);

/** Opens the user's own mail app with the steps written, to follow them on a computer. */
function MailSteps({ mail, address }: { mail: Mail; address: string }) {
  const steps = mail === "Gmail" ? [...STEPS.Gmail, "Vuelve a Expenseo y confirma con Google.", ...FILTER] : STEPS[mail];
  const body = [`Tu dirección privada: ${address}`, `Remitente: ${SENDER}`, "", ...steps.map((step, index) => `${index + 1}. ${step}`)].join("\r\n");
  return <a class="b quiet" href={`mailto:?subject=${encodeURIComponent("Conectar BBVA con Expenseo")}&body=${encodeURIComponent(body)}`}>Enviarme los pasos por correo</a>;
}

export function Connect({ state, step }: { state: State; step: string }) {
  const { refresh } = useStore();
  const { copied, copy } = useCopy();
  const [mail, setMail] = useState<Mail>(saved);
  const google = mail === "Gmail";
  const order: Step[] = google ? ["banco", "direccion", "confirmar", "filtro", "espera", "listo"] : ["banco", "direccion", "espera", "listo"];
  const at = Math.max(0, order.indexOf(step as Step));
  const now = order[at]!;
  const { address, confirmation } = state.bank;
  const first = useFirstNotice(state, now === "espera" || now === "listo");

  // Mail arrives while the person is on the bank's or Google's page.
  const waiting = now === "espera" || (now === "confirmar" && !confirmation);
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 5000);
    return () => clearInterval(timer);
  }, [waiting]);
  useEffect(() => { if (now === "espera" && first) navigate("/conectar/listo", { replace: true }); }, [now, first]);

  const next = () => navigate(`/conectar/${order[at + 1]}`);
  const back = () => (at ? navigate(`/conectar/${order[at - 1]}`, { replace: true }) : goBack("/"));
  const steps = order.length - 3;
  const cta = (text: string) => <button type="button" class="b p cta" onClick={next}>{text}</button>;

  return (
    <SubPage title={now === "banco" ? "Conectar tu banco" : "Conectar BBVA"} back="/" onBack={back} aside={steps > 1 && at > 0 && at <= steps ? `${at} de ${steps}` : ""}>
      <div key={now} class="in" style="flex:1;display:flex;flex-direction:column;padding-top:28px">
        {now === "banco" && (
          <>
            <h2 class="lead">¿De qué banco son tus avisos?</h2><p class="s">Empieza con uno. Después puedes agregar más.</p>
            <button type="button" class="b w vi" onClick={next} style="margin-top:28px;width:100%;display:flex;align-items:center;gap:14px">
              <Icon name="card" size={24} /><span class="grow"><span class="block" style="font-size:19px;font-weight:550">BBVA</span><span class="block" style="font-size:14px;margin-top:2px">Cuenta y tarjeta de crédito</span></span><Icon name="right" size={18} />
            </button>
            <ul style="margin-top:12px;display:flex;flex-direction:column;gap:8px">
              {SOON.map((bank) => <li key={bank} class="g between" style="height:58px;border-radius:29px;padding:0 24px"><span style="font-size:17px;font-weight:500">{bank}</span><span class="s" style="font-size:14px">Próximamente</span></li>)}
            </ul>
            <div class="push" /><p class="s" style="margin-bottom:14px;text-align:center;text-wrap:balance">Mientras llega tu banco, puedes anotar tus gastos a mano.</p>
            <Link class="b g cta second" href="/anotar">Anotar un gasto</Link>
          </>
        )}
        {now === "direccion" && (
          <>
            <h2 class="lead">{google ? "Agrega tu dirección en Gmail" : mail === "Otro" ? "Reenvía los avisos desde tu correo" : `Crea una regla en ${mail}`}</h2>
            <p class="s">Expenseo no entra a tu correo. Solo recibe los avisos que tú le reenvíes.</p>
            <div style="margin-top:20px"><Segments label="Tu correo" options={MAILS} value={mail} onChange={(value) => { sessionStorage.setItem("correo", value); setMail(value); }} /></div>
            {address ? (
              <section class="w vi" style="margin-top:12px;padding:10px 24px">
                <CopyRow name="Tu dirección privada" text={address} copied={copied === "address"} onCopy={() => void copy("address", address)} />
                {!google && <CopyRow name="Remitente" text={SENDER} copied={copied === "sender"} onCopy={() => void copy("sender", SENDER)} />}
              </section>
            ) : <section class="w vi" style="margin-top:12px">Tu dirección privada todavía no está lista. Vuelve a intentarlo más tarde.</section>}
            <Numbered steps={STEPS[mail]} />
            <div class="push" />{cta(google ? "Ya la agregué" : "Ya creé la regla")}{address && <MailSteps mail={mail} address={address} />}
          </>
        )}
        {now === "confirmar" && (
          <>
            <h2 class="lead">Confirma el reenvío con Google</h2>
            <p class="s">Google pide este paso para comprobar que la dirección es tuya. {confirmation ? "Su correo ya llegó a Expenseo." : "Su correo suele tardar menos de un minuto."}</p>
            <section class="w vi" style="margin-top:28px" role="status">
              <Icon name="mail" size={26} style="display:block;margin-left:-2px" />
              <h3 style="margin-top:16px;font-size:19px;font-weight:550;letter-spacing:-.02em">{confirmation ? "Confirmación de Gmail" : "Esperando el correo de Google"}</h3>
              <p class="s" style="margin-top:2px;font-size:13px;overflow-wrap:anywhere">{confirmation ? `Enviado por Google ${ago(confirmation.receivedAt, state.now)}${confirmation.requestedBy ? ` para reenviar desde ${confirmation.requestedBy}` : ""}` : "Aparecerá aquí solo"}</p>
              <p style="margin-top:16px;text-wrap:pretty">{confirmation ? "Se abre una página de Google. Pulsa Confirmar y vuelve aquí." : "Si no llega, revisa que hayas pegado la dirección completa en Gmail."}</p>
            </section>
            <div class="push" />
            {confirmation && <a class="b p cta" href={confirmation.url} target="_blank" rel="noreferrer" onClick={() => setTimeout(next, 400)}>Confirmar en Google</a>}
            <button type="button" class="b quiet" onClick={next}>Ya la había confirmado</button>
          </>
        )}
        {now === "filtro" && (
          <>
            <h2 class="lead">Reenvía solo los avisos de BBVA</h2><p class="s">El resto de tu correo se queda en Gmail.</p>
            <section class="w vi" style="margin-top:22px;padding:10px 24px">
              <CopyRow name="Remitente" text={SENDER} copied={copied === "sender"} onCopy={() => void copy("sender", SENDER)} />
              {address && <CopyRow name="Tu dirección" text={address} copied={copied === "address"} onCopy={() => void copy("address", address)} />}
            </section>
            <Numbered steps={FILTER} />
            <div class="push" />{cta("Ya creé el filtro")}{address && <MailSteps mail={mail} address={address} />}
          </>
        )}
        {now === "espera" && (
          <>
            <div style="flex:1;display:flex;flex-direction:column;justify-content:center;padding:24px 0">
              <div style="position:relative;width:96px;height:96px;margin:0 auto 34px;display:grid;place-items:center">
                <span class="wave" aria-hidden="true" style="position:absolute;inset:0;border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--vi)" />
                <span class="lgv" style="width:72px;height:72px;border-radius:50%;display:grid;place-items:center"><Icon name="mail" size={30} /></span>
              </div>
              <div role="status" style="text-align:center"><h2 class="lead">Falta que llegue el primer aviso</h2><p class="s">Llegará con tu próxima compra.<br />No tienes que quedarte aquí.</p></div>
            </div>
            {address && (
              <section class="g" style="border-radius:24px;padding:18px">
                <h3 style="font-size:16px;font-weight:550">¿Quieres probarlo ahora?</h3><p class="s" style="margin:4px 0 10px;text-wrap:pretty">Abre un correo de una compra reciente y reenvíalo a mano a tu dirección.</p>
                <div class="between"><span style="min-width:0;font-weight:550;overflow-wrap:anywhere"><Address text={address} /></span><button type="button" class="b" style="height:44px;flex:none;font-weight:550" onClick={() => void copy("address", address)}>{copied === "address" ? "Copiado" : "Copiar"}</button></div>
              </section>
            )}
            <div style="height:20px;flex:none" /><Link class="b p cta" href="/">Ir a Inicio</Link>
            <button type="button" class="b quiet" onClick={() => navigate("/conectar/direccion")}>Repasar los pasos</button>
          </>
        )}
        {now === "listo" && <Ready row={first ?? state.transactions.find((row) => row.bank) ?? null} />}
      </div>
    </SubPage>
  );
}

function Ready({ row }: { row: Transaction | null }) {
  const text = row ? money(row.amount) : "";
  return (
    <>
      <div role="status"><h2 class="lead">Llegó tu primer aviso</h2><p class="s">Desde ahora, tus compras con BBVA se anotan solas. Revisa que esta esté bien.</p></div>
      {row && (
        <section class="w az" style="margin-top:28px;padding:26px 24px">
          <h3 style="font-size:17px;font-weight:550;overflow-wrap:anywhere">{row.name}</h3><div class="d" style={`font-size:${text.length > 10 ? 42 : 52}px;margin-top:30px`}>{text}</div>
          <p style="margin-top:14px;font-size:14px">{when(row)}</p>
        </section>
      )}
      <div class="push" />
      {row && <Link class="b p cta" href={`/gasto/${row.id}`}>{row.counts ? "Elegir su categoría" : "Ver el movimiento"}</Link>}
      <Link class={joinClass("b", row ? "quiet" : "p cta")} href="/">Ir a Inicio</Link>
    </>
  );
}

/** The notice that arrived since the person started to wait for it. */
function useFirstNotice(state: State, watching: boolean): Transaction | null {
  const since = sessionStorage.getItem("espera");
  useEffect(() => { if (watching && !since) sessionStorage.setItem("espera", state.now); }, [watching, since]);
  return (since && state.transactions.filter((row) => row.bank && row.createdAt > since).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]) || null;
}

function ago(from: string, now: string): string {
  const minutes = Math.floor((Date.parse(now) - Date.parse(from)) / 60_000);
  if (minutes < 2) return "hace un momento";
  if (minutes < 60) return `hace ${minutes} minutos`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `hace ${hours} ${hours === 1 ? "hora" : "horas"}` : `hace ${Math.floor(hours / 24)} ${hours < 48 ? "día" : "días"}`;
}
