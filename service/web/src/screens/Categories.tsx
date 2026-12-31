import { useEffect, useRef, useState } from "preact/hooks";
import { money } from "../../../shared/format";
import { summarize } from "../../../shared/summary";
import { type Category, CATEGORY_ICONS, type CategoryIcon, MAX_CATEGORIES, MAX_CATEGORY_NAME, sameName, type State } from "../../../shared/types";
import { CATEGORY_ICON_NAMES, Icon } from "../icons";
import { Link } from "../router";
import { useStore } from "../store";
import { Chips, joinClass, MoneyInput, Sheet, SubPage, Submit } from "../ui";

export function Categories({ state }: { state: State }) {
  const { save } = useStore();
  const [editing, setEditing] = useState<Category | "new" | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  // The order just chosen, shown while it is saved.
  const [order, setOrder] = useState<string[] | null>(null);
  const turn = useRef(0);
  const { byCategory } = summarize(state);
  const items = order ? [...byCategory].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)) : byCategory;
  const full = items.length >= MAX_CATEGORIES;

  const move = async (from: number, to: number) => {
    if (from === to || to < 0 || to >= items.length) return;
    const ids = items.map((item) => item.id);
    ids.splice(to, 0, ...ids.splice(from, 1));
    setOrder(ids);
    const mine = ++turn.current;
    await save("PUT", "categories/order", { ids });
    if (mine === turn.current) setOrder(null);
  };
  const { list, held, grip, shift } = useSorting(move);

  return (
    <SubPage title="Tus categorías" back="/presupuesto">
      <p class="s" style="margin:26px 4px 18px;font-size:16px;text-align:center;text-wrap:balance">Toca una para editarla o quitarla. Arrástrala desde las líneas para cambiar el orden.</p>
      <ul ref={list} class={joinClass("g fields", held && "sorting")}>
        {items.map((item, index) => (
          <li key={item.id} class={joinClass("field", item.name === added && "in", held?.from === index && (held.settling ? "held settling" : "held"))} style={`min-height:68px;gap:0;transform:${shift(index)}`}>
            <button type="button" class="b" style="flex:1;min-width:0;min-height:68px;display:flex;align-items:center;gap:12px" onClick={() => setEditing(item)}>
              <Icon name={item.icon} />
              <span class="two"><span class="e">{item.name}</span><span>{item.limit ? `Límite de ${money(item.limit)}` : "Sin límite"}</span></span>
            </button>
            {items.length > 1 && (
              <button
                type="button" class="b grip" aria-label={`Mover ${item.name}, puesto ${index + 1} de ${items.length}. Usa las flechas arriba y abajo.`} {...grip(index)}
                onKeyDown={(event) => {
                  if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                  event.preventDefault();
                  const button = event.currentTarget;
                  void move(index, index + (event.key === "ArrowUp" ? -1 : 1));
                  // Moving it in the page takes the focus away.
                  requestAnimationFrame(() => button.focus());
                }}
              >
                <Icon name="grip" />
              </button>
            )}
          </li>
        ))}
      </ul>
      <div class="push" />
      <button type="button" class="b p cta" aria-disabled={full} onClick={() => !full && setEditing("new")}>
        {full ? `Puedes tener hasta ${MAX_CATEGORIES}` : <><Icon name="plus" />Agregar una categoría</>}
      </button>
      <Link class="b quiet" href="/presupuesto/limites">Cambiar todos los límites</Link>
      {editing && (
        <CategorySheet category={editing === "new" ? undefined : editing} onClosed={() => setEditing(null)} onSaved={editing === "new" ? setAdded : undefined} />
      )}
    </SubPage>
  );
}

interface Held { from: number; to: number; /** Pixels from its place. */ by: number; settling: boolean }
const SETTLE = 220;

/** Drags the rows of a list. The others make room while one is held. */
function useSorting(onMove: (from: number, to: number) => void) {
  const list = useRef<HTMLUListElement>(null);
  const [held, setHeld] = useState<Held | null>(null);
  const drag = useRef<{ from: number; to: number; y: number; start: number; height: number; count: number; frame: number } | null>(null);
  const timer = useRef(0);
  useEffect(() => () => {
    cancelAnimationFrame(drag.current?.frame ?? 0);
    clearTimeout(timer.current);
  }, []);

  /** Runs on every frame, so that it also follows while the page scrolls. */
  const follow = () => {
    const now = drag.current;
    if (!now) return;
    const edge = 90;
    const speed = now.y < edge ? now.y - edge : now.y > innerHeight - edge ? now.y - innerHeight + edge : 0;
    if (speed) scrollBy(0, speed / 6);
    const by = Math.max(-now.from * now.height, Math.min((now.count - 1 - now.from) * now.height, now.y + scrollY - now.start));
    const to = now.from + Math.round(by / now.height);
    if (to !== now.to) navigator.vibrate?.(6);
    now.to = to;
    setHeld({ from: now.from, to, by, settling: false });
    now.frame = requestAnimationFrame(follow);
  };
  const drop = (cancelled: boolean) => {
    const last = drag.current;
    if (!last) return;
    cancelAnimationFrame(last.frame);
    drag.current = null;
    const to = cancelled ? last.from : last.to;
    setHeld({ from: last.from, to, by: (to - last.from) * last.height, settling: true });
    timer.current = window.setTimeout(() => {
      setHeld(null);
      onMove(last.from, to);
    }, SETTLE);
  };

  const grip = (index: number) => ({
    onPointerDown(event: PointerEvent) {
      if (event.button || held) return;
      (event.currentTarget as Element).setPointerCapture(event.pointerId);
      const rows = list.current!.children;
      drag.current = {
        from: index, to: index, y: event.clientY, start: event.clientY + scrollY, count: rows.length, frame: 0,
        height: rows[1]!.getBoundingClientRect().top - rows[0]!.getBoundingClientRect().top,
      };
      follow();
    },
    onPointerMove(event: PointerEvent) { if (drag.current) drag.current.y = event.clientY; },
    onPointerUp: () => drop(false),
    onPointerCancel: () => drop(true),
  });
  const shift = (index: number) => {
    if (!held) return "none";
    if (index === held.from) return `translateY(${held.by}px)`;
    if (index > held.from && index <= held.to) return "translateY(-100%)";
    return index < held.from && index >= held.to ? "translateY(100%)" : "translateY(0)";
  };
  return { list, held, grip, shift };
}

