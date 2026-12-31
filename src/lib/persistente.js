// ============================================================================
// Estado que sobrevive à navegação entre telas (filtros, ordem, tamanho de página).
// Guarda em sessionStorage: vale enquanto a aba estiver aberta e não vaza para outra
// pessoa que use o mesmo computador depois. Puro (recebe o storage); o hook que usa
// isto está em usePersistente.js.
// ============================================================================

const PREFIXO = "cw:ux:";

export function lerPersistido(storage, chave, padrao) {
  try {
    const bruto = storage?.getItem(PREFIXO + chave);
    if (bruto == null) return padrao;
    const v = JSON.parse(bruto);
    // objeto salvo por uma versão antiga: completa o que faltar com o padrão
    if (padrao && typeof padrao === "object" && !Array.isArray(padrao) && v && typeof v === "object") return { ...padrao, ...v };
    return typeof v === typeof padrao || padrao == null ? v : padrao;
  } catch {
    return padrao;
  }
}

export function gravarPersistido(storage, chave, valor) {
  if (!storage) return false;
  try {
    storage.setItem(PREFIXO + chave, JSON.stringify(valor));
    return true;
  } catch {
    return false; // sem storage ou cheio: o filtro vale só nesta visita
  }
}

export function limparPersistidos(storage, prefixoDaTela = "") {
  try {
    const alvo = PREFIXO + prefixoDaTela;
    const chaves = [];
    for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k && k.startsWith(alvo)) chaves.push(k); }
    chaves.forEach((k) => storage.removeItem(k));
    return chaves.length;
  } catch {
    return 0;
  }
}
