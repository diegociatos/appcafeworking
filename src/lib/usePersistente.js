import { useCallback, useState } from "react";
import { lerPersistido, gravarPersistido } from "./persistente.js";

const storage = () => (typeof window !== "undefined" ? window.sessionStorage : null);

/** Como useState, mas guarda o valor na sessão sob `chave` (ex.: "faturamento:filtros"). */
export function usePersistente(chave, padrao) {
  const [valor, setValor] = useState(() => lerPersistido(storage(), chave, padrao));
  const definir = useCallback((novo) => {
    setValor((atual) => {
      const v = typeof novo === "function" ? novo(atual) : novo;
      gravarPersistido(storage(), chave, v);
      return v;
    });
  }, [chave]);
  return [valor, definir];
}
