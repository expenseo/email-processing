import { createContext, type ComponentChildren } from "preact";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { monthOf } from "../../shared/dates";
import type { State, Transaction } from "../../shared/types";

export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`Request failed: ${status}`);
  }
}

export async function call<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: method === "GET" || method === "DELETE" ? undefined : JSON.stringify(body ?? {}),
  });
  if (!response.ok) throw new ApiError(response.status);
  return response.json() as Promise<T>;
}

type Session = "loading" | "in" | "out" | "offline";

interface Store {
  session: Session;
  /** The current month, which every alert and payment refers to. */
  now: State | null;
  /** Month chosen on Inicio and Presupuesto. */
  month: string | null;
  setMonth(month: string): void;
  /** State of any month; asks for it the first time. */
  of(month: string): State | null;
  /** A movement already on this device, to show it before asking for its notice. */
  find(id: string): Transaction | null;
  refresh(): Promise<void>;
  /** Saves a change and shows its result. Says so and returns null when it fails. */
  save<T = unknown>(method: string, path: string, body?: unknown): Promise<T | null>;
  say(text: string): void;
  signedOut(): void;
}

const Context = createContext<Store>(null!);
export const useStore = () => useContext(Context);

export function StoreProvider({ children }: { children: ComponentChildren }) {
  const [states, setStates] = useState<Record<string, State>>({});
  const [session, setSession] = useState<Session>("loading");
  const [current, setCurrent] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const asked = useRef(new Set<string>());
  const timer = useRef(0);
  // Only the newest answer for the current month is used.
  const turn = useRef(0);

  const say = useCallback((text: string) => {
    setToast(text);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(""), 4000);
  }, []);

  const refresh = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const state = await call<State>("GET", "state");
      if (mine !== turn.current) return;
      // Other months are asked for again, since a change can reach them too.
      asked.current.clear();
      const fresh = monthOf(state.today);
      setStates({ [fresh]: state });
      setCurrent(fresh);
      setSession("in");
    } catch (error) {
      if (mine !== turn.current) return;
      if (error instanceof ApiError && error.status === 401) setSession("out");
      else setSession((before) => (before === "in" ? before : "offline"));
    }
  }, []);

  const load = useCallback(async (wanted: string) => {
    if (asked.current.has(wanted)) return;
    asked.current.add(wanted);
    try {
      const state = await call<State>("GET", `state?month=${wanted}`);
      setStates((before) => ({ ...before, [wanted]: state }));
    } catch {
      asked.current.delete(wanted);
      say("No se pudo cargar ese mes. Revisa tu conexión.");
    }
  }, [say]);

  const save = useCallback(async <T,>(method: string, path: string, body?: unknown) => {
    try {
      const result = await call<T>(method, path, body);
      await refresh();
      return result;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setSession("out");
      else say("No se pudo guardar. Revisa tu conexión e intenta de nuevo.");
      return null;
    }
  }, [refresh, say]);

  useEffect(() => {
    void refresh();
    const seen = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", seen);
    addEventListener("online", seen);
    return () => {
      document.removeEventListener("visibilitychange", seen);
      removeEventListener("online", seen);
    };
  }, [refresh]);

  const store = useMemo<Store>(() => ({
    session,
    now: current ? states[current] ?? null : null,
    month: month ?? current,
    setMonth,
    of(wanted) {
      if (!states[wanted]) queueMicrotask(() => void load(wanted));
      return states[wanted] ?? null;
    },
    find: (id) => Object.values(states).flatMap((state) => state.transactions).find((row) => row.id === id) ?? null,
    refresh, save, say,
    signedOut: () => {
      setStates({});
      setSession("out");
    },
  }), [session, states, current, month, refresh, save, say, load]);

  return (
    <Context.Provider value={store}>
      {children}
      {toast && <div key={toast} class="ex toast" role="alert" popover="manual" ref={(node) => node?.showPopover?.()} style="background:#3A3550">{toast}</div>}
    </Context.Provider>
  );
}
