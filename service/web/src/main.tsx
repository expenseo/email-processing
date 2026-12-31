import { type ComponentChildren, render } from "preact";
import { useEffect, useState } from "preact/hooks";
import "./app.css";
import "./motion.css";
import { addMonths, daysIn, firstDay, localDay, monthOf } from "../../shared/dates";
import type { State } from "../../shared/types";
import { Icon, type IconName } from "./icons";
import { Pill } from "./motion";
import { arrival, Link, navigate, usePath } from "./router";
import { Account, lastNotice } from "./screens/Account";
import { AddExpense } from "./screens/AddExpense";
import { Alerts } from "./screens/Alerts";
import { Budget, Limits } from "./screens/Budget";
import { Categories } from "./screens/Categories";
import { Connect } from "./screens/Connect";
import { Dashboard } from "./screens/Dashboard";
import { Expense } from "./screens/Expense";
import { Expenses } from "./screens/Expenses";
import { Home } from "./screens/Home";
import { LoanDetail, LoanForm, Loans } from "./screens/Loans";
import { PaymentForm, Payments } from "./screens/Payments";
import { GoalForm, Savings, SetAside } from "./screens/Savings";
import { Silent } from "./screens/Silent";
import { Invitation, Welcome } from "./screens/Welcome";
import { StoreProvider, useStore } from "./store";
import { joinClass } from "./ui";

const SECTIONS: { href: string; name: string; icon: IconName }[] = [
  { href: "/", name: "Inicio", icon: "house" },
  { href: "/gastos", name: "Gastos", icon: "receipt" },
  { href: "/presupuesto", name: "Presupuesto", icon: "pie" },
  { href: "/pagos", name: "Pagos", icon: "calendar" },
  { href: "/ahorro", name: "Ahorro", icon: "flag" },
];

/** Only beside the page: the bottom menu of the phone has no room for it. */
const WIDE_SECTIONS = [...SECTIONS, { href: "/prestamos", name: "Préstamos", icon: "person" as const }];

/** The page of a path, and whether it is a section with the bottom menu. */
function pageOf(path: string, query: URLSearchParams, now: State, shown: State | null, wide: boolean): { page: ComponentChildren; section?: boolean } {
  const [first = "", second = "", third = ""] = path.split("/").slice(1);
  const month = shown ? null : <Home state={placeholder(now.user.name, now.month)} loading />;
  switch (first) {
    case "": return { page: month ?? (wide ? <Dashboard state={shown!} /> : <Home state={shown!} />), section: true };
    case "gastos": return { page: <Expenses key={query.toString()} state={now} query={query} />, section: true };
    case "gasto": return { page: <Expense key={second} id={second} /> };
    case "anotar": return { page: <AddExpense state={now} /> };
    case "presupuesto":
      if (second === "limites") return { page: <Limits state={now} /> };
      if (second === "categorias") return { page: <Categories state={now} /> };
      return { page: month ?? <Budget key={shown!.month} state={shown!} />, section: true };
    case "pagos": return second ? { page: <PaymentForm key={second} state={now} id={second === "nuevo" ? undefined : second} /> } : { page: <Payments state={now} />, section: true };
    case "prestamos": {
      if (second === "nuevo") return { page: <LoanForm state={now} from={query.get("de")} /> };
      if (!second) return { page: <Loans state={now} /> };
      const loan = now.loans.find((item) => item.id === second);
      if (!loan) return { page: <NotFound /> };
      return { page: third === "editar" ? <LoanForm key={second} state={now} loan={loan} /> : <LoanDetail key={second} state={now} loan={loan} /> };
    }
    case "ahorro": {
      const goal = now.goals.find((item) => item.id === second);
      if (second === "nueva") return { page: <GoalForm /> };
      if (goal) return { page: third === "apartar" ? <SetAside key={goal.id} state={now} goal={goal} /> : <GoalForm key={goal.id} goal={goal} /> };
      return { page: <Savings state={now} />, section: true };
    }
    case "avisos": return { page: <Alerts state={now} /> };
    case "sin-avisos": return { page: <Silent state={now} /> };
    case "conectar": return { page: <Connect state={now} step={second} /> };
    case "cuenta": return { page: <Account state={now} /> };
    default: return { page: <NotFound /> };
  }
}

const NotFound = () => (
  <div class="page sub" style="justify-content:center;text-align:center"><h1 class="lead">Esta página no existe</h1><p class="s" style="margin-bottom:28px" /><Link class="b p cta" href="/">Ir a Inicio</Link></div>
);

/** Something with the shape of a normal month, to draw while the real one loads. */
function placeholder(name = "", month = monthOf(localDay(Date.now()))): State {
  const today = localDay(Date.now());
  const row = (id: number) => ({
    id: String(id), day: firstDay(month), time: "12:00", name: "Comercio de barrio", kind: "purchase" as const, method: "debit" as const, last4: null, amount: 9_000_000,
    category: "Mercado", counts: true, manual: true, review: false, reversed: false, bank: null, createdAt: "", loan: null,
  });
  return {
    now: new Date().toISOString(), today, month,
    user: { name, prefs: { over: false, near: false, payment: false, purchase: false }, pushKey: null, alertsSeenAt: null },
    categories: [{ id: "c", name: "Mercado", icon: "cart" }], transactions: [0, 1, 2, 3].map(row), totals: {}, limits: { Mercado: 320_000_000 }, marks: [], cards: [], goals: [], deposits: [], loans: [],
    payments: [{ id: "p", name: "Servicio", amount: 9_500_000, estimated: false, day: daysIn(month), category: null, repeats: true, fromMonth: addMonths(month, -1), untilMonth: null }],
    bank: { address: null, noticeDays: {}, lastNoticeAt: null, silenceAckAt: null, confirmation: null },
  };
}

