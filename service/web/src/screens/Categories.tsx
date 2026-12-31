import { useState } from "preact/hooks";
import { money } from "../../../shared/format";
import { summarize } from "../../../shared/summary";
import { type Category, CATEGORY_ICONS, type CategoryIcon, MAX_CATEGORIES, MAX_CATEGORY_NAME, sameName, type State } from "../../../shared/types";
import { CATEGORY_ICON_NAMES, Icon } from "../icons";
import { useStore } from "../store";
import { Chips, joinClass, MoneyInput, Sheet, SubPage, Submit } from "../ui";

export function Categories({ state }: { state: State }) {
  const [editing, setEditing] = useState<Category | "new" | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const { byCategory } = summarize(state);
  const full = byCategory.length >= MAX_CATEGORIES;
  return (
    <SubPage title="Tus categorías" back="/presupuesto">
      <p class="s" style="margin:26px 4px 18px;font-size:16px;text-align:center;text-wrap:balance">Toca una para cambiarle el nombre, el ícono o el límite, o para quitarla.</p>
      <div class="g fields">
        {byCategory.map((item) => (
          <button key={item.id} type="button" class={joinClass("b field", item.name === added && "in")} style="width:100%;min-height:68px" onClick={() => setEditing(item)}>
            <Icon name={item.icon} />
            <span class="two" style="flex:1"><span class="e">{item.name}</span><span>{item.limit ? `Límite de ${money(item.limit)}` : "Sin límite"}</span></span>
            <Icon name="right" size={17} />
          </button>
        ))}
      </div>
      <div class="push" />
      <button type="button" class="b p cta" aria-disabled={full} onClick={() => !full && setEditing("new")}>
        {full ? `Puedes tener hasta ${MAX_CATEGORIES}` : <><Icon name="plus" />Agregar una categoría</>}
      </button>
      {editing && (
        <CategorySheet category={editing === "new" ? undefined : editing} onClosed={() => setEditing(null)} onSaved={editing === "new" ? setAdded : undefined} />
      )}
    </SubPage>
  );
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
