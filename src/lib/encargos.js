// Multa e juros de um título em atraso. Datas no formato { ano, mes: 0..11, dia }.
export const MULTA_PCT = 2;
export const JUROS_MES_PCT = 1;

const DIA_MS = 86400000;
const utc = (d) => Date.UTC(d.ano, d.mes, d.dia);
const centavos = (v) => Math.round(v * 100) / 100;

export function calcularEncargos({ valor, venc, hoje, multaPct = MULTA_PCT, jurosMesPct = JUROS_MES_PCT }) {
  const principal = Math.max(0, Number(valor) || 0);
  const semEncargo = { dias: 0, multa: 0, juros: 0, total: principal };
  if (!venc || !hoje || !principal) return semEncargo;
  // Vencimento em sábado ou domingo passa para a segunda-feira.
  let limite = utc(venc);
  const semana = new Date(limite).getUTCDay();
  if (semana === 6) limite += 2 * DIA_MS;
  else if (semana === 0) limite += DIA_MS;
  const dias = Math.round((utc(hoje) - limite) / DIA_MS);
  if (dias <= 0) return semEncargo;
  const multa = centavos(principal * (Number(multaPct) || 0) / 100);
  const juros = centavos(principal * (Number(jurosMesPct) || 0) / 100 / 30 * dias);
  return { dias, multa, juros, total: centavos(principal + multa + juros) };
}

/** Receita de multa e juros recebida junto com o título, ou null se não houve. */
export function lancamentoDeEncargos(titulo, { multa = 0, juros = 0 }, { dataPagamento, contaId }) {
  const valor = centavos((Number(multa) || 0) + (Number(juros) || 0));
  if (!(valor > 0)) return null;
  return {
    tipo: "entrada", status: "pago", valor,
    descricao: `Multa e juros · ${titulo.descricao || "título em atraso"}`,
    categoria: "Receita Operacional Bruta", subcategoria: "Multa e juros",
    contaId: contaId || titulo.contaId || "",
    data: dataPagamento, dataPagamento,
    clienteId: titulo.clienteId || null, clienteNome: titulo.clienteNome || null,
    origem: "encargos", tituloId: titulo.id,
  };
}