function useWide(): boolean {
  const [query] = useState(() => matchMedia("(min-width: 900px)"));
  const [wide, setWide] = useState(query.matches);
  useEffect(() => {
    const change = () => setWide(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, [query]);
  return wide;
}

function App() {
  const store = useStore();
  const location = usePath();
  const wide = useWide();
  const [path = "/", search = ""] = location.split("?");
  const { session, now, month } = store;

  if (path === "/invitacion" && session !== "in") return <Invitation />;
  if (session === "out") return <Welcome />;
  if (session === "offline") return <Offline />;
  if (!now) return <Shell path="/" wide={false} section><Home state={placeholder()} loading /></Shell>;

  const shown = store.of(month!);
  const { page, section = false } = pageOf(path, new URLSearchParams(search), now, shown, wide);
  return <Shell path={path} wide={wide} section={section} state={now}>{page}</Shell>;
}

function Shell({ path, wide, section, state, children }: { path: string; wide: boolean; section: boolean; state?: State; children: ComponentChildren }) {
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const savings = path.startsWith("/ahorro") && "savings";
  const main = <Main key={path.startsWith("/conectar") ? "conectar" : path}>{wide && path !== "/" && path !== "/ahorro" ? <div class="page">{children}</div> : children}</Main>;
  if (!wide) {
    return (
      <div class={joinClass("ex phone", savings)}>
        {main}
        {section && (
          <nav class="nav" aria-label="Secciones">
            <Pill value={path} />
            {SECTIONS.map(({ href, name, icon }) => <Link key={href} class="b" href={href} aria-current={active(href) ? "page" : undefined}><Icon name={icon} />{name}</Link>)}
          </nav>
        )}
      </div>
    );
  }
  return (
    <div class={joinClass("ex gr desk", savings)}>
      <aside class="g gl side">
        <div style="font-size:23px;font-weight:600;letter-spacing:-.045em;padding:0 14px">Expenseo</div>
        <nav aria-label="Secciones">
          <Pill value={path} />
          {WIDE_SECTIONS.map(({ href, name, icon }) => <Link key={href} class="b" href={href} aria-current={active(href) ? "page" : undefined}><Icon name={icon} />{name}</Link>)}
        </nav>
        {state && (
          <div style="margin-top:auto;display:flex;flex-direction:column;gap:14px">
            <Link class="b" href={state.bank.lastNoticeAt ? "/sin-avisos" : "/conectar/banco"} style="padding:0 14px;font-size:14px">
              <span style="display:flex;gap:9px;align-items:center;font-weight:500"><Icon name="mail" size={19} />{state.bank.lastNoticeAt ? "BBVA conectado" : "Conectar tu banco"}</span><span class="s block" style="margin-top:4px">{lastNotice(state)}</span>
            </Link>
            <Link class="b g" href="/cuenta" style="display:flex;align-items:center;gap:11px;padding:9px;border-radius:24px">
              <span style="width:38px;height:38px;border-radius:50%;background:var(--lgv);box-shadow:var(--edge);display:grid;place-items:center;font-weight:600;font-size:14px;letter-spacing:0">{state.user.name.slice(0, 2).toUpperCase()}</span>
              <span class="grow e" style="font-weight:500">{state.user.name}</span><Icon name="right" size={17} style="margin-right:8px" />
            </Link>
          </div>
        )}
      </aside>
      {main}
    </div>
  );
}

/** Decided when the page appears: going back shows it as it was, without an entrance. */
function Main({ children }: { children: ComponentChildren }) {
  const [entrance] = useState(() => {
    const from = arrival();
    if (["first", "fade", "left", "right"].includes(from)) return "enter";
    return "startViewTransition" in document ? (from === "pop" || from === "down" ? "back" : undefined) : "in";
  });
  return <main class={entrance}>{children}</main>;
}

function Offline() {
  const { refresh } = useStore();
  return (
    <div class="ex phone"><main><div class="page sub" style="justify-content:center;text-align:center">
      <h1 class="lead">Sin conexión</h1><p class="s">Expenseo necesita internet para mostrarte cómo vas.</p>
      <button type="button" class="b p cta" style="margin-top:28px" onClick={() => void refresh()}>Intentar de nuevo</button>
    </div></main></div>
  );
}

render(<StoreProvider><App /></StoreProvider>, document.getElementById("app")!);

// Without a listener, iPhones do not show the pressed look of a button.
document.addEventListener("touchstart", () => undefined, { passive: true });

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  void navigator.serviceWorker.register("/sw.js");
  navigator.serviceWorker.addEventListener("message", (event: MessageEvent<{ href?: string }>) => {
    if (event.data.href?.startsWith("/")) navigate(event.data.href);
  });
}
