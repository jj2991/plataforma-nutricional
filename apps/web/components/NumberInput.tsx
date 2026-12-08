"use client";
/**
 * Campo numérico que aceita vírgula. Guarda o texto digitado (para "2," não virar "2" no meio
 * da digitação) e entrega o número já convertido. No celular abre o teclado numérico com vírgula.
 */
import { useEffect, useState } from "react";
import { numToInput, parseNum } from "@/lib/num";

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & {
  value: number | null | undefined;
  onValue: (n: number | null) => void;
  /** Permite sinal de menos (abre o teclado completo no iPhone, que tem o "−"). */
  negative?: boolean;
  /** Só inteiros (teclado sem vírgula). */
  integer?: boolean;
};

export function NumberInput({ value, onValue, negative, integer, className = "input", ...rest }: Props) {
  const [text, setText] = useState(numToInput(value));
  // Se o valor mudar por fora (ex.: carregou do servidor), atualiza o texto.
  useEffect(() => { if (parseNum(text) !== (value ?? null)) setText(numToInput(value)); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <input
      {...rest}
      className={className}
      type="text"
      inputMode={negative ? "text" : integer ? "numeric" : "decimal"}
      autoComplete="off"
      value={text}
      onChange={(e) => {
        const t = e.target.value.replace(integer ? /[^\d-]/g : /[^\d,.-]/g, "");
        setText(t);
        onValue(parseNum(t));
      }}
    />
  );
}
