import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { addDays, addMonths, capital, dayName, dayOf, monthName, monthOf } from "../../shared/dates";
import { money } from "../../shared/format";
import { spentIn } from "../../shared/summary";
import type { Method, Transaction } from "../../shared/types";
import { Icon, type IconName, transactionIcon } from "./icons";
import { Pill } from "./motion";
import { goBack, Link } from "./router";
import { useStore } from "./store";

export const METHOD_NAME: Record<Method, string> = { credit: "crédito", debit: "débito", card: "tarjeta", cash: "efectivo" };

export function Round({ icon, label, href, onClick, glass = "g", children }: { icon?: IconName; label: string; href?: string; onClick?: () => void; glass?: "g" | "lg"; children?: ComponentChildren }) {
  const content = <>{icon && <Icon name={icon} />}{children}</>;
  return href
    ? <Link class={`b round ${glass}`} href={href} aria-label={label}>{content}</Link>
    : <button type="button" class={`b round ${glass}`} aria-label={label} onClick={onClick}>{content}</button>;
}

/** A page opened from another one. */
export function SubPage({ title, back, onBack, aside, children }: { title: string; back: string; onBack?: () => void; aside?: ComponentChildren; children: ComponentChildren }) {
  return (
    <div class="page sub">
      <header class="head">
        <Round icon="back" label="Volver" onClick={onBack ?? (() => goBack(back))} />
        <h1>{title}</h1>
        <span class="s" style="min-width:46px;text-align:right;font-size:14px;white-space:nowrap">{aside}</span>
      </header>
      {children}
    </div>
  );
}

export function Segments<T extends string>({ label, options, value, onChange }: { label: string; options: readonly T[]; value: T; onChange: (value: T) => void }) {
  return (
    <div class="g seg" role="group" aria-label={label}>
      <Pill value={value} />
      {options.map((option) => (
        <button key={option} type="button" class="b" aria-pressed={option === value} onClick={() => onChange(option)}>{option}</button>
      ))}
    </div>
  );
}

export function Chips<T extends string>({ legend, options, value, onChange, children }: { legend: string; options: readonly { value: T; icon: IconName; label: string }[]; value: T | null; onChange: (value: T) => void; children?: ComponentChildren }) {
  return (
    <fieldset class="chips">
      <legend>{legend}</legend>
      <div>
        {options.map((option) => (
          <button key={option.value} type="button" class="b g" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
            <Icon name={option.icon} /><ChipName text={option.label} />
          </button>
        ))}
        {children}
      </div>
    </fieldset>
  );
}
/** A long word gets smaller instead of being cut. */
const ChipName = ({ text }: { text: string }) => {
  const longest = Math.max(...text.split(" ").map((word) => word.length));
  return <span class="chip" style={longest > 11 ? `font-size:${longest > 14 ? 11 : 12}px` : undefined}>{text}</span>;
};

/** Opens over the page from the bottom, and keeps what was typed behind it. */
export function Sheet({ title, onClosed, children }: { title: string; onClosed: () => void; children: (close: () => void) => ComponentChildren }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const timer = useRef(0);
  const close = () => dialog.current?.close();
  useEffect(() => {
    dialog.current?.showModal();
    return () => clearTimeout(timer.current);
  }, []);
  return (
    <dialog
      ref={dialog} class="sheet" aria-label={title}
      onPointerDown={(event) => event.target === dialog.current && close()}
      // It leaves the page once it has moved out of sight.
      onClose={() => { timer.current = window.setTimeout(onClosed, 300); }}
    >
      <div>
        <header class="between"><h2 class="t21">{title}</h2><Round icon="close" label="Cerrar" onClick={close} /></header>
        {children(close)}
      </div>
    </dialog>
  );
}

export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" class="b switch" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}>
      <span><span /></span>
    </button>
  );
}

