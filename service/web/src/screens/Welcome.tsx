import { startAuthentication, startRegistration, type PublicKeyCredentialCreationOptionsJSON, type PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import dawn from "../img/dawn.jpg";
import { navigate } from "../router";
import { ApiError, call, useStore } from "../store";
import { Submit } from "../ui";

const cancelled = (error: unknown) => error instanceof Error && (error.name === "NotAllowedError" || error.name === "AbortError");

function Cover({ children }: { children: ComponentChildren }) {
  return (
    <div class="ex" style="min-height:100dvh;position:relative;overflow:hidden;display:flex;flex-direction:column;justify-content:flex-end">
      <img class="zoom" src={dawn} alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 0" />
      <div aria-hidden="true" style="position:absolute;inset:44% 0 0 0;background:linear-gradient(180deg,rgba(12,8,28,0),rgba(12,8,28,.8) 46%,rgba(12,8,28,.74) 100%)" />
      <div style="position:absolute;top:calc(34px + var(--top));left:24px;font-size:22px;font-weight:600;letter-spacing:-.045em">Expenseo</div>
      <main style="position:relative;width:100%;max-width:480px;box-sizing:border-box;margin:0 auto;padding:0 24px calc(34px + var(--bottom))">{children}</main>
    </div>
  );
}

const Title = ({ children }: { children: string }) => <h1 style="font-size:46px;font-weight:500;letter-spacing:-.045em;line-height:1.03;text-wrap:balance">{children}</h1>;
const Text = ({ children }: { children: string }) => <p style="margin:16px 0 28px;font-size:17px;line-height:1.42;color:#DAD5E8;text-wrap:pretty">{children}</p>;

export function Welcome() {
  const { refresh, say } = useStore();
  const enter = async () => {
    try {
      const optionsJSON = await call<PublicKeyCredentialRequestOptionsJSON>("POST", "auth/login/options");
      await call("POST", "auth/login", { response: await startAuthentication({ optionsJSON }) });
      await refresh();
    } catch (error) {
      if (!cancelled(error)) say(error instanceof ApiError && error.status === 401 ? "Esa llave de acceso no es de Expenseo." : "No se pudo entrar. Intenta de nuevo.");
    }
  };
  return (
    <Cover>
      <Title>Tus gastos se anotan solos</Title>
      <Text>Expenseo lee los avisos de tu banco, ordena cada compra y te dice cuánto te queda del mes.</Text>
      <Submit text="Entrar" onSubmit={enter} />
      <p style="margin-top:16px;text-align:center;font-size:14px;color:#DAD5E8;text-wrap:balance">¿Eres nuevo? Abre el enlace de tu invitación.</p>
    </Cover>
  );
}

/** Opened from the link of an invitation. The token stays after the #, so it never reaches a log. */
export function Invitation() {
  const { refresh, say } = useStore();
  const [token] = useState(() => location.hash.slice(1));
  const [name, setName] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    call<{ name: string }>("POST", "auth/invite", { token }).then((invite) => setName(invite.name), (error) => {
      if (error instanceof ApiError && error.status === 404) setExpired(true);
      else say("No se pudo abrir la invitación. Revisa tu conexión.");
    });
  }, []);

  if (expired) return <Cover><Title>Esta invitación ya no sirve</Title><Text>Cada enlace funciona una sola vez y durante un día. Pide uno nuevo.</Text><button type="button" class="b p cta" onClick={() => navigate("/", { replace: true })}>Ya tengo cuenta</button></Cover>;
  const start = async () => {
    try {
      const optionsJSON = await call<PublicKeyCredentialCreationOptionsJSON>("POST", "auth/register/options", { token, name });
      await call("POST", "auth/register", { token, name, response: await startRegistration({ optionsJSON }) });
      navigate("/conectar/banco", { replace: true });
      await refresh();
    } catch (error) {
      if (!cancelled(error)) say("No se pudo crear la llave de acceso. Intenta de nuevo.");
    }
  };
  return (
    <Cover>
      <Title>Tus gastos se anotan solos</Title>
      <Text>Entrarás con tu cara, tu huella o el código de tu celular. No hay contraseña que recordar.</Text>
      <label class="g fields gl field" style="height:60px;border-radius:30px;padding:0 24px;margin-bottom:12px"><span>Tu nombre</span><input autoComplete="given-name" maxLength={40} value={name ?? ""} disabled={name === null} onInput={(event) => setName(event.currentTarget.value)} /></label>
      <Submit text="Empezar" disabled={!name?.trim()} onSubmit={start} />
    </Cover>
  );
}
