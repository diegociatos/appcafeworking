// Espelho imprimível da NFS-e. O DANFSe oficial só sai do ambiente nacional; aqui
// é um resumo para salvar em PDF, com a chave de acesso e o link da nota oficial.

export function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/** Chave de acesso (50 dígitos) tirada do endereço da nota, ou null. */
export function chaveDaNota(nota) {
  const m = String(nota?.pdfUrl || "").match(/\/danfse\/(\d{50})(?:[/?#]|$)/i);
  return m ? m[1] : null;
}

export function linkPortal(chave) {
  return chave ? `https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${chave}` : null;
}

const dinheiro = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const data = (iso) => {
  // Só a data (AAAA-MM-DD) é impressa como está: passar por Date voltaria um dia no fuso de SP.
  const dia = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dia) return `${dia[3]}/${dia[2]}/${dia[1]}`;
  const d = new Date(iso);
  return iso && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—";
};

export function htmlEspelho(nota, unidadeNome = "") {
  const e = escapeHtml;
  const chave = chaveDaNota(nota);
  const link = linkPortal(chave);
  const linha = (rotulo, valor) => `<tr><th>${e(rotulo)}</th><td>${e(valor || "—")}</td></tr>`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>NFS-e ${e(nota.numero || "")}</title><style>
    body{font:13px system-ui,sans-serif;color:#222;margin:32px;max-width:720px}
    h1{font-size:19px;margin:0 0 2px}.sub{color:#666;margin:0 0 20px}
    table{width:100%;border-collapse:collapse}th,td{text-align:left;vertical-align:top;padding:8px 6px;border-bottom:1px solid #e3e3e3}
    th{width:190px;color:#666;font-weight:600}td{overflow-wrap:anywhere}
    .teste{border:2px solid #b3261e;color:#b3261e;padding:8px;font-weight:700;margin-bottom:16px;text-align:center}
    .nota{margin-top:20px;font-size:11px;color:#666;line-height:1.5}
    </style></head><body>
    ${nota.status === "simulada" ? `<div class="teste">NOTA DE TESTE: não foi transmitida e não vale como documento fiscal</div>` : ""}
    ${nota.status === "cancelada" ? `<div class="teste">NOTA CANCELADA</div>` : ""}
    <h1>Nota Fiscal de Serviço nº ${e(nota.numero || "—")}</h1>
    <p class="sub">CafeWorking${unidadeNome ? ` · ${e(unidadeNome)}` : ""}</p>
    <table>
      ${linha("Emitida em", data(nota.emitidaEm))}
      ${linha("Tomador", nota.tomador)}
      ${linha("CPF/CNPJ do tomador", nota.tomadorDoc)}
      ${linha("Serviço", nota.descricao)}
      ${linha("Valor", dinheiro(nota.valor))}
      ${linha("ISS", dinheiro(nota.iss))}
      ${chave ? linha("Chave de acesso", chave) : ""}
    </table>
    <p class="nota">Espelho gerado pelo CafeWorking para consulta. Ele não substitui o DANFSe.${link ? ` A nota oficial está no Portal Nacional da NFS-e: <a href="${e(link)}">${e(link)}</a>` : ""}</p>
    </body></html>`;
}
