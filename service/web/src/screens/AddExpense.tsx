import { useState } from "preact/hooks";
import { money } from "../../../shared/format";
import type { State } from "../../../shared/types";
import { goBack } from "../router";
import { useStore } from "../store";
import { MoneyInput, Segments, SubPage, Submit } from "../ui";
import { CategoryChips } from "./Categories";

const METHODS = { Efectivo: "cash", Débito: "debit", Crédito: "credit" } as const;

export function AddExpense({ state }: { state: State }) {
  const { save } = useStore();
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<keyof typeof METHODS>("Efectivo");
  const [category, setCategory] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [day, setDay] = useState(state.today);
  const [done, setDone] = useState<string | null>(null);
  const text = money(amount);
  return (
    <SubPage title="Anotar un gasto" back="/">
      <label class="block" style="text-align:center;padding:36px 0 34px">
        <span class="s block" style="font-size:16px">¿Cuánto pagaste?</span>
        <MoneyInput class="d bigin" autoFocus value={amount} onChange={setAmount} style={`font-size:${text.length > 11 ? 46 : 62}px`} />
      </label>
      <div style="margin-bottom:28px"><Segments label="Medio de pago" options={["Efectivo", "Débito", "Crédito"]} value={method} onChange={setMethod} /></div>
      <CategoryChips legend="¿En qué?" value={category} onChange={setCategory} />
      <div class="g fields" style="margin-top:20px">
        <label class="field"><span>Dónde</span><input value={name} maxLength={60} placeholder="Opcional" onInput={(event) => setName(event.currentTarget.value)} /></label>
        <label class="field"><span>Fecha</span><input type="date" value={day} max={state.today} min="2020-01-01" required onChange={(event) => setDay(event.currentTarget.value || state.today)} /></label>
      </div>
      <div class="push" />
      <Submit
        text={!amount ? "Escribe el valor" : !category ? "Elige una categoría" : `Guardar ${text}`} disabled={!amount || !category} done={done}
        onSubmit={async () => {
          if (!await save("POST", "transactions", { amount, method: METHODS[method], category, name: name.trim(), day })) return;
          setDone("Gasto guardado");
          setTimeout(() => goBack("/"), 900);
        }}
      />
    </SubPage>
  );
}