const ICON_LABELS = CATEGORY_ICONS.map((value) => ({ value, label: CATEGORY_ICON_NAMES[value] }));

/** Creates a category, or changes or removes the one given. */
function CategorySheet({ category, onSaved, onClosed }: { category?: Category; onSaved?: (name: string) => void; onClosed: () => void }) {
  const { save, now } = useStore();
  // As it was when opened: saving changes the state while the sheet still closes.
  const [others] = useState(() => now!.categories.filter((item) => item.id !== category?.id));
  const [before] = useState(() => (category && now!.limits[category.name]) || 0);
  const [name, setName] = useState(category?.name ?? "");
  const [icon, setIcon] = useState<CategoryIcon>(category?.icon ?? "bag");
  const [limit, setLimit] = useState(before);
  const [removing, setRemoving] = useState(false);
  const [target, setTarget] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const repeated = others.some((item) => sameName(item.name, name));
  const finish = (text: string, close: () => void) => {
    setDone(text);
    setTimeout(close, 700);
  };

  if (removing) {
    const goesTo = others.find((item) => item.id === target);
    return (
      <Sheet key="sheet" title={`Quitar ${category!.name}`} onClosed={onClosed}>
        {(close) => (
          <div key="remove" class="in">
            <p class="s" style="margin:10px 0 22px;text-wrap:pretty">
              Sus movimientos y pagos fijos pasan a la categoría que elijas.{before > 0 && ` Su límite de ${money(before)} se suma al de ella, así que tu presupuesto no cambia.`} Esto no se puede deshacer.
            </p>
            <Chips legend="¿A cuál pasan?" options={others.map((item) => ({ value: item.id, icon: item.icon, label: item.name }))} value={target} onChange={setTarget} />
            <div style="height:20px" />
            <Submit
              text={goesTo ? `Quitar y pasar a ${goesTo.name}` : "Elige una categoría"} disabled={!goesTo} done={done}
              onSubmit={async () => { if (await save("POST", `categories/${category!.id}/remove`, { moveTo: target })) finish("Categoría quitada", close); }}
            />
            {!done && <button type="button" class="b quiet" onClick={() => setRemoving(false)}>No quitarla</button>}
          </div>
        )}
      </Sheet>
    );
  }
  return (
    <Sheet key="sheet" title={category ? "Editar categoría" : "Nueva categoría"} onClosed={onClosed}>
      {(close) => (
        <div key="form">
          <div class="g fields" style="margin:18px 0 22px">
            <label class="field"><span>Nombre</span><input value={name} maxLength={MAX_CATEGORY_NAME} placeholder="Mascotas" autoComplete="off" onInput={(event) => setName(event.currentTarget.value)} /></label>
            <label class="field"><span>Límite al mes</span><MoneyInput value={limit} placeholder="Sin límite" onChange={setLimit} /></label>
          </div>
          <fieldset class="chips icons">
            <legend>Un ícono</legend>
            <div>
              {ICON_LABELS.map(({ value, label }) => (
                <button key={value} type="button" class="b g" aria-label={label} aria-pressed={value === icon} onClick={() => setIcon(value)}><Icon name={value} /></button>
              ))}
            </div>
          </fieldset>
          <div style="height:22px" />
          <Submit
            text={!name.trim() ? "Escribe el nombre" : repeated ? "Ya tienes una con ese nombre" : category ? "Guardar cambios" : "Crear categoría"}
            disabled={!name.trim() || repeated} done={done}
            onSubmit={async () => {
              const body = { name, icon, limit };
              const saved = await (category ? save<{ name: string }>("PUT", `categories/${category.id}`, body) : save<{ name: string }>("POST", "categories", body));
              if (!saved) return;
              onSaved?.(saved.name);
              finish(category ? "Cambios guardados" : "Categoría creada", close);
            }}
          />
          {category && others.length > 0 && !done && <button type="button" class="b quiet" onClick={(event) => { event.currentTarget.closest("dialog")!.scrollTop = 0; setRemoving(true); }}>Quitar esta categoría</button>}
        </div>
      )}
    </Sheet>
  );
}

/** The user's categories, and a way to add the one that is missing. */
export function CategoryChips(props: { legend: string; value: string | null; onChange: (value: string) => void }) {
  const categories = useStore().now?.categories ?? [];
  const [adding, setAdding] = useState(false);
  return (
    <>
      <Chips options={categories.map(({ name, icon }) => ({ value: name, icon, label: name }))} {...props}>
        {categories.length < MAX_CATEGORIES && (
          <button type="button" class="b new" onClick={() => setAdding(true)}><Icon name="plus" /><span class="chip">Nueva</span></button>
        )}
      </Chips>
      {adding && <CategorySheet onSaved={props.onChange} onClosed={() => setAdding(false)} />}
    </>
  );
}
