import type { ComponentChildren } from "preact";
import { flushSync, useSyncExternalStore } from "preact/compat";

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

/** Where a page comes from: the menu, inside another one, a sheet, or back. */
type Direction = "first" | "fade" | "left" | "right" | "push" | "pop" | "up" | "down";
let direction: Direction = "first";
export const arrival = () => direction;

const SECTIONS = ["/", "/gastos", "/presupuesto", "/pagos", "/ahorro"];
const SHEETS = ["/anotar", "/pagos/nuevo", "/prestamos/nuevo", "/ahorro/nueva", "/presupuesto/limites"];
const here = () => location.pathname + location.search;
const pathOf = (url: string) => url.split("?")[0]!;

interface Entry { index: number }
const entry = (): Entry => (history.state as Entry | null)?.index !== undefined ? history.state as Entry : { index: 0 };
const scrolls = new Map<number, number>();
let shown = here();
let at = entry().index;
history.scrollRestoration = "manual";

function directionTo(url: string, back: boolean): Direction {
  if (matchMedia("(min-width: 900px)").matches) return "fade";
  const [from, to] = [pathOf(shown), pathOf(url)];
  const [before, after] = [SECTIONS.indexOf(from), SECTIONS.indexOf(to)];
  if (before >= 0 && after >= 0) return after === before ? "fade" : after > before ? "right" : "left";
  if (back) return SHEETS.includes(from) ? "down" : "pop";
  return SHEETS.includes(to) ? "up" : "push";
}

const AMOUNT = "amount";
const name = (element: Element | null | undefined) => {
  if (element instanceof HTMLElement) element.style.setProperty("view-transition-name", AMOUNT);
};
const rowOf = (path: string) => document.querySelector(`main a[href="${CSS.escape(path)}"] .amount`);

let running: ViewTransition | null = null;
// Nothing on the page can be touched while it moves, so a finger ends the move
// and its tap goes to what is under it. No tap is ever lost.
document.addEventListener("pointerdown", () => running?.skipTransition(), { capture: true, passive: true });
document.addEventListener("click", (event) => {
  if (event.target !== document.documentElement) return;
  const press = () => document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("a, button")?.click();
  if (running) void running.finished.then(press);
  else press();
});

/** Draws the page of the current address, moving from the one on screen. */
function show(next: Direction, scroll: number, touched?: Element | null) {
  const before = pathOf(shown);
  direction = next;
  shown = here();
  const draw = () => {
    flushSync(changed);
    scrollTo(0, scroll);
  };
  if (!document.startViewTransition || document.hidden) return draw();
  document.documentElement.dataset.nav = next;
  // An amount shared by both pages travels between its two places.
  if (next === "push") name(touched);
  if (next === "pop") name(document.querySelector("main .shared"));
  const transition = document.startViewTransition(() => {
    draw();
    if (next === "push" && touched) name(document.querySelector("main .shared"));
    if (next === "pop") name(rowOf(before));
  });
  running = transition;
  // Skipped by a newer one, or refused by the browser: the page is drawn anyway.
  transition.ready.catch(() => undefined);
  void transition.finished.finally(() => {
    if (running !== transition) return;
    running = null;
    for (const element of document.querySelectorAll<HTMLElement>(".amount, .shared")) element.style.removeProperty("view-transition-name");
  });
}

addEventListener("popstate", (event) => {
  scrolls.set(at, scrollY);
  const { index } = entry();
  const back = index < at;
  at = index;
  // The browser already moved the page under the finger.
  if ((event as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition) {
    direction = "pop";
    shown = here();
    flushSync(changed);
    return scrollTo(0, scrolls.get(index) ?? 0);
  }
  show(directionTo(here(), back), scrolls.get(index) ?? 0);
});

export function navigate(to: string, { replace = false, back = false, touched }: { replace?: boolean; back?: boolean; touched?: Element | null } = {}) {
  if (to === shown) return scrollTo({ top: 0, behavior: "smooth" });
  const next = directionTo(to, back);
  scrolls.set(at, scrollY);
  if (!replace) at++;
  if (replace) history.replaceState({ index: at }, "", to);
  else history.pushState({ index: at }, "", to);
  show(next, 0, touched);
}

/** Goes back when the previous page is part of the app; otherwise to `fallback`. */
export function goBack(fallback: string) {
  if (entry().index > 0) history.back();
  else navigate(fallback, { replace: true, back: true });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const usePath = () => useSyncExternalStore(subscribe, here);

interface LinkProps {
  href: string;
  class?: string;
  style?: string;
  "aria-label"?: string;
  "aria-current"?: "page";
  children?: ComponentChildren;
}
export function Link({ href, ...props }: LinkProps) {
  return (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
        event.preventDefault();
        navigate(href, { touched: event.currentTarget.querySelector(".amount") });
      }}
    />
  );
}