/** Main action of a form. `done` replaces the text once it is saved. */
export function Submit({ text, done, disabled = false, onSubmit }: { text: string; done?: string | null; disabled?: boolean; onSubmit: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button" class={joinClass("b p cta", busy && "busy", done && "done")} aria-live="polite" aria-disabled={disabled || busy}
      onClick={async () => {
        if (disabled || busy || done) return;
        setBusy(true);
        await onSubmit().finally(() => setBusy(false));
      }}
    >
      <span key={done ? "done" : disabled ? "off" : "on"} class={joinClass("swap", done && "draw")}>{done && <Icon name="check" />}{done || text}</span>
    </button>
  );
}

/** Digits typed by the user, as pesos. The value is kept in cents. */
export function parsePesos(text: string): number {
  return Number(text.replace(/\D/g, "").slice(0, 10)) * 100;
}
export function MoneyInput({ value, onChange, ...props }: { value: number; onChange: (value: number) => void; class?: string; style?: string; placeholder?: string; autoFocus?: boolean; "aria-label"?: string }) {
  return (
    <input
      {...props} type="text" inputMode="numeric" autoComplete="off" value={value || !props.placeholder ? money(value) : ""}
      onInput={(event) => {
        const next = parsePesos(event.currentTarget.value);
        onChange(next);
        // Written back even when the state does not change, so letters never stay.
        event.currentTarget.value = next || !props.placeholder ? money(next) : "";
      }}
    />
  );
}

/** Picks one of the last twelve months. */
export function MonthPicker({ month, today, onChange, long = false, size = 17 }: { month: string; today: string; onChange: (month: string) => void; long?: boolean; size?: number }) {
  const months = Array.from({ length: 12 }, (_, index) => addMonths(monthOf(today), -index));
  const text = (value: string) => `${capital(monthName(value))}${long || value.slice(0, 4) !== today.slice(0, 4) ? ` ${value.slice(0, 4)}` : ""}`;
  return (
    <label class="pick">
      <span class="hidden">Mes</span>
      <span aria-hidden="true">{text(month)}</span> <Icon name="down" size={size} />
      <select value={month} onChange={(event) => onChange(event.currentTarget.value)}>
        {months.map((value) => <option key={value} value={value}>{capital(monthName(value))} {value.slice(0, 4)}</option>)}
      </select>
    </label>
  );
}

const NOT_COUNTED: Partial<Record<Transaction["kind"], string>> = {
  income: "Ingreso", refund: "Reembolso", withdrawal: "Retiro, no cuenta como gasto",
};
export function subtitle(row: Transaction): string {
  if (row.loan) return row.kind === "income" ? `Pago de ${row.loan.person}` : `Préstamo a ${row.loan.person}`;
  if (!row.counts && row.reversed) return "Reversada, no cuenta como gasto";
  if (!row.counts) return NOT_COUNTED[row.kind] ?? "No cuenta como gasto";
  return row.category ? `${row.category}, ${METHOD_NAME[row.method]}` : "Elige una categoría";
}
export const signed = (row: Transaction) => (row.kind === "income" || row.kind === "refund" ? "+" : "") + money(row.amount);

export function TransactionRow({ row }: { row: Transaction }) {
  return (
    <Link class="b row" href={`/gasto/${row.id}`}>
      <span class="disc n t"><Icon name={transactionIcon(row, useStore().now?.categories ?? [])} /></span>
      <span class="two">
        <span class="e n" title={row.name}>{row.name}</span>
        <span class="e n" style={row.counts && !row.category ? "color:var(--vi)" : undefined}>{subtitle(row)}</span>
      </span>
      <span class="n amount">{signed(row)}</span>
    </Link>
  );
}

/** "Hoy, lunes 18", "Sábado 16", or with its month when it is not this one. */
export function dayTitle(day: string, today: string): string {
  if (day === today) return `Hoy, ${dayName(day)}`;
  if (day === addDays(today, -1)) return `Ayer, ${dayName(day)}`;
  if (monthOf(day) === monthOf(today)) return capital(dayName(day));
  return `${capital(dayName(day))} de ${monthName(day)}${day.slice(0, 4) === today.slice(0, 4) ? "" : ` de ${day.slice(0, 4)}`}`;
}

