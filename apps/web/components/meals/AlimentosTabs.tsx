"use client";
/** Menu Alimentos (como no Dietbox): Cardápios, Refeições, Receitas e Alimentos. */
import { useState } from "react";
import { FoodsTab } from "./FoodsTab";
import { MealsTab } from "./MealsTab";
import { MenusTab } from "./MenusTab";
import { RecipesTab } from "./RecipesTab";
import { ABAS, type Aba } from "./abas";


export function AlimentosTabs({ initial }: { initial: Aba }) {
  const [aba, setAba] = useState<Aba>(initial);
  const go = (a: Aba) => { setAba(a); window.history.replaceState(null, "", `/alimentos?aba=${a}`); };
  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 lg:p-6">
      <h1 className="large-title">Meus materiais</h1>
      <div className="segmented" role="tablist">{ABAS.map(([k, l]) => <button key={k} role="tab" aria-selected={aba === k} className={aba === k ? "tab-active" : "tab"} onClick={() => go(k)}>{l}</button>)}</div>
      {aba === "cardapios" && <MenusTab />}
      {aba === "refeicoes" && <MealsTab />}
      {aba === "receitas" && <RecipesTab />}
      {aba === "alimentos" && <FoodsTab />}
    </div>
  );
}
