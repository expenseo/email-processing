import type { ComponentChildren } from "preact";
import { useSyncExternalStore } from "preact/compat";

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());
addEventListener("popstate", changed);

export function navigate(to: string, { replace = false } = {}) {
  if (replace) history.replaceState(history.state, "", to);
  else history.pushState({ inside: true }, "", to);
  scrollTo(0, 0);
  changed();
}

/** Goes back when the previous page is part of the app; otherwise to `fallback`. */
export function goBack(fallback: string) {
  if (history.state?.inside) history.back();
  else navigate(fallback, { replace: true });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const usePath = () => useSyncExternalStore(subscribe, () => location.pathname + location.search);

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
        navigate(href);
      }}
    />
  );
}