export function TransactionDays({ rows, today }: { rows: Transaction[]; today: string }) {
  const days = [...new Set(rows.map((row) => row.day))];
  return (
    <>
      {days.map((day) => {
        const mine = rows.filter((row) => row.day === day);
        return (
          <div key={day} style="padding-top:20px">
            <div class="s between" style="font-size:14px;margin-bottom:4px">
              <h2 style="font:inherit">{dayTitle(day, today)}</h2><span>{money(spentIn(mine))}</span>
            </div>
            {mine.map((row) => <TransactionRow key={row.id} row={row} />)}
          </div>
        );
      })}
    </>
  );
}

export interface Bar { key: string; tag: ComponentChildren; label: string; /** Height from 0 to 1. */ size: number; /** Part of the bar over the limit, from 0 to 1. */ over?: number }
export function BarChart({ bars, selected, onSelect, limit }: { bars: Bar[]; selected: number; onSelect: (index: number) => void; /** Height from 0 to 1. */ limit: number | null }) {
  return (
    <div class="bars">
      {limit !== null && <div class="limit" aria-hidden="true" style={`bottom:${30 + 160 * limit}px`} />}
      <div
        style={`gap:${bars.length > 8 ? 5 : 9}px`}
        // Sliding along the bars picks each one on the way.
        onPointerMove={(event) => {
          if (!event.buttons) return;
          const box = event.currentTarget.getBoundingClientRect();
          const index = Math.floor(((event.clientX - box.left) / box.width) * bars.length);
          if (index !== selected && bars[index]) onSelect(index);
        }}
      >
        {bars.map((bar, index) => (
          <button key={bar.key} type="button" class={joinClass("b", Boolean(bar.over) && "over")} aria-label={bar.label} aria-pressed={index === selected} onClick={() => onSelect(index)}>
            <span
              class="bar"
              style={`height:${bar.size > 0 ? Math.max(3, 160 * bar.size) : 0}px;animation-delay:${index * 25}ms${bar.over ? `;background-image:linear-gradient(180deg,var(--mal) 0 ${(bar.over * 100).toFixed(1)}%,transparent 0),${index === selected ? "var(--bar)" : "var(--idle)"}` : ""}`}
            />
            <span class="tag">{bar.tag}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Half circle of marks: `part` of them, from 0 to 1, are lit. */
export function Arc({ part, count, width, height, outer, inner, stroke, on, off, label }: { part: number; count: number; width: number; height: number; outer: number; inner: number; stroke: number; on: string; off: number; label: string }) {
  const lit: string[] = [];
  let rest = "";
  const x = width / 2;
  const y = outer + 3;
  for (let index = 0; index < count; index++) {
    const angle = Math.PI * (1 - index / (count - 1));
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const mark = `M${(x + inner * cos).toFixed(1)} ${(y - inner * sin).toFixed(1)}L${(x + outer * cos).toFixed(1)} ${(y - outer * sin).toFixed(1)}`;
    if ((index + 0.5) / count <= part) lit.push(mark);
    else rest += mark;
  }
  return (
    <svg viewBox={`0 0 ${width} ${height}`} style="display:block;width:100%" role="img" aria-label={label}>
      <g fill="none" stroke-width={stroke} stroke-linecap="round">
        <path d={rest || "M0 0"} stroke="var(--ink)" stroke-opacity={off} />
        {lit.map((mark, index) => <path key={index} class="tick" style={`--i:${index}`} d={mark} stroke={on} />)}
      </g>
    </svg>
  );
}

export function DateBadge({ day, tag }: { day: string; tag: string }) {
  return <span class="g date"><span>{dayOf(day)}</span><span>{tag}</span></span>;
}

export const joinClass = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(" ");
