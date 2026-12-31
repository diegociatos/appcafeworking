import { useState, useEffect } from "react";
import { confirmar, avisar } from "../lib/dialogos.js";
import SelecionarCliente from "../components/SelecionarCliente.jsx";
import {
  Wallet, TrendingUp, Landmark, BarChart3, FileText, Tags,
  Plus, Edit3, Trash2, Check, X, ArrowUpRight, ArrowDownRight, Receipt, Paperclip, Download, Barcode, Copy, QrCode,
  FileSignature, RefreshCw, AlertTriangle, Upload, CheckCircle2, AlertCircle, MessageSquare, Phone, CreditCard, PiggyBank, ExternalLink, Mail,
  Eye, SlidersHorizontal, Search, ListChecks, ArrowLeftRight, Truck,
} from "lucide-react";
import Transferencias from "./financeiro/Transferencias.jsx";
import Fornecedores from "./financeiro/Fornecedores.jsx";
import FluxoProjetado from "./financeiro/FluxoProjetado.jsx";
import ContasPR, { BaixaModal } from "./financeiro/ContasPR.jsx";
import { ehTransferencia, semTransferencias } from "../lib/transferencias.js";
import { movimentoDoPeriodo, inadimplencia } from "../lib/indicadores.js";
import { sugerirConciliacoes } from "../lib/conciliacao.js";
import { relatorioInconsistencias, SEVERIDADES } from "../lib/inconsistencias.js";
import { calcularEncargos } from "../lib/encargos.js";
import { Card, Badge, Btn, PageHead, Modal, Field, Empty, FileInput, ConfirmDialog } from "../components/ui.jsx";
import { Paginacao } from "../components/TabelaUx.jsx";
import { usePersistente } from "../lib/usePersistente.js";
import { paginar } from "../lib/tabela.js";
import { listarContratos, SITUACOES_CONTRATO, ORDENS_CONTRATO } from "../lib/contratosLista.js";
import { baixarCSV, hojeArquivo } from "../lib/exportarTabela.js";
import { linhasVerticalDre, linhasMensalDre } from "../lib/dreExport.js";
import BarraCobranca from "../components/BarraCobranca.jsx";
import ConciliacaoExtrato from "../components/ConciliacaoExtrato.jsx";
import { C, serif, sans, fmt, fmtShort, inp } from "../lib/theme.js";
import { useStore, SECOES, COBRANCA_TEMPLATE_DEFAULT, MODO_REAL } from "../lib/store.jsx";
import {
  getCurrentCompetencia, anoDoLancamento, chaveDoLancamento, anosDisponiveis, competenciaComAno,
} from "../lib/dateUtils.js";
import { resumoRecebiveis, hojeSP, ehNaoComercial, dataCaixa, mesesSemProvisao, vencimentosAte, vencimentoReal, dataValidaCompleta } from "../lib/financeiro.js";
import { gerarModeloFluxo, lerPlanilhaFluxo, validarLinhas, exportarExtratoExcel, exportarProvisaoExcel } from "../lib/fluxoImport.js";
import { resumoOnline, cobrancasJaLancadas, competenciaDaCobranca, situacaoCobranca, hojeBRT, repassesDoAno, extratoGarantia, ROTULO_GARANTIA } from "../lib/recebimentosOnline.js";
import { fetchGarantiasDb } from "../lib/supabaseDb.js";
import { asaasApi } from "../lib/asaasApi.js";
import { EmitirForm, EmailsBoleto, BANCOS } from "./Boletos.jsx";
import ConfirmacoesEmail from "./ConfirmacoesEmail.jsx";
import CentralCobrancas from "./CentralCobrancas.jsx";
import Faturamento from "./Faturamento.jsx";
import { carteiraDeRecebiveis, cobrancasEmAtraso, brDeISO } from "../lib/inadimplencia.js";

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
// Competência atual a partir da data real (sem datas fixas).
const { mes: MES_ATUAL, ano: ANO_ATUAL } = getCurrentCompetencia();
const COMP_ATUAL = ANO_ATUAL * 12 + MES_ATUAL;
const TODOS_MESES = MESES.map((_, i) => i);
const diaDe = (data) => parseInt((data || "").slice(0, 2), 10) || 0;
// "Jan" no ano atual, "Jan/25" em outro ano.
const mesAnoCurto = (l) => (anoDoLancamento(l) === ANO_ATUAL ? MESES[l.mes] : `${MESES[l.mes]}/${String(anoDoLancamento(l)).slice(2)}`);
const selPeq = { ...inp, width: "auto", padding: "7px 10px", fontSize: 13 };

// Datas de contrato (dia/mês/ano) e competência absoluta (ano*12 + mês 0-11).
const hojeISO = () => new Date().toISOString().slice(0, 10);
const ymdDe = (iso) => { const [y, m, d] = String(iso || "").split("-").map(Number); return { y: y || ANO_ATUAL, m: (m || 1) - 1, d: d || 1 }; };
const compDeISO = (iso) => { const { y, m } = ymdDe(iso); return y * 12 + m; };
// soma n meses a uma data ISO, preservando o dia (limitado ao último dia do mês).
const isoAddMeses = (iso, n) => { const { y, m, d } = ymdDe(iso); const t = y * 12 + m + Number(n || 0); const ny = Math.floor(t / 12), nm = ((t % 12) + 12) % 12; const ultimo = new Date(ny, nm + 1, 0).getDate(); return `${ny}-${String(nm + 1).padStart(2, "0")}-${String(Math.min(d, ultimo)).padStart(2, "0")}`; };
// rótulo "out/2026" a partir de uma competência absoluta
const compRotulo = (comp) => `${MESES[((comp % 12) + 12) % 12]}/${Math.floor(comp / 12)}`;
// dataInicio de um contrato (novo campo ou derivada dos campos antigos)
const inicioISODoContrato = (c) => c.dataInicio || `${c.anoInicial ?? ANO_ATUAL}-${String((c.mesInicial ?? 0) + 1).padStart(2, "0")}-01`;

/** Seletor de ano (os anos com lançamento + o atual). */
function SeletorAno({ valor, onChange, anos, style }) {
  return (
    <select value={valor} onChange={(e) => onChange(+e.target.value)} aria-label="Ano" style={{ ...selPeq, ...style }}>
      {anos.map((a) => <option key={a} value={a}>{a}</option>)}
    </select>
  );
}
// Máscara de data DD/MM/AAAA — a "barra" fica fixa: o usuário só digita números
// e as barras entram sozinhas nas posições certas.
const maskData = (v) => {
  const d = String(v || "").replace(/\D/g, "").slice(0, 8);
  let out = d.slice(0, 2);
  if (d.length >= 3) out += "/" + d.slice(2, 4);
  if (d.length >= 5) out += "/" + d.slice(4, 8);
  return out;
};
// Saldo ATUAL de uma conta = saldo INICIAL (do cadastro) + lançamentos pagos.
// O `conta.saldo` guarda o saldo inicial (abertura); o fluxo soma a partir dele.
const saldoAtualConta = (conta, lancamentos) =>
  (conta?.saldo || 0) + lancamentos
    .filter((l) => l.contaId === conta?.id && l.status === "pago")
    .reduce((s, l) => s + (l.tipo === "entrada" ? l.valor : -l.valor), 0);

// Seções do Financeiro — usadas no sidebar PRINCIPAL (App.jsx) como submenu.
export const FIN_GRUPOS = [
  { titulo: "Movimento", itens: [
    { id: "visao", label: "Visão Geral", icon: BarChart3 },
    { id: "faturamento", label: "Faturamento CafeWorking", icon: Receipt },
    { id: "extrato", label: "Fluxo de Caixa", icon: Wallet },
    { id: "transferencias", label: "Transferências", icon: ArrowLeftRight },
    { id: "conciliacao", label: "Conciliação bancária", icon: ListChecks },
    { id: "inconsistencias", label: "Inconsistências", icon: AlertTriangle },
    { id: "receber", label: "Contas a Receber", icon: ArrowUpRight },
    { id: "pagar", label: "Contas a Pagar", icon: ArrowDownRight },
    { id: "inadimplencia", label: "Inadimplência", icon: AlertTriangle },
    { id: "central", label: "Central de Cobranças", icon: Phone },
    { id: "contratos", label: "Contratos", icon: FileSignature },
    { id: "confirmacoes", label: "Central de comunicações", icon: Mail },
  ] },
  { titulo: "Relatórios", itens: [
    { id: "controladoria", label: "Controladoria", icon: BarChart3 },
    { id: "dre", label: "DRE", icon: FileText },
    { id: "provisao", label: "Provisão", icon: TrendingUp },
    { id: "recebimentos", label: "Recebimentos por Cliente", icon: Receipt },
    { id: "online", label: "Recebimentos online (Asaas)", icon: CreditCard },
    // só aparece em unidade de conta parceira (App.jsx filtra por soParceiro)
    { id: "repasses", label: "Meus repasses", icon: PiggyBank, soParceiro: true },
  ] },
  { titulo: "Cadastros", itens: [
    { id: "bancos", label: "Bancos", icon: Landmark },
    { id: "fornecedores", label: "Fornecedores", icon: Truck },
    { id: "categorias", label: "Categorias", icon: Tags },
    { id: "anexos", label: "Anexos", icon: Paperclip },
    { id: "lixeira", label: "Lixeira", icon: Trash2 },
  ] },
];

export default function Financeiro({ finTab, setFinTab, go }) {
  const store = useStore();
  const { activeUnit, unidadeAtiva, categorias } = store;
  const [tabInner] = useState("visao");
  const tab = finTab ?? tabInner;
  const [lancModal, setLancModal] = useState(null);
  const [contaModal, setContaModal] = useState(null);
  const [contaPRModal, setContaPRModal] = useState(null);
  const [detalheLanc, setDetalheLanc] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [avisoBaixa, setAvisoBaixa] = useState("");
  const [baixaDe, setBaixaDe] = useState(null);
  const [modoFluxo, setModoFluxo] = useState("realizado");

  // Baixa manual = registro contábil. Boleto/cobrança real não é tocado (o banco
  // baixa quando confirma o pagamento), sem e-mail de pago e sem nota automática.
  const darBaixa = (l, dados, encargos) => {
    const r = store.darBaixaLancamento(l.id, dados, encargos);
    setAvisoBaixa(r?.aviso || "");
  };

  // Uma ponta de transferência não se edita nem se duplica sozinha.
  const editar = (l) => {
    if (ehTransferencia(l)) { avisar.info("Este lançamento é uma ponta de uma transferência entre contas.\n\nPara corrigir, exclua a transferência em Financeiro → Transferências e registre de novo."); return; }
    setLancModal(l);
  };
  const duplicar = (l) => {
    if (ehTransferencia(l)) { avisar.info("Para repetir uma transferência, use Financeiro → Transferências."); return; }
    const { id: _id, boletoId: _b, cobrancaId: _c, grupoRecorrencia: _g, ...resto } = l;
    setLancModal({ ...resto, descricao: `${l.descricao || ""} (cópia)`.trim() });
  };

  const contas = store.contasDe(activeUnit);
  const fornecedores = store.fornecedoresDe(activeUnit);
  const lancamentos = store.lancamentosDe(activeUnit).slice().sort((a, b) => chaveDoLancamento(b) - chaveDoLancamento(a) || diaDe(b.data) - diaDe(a.data));
  const clientesUnidade = store.clientesDe(unidadeAtiva?.nome);

  const saldoTotal = contas.reduce((s, c) => s + saldoAtualConta(c, lancamentos), 0);
  // "A receber" = carteira atual (vencido + a vencer); projeção futura (2027+)
  // fica separada e não infla o indicador — mesmo critério do Dashboard/Inadimplência.
  const _recebKpi = resumoRecebiveis(lancamentos, hojeSP());
  const aReceber = _recebKpi.vencido.total + _recebKpi.a_vencer.total;
  const aReceberFuturo = _recebKpi.futuro.total;
  const aPagar = lancamentos.filter((l) => l.tipo === "saida" && l.status === "previsto").reduce((s, l) => s + l.valor, 0);
  const _movMesAtual = movimentoDoPeriodo(lancamentos, { ano: ANO_ATUAL, mes: MES_ATUAL, regime: "competencia" });
  const entradasMes = _movMesAtual.entradas;
  const saidasMes = _movMesAtual.saidas;
  const resultadoMes = entradasMes - saidasMes;

  const secaoAtual = FIN_GRUPOS.flatMap((g) => g.itens).find((i) => i.id === tab);

  return (
    <div>
      <BarraCobranca page="financeiro" finTab={tab} go={go} setFinTab={setFinTab} />
      <PageHead
        title={secaoAtual ? `Financeiro · ${secaoAtual.label}` : "Financeiro"}
        sub={`Gestão financeira da unidade ${unidadeAtiva?.nome || ""} · fluxo de caixa, contas, DRE e bancos.`}
        action={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Btn variant="soft" onClick={() => setImportOpen(true)}>
              <Upload size={16} /> Importar Excel
            </Btn>
            <Btn onClick={() => setLancModal({})}>
              <Plus size={16} /> Novo lançamento
            </Btn>
          </div>
        }
      />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 16, marginBottom: 20 }}>
        <Kpi label="Saldo em contas" valor={saldoTotal} icon={Wallet} cor={C.teal} sub={`${contas.length} contas`} />
        <Kpi label="A receber" valor={aReceber} icon={ArrowUpRight} cor={C.green} sub={aReceberFuturo > 0 ? `+ ${fmt(aReceberFuturo)} projeção futura` : "Vencidos + a vencer"} />
        <Kpi label="A pagar" valor={aPagar} icon={ArrowDownRight} cor={C.red} sub="Despesas previstas" />
        <Kpi label="Resultado do mês" valor={resultadoMes} icon={TrendingUp} cor={resultadoMes >= 0 ? C.green : C.red} sub={`Entradas − saídas pagas, por competência (${MESES[MES_ATUAL]}/${ANO_ATUAL})`} />
      </div>

      {avisoBaixa && (
        <div role="status" style={{ display: "flex", gap: 9, alignItems: "flex-start", background: C.amberPale, border: `1px solid ${C.amber}40`, borderRadius: 12, padding: "10px 14px", marginBottom: 16, fontSize: 12.5, color: C.text2 }}>
          <AlertCircle size={16} color={C.amber} style={{ flexShrink: 0, marginTop: 1 }} />
          <span style={{ flex: 1 }}>Lançamento marcado como pago. {avisoBaixa}</span>
          <button onClick={() => setAvisoBaixa("")} className="cw-btn" title="Fechar aviso" style={{ color: C.text3, padding: 2 }}><X size={15} /></button>
        </div>
      )}

      {/* Conteúdo (seções navegadas pelo sidebar principal) */}
      <div style={{ minWidth: 0 }}>
        {tab === "visao" && <VisaoGeral lancamentos={lancamentos} contas={contas} onAbrir={setDetalheLanc} />}
        {tab === "inconsistencias" && <Inconsistencias lancamentos={lancamentos} cobrancas={store.cobrancasDe(activeUnit)} boletos={store.boletosDe(activeUnit)} store={store} clientesUnidade={clientesUnidade} irPara={setFinTab} />}
        {tab === "pendencias" && <Pendencias lancamentos={lancamentos} store={store} activeUnit={activeUnit} clientesUnidade={clientesUnidade} irPara={setFinTab} />}
        {(tab === "receber" || tab === "pagar") && (
          <ContasPR
            key={tab}
            lancamentos={lancamentos}
            contas={contas}
            unidadeNome={unidadeAtiva?.nome}
            nomes={Object.fromEntries((tab === "receber" ? clientesUnidade : fornecedores).map((p) => [p.id, p.nome]))}
            tipo={tab === "receber" ? "entrada" : "saida"}
            onNova={(tipo) => setContaPRModal({ tipo })}
            onAbrir={setDetalheLanc}
            onBaixar={darBaixa}
            onEditar={editar}
            onExcluir={(l) => store.removeLancamento(l.id)}
            saldoPrevisto={lancamentos.reduce((s, l) => s + (l.status !== "previsto" ? 0 : l.tipo === "entrada" ? l.valor : -l.valor), 0)}
          />
        )}
        {tab === "transferencias" && <Transferencias contas={contas} lancamentos={lancamentos} store={store} activeUnit={activeUnit} />}
        {tab === "fornecedores" && <Fornecedores store={store} activeUnit={activeUnit} lancamentos={lancamentos} />}
        {tab === "contratos" && <Contratos store={store} activeUnit={activeUnit} clientesUnidade={clientesUnidade} />}
        {tab === "confirmacoes" && <ConfirmacoesEmail unidadeId={activeUnit} boletos={store.boletosDe(activeUnit)} />}
        {tab === "extrato" && (
          <div style={{ display: "inline-flex", background: C.cream, borderRadius: 10, padding: 3, gap: 2, marginBottom: 14 }}>
            {[["realizado", "Realizado"], ["projetado", "Projetado"]].map(([v, lb]) => (
              <button key={v} type="button" onClick={() => setModoFluxo(v)} aria-pressed={modoFluxo === v} className="cw-btn"
                style={{ padding: "7px 16px", borderRadius: 8, fontSize: 13, fontWeight: 600, border: "none", background: modoFluxo === v ? C.white : "transparent", color: modoFluxo === v ? C.cafe : C.text3, boxShadow: modoFluxo === v ? "0 1px 3px rgba(0,0,0,.08)" : "none" }}>{lb}</button>
            ))}
          </div>
        )}
        {tab === "extrato" && modoFluxo === "projetado" && (
          <FluxoProjetado contas={contas} lancamentos={lancamentos} saldoDaConta={saldoAtualConta} onAbrir={setDetalheLanc}
            nomes={Object.fromEntries([...clientesUnidade, ...fornecedores].map((p) => [p.id, p.nome]))} />
        )}
        {tab === "extrato" && modoFluxo === "realizado" && <Extrato contas={contas} lancamentos={lancamentos}
          onAbrir={setDetalheLanc}
          onEditar={editar}
          onDuplicar={duplicar}
          onExcluir={async (l) => { if (await confirmar(`Enviar o lançamento "${l.descricao || l.categoria || ""}" para a lixeira?\n\nEle sai das telas, mas pode ser restaurado em Financeiro → Lixeira.`)) store.removeLancamento(l.id); }}
          onRemoverImportados={(contaId) => store.removerImportados(activeUnit, contaId)} />}
        {tab === "controladoria" && <Controladoria lancamentos={lancamentos} contas={contas} store={store} activeUnit={activeUnit} unidadeNome={unidadeAtiva?.nome} />}
        {tab === "dre" && <DRE lancamentos={lancamentos} categorias={categorias} />}
        {tab === "online" && <RecebimentosOnline cobrancas={store.cobrancasDe(activeUnit)} lancamentos={lancamentos} />}
        {tab === "repasses" && (store.unidadeEhParceira(activeUnit)
          ? <MeusRepasses cobrancas={store.cobrancasDe(activeUnit)} conta={store.contaDaUnidade(activeUnit)} unidadeId={activeUnit} />
          : <Card><Empty icon={PiggyBank} title="Só para unidades parceiras" sub="Os repasses do split aparecem nas unidades das contas parceiras da rede CafeWorking." /></Card>)}
        {tab === "recebimentos" && <RecebimentosCliente clientes={clientesUnidade} lancamentos={lancamentos} updateLancamento={store.updateLancamento} unidadeNome={unidadeAtiva?.nome} />}
        {tab === "inadimplencia" && <Inadimplencia clientes={clientesUnidade} lancamentos={lancamentos} contas={contas} categorias={categorias} store={store} activeUnit={activeUnit} go={go} />}
        {tab === "faturamento" && <Faturamento clientes={clientesUnidade} lancamentos={lancamentos} store={store} activeUnit={activeUnit} />}
        {tab === "central" && <CentralCobrancas clientes={clientesUnidade} lancamentos={lancamentos} store={store} activeUnit={activeUnit} />}
        {tab === "provisao" && <Provisao store={store} activeUnit={activeUnit} lancamentos={lancamentos} categorias={categorias} unidadeNome={unidadeAtiva?.nome} onNovaDespesa={() => setContaPRModal({ tipo: "saida" })} />}
        {tab === "conciliacao" && <ConciliacaoHub store={store} contas={contas} lancamentos={lancamentos} onAbrir={setDetalheLanc} />}
        {tab === "bancos" && <Bancos contas={contas} lancamentos={lancamentos} saldoTotal={saldoTotal} onNovo={() => setContaModal({})} onEditar={(c) => setContaModal(c)} onExcluir={(c) => store.removeConta(c.id)} />}
        {tab === "categorias" && <Categorias categorias={categorias} lancamentos={lancamentos} store={store} />}
        {tab === "anexos" && <Anexos lancamentos={lancamentos} contas={contas} onAbrir={setDetalheLanc} />}
        {tab === "lixeira" && <Lixeira itens={store.lancamentosExcluidosDe(activeUnit)} contas={contas} podeDefinitivo={store.podeExcluirDefinitivo()} onRestaurar={(id) => store.restaurarLancamento(id)} onExcluirDefinitivo={(id) => store.excluirLancamentoDefinitivo(id)} />}
      </div>

      {lancModal && (
        <Modal title={lancModal.id ? "Editar lançamento" : "Novo lançamento"} onClose={() => setLancModal(null)}>
          <LancamentoForm inicial={lancModal} contas={contas} categorias={categorias} clientes={clientesUnidade} fornecedores={fornecedores}
            onSave={(d) => { if (lancModal.id) store.updateLancamento(lancModal.id, d); else store.addLancamento(activeUnit, d); setLancModal(null); }} />
        </Modal>
      )}
      {importOpen && (
        <ImportarFluxoModal
          contas={contas}
          categorias={categorias}
          unidadeNome={unidadeAtiva?.nome || ""}
          onClose={() => setImportOpen(false)}
          onImportar={(validos) => store.addLancamentosBulk(activeUnit, validos)}
        />
      )}
      {contaModal && (
        <Modal title={contaModal.id ? "Editar conta" : "Nova conta bancária"} onClose={() => setContaModal(null)}>
          <ContaForm inicial={contaModal} onSave={(d) => { if (contaModal.id) store.updateConta(contaModal.id, d); else store.addConta(activeUnit, d); setContaModal(null); }} />
        </Modal>
      )}
      {contaPRModal && (
        <Modal title={contaPRModal.tipo === "entrada" ? "Nova conta a receber" : "Nova conta a pagar"} onClose={() => setContaPRModal(null)} maxWidth={520}>
          <ContaPRForm
            inicialTipo={contaPRModal.tipo}
            contas={contas}
            categorias={categorias}
            clientes={clientesUnidade}
            fornecedores={fornecedores}
            bankAccounts={store.bankAccountsDe(activeUnit)}
            onSave={(base, meses, boletoCfg) => { store.addContaRecorrente(activeUnit, base, meses, boletoCfg); setContaPRModal(null); }}
          />
        </Modal>
      )}
      {baixaDe && (
        <BaixaModal lanc={baixaDe} contas={contas} onClose={() => setBaixaDe(null)}
          onConfirmar={(dados, extra) => { darBaixa(baixaDe, dados, extra); setBaixaDe(null); }} />
      )}
      {detalheLanc && (
        <LancamentoDetalhe
          lanc={detalheLanc}
          contas={contas}
          boleto={detalheLanc.boletoId ? store.boletos.find((b) => b.id === detalheLanc.boletoId) : null}
          onClose={() => setDetalheLanc(null)}
          onEditar={() => { editar(detalheLanc); setDetalheLanc(null); }}
          onBaixar={() => { setBaixaDe(detalheLanc); setDetalheLanc(null); }}
          emissaoAtiva={!!store.configFiscalDe(activeUnit)?.emissaoAtiva}
          onEmitirNota={(dados) => store.emitirNFSe(activeUnit, dados)}
          onExcluir={async () => { if (await confirmar("Enviar este lançamento para a lixeira?\n\nEle sai das telas, mas pode ser restaurado em Financeiro → Lixeira.")) { store.removeLancamento(detalheLanc.id); setDetalheLanc(null); } }}
        />
      )}
    </div>
  );
}

// ===== IMPORTAÇÃO DE FLUXO DE CAIXA (Excel/CSV) ============================
function ImportarFluxoModal({ contas, categorias, unidadeNome, onClose, onImportar }) {
  const [estado, setEstado] = useState("inicial"); // inicial | lendo | previa | importado | erro
  const [previa, setPrevia] = useState({ validos: [], erros: [] });
  const [erroMsg, setErroMsg] = useState("");
  const [nomeArquivo, setNomeArquivo] = useState("");
  const [qtd, setQtd] = useState(0);
  const [rawRows, setRawRows] = useState([]);
  const [contaDestino, setContaDestino] = useState(""); // "" = usar coluna Conta da planilha

  const baixarModelo = () =>
    gerarModeloFluxo({ contas, categorias, unidadeNome }).catch((e) => setErroMsg("Não foi possível gerar o modelo: " + (e?.message || e)));

  const validar = (rows, destinoId) => {
    const contaForcada = destinoId ? contas.find((c) => c.id === destinoId) : null;
    setPrevia(validarLinhas(rows, { contas, categorias, contaForcada }));
  };

  const trocarDestino = (destinoId) => {
    setContaDestino(destinoId);
    if (rawRows.length) validar(rawRows, destinoId);
  };

  const aoEscolher = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // permite reenviar o mesmo arquivo
    if (!file) return;
    setNomeArquivo(file.name);
    setErroMsg("");
    setEstado("lendo");
    try {
      const rows = await lerPlanilhaFluxo(file);
      setRawRows(rows);
      validar(rows, contaDestino);
      setEstado("previa");
    } catch (err) {
      setErroMsg("Não consegui ler a planilha. Confira se é um .xlsx/.csv válido e se a aba se chama \"Lançamentos\". (" + (err?.message || err) + ")");
      setEstado("erro");
    }
  };

  const confirmar = () => {
    const n = onImportar(previa.validos) || previa.validos.length;
    setQtd(n);
    setEstado("importado");
  };

  if (estado === "importado") {
    return (
      <Modal title="Importar Fluxo de Caixa" onClose={onClose} maxWidth={620}>
        <div style={{ textAlign: "center", padding: "8px 4px" }}>
          <CheckCircle2 size={40} color={C.green} style={{ marginBottom: 10 }} />
          <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>{qtd} lançamento(s) importado(s)</div>
          <div style={{ fontSize: 13, color: C.text3, marginBottom: 16 }}>Já aparecem no Fluxo de caixa e na Visão geral, no mês de cada data.</div>
          <Btn style={{ justifyContent: "center", width: "100%" }} onClick={onClose}>Concluir</Btn>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Importar Fluxo de Caixa (Excel)" onClose={onClose} maxWidth={620}>
      <div style={{ fontSize: 13, color: C.text2, marginBottom: 14 }}>
        <b>1.</b> Baixe o modelo, preencha e salve. <b>2.</b> Envie o arquivo — validamos tudo antes de importar. A aba <b>Instruções</b> do modelo lista as contas e categorias válidas desta unidade.
      </div>

      <div style={{ background: C.cream, border: `1px solid ${C.border2}`, borderRadius: 12, padding: 12, marginBottom: 14 }}>
        <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>Importar tudo para a conta:</div>
        <select value={contaDestino} onChange={(e) => trocarDestino(e.target.value)} style={inp}>
          <option value="">— usar a coluna “Conta” de cada linha da planilha —</option>
          {contas.map((c) => <option key={c.id} value={c.id}>{c.banco}</option>)}
        </select>
        <div style={{ fontSize: 11.5, color: C.text3, marginTop: 6 }}>
          Extrato de um banco só? Escolha a conta aqui — <b>todas as linhas entram nela</b> e a coluna “Conta” da planilha é ignorada. Assim o extrato do Bradesco não cai no Inter por engano.
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        <Btn variant="soft" onClick={baixarModelo}><Download size={16} /> Baixar modelo (.xlsx)</Btn>
        <label className="cw-btn" style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "10px 16px", borderRadius: 12, fontWeight: 600, fontSize: 14, background: C.cafe, color: "#fff", cursor: "pointer" }}>
          <Upload size={16} /> {estado === "lendo" ? "Lendo…" : "Escolher planilha"}
          <input type="file" accept=".xlsx,.xls,.csv" onChange={aoEscolher} style={{ display: "none" }} />
        </label>
      </div>

      {nomeArquivo && <div style={{ fontSize: 12, color: C.text3, marginBottom: 10 }}>Arquivo: <b>{nomeArquivo}</b></div>}

      {erroMsg && (
        <div style={{ display: "flex", gap: 8, background: C.redPale, color: C.red, borderRadius: 10, padding: "10px 12px", fontSize: 13, marginBottom: 12 }}>
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} /> <span>{erroMsg}</span>
        </div>
      )}

      {estado === "previa" && (
        <>
          <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
            <Badge color={C.green}>{previa.validos.length} válido(s)</Badge>
            {previa.erros.length > 0 && <Badge color={C.red}>{previa.erros.length} com erro</Badge>}
          </div>

          {previa.erros.length > 0 && (
            <div style={{ maxHeight: 190, overflowY: "auto", border: `1px solid ${C.border2}`, borderRadius: 10, marginBottom: 12 }}>
              {previa.erros.map((e, i) => (
                <div key={i} style={{ padding: "8px 12px", borderBottom: i < previa.erros.length - 1 ? `1px solid ${C.border2}` : "none", fontSize: 12.5 }}>
                  <b>Linha {e.linha}</b>{e.descricao ? ` · ${e.descricao}` : ""}: <span style={{ color: C.red }}>{e.motivo}</span>
                </div>
              ))}
            </div>
          )}

          {previa.validos.length > 0 ? (
            <>
              <Btn style={{ width: "100%", justifyContent: "center" }} onClick={confirmar}>
                <Check size={16} /> Importar {previa.validos.length} lançamento(s)
              </Btn>
              {previa.erros.length > 0 && (
                <div style={{ fontSize: 11.5, color: C.text4, marginTop: 8, textAlign: "center" }}>As linhas com erro serão ignoradas.</div>
              )}
            </>
          ) : (
            <div style={{ fontSize: 13, color: C.text3, textAlign: "center", padding: "6px 0" }}>Nenhuma linha válida. Corrija os erros acima e reenvie a planilha.</div>
          )}
        </>
      )}
    </Modal>
  );
}

const ehImagemAnexo = (a) => a && ((a.tipo || "").startsWith("image") || /^data:image|\.(png|jpe?g|webp|gif)$/i.test(a.url || ""));
function baixarAnexoArq(a) {
  if (!a?.url) return;
  const el = document.createElement("a");
  el.href = a.url; el.download = a.nome || "anexo";
  document.body.appendChild(el); el.click(); el.remove();
}

function LancamentoDetalhe({ lanc, contas, boleto, onClose, onEditar, onBaixar, onExcluir, emissaoAtiva, onEmitirNota }) {
  const ent = lanc.tipo === "entrada";
  // Nota fiscal é ação explícita (nunca sai sozinha da baixa).
  const [nota, setNota] = useState({ enviando: false, msg: "", erro: false });
  const emitirNota = async () => {
    if (!boleto || nota.enviando) return;
    setNota({ enviando: true, msg: "", erro: false });
    const r = await onEmitirNota({ tomador: boleto.sacado, tomadorDoc: boleto.sacadoDocumento, valor: boleto.valor, descricao: boleto.instrucoes || lanc.descricao, boletoId: boleto.id });
    if (r?.erro) setNota({ enviando: false, msg: r.erro, erro: true });
    else setNota({ enviando: false, msg: r?.nota?.status === "simulada" ? "Nota simulada gerada (teste, sem valor fiscal)." : "Nota fiscal enviada para emissão. Acompanhe em Notas Fiscais.", erro: false, feita: true });
  };
  const conta = contas.find((c) => c.id === lanc.contaId);
  const copiar = (txt) => navigator.clipboard?.writeText(txt);
  const linha = (lbl, val) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "8px 0", borderBottom: `1px solid ${C.border2}`, fontSize: 13.5 }}>
      <span style={{ color: C.text3 }}>{lbl}</span>
      <span style={{ fontWeight: 600, color: C.text, textAlign: "right" }}>{val}</span>
    </div>
  );
  // Descrição organizada: quebra os pedaços separados por " · " (ou quebras de
  // linha) em linhas próprias, para não virar um texto corrido numa linha só.
  const partesDesc = String(lanc.descricao || "").split(/\s*·\s*|\s*\n+\s*/).map((s) => s.trim()).filter(Boolean);
  const tituloCurto = partesDesc[0] || lanc.categoria || "Lançamento";
  return (
    <Modal title="Lançamento" onClose={onClose}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12, marginBottom: 14 }}>
        <div style={{ width: 40, height: 40, borderRadius: 10, background: ent ? C.greenPale : C.redPale, display: "grid", placeItems: "center", flexShrink: 0 }}>
          {ent ? <ArrowUpRight size={20} color={C.green} /> : <ArrowDownRight size={20} color={C.red} />}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.3, wordBreak: "break-word" }}>{tituloCurto}</div>
          <div style={{ fontSize: 12, color: C.text3 }}>{ent ? "Entrada" : "Saída"}{lanc.status === "previsto" ? " · previsto" : " · realizado"}</div>
        </div>
        <div style={{ fontFamily: serif, fontSize: 22, color: ent ? C.green : C.red, whiteSpace: "nowrap" }}>{ent ? "+" : "−"} {fmt(lanc.valor || 0)}</div>
      </div>

      {partesDesc.length > 1 && (
        <div style={{ marginBottom: 14, background: C.cream, border: `1px solid ${C.border2}`, borderRadius: 12, padding: "10px 14px" }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.text3, marginBottom: 6, letterSpacing: 0.3 }}>DESCRIÇÃO</div>
          {partesDesc.map((p, i) => (
            <div key={i} style={{ display: "flex", gap: 8, padding: "3px 0", fontSize: 13.5, color: C.text2, lineHeight: 1.45 }}>
              <span style={{ color: C.cafe, flexShrink: 0 }}>•</span>
              <span style={{ wordBreak: "break-word" }}>{p}</span>
            </div>
          ))}
        </div>
      )}

      {linha("Categoria", lanc.categoria || "—")}
      {linha("Subcategoria", lanc.subcategoria || "—")}
      {linha("Conta", conta?.banco || "—")}
      {ent && lanc.pagadorNome && linha("Pagador", lanc.pagadorNome)}
      {ent && (lanc.clienteNome || lanc.pagadorNome) && linha("Cliente vinculado", lanc.clienteNome || "— sem cliente —")}
      {linha("Data", lanc.data || "—")}
      {linha("Situação", lanc.status === "previsto" ? "Previsto (a receber/pagar)" : lanc.status === "conciliado" ? "Conciliado" : "Pago / recebido")}
      {lanc.grupoRecorrencia && linha("Recorrência", "Lançamento recorrente")}

      {Array.isArray(lanc.historico) && lanc.historico.length > 0 && (
        <div style={{ marginTop: 14, border: `1px solid ${C.border2}`, borderRadius: 12, overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 14px", background: C.cream, fontSize: 12.5, fontWeight: 700, color: C.text2 }}>
            <ListChecks size={14} color={C.text3} /> Histórico (auditoria)
          </div>
          <div style={{ padding: "4px 14px 8px" }}>
            {lanc.historico.slice().reverse().map((h, i) => (
              <div key={i} style={{ padding: "7px 0", borderTop: i === 0 ? "none" : `1px solid ${C.border2}`, fontSize: 12 }}>
                <div style={{ fontWeight: 600, color: C.text2 }}>{h.acao}{(h.de != null || h.para != null) && h.acao === "alteração de valor" ? `: ${fmt(h.de || 0)} → ${fmt(h.para || 0)}` : ""}</div>
                <div style={{ color: C.text4 }}>{h.quem || "—"}{h.perfil ? ` (${h.perfil})` : ""} · {h.quando ? new Date(h.quando).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—"}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {boleto && (
        <div style={{ marginTop: 14, border: `1px solid ${C.cafeLine}`, borderRadius: 12, overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", background: C.cafePale }}>
            <Barcode size={16} color={C.cafe} />
            <span style={{ fontSize: 13, fontWeight: 700, color: C.cafe, flex: 1 }}>Boleto bancário</span>
            <Badge color={boleto.status === "pago" ? C.green : boleto.status === "cancelado" ? C.text3 : C.blue} bg={boleto.status === "pago" ? C.greenPale : C.bluePale}>
              {boleto.status === "pago" ? "Pago" : boleto.status === "cancelado" ? "Cancelado" : "Registrado"}
            </Badge>
          </div>
          <div style={{ padding: "10px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
            {boleto.linhaDigitavel && (
              <button onClick={() => copiar(boleto.linhaDigitavel)} className="cw-btn" title="Copiar linha digitável"
                style={{ display: "flex", alignItems: "center", gap: 9, width: "100%", textAlign: "left", border: `1px solid ${C.border2}`, borderRadius: 9, padding: "8px 10px", background: C.white }}>
                <Barcode size={14} color={C.text3} />
                <span style={{ flex: 1, minWidth: 0, fontFamily: "monospace", fontSize: 11.5, color: C.text2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{boleto.linhaDigitavel}</span>
                <Copy size={14} color={C.text3} />
              </button>
            )}
            {boleto.pixCopiaCola && (
              <button onClick={() => copiar(boleto.pixCopiaCola)} className="cw-btn" title="Copiar PIX copia e cola"
                style={{ display: "flex", alignItems: "center", gap: 9, width: "100%", textAlign: "left", border: `1px solid ${C.border2}`, borderRadius: 9, padding: "8px 10px", background: C.white }}>
                <QrCode size={14} color={C.text3} />
                <span style={{ flex: 1, minWidth: 0, fontSize: 11.5, color: C.text2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>PIX copia e cola</span>
                <Copy size={14} color={C.text3} />
              </button>
            )}
            <div style={{ fontSize: 11, color: C.text4 }}>Sacado: {boleto.sacado || "—"} · venc. {(boleto.vencimento || "").split("-").reverse().join("/")}</div>
          </div>
        </div>
      )}

      <div style={{ marginTop: 14, marginBottom: 14 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: C.text3, marginBottom: 8 }}>ANEXO / COMPROVANTE</div>
        {lanc.anexo ? (
          ehImagemAnexo(lanc.anexo) ? (
            <img src={lanc.anexo.url} alt="anexo" onError={(e) => (e.currentTarget.style.display = "none")} style={{ width: "100%", borderRadius: 12, background: C.cream2 }} />
          ) : (
            <button onClick={() => baixarAnexoArq(lanc.anexo)} className="cw-btn" style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: 14, border: `1px solid ${C.border}`, borderRadius: 12, background: C.cream }}>
              <FileText size={22} color={C.teal} />
              <span style={{ flex: 1, textAlign: "left", fontSize: 13, fontWeight: 600 }}>{lanc.anexo.nome || "Comprovante"}</span>
              <Download size={16} color={C.text3} />
            </button>
          )
        ) : (
          <div style={{ fontSize: 12.5, color: C.text4, fontStyle: "italic" }}>Sem anexo. Use "Editar" para anexar um comprovante.</div>
        )}
      </div>

      {ent && boleto && emissaoAtiva && lanc.status === "pago" && (
        <div style={{ marginBottom: 12 }}>
          <Btn variant="ghost" style={{ width: "100%", justifyContent: "center", color: C.teal }} onClick={emitirNota} disabled={nota.enviando || nota.feita}>
            <FileText size={16} /> {nota.enviando ? "Emitindo…" : nota.feita ? "Nota solicitada" : "Emitir nota fiscal"}
          </Btn>
          {nota.msg && <div role={nota.erro ? "alert" : "status"} style={{ fontSize: 12.5, marginTop: 6, color: nota.erro ? C.red : C.green }}>{nota.msg}</div>}
        </div>
      )}

      <div style={{ display: "flex", gap: 8 }}>
        {lanc.status === "previsto" && (
          <Btn variant="teal" style={{ flex: 1, justifyContent: "center" }} onClick={onBaixar}><Check size={16} /> Dar baixa</Btn>
        )}
        <Btn variant="ghost" style={{ flex: 1, justifyContent: "center" }} onClick={onEditar}><Edit3 size={16} /> Editar</Btn>
        <Btn variant="ghost" style={{ color: C.red, borderColor: C.redPale, padding: "10px 14px" }} onClick={onExcluir}><Trash2 size={16} /></Btn>
      </div>
    </Modal>
  );
}

function Kpi({ label, valor, icon: Icon, cor, sub }) {
  return (
    <Card>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <div style={{ fontSize: 13, color: C.text3, marginBottom: 8 }}>{label}</div>
          <div style={{ fontFamily: serif, fontSize: 23, color: C.text, lineHeight: 1 }}>{fmt(valor)}</div>
          <div style={{ fontSize: 11, color: C.text3, marginTop: 6 }}>{sub}</div>
        </div>
        <div style={{ width: 42, height: 42, borderRadius: 12, background: `${cor}16`, display: "grid", placeItems: "center" }}>
          <Icon size={20} color={cor} />
        </div>
      </div>
    </Card>
  );
}

function GraficoFluxo({ fluxo }) {
  const max = Math.max(1, ...fluxo.flatMap((f) => [f.entrada, f.saida]));
  return (
    <div>
      <div style={{ display: "flex", gap: 18, fontSize: 12, color: C.text3, marginBottom: 14 }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: C.green }} /> Entradas</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: C.red }} /> Saídas</span>
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 10, height: 150, borderBottom: `1px solid ${C.border}` }}>
        {fluxo.map((f, i) => (
          <div key={i} style={{ flex: 1, display: "flex", alignItems: "flex-end", justifyContent: "center", gap: 4, height: "100%" }}>
            <div title={`Entradas ${fmt(f.entrada)}`} style={{ width: 16, height: `${(f.entrada / max) * 100}%`, minHeight: f.entrada ? 3 : 0, background: C.green, borderRadius: "4px 4px 0 0" }} />
            <div title={`Saídas ${fmt(f.saida)}`} style={{ width: 16, height: `${(f.saida / max) * 100}%`, minHeight: f.saida ? 3 : 0, background: C.red, borderRadius: "4px 4px 0 0" }} />
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
        {fluxo.map((f, i) => (
          <div key={i} style={{ flex: 1, textAlign: "center" }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: C.text2 }}>{f.label}</div>
            <div style={{ fontSize: 10.5, color: f.saldo >= 0 ? C.green : C.red }}>{fmtShort(f.saldo)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Anexos({ lancamentos, onAbrir }) {
  const comAnexo = lancamentos.filter((l) => l.anexo);
  return (
    <Card style={{ padding: 0, overflow: "hidden" }}>
      <div style={{ padding: "16px 20px", borderBottom: `1px solid ${C.border2}`, fontFamily: serif, fontSize: 18 }}>
        Anexos e comprovantes
        {comAnexo.length > 0 && <span style={{ fontSize: 13, color: C.text3, marginLeft: 8 }}>({comAnexo.length})</span>}
      </div>
      {comAnexo.length === 0 ? (
        <Empty icon={Paperclip} title="Nenhum anexo" sub="Anexe um comprovante ao criar/editar um lançamento (campo Anexo)." />
      ) : (
        comAnexo.map((l, i) => {
          const ent = l.tipo === "entrada";
          return (
            <div key={l.id} onClick={() => onAbrir && onAbrir(l)} title="Ver lançamento" style={{ display: "flex", alignItems: "center", gap: 12, padding: "13px 18px", borderBottom: i < comAnexo.length - 1 ? `1px solid ${C.border2}` : "none", cursor: "pointer" }}>
              <div style={{ width: 38, height: 38, borderRadius: 9, background: C.cream2, display: "grid", placeItems: "center", flexShrink: 0, overflow: "hidden" }}>
                {ehImagemAnexo(l.anexo)
                  ? <img src={l.anexo.url} alt="" onError={(e) => (e.currentTarget.style.display = "none")} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  : <FileText size={18} color={C.teal} />}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>{l.descricao}</div>
                <div style={{ fontSize: 11.5, color: C.text3 }}>{l.anexo.nome || "Comprovante"} · {mesAnoCurto(l)} {l.data}</div>
              </div>
              <div style={{ fontFamily: serif, fontSize: 15, color: ent ? C.green : C.red }}>{ent ? "+" : "−"} {fmt(l.valor)}</div>
              <button onClick={(e) => { e.stopPropagation(); baixarAnexoArq(l.anexo); }} title="Baixar anexo" className="cw-btn" style={{ color: C.text4, padding: 5 }}><Download size={16} /></button>
            </div>
          );
        })
      )}
    </Card>
  );
}

function VisaoGeral({ lancamentos, onAbrir }) {
  const [ano, setAno] = useState(ANO_ATUAL);
  const recentes = lancamentos.slice(0, 6);
  const fluxo = MESES.map((label, m) => {
    const mov = movimentoDoPeriodo(lancamentos, { ano, mes: m, regime: "competencia", incluirPrevisto: true });
    return { label, entrada: mov.entradas, saida: mov.saidas, saldo: mov.resultado };
  });
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 16 }} className="cw-grid-stack">
      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 4 }}>
          <div style={{ fontFamily: serif, fontSize: 19 }}>Movimentação do ano</div>
          <SeletorAno valor={ano} onChange={setAno} anos={anosDisponiveis(lancamentos)} />
        </div>
        <div style={{ fontSize: 12, color: C.text3, marginBottom: 18 }}>Entradas e saídas mês a mês de {ano} (realizado + provisionado, por competência)</div>
        <GraficoFluxo fluxo={fluxo} />
      </Card>
      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "16px 20px", borderBottom: `1px solid ${C.border2}`, fontFamily: serif, fontSize: 18 }}>Lançamentos recentes</div>
        {recentes.length === 0 ? (
          <Empty icon={Receipt} title="Sem lançamentos" sub="Adicione o primeiro lançamento." />
        ) : (
          recentes.map((l, i) => (
            <div key={l.id} onClick={() => onAbrir && onAbrir(l)} title="Ver lançamento completo" style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 18px", borderBottom: i < recentes.length - 1 ? `1px solid ${C.border2}` : "none", cursor: "pointer" }}>
              <div style={{ width: 30, height: 30, borderRadius: 8, background: l.tipo === "entrada" ? C.greenPale : C.redPale, display: "grid", placeItems: "center", flexShrink: 0 }}>
                {l.tipo === "entrada" ? <ArrowUpRight size={15} color={C.green} /> : <ArrowDownRight size={15} color={C.red} />}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>{l.descricao}</div>
                <div style={{ fontSize: 11, color: C.text3 }}>{l.categoria} · {l.data}</div>
              </div>
              <div style={{ fontFamily: serif, fontSize: 15, color: l.tipo === "entrada" ? C.green : C.red }}>
                {l.tipo === "entrada" ? "+" : "−"} {fmtShort(l.valor)}
              </div>
            </div>
          ))
        )}
      </Card>
    </div>
  );
}

function ContaPRForm({ inicialTipo, contas, categorias, bankAccounts = [], clientes = [], fornecedores = [], onSave }) {
  const tipo = inicialTipo;
  const ehReceber = tipo === "entrada";
  const permite = (secaoKey) => {
    const s = SECOES.find((x) => x.key === secaoKey);
    return !s || s.tipo === "ambos" || s.tipo === tipo;
  };
  const cats = categorias.filter((c) => permite(c.secao));
  const subsDe = (n) => categorias.find((c) => c.nome === n)?.subs || [];
  const [f, setF] = useState(() => {
    const cat = cats[0]?.nome || "";
    return {
      descricao: "", categoria: cat, subcategoria: subsDe(cat)[0] || "", valor: 0, contaId: contas[0]?.id || "", dataVencimento: "", dataPagamento: "", mesInicial: MES_ATUAL, anoInicial: ANO_ATUAL, recorrencia: "unica", nMeses: 6, clienteId: "", fornecedorId: "",
      // Boleto (só conta a receber, só na demonstração). Liga se houver conta bancária.
      gerarBoleto: !MODO_REAL && ehReceber && bankAccounts.length > 0,
      bankAccountId: bankAccounts[0]?.id || "",
      sacado: "", sacadoDocumento: "",
    };
  });
  const subs = subsDe(f.categoria);
  const trocaCat = (cat) => setF({ ...f, categoria: cat, subcategoria: subsDe(cat)[0] || "" });
  const contaBoleto = bankAccounts.find((b) => b.id === f.bankAccountId);

  const submit = () => {
    if (!f.descricao.trim() || !(f.valor > 0)) return;
    const clienteId = ehReceber ? (f.clienteId || null) : null;
    const clienteNome = clienteId ? (clientes.find((c) => c.id === clienteId)?.nome || "") : null;
    const pago = !!f.dataPagamento.trim();
    if (pago && !dataValidaCompleta(f.dataPagamento)) { avisar.erro("A data de pagamento não é válida. Use DD/MM/AAAA (ex.: 15/12/2026) ou deixe em branco se a conta ainda não foi paga."); return; }
    // Data "oficial" do lançamento: pagamento (se já pago) senão vencimento.
    const data = f.dataPagamento || f.dataVencimento;
    const base = {
      tipo, descricao: f.descricao, categoria: f.categoria, subcategoria: f.subcategoria, valor: f.valor, contaId: f.contaId,
      data, dataVencimento: f.dataVencimento, dataPagamento: f.dataPagamento || "",
      status: pago ? "pago" : "previsto",
      recorrente: f.recorrencia === "mensal", clienteId, clienteNome, ano: f.anoInicial,
      ...(!ehReceber && f.fornecedorId ? { fornecedorId: f.fornecedorId } : {}),
    };
    // Com o ano gravado, a recorrência pode passar de dezembro (12, 13… = jan, fev do ano seguinte).
    const start = f.mesInicial;
    const meses = f.recorrencia === "mensal"
      ? Array.from({ length: f.nMeses }, (_, i) => start + i)
      : [start];
    const boletoCfg = !MODO_REAL && ehReceber && f.gerarBoleto
      ? { gerar: true, bankAccountId: f.bankAccountId, sacado: f.sacado, sacadoDocumento: f.sacadoDocumento }
      : null;
    onSave(base, meses, boletoCfg);
  };

  return (
    <>
      <div style={{ fontSize: 13, color: tipo === "entrada" ? C.green : C.red, fontWeight: 600, marginBottom: 12 }}>
        {tipo === "entrada" ? "Conta a receber (entrada futura)" : "Conta a pagar (saída futura)"}
      </div>
      <Field label="Descrição — do que se trata">
        <input value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} style={inp} placeholder={tipo === "entrada" ? "Ex: Mensalidade Sala Privativa · Cliente X" : "Ex: Aluguel do imóvel"} />
      </Field>
      {ehReceber && (
        <Field label="Cliente (opcional) — entra no controle de recebimentos por cliente">
          <select value={f.clienteId} onChange={(e) => setF({ ...f, clienteId: e.target.value })} style={inp}>
            <option value="">— sem cliente —</option>
            {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </Field>
      )}
      {!ehReceber && (
        <Field label="Fornecedor (opcional)">
          <select value={f.fornecedorId} onChange={(e) => setF({ ...f, fornecedorId: e.target.value })} style={inp}>
            <option value="">— sem fornecedor —</option>
            {fornecedores.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
          {fornecedores.length === 0 && <div style={{ fontSize: 11, color: C.text4, marginTop: 4 }}>Cadastre em Pagamentos → Fornecedores para escolher aqui.</div>}
        </Field>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Categoria (grupo no DRE)">
          <select value={f.categoria} onChange={(e) => trocaCat(e.target.value)} style={inp}>
            {cats.map((c) => <option key={c.id} value={c.nome}>{c.nome}</option>)}
          </select>
        </Field>
        <Field label="Subcategoria">
          <select value={f.subcategoria} onChange={(e) => setF({ ...f, subcategoria: e.target.value })} style={inp}>
            {subs.length === 0 && <option value="">—</option>}
            {subs.map((s) => <option key={s}>{s}</option>)}
          </select>
        </Field>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Valor (R$)">
          <input type="number" min="0" step="0.01" value={f.valor} onChange={(e) => setF({ ...f, valor: +e.target.value })} style={inp} />
        </Field>
        <Field label="Conta">
          <select value={f.contaId} onChange={(e) => setF({ ...f, contaId: e.target.value })} style={inp}>
            {contas.map((c) => <option key={c.id} value={c.id}>{c.banco}</option>)}
          </select>
        </Field>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Vencimento">
          <input value={f.dataVencimento} onChange={(e) => setF({ ...f, dataVencimento: maskData(e.target.value) })} style={inp} placeholder="DD/MM/AAAA" inputMode="numeric" />
        </Field>
        <Field label="1ª competência (mês/ano)">
          <div style={{ display: "flex", gap: 6 }}>
            <select value={f.mesInicial} onChange={(e) => setF({ ...f, mesInicial: +e.target.value })} style={{ ...inp, flex: 1 }}>
              {MESES.map((m, i) => <option key={i} value={i}>{m}</option>)}
            </select>
            <select value={f.anoInicial} onChange={(e) => setF({ ...f, anoInicial: +e.target.value })} style={{ ...inp, width: 86 }} aria-label="Ano da 1ª competência">
              {[ANO_ATUAL - 1, ANO_ATUAL, ANO_ATUAL + 1].map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
        </Field>
      </div>
      <Field label="Pagamento — preencha só se já foi pago (entra no regime de caixa)">
        <input value={f.dataPagamento} onChange={(e) => setF({ ...f, dataPagamento: maskData(e.target.value) })} style={inp} placeholder="DD/MM/AAAA — deixe vazio se ainda não pago" inputMode="numeric" />
      </Field>
      <Field label="Recorrência">
        <div style={{ display: "flex", gap: 8 }}>
          {[["unica", "Única"], ["mensal", "Mensal"]].map(([v, lb]) => (
            <button key={v} type="button" onClick={() => setF({ ...f, recorrencia: v })}
              style={{ flex: 1, padding: "10px 0", borderRadius: 10, fontFamily: sans, fontSize: 13.5, fontWeight: 600, border: `1px solid ${f.recorrencia === v ? C.cafe : C.border}`, background: f.recorrencia === v ? C.cafePale : C.white, color: f.recorrencia === v ? C.cafe : C.text2 }}>
              {lb}
            </button>
          ))}
        </div>
      </Field>
      {f.recorrencia === "mensal" && (
        <Field label="Repetir por quantos meses">
          <input type="number" min="1" max="60" value={f.nMeses} onChange={(e) => setF({ ...f, nMeses: Math.max(1, Math.min(60, +e.target.value)) })} style={inp} />
          <div style={{ fontSize: 11, color: C.text4, marginTop: 5 }}>
            Gera {f.nMeses} lançamentos previstos (provisionados no DRE), de {MESES[f.mesInicial]}/{f.anoInicial} a {MESES[(f.mesInicial + f.nMeses - 1) % 12]}/{f.anoInicial + Math.floor((f.mesInicial + f.nMeses - 1) / 12)}.
          </div>
        </Field>
      )}

      {/* Produção: boleto/PIX de verdade só pela integração (Cobranças/Asaas). */}
      {ehReceber && MODO_REAL && (
        <div role="note" style={{ display: "flex", gap: 9, alignItems: "flex-start", border: `1px solid ${C.border}`, borderRadius: 12, padding: 14, marginBottom: 14, background: C.cream, fontSize: 12.5, color: C.text2 }}>
          <Barcode size={16} color={C.cafe} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>Esta conta a receber fica só como <b>previsão</b>, sem boleto. Para cobrar o cliente com boleto, PIX ou cartão de verdade, use <b>Cobranças (cartão/PIX) → Nova cobrança</b>: o Asaas registra a cobrança e dá baixa sozinho quando o cliente paga.</span>
        </div>
      )}

      {/* Emissão de boleto (demonstração) — só faz sentido em conta a RECEBER */}
      {ehReceber && !MODO_REAL && (
        <div style={{ border: `1px solid ${C.border}`, borderRadius: 12, padding: 14, marginBottom: 14, background: C.cream }}>
          {bankAccounts.length === 0 ? (
            <div style={{ fontSize: 12.5, color: C.text3, display: "flex", alignItems: "center", gap: 8 }}>
              <Barcode size={16} color={C.text4} /> Cadastre uma conta bancária em <b>Boletos</b> para emitir cobranças automaticamente.
            </div>
          ) : (
            <>
              <label style={{ display: "flex", alignItems: "center", gap: 9, cursor: "pointer" }}>
                <input type="checkbox" checked={f.gerarBoleto} onChange={(e) => setF({ ...f, gerarBoleto: e.target.checked })} />
                <Barcode size={16} color={C.cafe} />
                <span style={{ fontSize: 13.5, fontWeight: 600 }}>Emitir boleto bancário automaticamente</span>
              </label>
              {f.gerarBoleto && (
                <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                  <Field label="Conta emissora">
                    <select value={f.bankAccountId} onChange={(e) => setF({ ...f, bankAccountId: e.target.value })} style={inp}>
                      {bankAccounts.map((b) => (
                        <option key={b.id} value={b.id}>{b.apelido} · {b.tipo === "franqueador" ? "Franqueador" : "Franqueado"}</option>
                      ))}
                    </select>
                  </Field>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <Field label="Sacado (pagador)">
                      <input value={f.sacado} onChange={(e) => setF({ ...f, sacado: e.target.value })} style={inp} placeholder="Nome do cliente" />
                    </Field>
                    <Field label="CPF / CNPJ">
                      <input value={f.sacadoDocumento} onChange={(e) => setF({ ...f, sacadoDocumento: e.target.value })} style={inp} placeholder="000.000.000-00" />
                    </Field>
                  </div>
                  <div style={{ fontSize: 11.5, color: C.text3, display: "flex", alignItems: "center", gap: 6 }}>
                    <QrCode size={13} color={contaBoleto?.banco === "inter" ? C.green : C.text4} />
                    {f.recorrencia === "mensal"
                      ? `Gera ${f.nMeses} boletos (1 por parcela)`
                      : "Gera 1 boleto"}
                    {contaBoleto?.banco === "inter" ? " com PIX integrado." : "."}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      <Btn style={{ width: "100%", justifyContent: "center", marginTop: 4 }} onClick={submit}>
        {ehReceber
          ? (!MODO_REAL && f.gerarBoleto && bankAccounts.length ? "Lançar e emitir boleto" : "Lançar conta a receber")
          : "Lançar conta a pagar"}
      </Btn>
    </>
  );
}

// ===== CONTRATOS RECORRENTES ==============================================
function Contratos({ store, activeUnit, clientesUnidade = [] }) {
  const contratos = store.contratosDe(activeUnit);
  const bankAccounts = store.bankAccountsDe(activeUnit);
  const vencendo = store.contratosVencendoDe(activeUnit);
  const [novo, setNovo] = useState(false);
  const [editar, setEditar] = useState(null);
  const [faturar, setFaturar] = useState(null);
  const [renovar, setRenovar] = useState(null);
  const venceuIds = new Set(vencendo.map((c) => c.id));
  // Fila de renovação PROATIVA: contratos ativos que vencem no mês atual ou nos
  // próximos 2 meses (ainda não venceram — esses já estão no alerta acima). Deixa
  // renovar antes de a parcela deixar de ser provisionada.
  const venceuSet = new Set(vencendo.map((c) => c.id));
  const renovacaoProxima = contratos
    .filter((c) => c.status === "ativo" && !venceuSet.has(c.id) && store.compFimContrato(c) > COMP_ATUAL && store.compFimContrato(c) <= COMP_ATUAL + 2)
    .sort((a, b) => store.compFimContrato(a) - store.compFimContrato(b));
  // Busca, situação, ordem e tamanho da página ficam guardados ao navegar entre telas.
  const [filtrosC, setFiltrosC] = usePersistente("contratos:filtros", { busca: "", situacao: "todos", ordem: "padrao" });
  const [tamanhoC, setTamanhoC] = usePersistente("contratos:tamanho", 25);
  const [paginaC, setPaginaC] = useState(1);
  const [encerrando, setEncerrando] = useState(null);
  const { busca: buscaC, situacao: situacaoC, ordem: ordemC } = filtrosC;
  const mudaC = (campo) => (v) => { setFiltrosC((f) => ({ ...f, [campo]: v })); setPaginaC(1); };
  const contratosFiltrados = listarContratos(contratos, filtrosC, { venceuIds, compFim: store.compFimContrato });
  const pagC = paginar(contratosFiltrados, paginaC, tamanhoC);
  const exportarContratos = () => baixarCSV(`contratos-${hojeArquivo()}`, [
    { titulo: "Cliente", valor: (c) => c.cliente }, { titulo: "Plano", valor: (c) => c.plano },
    { titulo: "Situação", valor: (c) => (c.status === "encerrado" ? "Encerrado" : venceuIds.has(c.id) ? "A renovar" : "Ativo") },
    { titulo: "Periodicidade", valor: (c) => (c.periodicidade === "anual" ? "Anual" : "Mensal") },
    { titulo: "Valor", valor: (c) => c.valorMensal, tipo: "dinheiro" }, { titulo: "Dia do vencimento", valor: (c) => c.diaVencimento },
    { titulo: "Início", valor: (c) => compRotulo(store.compInicioContrato(c)) }, { titulo: "Fim", valor: (c) => compRotulo(store.compFimContrato(c)) },
  ], contratosFiltrados);

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
        <div style={{ fontSize: 13, color: C.text3, maxWidth: 460 }}>
          {MODO_REAL
            ? <>O sistema provisiona uma conta a receber por mês até o fim do prazo (sem boleto). Para cobrar de verdade, use <b>Cobranças</b> ou <b>Assinaturas</b>. No vencimento, o contrato é sinalizado para você renovar/atualizar os valores.</>
            : "O sistema emite um boleto por mês até o fim do prazo. No vencimento, o contrato é sinalizado para você renovar/atualizar os valores."}
        </div>
        <Btn onClick={() => setNovo(true)} disabled={!MODO_REAL && !bankAccounts.length}><Plus size={16} /> Novo contrato</Btn>
      </div>

      {/* Notificação ao financeiro */}
      {vencendo.length > 0 && (
        <div style={{ display: "flex", alignItems: "flex-start", gap: 10, background: C.amberPale, border: `1px solid ${C.amber}55`, borderRadius: 12, padding: "12px 14px", marginBottom: 16 }}>
          <AlertTriangle size={18} color={C.amber} style={{ flexShrink: 0, marginTop: 1 }} />
          <div style={{ fontSize: 13, color: C.text2 }}>
            <b>{vencendo.length} contrato{vencendo.length > 1 ? "s" : ""} chegou ao fim do prazo.</b> {MODO_REAL ? "As parcelas deixaram de ser provisionadas" : "A emissão de boletos foi interrompida"} — revise e <b>atualize os valores</b> para renovar.
          </div>
        </div>
      )}

      {renovacaoProxima.length > 0 && (
        <Card style={{ marginBottom: 16, padding: 0, overflow: "hidden", borderLeft: `4px solid ${C.teal}` }}>
          <div style={{ padding: "11px 16px", borderBottom: `1px solid ${C.border2}`, display: "flex", alignItems: "center", gap: 8 }}>
            <RefreshCw size={16} color={C.teal} />
            <span style={{ fontWeight: 700, fontSize: 13.5 }}>Fila de renovação — {renovacaoProxima.length} contrato(s) vencem em breve</span>
          </div>
          {renovacaoProxima.map((c) => (
            <div key={c.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "10px 16px", borderTop: `1px solid ${C.border2}`, flexWrap: "wrap" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>{c.cliente}</div>
                <div style={{ fontSize: 11.5, color: C.text3 }}>{c.plano} · {fmt(c.valorMensal)}/mês · vence em <b>{MESES[store.mesFimContrato(c)]}/{store.anoFimContrato(c)}</b></div>
              </div>
              <Btn variant="soft" style={{ padding: "6px 12px", fontSize: 12.5 }} onClick={() => setRenovar(c)}><RefreshCw size={14} /> Renovar</Btn>
            </div>
          ))}
        </Card>
      )}

      {contratos.length > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
          <div style={{ position: "relative", display: "flex", alignItems: "center", flex: "1 1 240px", minWidth: 200 }}>
            <Search size={15} style={{ position: "absolute", left: 10, color: C.text4, pointerEvents: "none" }} />
            <input value={buscaC} onChange={(e) => mudaC("busca")(e.target.value)} placeholder="Buscar contrato por cliente ou plano…" aria-label="Buscar contrato" style={{ ...inp, paddingLeft: 32 }} />
          </div>
          <select aria-label="Situação do contrato" value={situacaoC} onChange={(e) => mudaC("situacao")(e.target.value)} style={{ ...inp, width: "auto" }}>
            {Object.entries(SITUACOES_CONTRATO).map(([id, rot]) => <option key={id} value={id}>{rot}</option>)}
          </select>
          <select aria-label="Ordenar contratos por" value={ordemC} onChange={(e) => mudaC("ordem")(e.target.value)} style={{ ...inp, width: "auto" }}>
            {Object.entries(ORDENS_CONTRATO).map(([id, [rot]]) => <option key={id} value={id}>{rot}</option>)}
          </select>
          <Btn variant="ghost" disabled={!contratosFiltrados.length} onClick={exportarContratos}><Download size={15} /> Exportar Excel (CSV)</Btn>
          <span style={{ fontSize: 12.5, color: C.text3, marginLeft: "auto", whiteSpace: "nowrap" }}>{contratosFiltrados.length} de {contratos.length}</span>
        </div>
      )}
      {contratos.length === 0 ? (
        <Card><Empty icon={FileSignature} title="Nenhum contrato" sub={MODO_REAL ? "Cadastre um contrato mensal para provisionar as parcelas no financeiro." : "Cadastre um contrato mensal para emitir boletos recorrentes automaticamente."} /></Card>
      ) : contratosFiltrados.length === 0 ? (
        <Card><Empty icon={FileSignature} title="Nenhum contrato encontrado" sub="Ajuste a busca ou a situação." /></Card>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {pagC.itens.map((c) => {
            const anualC = c.periodicidade === "anual";
            const compIni = store.compInicioContrato(c);
            const compFim = store.compFimContrato(c);
            const totalMeses = Math.max(1, compFim - compIni + 1);
            const decorridos = Math.max(0, Math.min(totalMeses, COMP_ATUAL - compIni + 1));
            const pct = Math.round((decorridos / totalMeses) * 100);
            const venceu = venceuIds.has(c.id);
            const encerrado = c.status === "encerrado";
            const conta = bankAccounts.find((b) => b.id === c.bankAccountId);
            return (
              <Card key={c.id} style={{ borderLeft: `3px solid ${venceu ? C.amber : encerrado ? C.text4 : C.green}` }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span style={{ fontFamily: serif, fontSize: 18 }}>{c.cliente}</span>
                      <Badge color={venceu ? C.amber : encerrado ? C.text3 : C.green} bg={venceu ? C.amberPale : encerrado ? C.cream2 : C.greenPale}>
                        {venceu ? "Renovar" : encerrado ? "Encerrado" : "Ativo"}
                      </Badge>
                      <Badge color={C.cafe} bg={C.cafePale}>{anualC ? "Anual" : "Mensal"}</Badge>
                    </div>
                    <div style={{ fontSize: 12.5, color: C.text3, marginTop: 2 }}>
                      {c.plano} · {conta?.apelido || "—"} · venc. dia {c.diaVencimento}
                    </div>
                    {!!c.itens?.length && <ul style={{ fontSize: 12, color: C.text3, marginTop: 8 }}>{c.itens.map(it => <li key={it.catalogoId}>{it.quantidade} × {it.nome} · {fmt(it.valorUnitario)} cada</li>)}</ul>}
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontFamily: serif, fontSize: 20, color: C.cafe }}>{fmt(c.valorMensal)}</div>
                    <div style={{ fontSize: 10.5, color: C.text4 }}>{anualC ? "por ano" : "por mês"}</div>
                  </div>
                </div>

                {/* progresso do contrato */}
                {anualC ? (
                  <div style={{ marginTop: 12, fontSize: 11.5, color: C.text3 }}>
                    {MODO_REAL ? "Parcela anual" : "Boleto anual"} · competência {compRotulo(compIni)}
                  </div>
                ) : (
                  <div style={{ marginTop: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: C.text3, marginBottom: 4 }}>
                      <span>Mês {Math.min(decorridos, totalMeses)} de {totalMeses}{!venceu && !encerrado ? ` · ${MODO_REAL ? "próxima parcela" : "próximo boleto"} em ${compRotulo(Math.min(COMP_ATUAL + 1, compFim))}` : ""}</span>
                      <span>{compRotulo(compIni)}–{compRotulo(compFim)}</span>
                    </div>
                    <div style={{ height: 7, borderRadius: 6, background: C.cream2, overflow: "hidden" }}>
                      <div style={{ width: `${pct}%`, height: "100%", background: venceu ? C.amber : C.green, borderRadius: 6 }} />
                    </div>
                  </div>
                )}

                <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
                  {!encerrado && <Btn onClick={() => setFaturar(c)}><Barcode size={15} /> Faturar boleto</Btn>}
                  <Btn variant="ghost" onClick={() => setEditar(c)}><Edit3 size={15} /> Editar contrato</Btn>
                  {(venceu || encerrado) && <>
                    <Btn onClick={() => setRenovar(c)} style={{ background: C.amber }}><RefreshCw size={15} /> Renovar / atualizar valores</Btn>
                    {!encerrado && (
                      <Btn variant="ghost" onClick={() => setEncerrando(c)}>Encerrar</Btn>
                    )}
                  </>}
                </div>
              </Card>
            );
          })}
          <Card style={{ padding: 0 }}><Paginacao p={pagC} onPagina={setPaginaC} tamanho={tamanhoC} onTamanho={(n) => { setTamanhoC(n); setPaginaC(1); }} rotulo="contratos" /></Card>
        </div>
      )}

      <ConfirmDialog
        aberto={!!encerrando}
        titulo="Encerrar contrato?"
        mensagem={encerrando ? `O contrato de "${encerrando.cliente}" será encerrado e deixa de gerar novas parcelas. As cobranças já emitidas não mudam.` : ""}
        textoConfirmar="Encerrar contrato"
        onConfirmar={() => { store.encerrarContrato(encerrando.id); setEncerrando(null); }}
        onCancelar={() => setEncerrando(null)}
      />

      {novo && (
        <Modal title="Novo contrato recorrente" onClose={() => setNovo(false)} maxWidth={520}>
          <ContratoForm bankAccounts={bankAccounts} planos={store.planosDe(activeUnit)} clientes={clientesUnidade} onSalvar={(cfg) => { store.addContrato(activeUnit, cfg); setNovo(false); }} />
        </Modal>
      )}
      {editar && (
        <Modal title="Editar contrato recorrente" onClose={() => setEditar(null)} maxWidth={520}>
          <ContratoForm inicial={editar} bankAccounts={bankAccounts} planos={store.planosDe(activeUnit)} clientes={clientesUnidade} onSalvar={(cfg) => { store.updateContrato(editar.id, cfg); setEditar(null); }} />
        </Modal>
      )}
      {faturar && (
        <Modal title="Faturar boleto do contrato" onClose={() => setFaturar(null)} maxWidth={520}>
          <FaturarContratoForm contrato={faturar} store={store} activeUnit={activeUnit} bankAccounts={bankAccounts} onClose={() => setFaturar(null)} />
        </Modal>
      )}
      {renovar && (
        <Modal title="Renovar contrato" onClose={() => setRenovar(null)} maxWidth={460}>
          <RenovarForm contrato={renovar} onSalvar={(patch) => { store.renovarContrato(renovar.id, patch); setRenovar(null); }} />
        </Modal>
      )}
    </>
  );
}

function vencimentoDaParcela(lancamento, contrato) {
  const ano = anoDoLancamento(lancamento) || ANO_ATUAL;
  const mes = (lancamento?.mes ?? MES_ATUAL) + 1;
  const ultimoDia = new Date(ano, mes, 0).getDate();
  const dia = Math.min(Math.max(1, Number(contrato.diaVencimento) || 10), ultimoDia);
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

function FaturarContratoForm({ contrato, store, activeUnit, bankAccounts, onClose }) {
  const cliente = store.clientes.find((c) => c.id === contrato.clienteId) || {};
  const provisao = store.lancamentos
    .filter((l) => l.contratoId === contrato.id && l.status === "previsto" && !l.cobrancaId && !l.boletoId &&
      (anoDoLancamento(l) > ANO_ATUAL || (anoDoLancamento(l) === ANO_ATUAL && l.mes >= MES_ATUAL)))
    .sort((a, b) => chaveDoLancamento(a) - chaveDoLancamento(b))[0];
  const contasAtivas = bankAccounts.filter((c) => c.ativo !== false);
  const [emissor, setEmissor] = useState(asaasApi.configured ? "asaas" : "banco");
  const [vencimento, setVencimento] = useState(() => vencimentoDaParcela(provisao, contrato));
  const [valor, setValor] = useState(provisao?.valor || contrato.valorMensal);
  const [email, setEmail] = useState(cliente.email || "");
  const [emailsAdicionais, setEmailsAdicionais] = useState(cliente.emailsAdicionais || []);
  const [emitirNota, setEmitirNota] = useState(false);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const [resultado, setResultado] = useState(null);
  const descricao = provisao?.descricao || `${contrato.plano} · ${contrato.cliente}`;
  const configFiscal = store.configFiscalDe(activeUnit);

  const emitirNotaDoFaturamento = async ({ boletoId, cobrancaId, valorFinal, dadosTomador = {} }) => {
    if (!emitirNota) return {};
    // Emite a nota SEM e-mail próprio: o faturamento manda um e-mail só, com o
    // boleto/cobrança e a nota (PDF) juntos (avisarFaturamentoEmail).
    const fiscal = await store.emitirNFSe(activeUnit, {
      tomador: dadosTomador.nome || contrato.cliente,
      tomadorDoc: dadosTomador.documento || contrato.documento,
      tomadorEmail: dadosTomador.email || email,
      valor: Number(valorFinal), descricao,
      tomadorCep: dadosTomador.cep || cliente.cep,
      tomadorLogradouro: dadosTomador.logradouro || cliente.endereco,
      tomadorNumero: dadosTomador.numero || cliente.numero,
      tomadorBairro: dadosTomador.bairro || cliente.bairro,
      tomadorCidade: dadosTomador.cidade || cliente.cidade,
      tomadorUf: dadosTomador.uf || cliente.uf,
      boletoId, cobrancaId,
    }, { semEmail: true });
    return fiscal?.nota
      ? { nota: fiscal.nota }
      : { erroNota: fiscal?.erro || "Não foi possível emitir a nota fiscal." };
  };

  const opcaoNota = <label style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: 13, marginBottom: 12, border: `1px solid ${C.border}`, borderRadius: 11, background: C.white, cursor: "pointer" }}>
    <input type="checkbox" checked={emitirNota} onChange={(e) => setEmitirNota(e.target.checked)} style={{ marginTop: 3 }} />
    <span style={{ fontSize: 13 }}><b>Emitir nota fiscal junto com o boleto</b><br /><span style={{ color: C.text2 }}>A NFS-e será emitida após a confirmação do boleto e ficará vinculada a esta cobrança.</span>
      {configFiscal?.emissaoAtiva === false && <span style={{ display: "block", color: C.amber, marginTop: 4 }}>A emissão fiscal desta unidade está desativada nas configurações.</span>}
    </span>
  </label>;

  const emitirAsaas = async () => {
    if (!asaasApi.configured) return setErro("Configure o Asaas em Cobranças antes de emitir por ele.");
    setBusy(true); setErro("");
    try {
      const { cobranca } = await asaasApi.criarCobranca({
        unidade_id: activeUnit, cliente: contrato.cliente, cliente_documento: contrato.documento,
        cliente_email: email || undefined, cliente_emails: [email, ...emailsAdicionais], valor: Number(valor), vencimento, descricao, tipo: "BOLETO",
        // Com nota junto, o Asaas não manda o e-mail dele: um e-mail só (cobrança + nota).
        sem_email: emitirNota,
      });
      if (provisao?.id) store.updateLancamento(provisao.id, { cobrancaId: cobranca.id, valor: Number(valor), data: `${vencimento.slice(8, 10)}/${vencimento.slice(5, 7)}/${vencimento.slice(0, 4)}` });
      const fiscal = await emitirNotaDoFaturamento({ cobrancaId: cobranca.id, valorFinal: valor });
      // O Asaas não mandou o e-mail (sem_email): o aviso vai aqui, num e-mail só,
      // com a cobrança e — se a nota saiu — a nota anexada. Se a nota falhou, o
      // cliente ainda recebe o e-mail da cobrança.
      if (emitirNota) {
        await store.avisarFaturamentoEmail(activeUnit, {
          evento: "cobranca_nova", cliente: contrato.cliente, emails: [email, ...emailsAdicionais],
          dados: {
            valor: Number(valor), vencimento, descricao,
            invoiceUrl: cobranca.invoice_url, pdfUrl: cobranca.boleto_url,
            pixCopiaCola: cobranca.pix_payload, linhaDigitavel: cobranca.linha_digitavel,
            notaPdfUrl: fiscal.nota?.pdfUrl || null, notaNumero: fiscal.nota?.numero || "",
          },
        });
      }
      setResultado({ texto: "Boleto emitido pelo Asaas.", url: cobranca.boleto_url || cobranca.invoice_url, ...fiscal });
    } catch (e) { setErro(e.message || "Não foi possível emitir o boleto."); }
    finally { setBusy(false); }
  };

  if (resultado) return <div role="status">
    <div style={{ display: "flex", gap: 9, alignItems: "center", background: C.greenPale, color: C.green, borderRadius: 12, padding: 14, marginBottom: 14 }}><CheckCircle2 size={18} /> {resultado.texto}</div>
    {resultado.nota && <div style={{ display: "flex", gap: 9, alignItems: "center", background: C.greenPale, color: C.green, borderRadius: 12, padding: 14, marginBottom: 14 }}><FileText size={18} /> Nota fiscal {resultado.nota.numero ? `nº ${resultado.nota.numero} ` : ""}emitida com sucesso.</div>}
    {resultado.erroNota && <div role="alert" style={{ display: "flex", gap: 9, alignItems: "flex-start", background: C.redPale, color: C.red, borderRadius: 12, padding: 14, marginBottom: 14 }}><AlertTriangle size={18} style={{ flexShrink: 0 }} /><span><b>O boleto foi emitido, mas a nota fiscal não.</b><br />{resultado.erroNota}</span></div>}
    <div style={{ display: "flex", gap: 8 }}>
      {resultado.url && <a href={resultado.url} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}><Btn><ExternalLink size={15} /> Abrir boleto</Btn></a>}
      <Btn variant="ghost" onClick={onClose}>Concluir</Btn>
    </div>
  </div>;

  return <>
    <div style={{ background: C.cafePale, borderRadius: 11, padding: "11px 13px", marginBottom: 14, fontSize: 13 }}>
      <b>{contrato.cliente}</b><br />{descricao} · {fmt(valor)}
      {!provisao && <div style={{ color: C.amber, marginTop: 5 }}>Não há parcela futura livre. Confirme se esta cobrança não foi emitida antes.</div>}
    </div>
    <Field label="Onde emitir">
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <button type="button" onClick={() => setEmissor("asaas")} style={{ ...inp, cursor: "pointer", borderColor: emissor === "asaas" ? C.cafe : C.border, background: emissor === "asaas" ? C.cafePale : C.white, fontWeight: 600 }}><CreditCard size={15} style={{ verticalAlign: "middle", marginRight: 6 }} />Asaas</button>
        <button type="button" onClick={() => setEmissor("banco")} style={{ ...inp, cursor: "pointer", borderColor: emissor === "banco" ? C.cafe : C.border, background: emissor === "banco" ? C.cafePale : C.white, fontWeight: 600 }}><Landmark size={15} style={{ verticalAlign: "middle", marginRight: 6 }} />Banco Inter / banco</button>
      </div>
    </Field>
    {emissor === "asaas" ? <>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Valor (R$)"><input type="number" min="0.01" step="0.01" value={valor} onChange={(e) => setValor(e.target.value)} style={inp} /></Field>
        <Field label="Vencimento"><input type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} style={inp} /></Field>
      </div>
      <EmailsBoleto principal={email} onPrincipal={setEmail} adicionais={emailsAdicionais} onAdicionais={setEmailsAdicionais} />
      {opcaoNota}
      {erro && <div role="alert" style={{ color: C.red, fontSize: 12.5, marginBottom: 10 }}>{erro}</div>}
      <Btn disabled={busy || !provisao || !(Number(valor) > 0) || !vencimento || !contrato.documento} style={{ width: "100%", justifyContent: "center", opacity: busy ? 0.6 : 1 }} onClick={emitirAsaas}><Barcode size={16} /> {busy ? "Emitindo…" : "Emitir boleto pelo Asaas"}</Btn>
      {!contrato.documento && <div style={{ color: C.red, fontSize: 12, marginTop: 7 }}>Cadastre o CPF/CNPJ no contrato antes de faturar.</div>}
    </> : contasAtivas.length ? <EmitirForm
      contas={contasAtivas.map((c) => ({ ...c, apelido: `${BANCOS[c.banco]?.label || c.banco} · ${c.apelido}` }))}
      contaPadrao={contrato.bankAccountId}
      extraAntesEmitir={opcaoNota}
      inicial={{ sacado: contrato.cliente, sacadoDocumento: contrato.documento, email, emailsAdicionais, valor, vencimento, instrucoes: descricao, cep: cliente.cep, logradouro: cliente.endereco, numero: cliente.numero, bairro: cliente.bairro, cidade: cliente.cidade, uf: cliente.uf }}
      onEmitir={async (dados) => {
        // Com nota junto, o boleto não manda o e-mail dele: um e-mail só (boleto + nota).
        // Sem parcela livre no contrato, o store cria o lançamento previsto do boleto (Contas a Receber).
        const boleto = await store.emitirBoletoConfirmado(activeUnit, dados, {
          semAviso: emitirNota, provisaoId: provisao?.id,
          lancamento: { clienteId: contrato.clienteId || undefined, contratoId: contrato.id, descricao },
        });
        if (provisao?.id && boleto?.id) store.updateLancamento(provisao.id, { boletoId: boleto.id, valor: dados.valor, data: `${dados.vencimento.slice(8, 10)}/${dados.vencimento.slice(5, 7)}/${dados.vencimento.slice(0, 4)}` });
        const fiscal = await emitirNotaDoFaturamento({
          boletoId: boleto?.id, valorFinal: dados.valor,
          dadosTomador: {
            nome: dados.sacado, documento: dados.sacadoDocumento, email: dados.sacadoEmail,
            cep: dados.sacadoCep, logradouro: dados.sacadoLogradouro, numero: dados.sacadoNumero,
            bairro: dados.sacadoBairro, cidade: dados.sacadoCidade, uf: dados.sacadoUf,
          },
        });
        // Quando a nota saiu, o aviso vai num e-mail só, com o boleto e a nota anexada.
        if (emitirNota && boleto?.id) {
          await store.avisarFaturamentoEmail(activeUnit, {
            evento: "boleto_nova", cliente: boleto.sacado, emails: dados.sacadoEmails || dados.sacadoEmail,
            dados: {
              valor: boleto.valor, vencimento: boleto.vencimento,
              linhaDigitavel: boleto.linhaDigitavel, pixCopiaCola: boleto.pixCopiaCola, pdfUrl: boleto.pdfUrl,
              notaPdfUrl: fiscal.nota?.pdfUrl || null, notaNumero: fiscal.nota?.numero || "",
            },
          });
        }
        setResultado({ texto: boleto?.id?.startsWith("bol_") ? "Boleto de demonstração criado." : "Boleto emitido pelo banco selecionado.", url: boleto?.pdfUrl, ...fiscal });
      }}
    /> : <div role="status" style={{ color: C.text2, fontSize: 13 }}>Cadastre e configure uma conta bancária na área de Boletos antes de faturar por banco.</div>}
  </>;
}

function ContratoForm({ bankAccounts, planos = [], clientes = [], inicial = null, onSalvar }) {
  const [buscaItem, setBuscaItem] = useState("");
  const [f, setF] = useState(() => {
    const comum = inicial ? {
      clienteId: inicial.clienteId || "", itens: inicial.itens || [], cliente: inicial.cliente || "", documento: inicial.documento || "",
      planoId: inicial.planoId || "", plano: inicial.plano || "", valorMensal: String(inicial.valorMensal ?? ""),
      bankAccountId: inicial.bankAccountId || bankAccounts[0]?.id || "", diaVencimento: inicial.diaVencimento || "10",
      periodicidade: inicial.periodicidade === "anual" ? "anual" : "mensal",
      meses: Number(inicial.meses ?? 12),
    } : {
      clienteId: "", itens: [], cliente: "", documento: "", planoId: "", plano: "", valorMensal: "", bankAccountId: bankAccounts[0]?.id || "",
      diaVencimento: "10", periodicidade: "mensal", meses: 12,
    };
    // dataInicio: campo novo, ou derivada dos campos antigos (mês/ano) de contratos já cadastrados.
    const dataInicio = inicial ? inicioISODoContrato(inicial) : hojeISO();
    const meses = Math.max(1, comum.meses || 1);
    // dataFim: campo novo (p/ contratos antigos com término estabelecido) ou calculada por início + duração.
    const dataFim = (inicial && inicial.dataFim) || isoAddMeses(dataInicio, meses - 1);
    return { ...comum, dataInicio, dataFim };
  });
  const anual = f.periodicidade === "anual";
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const escolherPlano = (id) => {
    const p = planos.find((x) => x.id === id);
    setF((s) => ({ ...s, planoId: id, plano: p ? p.nome : s.plano, valorMensal: p && p.preco ? String(p.preco) : s.valorMensal }));
  };
  // duração (parcelas) derivada das competências de início e término — o término manda.
  const mesesCalc = anual ? 1 : Math.max(1, compDeISO(f.dataFim) - compDeISO(f.dataInicio) + 1);
  const fimInvalido = !anual && compDeISO(f.dataFim) < compDeISO(f.dataInicio);
  const valido = f.cliente.trim() && f.plano.trim() && +f.valorMensal > 0 && (MODO_REAL || f.bankAccountId) && f.dataInicio && !fimInvalido;
  const compIni = compDeISO(f.dataInicio);
  const compFim = anual ? compIni + 11 : compIni + mesesCalc - 1;
  // mudar o início mantém a duração atual (recalcula o término)
  const mudarInicio = (iso) => setF((s) => ({ ...s, dataInicio: iso, dataFim: s.periodicidade === "anual" ? iso : isoAddMeses(iso, Math.max(1, s.meses || 1) - 1) }));
  // mudar a duração recalcula o término a partir do início
  const mudarDuracao = (n) => { const m = Math.max(1, Math.min(600, Math.floor(Number(n) || 1))); setF((s) => ({ ...s, meses: m, dataFim: isoAddMeses(s.dataInicio, m - 1) })); };
  // mudar o término (editável) redefine a duração em parcelas
  const mudarFim = (iso) => setF((s) => ({ ...s, dataFim: iso, meses: Math.max(1, compDeISO(iso) - compDeISO(s.dataInicio) + 1) }));
  const totalItens = f.itens.reduce((s, it) => s + Math.round(it.quantidade * it.valorUnitario * 100), 0) / 100;

  return (
    <>
      <SelecionarCliente clientes={clientes} value={f.clienteId} onChange={c => setF({ ...f, clienteId: c?.id || "", cliente: c?.nome || "", documento: c?.cnpj || "" })} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Cliente"><input aria-label="Nome do cliente no contrato" readOnly={!!f.clienteId} value={f.cliente} onChange={set("cliente")} style={inp} placeholder="Nome / razão social" /></Field>
        <Field label="CPF / CNPJ"><input aria-label="Documento do cliente no contrato" readOnly={!!f.clienteId} value={f.documento} onChange={set("documento")} style={inp} placeholder="000.000.000-00" /></Field>
      </div>
      {planos.length > 0 && (
        <Field label="Vincular a um plano cadastrado">
          <select value={f.planoId} onChange={(e) => escolherPlano(e.target.value)} style={inp}>
            <option value="">— sem plano (personalizado) —</option>
            {planos.map((p) => <option key={p.id} value={p.id}>{p.nome}{p.preco ? ` · ${fmt(p.preco)}/mês` : ""}</option>)}
          </select>
        </Field>
      )}
      <Field label="Contrato / plano"><input value={f.plano} onChange={set("plano")} style={inp} placeholder="Ex: Sala Privativa 12" /></Field>
      <fieldset style={{ border: `1px solid ${C.border}`, borderRadius: 12, padding: 12, marginBottom: 14 }}>
        <legend>Serviços contratados</legend>
        <input type="search" aria-label="Buscar serviço" placeholder="Buscar serviço" value={buscaItem} onChange={e => setBuscaItem(e.target.value)} style={{ ...inp, marginBottom: 8 }} />
        <div style={{ maxHeight: 180, overflowY: "auto" }}>
        {planos.filter(it => it.id !== f.planoId && (f.itens.some(x => x.catalogoId === it.id) || it.nome.toLocaleLowerCase().includes(buscaItem.toLocaleLowerCase()))).map(it => {
          const escolhido = f.itens.find(x => x.catalogoId === it.id);
          return <div key={it.id} style={{ padding: "8px 0" }}>
            <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={!!escolhido} onChange={e => setF({ ...f, itens: e.target.checked ? [...f.itens, { catalogoId: it.id, nome: it.nome, tipo: it.tipo, quantidade: 1, valorUnitario: Number(it.preco) || 0 }] : f.itens.filter(x => x.catalogoId !== it.id) })} />{it.nome} · {fmt(it.preco || 0)}</label>
            {escolhido && <input type="number" aria-label={`Quantidade de ${it.nome}`} min="1" max="999" step="1" value={escolhido.quantidade} style={{ ...inp, width: 100, marginTop: 6 }} onChange={e => setF({ ...f, itens: f.itens.map(x => x.catalogoId === it.id ? { ...x, quantidade: Math.max(1, Math.min(999, Math.floor(Number(e.target.value) || 1))) } : x) })} />}
          </div>;
        })}
        </div>
        {!planos.length && <p>Cadastre os serviços em Planos e serviços para selecioná-los aqui.</p>}
        {!!f.itens.length && <><p>Soma dos itens: {fmt(totalItens)}. O valor mensal abaixo é o valor final do contrato, incluindo o plano.</p><Btn variant="ghost" onClick={() => setF({ ...f, valorMensal: String(totalItens) })}>Usar soma dos itens como valor mensal</Btn></>}
      </fieldset>
      <Field label="Cobrança">
        <select
          value={f.periodicidade}
          onChange={(e) => setF((s) => ({ ...s, periodicidade: e.target.value, meses: e.target.value === "anual" ? 1 : (s.meses > 1 ? s.meses : 12) }))}
          style={inp}
        >
          <option value="mensal">Mensal · 1 parcela por mês</option>
          <option value="anual">Anual · 1 parcela por ano</option>
        </select>
      </Field>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label={anual ? "Valor anual (R$)" : "Valor mensal (R$)"}><input type="number" min="0" step="0.01" value={f.valorMensal} onChange={set("valorMensal")} style={inp} placeholder="0,00" /></Field>
        <Field label="Dia de vencimento"><input value={f.diaVencimento} onChange={set("diaVencimento")} style={inp} placeholder="10" /></Field>
      </div>
      {!MODO_REAL && (
        <Field label="Conta emissora dos boletos">
          <select value={f.bankAccountId} onChange={set("bankAccountId")} style={inp}>
            {bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.apelido} · {b.tipo === "franqueador" ? "Franqueador" : "Franqueado"}</option>)}
          </select>
        </Field>
      )}
      {anual ? (
        <Field label="Início do contrato (competência da cobrança)">
          <input type="date" value={f.dataInicio} onChange={(e) => mudarInicio(e.target.value)} style={inp} />
        </Field>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="Início do contrato">
              <input type="date" value={f.dataInicio} onChange={(e) => mudarInicio(e.target.value)} style={inp} />
            </Field>
            <Field label="Duração (meses)">
              <input type="number" min="1" max="600" value={f.meses} onChange={(e) => mudarDuracao(e.target.value)} style={inp} />
            </Field>
          </div>
          <Field label="Término do contrato (editável)">
            <input type="date" value={f.dataFim} min={f.dataInicio} onChange={(e) => mudarFim(e.target.value)} style={inp} />
          </Field>
          {fimInvalido && <p style={{ fontSize: 12, color: C.red, marginTop: -6, marginBottom: 10 }}>O término não pode ser antes do início.</p>}
        </>
      )}
      <div style={{ fontSize: 12, color: C.text3, background: C.cafePale, borderRadius: 9, padding: "9px 12px", marginBottom: 14, display: "flex", alignItems: "center", gap: 7 }}>
        <Barcode size={14} color={C.cafe} /> {inicial
          ? "As parcelas pagas e as competências anteriores à atual serão preservadas. As previsões futuras serão recalculadas."
          : anual
            ? <>{MODO_REAL ? "Provisiona" : "Emite"} {MODO_REAL ? "1 parcela anual" : "1 boleto anual"} na competência de {compRotulo(compIni)}.</>
            : <>{MODO_REAL ? "Provisiona" : "Emite"} {mesesCalc} {MODO_REAL ? "parcelas" : "boletos"} ({compRotulo(compIni)}–{compRotulo(compFim)}), 1 por mês.{compFim >= (ANO_ATUAL + 1) * 12 ? " Atravessa a virada do ano sem interromper em dezembro." : ""}</>}
      </div>
      <Btn disabled={!valido} style={{ width: "100%", justifyContent: "center", opacity: valido ? 1 : 0.5 }} onClick={() => {
        if (!valido) return;
        const ini = ymdDe(f.dataInicio);
        onSalvar({
          ...f, valorMensal: +f.valorMensal,
          mesInicial: ini.m, anoInicial: ini.y, diaInicial: ini.d,
          meses: mesesCalc,
          dataInicio: f.dataInicio, dataFim: anual ? f.dataInicio : f.dataFim,
        });
      }}>
        {inicial ? <Edit3 size={16} /> : <FileSignature size={16} />} {inicial ? "Salvar alterações" : MODO_REAL ? "Criar contrato" : "Criar contrato e emitir boletos"}
      </Btn>
    </>
  );
}

function RenovarForm({ contrato, onSalvar }) {
  const [valorMensal, setValor] = useState(contrato.valorMensal);
  const [meses, setMeses] = useState(12);
  return (
    <>
      <div style={{ fontSize: 13, color: C.text3, marginBottom: 14 }}>
        Contrato de <b>{contrato.cliente}</b> ({contrato.plano}) chegou ao fim. Defina o novo valor e o prazo para reativar a cobrança.
      </div>
      <Field label="Novo valor mensal (R$)">
        <input type="number" min="0" step="0.01" value={valorMensal} onChange={(e) => setValor(+e.target.value)} style={inp} />
        {valorMensal !== contrato.valorMensal && (
          <div style={{ fontSize: 11.5, color: valorMensal > contrato.valorMensal ? C.green : C.red, marginTop: 5 }}>
            {valorMensal > contrato.valorMensal ? "▲" : "▼"} antes {fmt(contrato.valorMensal)}
          </div>
        )}
      </Field>
      <Field label="Novo prazo (meses)">
        <input type="number" min="1" max="12" value={meses} onChange={(e) => setMeses(Math.max(1, Math.min(12, +e.target.value)))} style={inp} />
      </Field>
      <Btn style={{ width: "100%", justifyContent: "center" }} onClick={() => onSalvar({ valorMensal: +valorMensal, meses: +meses })}>
        <RefreshCw size={16} /> {MODO_REAL ? "Renovar e provisionar as parcelas" : "Renovar e emitir novos boletos"}
      </Btn>
    </>
  );
}

// ===== EXTRATO (por conta, com saldo corrente) =============================
function Extrato({ contas, lancamentos, onAbrir, onEditar, onDuplicar, onExcluir, onRemoverImportados }) {
  const pad2 = (n) => String(n).padStart(2, "0");
  const ultimoDiaDoMes = (y, m) => new Date(y, m + 1, 0).getDate();
  const isoDia = (y, m, d) => `${y}-${pad2(m + 1)}-${pad2(d)}`;
  const mesPeriodo = (y, m) => [isoDia(y, m, 1), isoDia(y, m, ultimoDiaDoMes(y, m))];

  const [de, setDe] = useState(() => mesPeriodo(ANO_ATUAL, MES_ATUAL)[0]);
  const [ate, setAte] = useState(() => mesPeriodo(ANO_ATUAL, MES_ATUAL)[1]);
  const [contaSel, setContaSel] = useState("todos"); // "todos" (todos os bancos) ou id da conta
  const [busca, setBusca] = useState("");
  const [tipoFiltro, setTipoFiltro] = useState("todos"); // todos | entradas | saidas
  const [maisFiltros, setMaisFiltros] = useState(false);
  const [denso, setDenso] = useState(false);

  if (!contas.length) return <Card><Empty icon={Wallet} title="Nenhuma conta" sub="Cadastre uma conta em Bancos." /></Card>;

  const todos = contaSel === "todos";
  const contasEscopo = todos ? contas : contas.filter((c) => c.id === contaSel);
  const idsEscopo = new Set(contasEscopo.map((c) => c.id));
  const contaDe = (id) => contas.find((c) => c.id === id);
  const nomeConta = (id) => { const c = contaDe(id); return c ? (c.banco || c.apelido || "—") : "—"; };

  // Data do EVENTO DE CAIXA: para um lançamento pago, é a data do pagamento
  // (regime de caixa) — não a competência. É o que a operação pediu: conta
  // vencida paga neste mês tem que aparecer no caixa deste mês. Fallback para
  // a competência (dia 1) quando nenhuma data é derivável, para não sumir com
  // um movimento que já é dinheiro pago.
  const caixaDoLanc = (l) => dataCaixa(l) || { ano: anoDoLancamento(l), mes: Number(l.mes) || 0, dia: 1, date: new Date(anoDoLancamento(l), Number(l.mes) || 0, 1) };
  const dataDoLanc = (l) => caixaDoLanc(l).date;
  const dataBRdoLanc = (l) => { const c = caixaDoLanc(l); return `${pad2(c.dia)}/${pad2(c.mes + 1)}/${c.ano}`; };
  const deD = new Date(`${de}T00:00:00`), ateD = new Date(`${ate}T23:59:59`);
  const periodoLabel = `${de.split("-").reverse().join("/")} a ${ate.split("-").reverse().join("/")}`;

  // Saldo de caixa = saldo inicial das contas do escopo + lançamentos PAGOS.
  const pagos = lancamentos.filter((l) => idsEscopo.has(l.contaId) && l.status === "pago");
  const saldoInicial = contasEscopo.reduce((s, c) => s + (c.saldo || 0), 0);
  const antes = pagos.filter((l) => dataDoLanc(l) < deD).reduce((s, l) => s + (l.tipo === "entrada" ? l.valor : -l.valor), 0);
  const saldoAbertura = saldoInicial + antes;
  const movs = pagos.filter((l) => { const dl = dataDoLanc(l); return dl >= deD && dl <= ateD; })
    .slice().sort((a, b) => (dataDoLanc(a) - dataDoLanc(b)) || (diaDe(a.data) - diaDe(b.data)));
  let run = saldoAbertura;
  const linhas = movs.map((l) => { run += l.tipo === "entrada" ? l.valor : -l.valor; return { ...l, saldoCorrente: run, contaNome: nomeConta(l.contaId) }; });
  const saldoFimPeriodo = run;
  // Vendo todas as contas, transferência não é entrada nem saída; vendo uma conta, é.
  const paraTotais = (lista) => (todos ? semTransferencias(lista) : lista);
  const totalEntradas = paraTotais(movs).reduce((s, l) => s + (l.tipo === "entrada" ? l.valor : 0), 0);
  const totalSaidas = paraTotais(movs).reduce((s, l) => s + (l.tipo === "saida" ? l.valor : 0), 0);
  const saldoAtual = contasEscopo.reduce((s, c) => s + saldoAtualConta(c, lancamentos), 0);
  const previstos = lancamentos.filter((l) => idsEscopo.has(l.contaId) && l.status === "previsto");
  const qtdImportados = lancamentos.filter((l) => idsEscopo.has(l.contaId) && l.origem === "importacao").length;

  // Filtros de EXIBIÇÃO (busca, tipo) — não mexem no saldo corrido.
  const termo = busca.trim().toLowerCase();
  const visiveis = linhas.filter((l) =>
    (tipoFiltro === "todos" || l.tipo === (tipoFiltro === "entradas" ? "entrada" : "saida")) &&
    (!termo || `${l.descricao || ""} ${l.categoria || ""} ${l.subcategoria || ""} ${l.contaNome} ${l.valor}`.toLowerCase().includes(termo)));
  const filtroExib = tipoFiltro !== "todos" || !!termo;
  const fEntradas = paraTotais(visiveis).reduce((s, l) => s + (l.tipo === "entrada" ? l.valor : 0), 0);
  const fSaidas = paraTotais(visiveis).reduce((s, l) => s + (l.tipo === "saida" ? l.valor : 0), 0);

  const desfazerImport = async () => {
    if (!qtdImportados || todos) return;
    const c = contaDe(contaSel);
    if (!await confirmar(`Remover ${qtdImportados} lançamento(s) IMPORTADO(S) da conta "${c?.banco}"?\n\nOs digitados à mão NÃO são afetados. Esta ação não pode ser desfeita.`)) return;
    const n = onRemoverImportados && onRemoverImportados(contaSel);
    if (n != null) avisar.sucesso(`${n} lançamento(s) importado(s) removido(s).`);
  };
  const limpar = () => { const [d0, d1] = mesPeriodo(ANO_ATUAL, MES_ATUAL); setDe(d0); setAte(d1); setContaSel("todos"); setBusca(""); setTipoFiltro("todos"); };

  const padLinha = denso ? "7px 16px" : "11px 16px";
  // colunas: data · entrada · saída · saldo · descrição · banco/caixa · status · ações
  const col = "84px 100px 100px 112px minmax(190px,1fr) 118px 72px 128px";
  const Cel = ({ children, style }) => <div style={{ fontSize: 13, minWidth: 0, ...style }}>{children}</div>;
  const AcaoBtn = ({ title, onClick, cor, children }) => (
    <button type="button" title={title} aria-label={title} onClick={(e) => { e.stopPropagation(); onClick(); }} className="cw-btn"
      style={{ width: 28, height: 28, display: "grid", placeItems: "center", borderRadius: 7, border: `1px solid ${C.border}`, background: C.white, color: cor || C.text3 }}>{children}</button>
  );

  return (
    <>
      {/* barra de filtros: mês · de/até · banco/caixa · busca */}
      <Card style={{ padding: 14, marginBottom: 14 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
          <Field label="Mês"><input type="month" value={de.slice(0, 7)} onChange={(e) => { if (!e.target.value) return; const [y, m] = e.target.value.split("-").map(Number); const [d0, d1] = mesPeriodo(y, m - 1); setDe(d0); setAte(d1); }} style={{ ...inp, width: "auto" }} /></Field>
          <Field label="De"><input type="date" value={de} max={ate} onChange={(e) => e.target.value && setDe(e.target.value)} style={{ ...inp, width: "auto" }} /></Field>
          <Field label="Até"><input type="date" value={ate} min={de} onChange={(e) => e.target.value && setAte(e.target.value)} style={{ ...inp, width: "auto" }} /></Field>
          <Field label="Banco / caixa">
            <select value={contaSel} onChange={(e) => setContaSel(e.target.value)} style={{ ...inp, width: "auto" }}>
              <option value="todos">Todos</option>
              {contas.map((c) => <option key={c.id} value={c.id}>{c.banco}{c.apelido ? ` · ${c.apelido}` : ""}</option>)}
            </select>
          </Field>
          <Field label="Busca" style={{ flex: 1, minWidth: 200 }}>
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Descrição, categoria ou valor (ex: 1500)…" style={{ ...inp, width: "100%" }} />
          </Field>
          <Btn variant="ghost" onClick={() => setMaisFiltros((v) => !v)}><SlidersHorizontal size={15} /> Mais filtros</Btn>
          <Btn variant="ghost" onClick={limpar} style={{ color: C.text3 }}><X size={15} /> Limpar filtros</Btn>
        </div>
        {maisFiltros && (
          <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", marginTop: 12, paddingTop: 12, borderTop: `1px solid ${C.border2}` }}>
            <span style={{ fontSize: 12, color: C.text3, fontWeight: 600 }}>Tipo:</span>
            <div style={{ display: "flex", background: C.cream, borderRadius: 9, padding: 3, gap: 2 }}>
              {[["todos", "Todos"], ["entradas", "Entradas"], ["saidas", "Saídas"]].map(([v, lb]) => (
                <button key={v} onClick={() => setTipoFiltro(v)} className="cw-btn"
                  style={{ padding: "6px 12px", borderRadius: 7, fontSize: 12.5, fontWeight: 600, border: "none", background: tipoFiltro === v ? C.white : "transparent", color: tipoFiltro === v ? C.cafe : C.text3, boxShadow: tipoFiltro === v ? "0 1px 3px rgba(0,0,0,.08)" : "none" }}>{lb}</button>
              ))}
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: C.text2, cursor: "pointer" }}>
              <input type="checkbox" checked={denso} onChange={(e) => setDenso(e.target.checked)} /> Compacto
            </label>
            {!todos && qtdImportados > 0 && (
              <Btn variant="ghost" onClick={desfazerImport} style={{ color: C.red }}><Trash2 size={15} /> Desfazer importação ({qtdImportados})</Btn>
            )}
          </div>
        )}
      </Card>

      <Card style={{ padding: 0, overflow: "hidden" }}>
        {/* cabeçalho: escopo + saldo */}
        <div style={{ padding: "14px 16px", borderBottom: `1px solid ${C.border2}`, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ fontFamily: serif, fontSize: 18 }}>{todos ? "Todos os bancos e caixas" : nomeConta(contaSel)}</div>
            <div style={{ fontSize: 12, color: C.text3 }}>Fluxo de caixa · {periodoLabel} · saldo inicial {fmt(saldoInicial)}</div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            <Btn variant="soft" disabled={visiveis.length === 0} onClick={() => exportarExtratoExcel({
              contaNome: todos ? "Todos os bancos" : nomeConta(contaSel), periodoLabel,
              saldoInicial, saldoAnterior: saldoAbertura, saldoFim: saldoFimPeriodo,
              linhas: filtroExib ? visiveis : linhas,
              totalEntradas: filtroExib ? fEntradas : totalEntradas, totalSaidas: filtroExib ? fSaidas : totalSaidas,
              comSaldo: !filtroExib,
              filtroLabel: filtroExib ? [tipoFiltro === "entradas" ? "só entradas" : tipoFiltro === "saidas" ? "só saídas" : "", termo ? `"${busca.trim()}"` : ""].filter(Boolean).join(" · ") : "",
            }).catch((e) => avisar.erro("Não foi possível exportar: " + (e?.message || e)))}
              style={{ opacity: visiveis.length === 0 ? 0.5 : 1 }} title="Exportar o fluxo para Excel">
              <Download size={15} /> Exportar Excel
            </Btn>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: 11, color: C.text3 }}>Saldo atual{todos ? " (todos)" : ""}</div>
              <div style={{ fontFamily: serif, fontSize: 22, color: saldoAtual >= 0 ? C.teal : C.red }}>{fmt(saldoAtual)}</div>
            </div>
          </div>
        </div>

        <div style={{ overflowX: "auto" }}>
          <div style={{ minWidth: 920 }}>
            {/* cabeçalho de colunas */}
            <div style={{ display: "grid", gridTemplateColumns: col, gap: 8, padding: "10px 16px", background: C.cream, fontSize: 11, fontWeight: 700, color: C.text3, letterSpacing: 0.3 }}>
              <div>DATA</div>
              <div style={{ textAlign: "right" }}>ENTRADA</div>
              <div style={{ textAlign: "right" }}>SAÍDA</div>
              <div style={{ textAlign: "right" }}>SALDO</div>
              <div>DESCRIÇÃO</div>
              <div>BANCO / CAIXA</div>
              <div>STATUS</div>
              <div style={{ textAlign: "right" }}>AÇÕES</div>
            </div>

            {/* saldo de abertura do período */}
            <div style={{ display: "grid", gridTemplateColumns: col, gap: 8, padding: "11px 16px", borderBottom: `1px solid ${C.border2}`, background: C.cream2 }}>
              <Cel style={{ color: C.text4 }}>abertura</Cel>
              <Cel /><Cel />
              <Cel style={{ textAlign: "right", fontWeight: 700 }}>{fmt(saldoAbertura)}</Cel>
              <Cel style={{ color: C.text3, fontStyle: "italic" }}>Saldo de abertura do período</Cel>
              <Cel /><Cel /><Cel />
            </div>

            {visiveis.map((l) => (
              <div key={l.id} onClick={() => onAbrir && onAbrir(l)} title="Ver lançamento" style={{ display: "grid", gridTemplateColumns: col, gap: 8, padding: padLinha, borderBottom: `1px solid ${C.border2}`, alignItems: "center", cursor: "pointer" }}>
                <Cel style={{ color: C.text3 }}>{dataBRdoLanc(l)}</Cel>
                <Cel style={{ textAlign: "right", color: C.green, fontWeight: 600 }}>{l.tipo === "entrada" ? `+ ${fmt(l.valor)}` : ""}</Cel>
                <Cel style={{ textAlign: "right", color: C.red, fontWeight: 600 }}>{l.tipo === "saida" ? `- ${fmt(l.valor)}` : ""}</Cel>
                <Cel style={{ textAlign: "right", fontWeight: 600 }}>{fmt(l.saldoCorrente)}</Cel>
                <Cel>
                  <div style={{ fontWeight: 600, color: C.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{l.descricao || l.categoria}</div>
                  <div style={{ fontSize: 11, color: C.text4, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{l.categoria}{l.subcategoria ? ` › ${l.subcategoria}` : ""}</div>
                </Cel>
                <Cel><span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12.5, color: C.text2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}><Landmark size={13} color={C.text3} /> {l.contaNome}</span></Cel>
                <Cel><Badge color={C.green} bg={C.greenPale}>Pago</Badge></Cel>
                <Cel style={{ display: "flex", gap: 5, justifyContent: "flex-end" }}>
                  <AcaoBtn title="Ver" onClick={() => onAbrir && onAbrir(l)}><Eye size={14} /></AcaoBtn>
                  <AcaoBtn title="Editar" onClick={() => onEditar && onEditar(l)}><Edit3 size={14} /></AcaoBtn>
                  <AcaoBtn title="Duplicar" onClick={() => onDuplicar && onDuplicar(l)}><Copy size={14} /></AcaoBtn>
                  <AcaoBtn title="Excluir" cor={C.red} onClick={() => onExcluir && onExcluir(l)}><X size={14} /></AcaoBtn>
                </Cel>
              </div>
            ))}

            {visiveis.length === 0 && (
              <div style={{ padding: 24, textAlign: "center", fontSize: 13, color: C.text4 }}>
                {filtroExib
                  ? "Nenhum lançamento com esse filtro. Ajuste a busca, o tipo ou o período."
                  : `Nenhuma movimentação paga em ${periodoLabel}${todos ? "" : " nesta conta"}. Troque o período ou o banco acima.`}
              </div>
            )}

            {/* totais (respeita o filtro de exibição) */}
            {visiveis.length > 0 && (
              <div style={{ display: "grid", gridTemplateColumns: col, gap: 8, padding: "12px 16px", borderTop: `1px solid ${C.border2}`, background: "#fff", fontWeight: 700 }}>
                <Cel style={{ color: C.text4 }}>Totais</Cel>
                <Cel style={{ textAlign: "right", color: C.green }}>{fmt(fEntradas)}</Cel>
                <Cel style={{ textAlign: "right", color: C.red }}>{fmt(fSaidas)}</Cel>
                <Cel style={{ textAlign: "right", color: (fEntradas - fSaidas) >= 0 ? C.teal : C.red }}>{fmt(fEntradas - fSaidas)}</Cel>
                <Cel style={{ color: C.text3, fontStyle: "italic" }}>{visiveis.length} lançamento(s) · entradas − saídas</Cel>
                <Cel /><Cel /><Cel />
              </div>
            )}

            {/* saldo ao fim do período */}
            <div style={{ display: "grid", gridTemplateColumns: col, gap: 8, padding: "13px 16px", background: C.cream, fontWeight: 700 }}>
              <Cel /><Cel /><Cel />
              <Cel style={{ textAlign: "right", fontFamily: serif, fontSize: 16, color: saldoFimPeriodo >= 0 ? C.teal : C.red }}>{fmt(saldoFimPeriodo)}</Cel>
              <Cel style={{ fontFamily: serif, fontSize: 15 }}>Saldo ao fim do período</Cel>
              <Cel /><Cel /><Cel />
            </div>
          </div>
        </div>
      </Card>

      {previstos.length > 0 && (
        <Card style={{ marginTop: 16, padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", borderBottom: `1px solid ${C.border2}`, fontSize: 13, fontWeight: 700, color: C.text3 }}>
            LANÇAMENTOS PREVISTOS (não entram no saldo){todos ? " · todos os bancos" : ""}
          </div>
          {previstos.map((l, i) => (
            <div key={l.id} onClick={() => onAbrir && onAbrir(l)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 16px", borderBottom: i < previstos.length - 1 ? `1px solid ${C.border2}` : "none", cursor: "pointer" }}>
              <Badge color={C.amber} bg={C.amberPale}>{dataBRdoLanc(l)}</Badge>
              <div style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>{l.descricao}<span style={{ fontWeight: 400, color: C.text4 }}> · {nomeConta(l.contaId)}</span></div>
              <div style={{ fontFamily: serif, color: l.tipo === "entrada" ? C.green : C.red }}>
                {l.tipo === "entrada" ? "+" : "−"} {fmt(l.valor)}
              </div>
            </div>
          ))}
        </Card>
      )}
    </>
  );
}

// ===== DRE =================================================================
const TRIMESTRES = [
  { label: "1º tri (Jan–Mar)", meses: [0, 1, 2] },
  { label: "2º tri (Abr–Jun)", meses: [3, 4, 5] },
  { label: "3º tri (Jul–Set)", meses: [6, 7, 8] },
  { label: "4º tri (Out–Dez)", meses: [9, 10, 11] },
];

function calcDRE(lancs, categorias) {
  const sec = {};
  // Cada seção agrega por CATEGORIA (nível do meio) → SUBCATEGORIA.
  SECOES.forEach((s) => (sec[s.key] = { total: 0, cats: {} }));
  // Pré-popula TODA a estrutura do plano de contas (categorias + subcategorias)
  // zerada — assim o DRE exibe o plano completo mesmo sem lançamentos.
  categorias.forEach((c) => {
    const b = sec[c.secao];
    if (!b) return;
    const cg = (b.cats[c.nome] ||= { total: 0, subs: {} });
    (c.subs || []).forEach((s) => { if (!(s in cg.subs)) cg.subs[s] = 0; });
  });
  semTransferencias(lancs).forEach((l) => {
    const cat = categorias.find((c) => c.nome === l.categoria);
    // Fallback: se a categoria do lançamento não existe mais no plano (ex.: era o
    // nome de uma seção — default antigo, substituído por categorias novas),
    // mapeia pela SEÇÃO de mesmo nome; só então cai no tipo.
    const secaoPeloNome = SECOES.find((s) => s.label === l.categoria);
    const key = cat?.secao || secaoPeloNome?.key || (l.tipo === "entrada" ? "receita_bruta" : "despesa_operacional");
    const b = sec[key] || sec.despesa_operacional;
    const abaixoLinha = key === "movimentacao" || key === "investimentos";
    const signed = abaixoLinha ? (l.tipo === "entrada" ? l.valor : -l.valor) : l.valor;
    b.total += signed;
    const cg = (b.cats[l.categoria || "—"] ||= { total: 0, subs: {} });
    cg.total += signed;
    const s = l.subcategoria || "—";
    cg.subs[s] = (cg.subs[s] || 0) + signed;
  });
  const rb = sec.receita_bruta.total;
  const trib = sec.tributos.total;
  const recLiq = rb - trib;
  const cd = sec.custo_direto.total;
  const lucroBruto = recLiq - cd;
  const dop = sec.despesa_operacional.total;
  const lucroLiq = lucroBruto - dop;
  return { sec, rb, trib, recLiq, cd, lucroBruto, dop, lucroLiq, inv: sec.investimentos.total, mov: sec.movimentacao.total };
}

function DRE({ lancamentos, categorias }) {
  const [regime, setRegime] = useState("competencia");
  const [visao, setVisao] = useState("ano"); // abre no ano todo (senão o mês atual pode estar vazio)
  const [mesSel, setMesSel] = useState(MES_ATUAL);
  const [anoSel, setAnoSel] = useState(ANO_ATUAL);
  const [triSel, setTriSel] = useState(1);

  const porRegime = (l) => (regime === "caixa" ? l.status === "pago" : true);
  // No regime de CAIXA o lançamento é alocado pelo mês/ano do PAGAMENTO
  // (quando o dinheiro entrou/saiu); em COMPETÊNCIA, pelo mês/ano do lançamento.
  const mesAnoRegime = (l) => {
    if (regime === "caixa") { const c = dataCaixa(l); if (c) return { ano: c.ano, mes: c.mes }; }
    return { ano: anoDoLancamento(l), mes: Number(l.mes) || 0 };
  };
  const mesesVisao = visao === "mes" ? [mesSel] : visao === "trimestre" ? TRIMESTRES[triSel].meses : TODOS_MESES;
  const doAno = lancamentos.filter((l) => porRegime(l) && mesAnoRegime(l).ano === anoSel);
  const base = doAno.filter((l) => mesesVisao.includes(mesAnoRegime(l).mes));
  const dre = calcDRE(base, categorias);
  const margem = dre.rb > 0 ? (dre.lucroLiq / dre.rb) * 100 : 0;

  const periodoLabel =
    visao === "mes" ? `${MESES[mesSel]} de ${anoSel}` :
    visao === "trimestre" ? `${TRIMESTRES[triSel].label} · ${anoSel}` :
    visao === "ano" ? `Ano de ${anoSel}` :
    `Exercício ${anoSel} · mês a mês`;

  const exportarDRE = () => {
    const nome = `dre-${regime}-${visao}-${anoSel}-${hojeArquivo()}`;
    const regimeRot = regime === "caixa" ? "Caixa" : "Competência";
    if (visao === "mensal") {
      const cols = TODOS_MESES.map((m) => calcDRE(doAno.filter((l) => mesAnoRegime(l).mes === m), categorias));
      baixarCSV(nome, [
        { titulo: "Conta", valor: (r) => r.conta },
        ...MESES.map((m, i) => ({ titulo: m, valor: (r) => r.meses[i], tipo: "dinheiro" })),
        { titulo: "Total", valor: (r) => r.total, tipo: "dinheiro" },
      ], linhasMensalDre(cols, dre));
    } else {
      baixarCSV(nome, [
        { titulo: "Período", valor: () => periodoLabel }, { titulo: "Regime", valor: () => regimeRot },
        { titulo: "Nível", valor: (r) => ["Seção", "Categoria", "Subcategoria"][r.nivel] },
        { titulo: "Conta", valor: (r) => r.conta }, { titulo: "Valor", valor: (r) => r.valor, tipo: "dinheiro" },
      ], linhasVerticalDre(dre));
    }
  };

  const Toggle = ({ opcoes, valor, set }) => (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {opcoes.map(([id, lb]) => (
        <button key={id} onClick={() => set(id)} className="cw-btn"
          style={{ padding: "7px 12px", borderRadius: 9, fontSize: 12.5, fontWeight: 600, border: `1px solid ${valor === id ? C.cafe : C.border}`, background: valor === id ? C.cafe : C.white, color: valor === id ? "#fff" : C.text2 }}>
          {lb}
        </button>
      ))}
    </div>
  );

  const controles = (
    <div style={{ marginBottom: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 12 }}>
        <div style={{ fontFamily: serif, fontSize: 20 }}>Demonstração do Resultado (DRE)</div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <Toggle opcoes={[["competencia", "Competência"], ["caixa", "Caixa"]]} valor={regime} set={setRegime} />
          <Btn variant="ghost" onClick={exportarDRE}><Download size={15} /> Exportar Excel (CSV)</Btn>
        </div>
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <Toggle opcoes={[["mes", "Mês"], ["trimestre", "Trimestre"], ["ano", "Ano"], ["mensal", "Mensal (12 meses)"]]} valor={visao} set={setVisao} />
        {visao === "mes" && (
          <select value={mesSel} onChange={(e) => setMesSel(+e.target.value)} style={{ ...inp, width: "auto", padding: "7px 10px", fontSize: 13 }}>
            {MESES.map((m, i) => <option key={i} value={i}>{m}</option>)}
          </select>
        )}
        {visao === "trimestre" && (
          <select value={triSel} onChange={(e) => setTriSel(+e.target.value)} style={{ ...inp, width: "auto", padding: "7px 10px", fontSize: 13 }}>
            {TRIMESTRES.map((t, i) => <option key={i} value={i}>{t.label}</option>)}
          </select>
        )}
        <SeletorAno valor={anoSel} onChange={setAnoSel} anos={anosDisponiveis(lancamentos)} />
        <div style={{ marginLeft: "auto", fontSize: 13, fontWeight: 700, color: C.cafe, background: C.cafePale, padding: "6px 13px", borderRadius: 9, whiteSpace: "nowrap" }}>
          {periodoLabel}
        </div>
      </div>
    </div>
  );

  // ---- Visão mensal (matriz: linhas × meses) ----
  if (visao === "mensal") {
    const cols = TODOS_MESES.map((m) => calcDRE(doAno.filter((l) => mesAnoRegime(l).mes === m), categorias));
    const ROWS = [
      { label: "Receita Operacional Bruta", get: (d) => d.rb, t: "n" },
      { label: "(−) Tributos", get: (d) => -d.trib, t: "n" },
      { label: "= Receita Líquida", get: (d) => d.recLiq, t: "b" },
      { label: "(−) Custo Direto", get: (d) => -d.cd, t: "n" },
      { label: "= Lucro Bruto", get: (d) => d.lucroBruto, t: "b" },
      { label: "(−) Despesas Operacionais", get: (d) => -d.dop, t: "n" },
      { label: "= Lucro Líquido", get: (d) => d.lucroLiq, t: "f" },
      { label: "Investimentos/Dividendos", get: (d) => d.inv, t: "m" },
      { label: "Conta Movimentação", get: (d) => d.mov, t: "m" },
    ];
    const grid = `220px repeat(${MESES.length + 1}, minmax(74px,1fr))`;
    return (
      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ padding: 20 }}>{controles}</div>
        <div style={{ overflowX: "auto" }}>
          <div style={{ minWidth: 1240 }}>
            <div style={{ display: "grid", gridTemplateColumns: grid, background: C.cream, fontSize: 11.5, fontWeight: 700, color: C.text3 }}>
              <div style={{ padding: "10px 16px" }}>CONTA</div>
              {MESES.map((m) => <div key={m} style={{ padding: "10px 8px", textAlign: "right" }}>{m}</div>)}
              <div style={{ padding: "10px 12px", textAlign: "right" }}>TOTAL</div>
            </div>
            {ROWS.map((r) => {
              const forte = r.t === "f"; const bold = r.t === "b" || forte;
              const total = r.get(dre);
              return (
                <div key={r.label} style={{ display: "grid", gridTemplateColumns: grid, borderTop: `1px solid ${C.border2}`, background: forte ? C.cafePale : "#fff", alignItems: "center" }}>
                  <div style={{ padding: "10px 16px", fontSize: 13, fontWeight: bold ? 700 : 500, fontFamily: bold ? serif : sans }}>{r.label}</div>
                  {cols.map((d, i) => {
                    const v = r.get(d);
                    return <div key={i} style={{ padding: "10px 8px", textAlign: "right", fontSize: 12, color: r.t === "m" ? C.text3 : v < 0 ? C.red : C.text2, fontWeight: bold ? 600 : 400 }}>{v ? fmtShort(v) : "—"}</div>;
                  })}
                  <div style={{ padding: "10px 12px", textAlign: "right", fontSize: 12.5, fontWeight: 700, color: r.t === "m" ? C.text3 : total < 0 ? C.red : C.text }}>{fmtShort(total)}</div>
                </div>
              );
            })}
          </div>
        </div>
      </Card>
    );
  }

  // ---- Visão vertical (mês / trimestre / ano) ----
  // 3 níveis: SEÇÃO → categoria (só aparece quando há +de 1 por seção) → subcategoria.
  const Secao = ({ titulo, total, cats, cor, sinal }) => {
    const entries = Object.entries(cats).sort((a, b) => Math.abs(b[1].total) - Math.abs(a[1].total));
    const mostrarCategoria = entries.length > 1;
    return (
      <div style={{ marginBottom: 6 }}>
        <div style={{ display: "flex", justifyContent: "space-between", padding: "9px 0 5px", fontWeight: 700, fontSize: 13.5, borderBottom: `1px solid ${C.border2}` }}>
          <span style={{ color: cor }}>{titulo}</span>
          <span style={{ color: cor }}>{sinal}{fmt(Math.abs(total))}</span>
        </div>
        {entries.map(([catNome, cg]) => (
          <div key={catNome}>
            {mostrarCategoria && (
              <div style={{ display: "flex", justifyContent: "space-between", padding: "5px 0 2px 12px", fontSize: 13, fontWeight: 600, color: C.text2 }}>
                <span>{catNome}</span><span>{fmt(cg.total)}</span>
              </div>
            )}
            {Object.entries(cg.subs).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([s, v]) => (
              <div key={s} style={{ display: "flex", justifyContent: "space-between", padding: `3px 0 3px ${mostrarCategoria ? 26 : 14}px`, fontSize: 12.5, color: C.text3 }}>
                <span>› {s}</span><span>{fmt(v)}</span>
              </div>
            ))}
          </div>
        ))}
        {entries.length === 0 && <div style={{ padding: "4px 0 4px 14px", fontSize: 12, color: C.text4 }}>—</div>}
      </div>
    );
  };
  const Calc = ({ titulo, valor, forte }) => (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: forte ? "13px 10px" : "10px 0", borderTop: `2px solid ${forte ? C.text : C.border}`, marginTop: 6, marginBottom: forte ? 10 : 6, background: forte ? C.cafePale : "transparent", borderRadius: forte ? 10 : 0, paddingLeft: forte ? 12 : 0, paddingRight: forte ? 12 : 0 }}>
      <span style={{ fontFamily: serif, fontSize: forte ? 17 : 15 }}>{titulo}</span>
      <span style={{ fontFamily: serif, fontSize: forte ? 21 : 16, color: valor >= 0 ? C.green : C.red }}>{fmt(valor)}</span>
    </div>
  );

  return (
    <Card style={{ maxWidth: 760 }}>
      {controles}
      <Secao titulo="RECEITA OPERACIONAL BRUTA" total={dre.rb} cats={dre.sec.receita_bruta.cats} cor={C.green} sinal="+ " />
      <Secao titulo="(−) TRIBUTOS" total={dre.trib} cats={dre.sec.tributos.cats} cor={C.red} sinal="− " />
      <Calc titulo="= RECEITA LÍQUIDA" valor={dre.recLiq} />
      <Secao titulo="(−) CUSTO DIRETO" total={dre.cd} cats={dre.sec.custo_direto.cats} cor={C.red} sinal="− " />
      <Calc titulo="= LUCRO BRUTO" valor={dre.lucroBruto} />
      <Secao titulo="(−) DESPESAS OPERACIONAIS" total={dre.dop} cats={dre.sec.despesa_operacional.cats} cor={C.red} sinal="− " />
      <Calc titulo="= LUCRO LÍQUIDO" valor={dre.lucroLiq} forte />
      <div style={{ textAlign: "right", fontSize: 12.5, color: C.text3, marginBottom: 18 }}>
        Margem líquida: <b style={{ color: dre.lucroLiq >= 0 ? C.green : C.red }}>{margem.toFixed(1)}%</b>
      </div>
      <Secao titulo="INVESTIMENTOS / DIVIDENDOS (não afeta o resultado)" total={dre.inv} cats={dre.sec.investimentos.cats} cor={C.text3} sinal="" />
      <Secao titulo="CONTA MOVIMENTAÇÃO (não afeta o resultado)" total={dre.mov} cats={dre.sec.movimentacao.cats} cor={C.text3} sinal="" />
    </Card>
  );
}

// ===== CATEGORIAS ==========================================================
function Categorias({ categorias, lancamentos = [], store }) {
  const [modal, setModal] = useState(null);
  const [reclOpen, setReclOpen] = useState(false);
  const corSecao = (k) => (k === "receita_bruta" ? C.green : (k === "movimentacao" || k === "investimentos") ? C.text3 : C.red);

  // Categorias usadas em lançamentos que NÃO existem mais no plano (órfãs) —
  // continuam aparecendo no DRE até serem reclassificadas.
  const nomesPlano = new Set(categorias.map((c) => c.nome));
  const orfasMap = {};
  lancamentos.forEach((l) => { if (l.categoria && !nomesPlano.has(l.categoria)) orfasMap[l.categoria] = (orfasMap[l.categoria] || 0) + 1; });
  const orfas = Object.entries(orfasMap);

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
        <div style={{ fontSize: 13, color: C.text3, maxWidth: 620 }}>3 níveis: <b>Seção</b> (grupo do DRE) → <b>Categoria</b> → <b>Subcategoria</b>. Crie várias categorias por seção — ex.: em <i>Custo Direto</i>: Cafeteria e Coworking; em <i>Despesas Operacionais</i>: Administrativas, Comerciais, Financeiras.</div>
        <Btn onClick={() => setModal({})}><Plus size={16} /> Nova categoria</Btn>
      </div>

      {orfas.length > 0 && (
        <div style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", background: `${C.amber}14`, color: C.amber, borderRadius: 10, padding: "10px 12px", fontSize: 12.5, marginBottom: 14 }}>
          <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <AlertCircle size={15} /> {orfas.length} categoria(s) usada(s) em lançamentos não estão mais no plano ({orfas.map(([n, c]) => `${n} (${c})`).join(", ")}). Por isso ainda aparecem no DRE.
          </span>
          <button onClick={() => setReclOpen(true)} className="cw-btn" style={{ fontWeight: 600, fontSize: 12.5, color: "#fff", background: C.cafe, borderRadius: 9, padding: "7px 12px", whiteSpace: "nowrap" }}>Reclassificar</button>
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }} className="cw-grid-stack">
        {SECOES.map((s) => {
          const cats = categorias.filter((c) => c.secao === s.key);
          if (cats.length === 0) return null;
          return <Coluna key={s.key} titulo={s.label} cor={corSecao(s.key)} cats={cats} store={store} />;
        })}
      </div>

      {modal && (
        <Modal title="Nova categoria" onClose={() => setModal(null)}>
          <CategoriaForm onSave={(d) => { store.addCategoria(d); setModal(null); }} />
        </Modal>
      )}
      {reclOpen && (
        <ReclassificarModal
          orfas={orfas}
          categorias={categorias}
          onClose={() => setReclOpen(false)}
          onAplicar={(pares) => {
            // pares: [{ de: nomeOrfao, para: nomeAlvo }]
            const alvoPorOrfa = Object.fromEntries(pares.filter((p) => p.para).map((p) => [p.de, p.para]));
            lancamentos.forEach((l) => {
              const para = alvoPorOrfa[l.categoria];
              if (para) store.updateLancamento(l.id, { categoria: para });
            });
            setReclOpen(false);
          }}
        />
      )}
    </>
  );
}

// Remaneja lançamentos cuja categoria saiu do plano para uma categoria atual.
function ReclassificarModal({ orfas, categorias, onClose, onAplicar }) {
  const [mapa, setMapa] = useState({}); // orfaNome -> alvoNome
  // Sugere alvos da mesma seção (via SECOES label) quando possível.
  const secaoDaOrfa = (nome) => SECOES.find((s) => s.label === nome)?.key;
  const alvosPara = (orfaNome) => {
    const sk = secaoDaOrfa(orfaNome);
    const daSecao = categorias.filter((c) => c.secao === sk);
    return (daSecao.length ? daSecao : categorias);
  };
  return (
    <Modal title="Reclassificar lançamentos" onClose={onClose} maxWidth={560}>
      <div style={{ fontSize: 13, color: C.text2, marginBottom: 14 }}>
        Essas categorias não existem mais no plano, mas há lançamentos usando-as. Escolha para qual categoria atual mover cada uma — todos os lançamentos daquela categoria vão junto.
      </div>
      {orfas.map(([nome, count]) => (
        <div key={nome} style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", gap: 10, alignItems: "center", marginBottom: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>{nome} <span style={{ color: C.text3, fontWeight: 400 }}>({count})</span></div>
          <div style={{ color: C.text3 }}>→</div>
          <select value={mapa[nome] || ""} onChange={(e) => setMapa({ ...mapa, [nome]: e.target.value })} style={inp}>
            <option value="">— manter como está —</option>
            {alvosPara(nome).map((c) => <option key={c.id} value={c.nome}>{c.nome}</option>)}
          </select>
        </div>
      ))}
      <Btn style={{ width: "100%", justifyContent: "center", marginTop: 6 }}
        onClick={() => onAplicar(orfas.map(([nome]) => ({ de: nome, para: mapa[nome] })))}>
        <Check size={16} /> Aplicar reclassificação
      </Btn>
    </Modal>
  );
}

function Coluna({ titulo, cor, cats, store }) {
  return (
    <Card style={{ padding: 0, overflow: "hidden" }}>
      <div style={{ padding: "14px 18px", borderBottom: `1px solid ${C.border2}`, fontFamily: serif, fontSize: 18, color: cor }}>{titulo}</div>
      {cats.length === 0 ? (
        <Empty icon={Tags} title="Sem categorias" sub="Adicione uma categoria." />
      ) : (
        cats.map((c, i) => <CategoriaCard key={c.id} c={c} last={i === cats.length - 1} store={store} />)
      )}
    </Card>
  );
}

function CategoriaCard({ c, last, store }) {
  const [novaSub, setNovaSub] = useState("");
  const addSub = () => {
    const s = novaSub.trim();
    if (s && !c.subs.includes(s)) store.updateCategoria(c.id, { subs: [...c.subs, s] });
    setNovaSub("");
  };
  const removeSub = (s) => store.updateCategoria(c.id, { subs: c.subs.filter((x) => x !== s) });

  return (
    <div style={{ padding: "14px 18px", borderBottom: last ? "none" : `1px solid ${C.border2}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 14.5, fontWeight: 600 }}>{c.nome}</span>
        <button onClick={() => store.removeCategoria(c.id)} className="cw-btn" style={{ color: C.red, padding: 5 }} title="Excluir categoria"><Trash2 size={14} /></button>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {c.subs.map((s) => (
          <span key={s} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, background: C.cream2, borderRadius: 8, padding: "4px 8px", color: C.text2 }}>
            {s}
            <button onClick={() => removeSub(s)} style={{ color: C.text4, display: "grid", placeItems: "center" }} title="Remover"><X size={12} /></button>
          </span>
        ))}
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
        <input value={novaSub} onChange={(e) => setNovaSub(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addSub()} placeholder="Nova subcategoria"
          style={{ ...inp, padding: "7px 10px", fontSize: 12.5, flex: 1 }} />
        <Btn variant="soft" onClick={addSub} style={{ padding: "0 12px" }}><Plus size={14} /></Btn>
      </div>
    </div>
  );
}

function CategoriaForm({ onSave }) {
  const [f, setF] = useState({ nome: "", secao: "despesa_operacional" });
  return (
    <>
      <Field label="Seção no DRE">
        <select value={f.secao} onChange={(e) => setF({ ...f, secao: e.target.value })} style={inp}>
          {SECOES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      </Field>
      <Field label="Nome da categoria">
        <input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} style={inp} placeholder="Ex: Receita Financeira, Despesa Administrativa..." />
      </Field>
      <div style={{ fontSize: 11, color: C.text4, marginBottom: 14 }}>
        A seção define onde a categoria entra no DRE (e se soma ou subtrai no resultado).
      </div>
      <Btn style={{ width: "100%", justifyContent: "center" }} onClick={() => f.nome.trim() && onSave({ ...f, subs: [] })}>Criar categoria</Btn>
    </>
  );
}

// ===== CONCILIAÇÃO BANCÁRIA ================================================
// Conciliação manual: confronta os movimentos pagos lançados no sistema (regime
// de caixa, pela data do pagamento) com o extrato real que o operador confere.
// Cada movimento ganha um ✓ "conferido no extrato" (campo aditivo no doc, grava
// via updateLancamento). No topo: saldo do sistema × saldo do extrato informado
// × diferença. Sem feed automático — os lançamentos são manuais.
// Conciliação bancária: extrato importado (OFX/CSV) com sugestões, ou a conferência manual de sempre.
function ConciliacaoHub({ store, contas, lancamentos, onAbrir }) {
  const [modo, setModo] = useState("extrato");
  return (
    <>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontFamily: serif, fontSize: 20 }}>Conciliação Bancária</div>
        <div style={{ display: "inline-flex", background: C.cream, borderRadius: 9, padding: 3, gap: 2, marginTop: 8 }}>
          {[["extrato", "Extrato Importado"], ["manual", "Conferência Manual"]].map(([v, lb]) => (
            <button key={v} onClick={() => setModo(v)} className="cw-btn" style={{ padding: "6px 14px", borderRadius: 7, fontSize: 12.5, fontWeight: 600, border: "none", background: modo === v ? C.white : "transparent", color: modo === v ? C.cafe : C.text3 }}>{lb}</button>
          ))}
        </div>
      </div>
      {modo === "extrato"
        ? <ConciliacaoExtrato store={store} contas={contas} lancamentos={lancamentos} onAbrir={onAbrir} />
        : <ConciliacaoBancaria contas={contas} lancamentos={lancamentos} updateLancamento={store.updateLancamento} onAbrir={onAbrir} />}
    </>
  );
}

function ConciliacaoBancaria({ contas = [], lancamentos = [], updateLancamento, onAbrir }) {
  const [contaSel, setContaSel] = useState(contas[0]?.id || "");
  const [periodo, setPeriodo] = useState(() => `${ANO_ATUAL}-${String(MES_ATUAL + 1).padStart(2, "0")}`);
  const [saldoExtrato, setSaldoExtrato] = useState("");
  const [filtro, setFiltro] = useState("todos"); // todos | pendentes | conferidos

  const [anoSel, mesSel] = (() => { const [y, m] = periodo.split("-").map(Number); return [y, (m || 1) - 1]; })();
  const conta = contas.find((c) => c.id === contaSel);
  const movDate = (l) => { const c = dataCaixa(l); return c ? c.date : null; };
  const chaveMes = (l) => { const c = dataCaixa(l); return c ? { ano: c.ano, mes: c.mes } : null; };
  const sinal = (l) => (l.tipo === "entrada" ? 1 : -1);

  const pagosConta = lancamentos.filter((l) => l.contaId === contaSel && l.status === "pago");
  const noMes = pagosConta.filter((l) => { const k = chaveMes(l); return k && k.ano === anoSel && k.mes === mesSel; });
  const inicioMes = new Date(anoSel, mesSel, 1);
  const antes = pagosConta.filter((l) => { const d = movDate(l); return d && d < inicioMes; }).reduce((s, l) => s + sinal(l) * (l.valor || 0), 0);
  const saldoAbertura = (conta?.saldo || 0) + antes;
  const movimentoMes = noMes.reduce((s, l) => s + sinal(l) * (l.valor || 0), 0);
  const saldoSistema = saldoAbertura + movimentoMes;

  const conferidos = noMes.filter((l) => l.conferidoExtrato);
  const pendentes = noMes.filter((l) => !l.conferidoExtrato);
  const saldoConferido = saldoAbertura + conferidos.reduce((s, l) => s + sinal(l) * (l.valor || 0), 0);

  const saldoExtNum = parseFloat(saldoExtrato);
  const temExtrato = String(saldoExtrato).trim() !== "" && !Number.isNaN(saldoExtNum);
  const diferenca = temExtrato ? Math.round((saldoSistema - saldoExtNum) * 100) / 100 : null;
  const bate = diferenca != null && Math.abs(diferenca) < 0.005;

  const ordenados = noMes.slice().sort((a, b) => (movDate(a) - movDate(b)));
  const visiveis = filtro === "pendentes" ? ordenados.filter((l) => !l.conferidoExtrato)
    : filtro === "conferidos" ? ordenados.filter((l) => l.conferidoExtrato) : ordenados;

  const hojeISO = () => new Date().toISOString().slice(0, 10);
  const toggle = (l) => updateLancamento && updateLancamento(l.id, { conferidoExtrato: !l.conferidoExtrato, conferidoExtratoEm: !l.conferidoExtrato ? hojeISO() : null });
  const marcarTodos = async (val) => {
    if (!updateLancamento || !noMes.length) return;
    if (!await confirmar(val ? `Marcar os ${pendentes.length} movimento(s) pendente(s) como conferidos no extrato?` : `Desmarcar os ${conferidos.length} movimento(s) conferido(s)?`)) return;
    (val ? pendentes : conferidos).forEach((l) => updateLancamento(l.id, { conferidoExtrato: val, conferidoExtratoEm: val ? hojeISO() : null }));
  };

  const nomeConta = conta ? (conta.banco || conta.apelido || "conta") : "—";
  const col = "40px 92px minmax(180px,1fr) 120px 120px";
  const Cel = ({ children, style }) => <div style={{ fontSize: 13, minWidth: 0, ...style }}>{children}</div>;

  return (
    <>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 12.5, color: C.text3, maxWidth: 680 }}>Confira, mês a mês, os movimentos lançados contra o extrato real do banco. Marque cada um no ✓ ao encontrá-lo no extrato; informe o saldo do extrato para ver a diferença. Os valores seguem a data do pagamento (regime de caixa).</div>
      </div>

      {contas.length === 0 ? (
        <Card><Empty icon={Landmark} title="Nenhuma conta cadastrada" sub="Cadastre uma conta em Financeiro → Bancos para conciliar." /></Card>
      ) : (
        <>
          <Card style={{ padding: 14, marginBottom: 14 }}>
            <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
              <Field label="Banco / caixa">
                <select value={contaSel} onChange={(e) => setContaSel(e.target.value)} style={{ ...inp, width: "auto" }}>
                  {contas.map((c) => <option key={c.id} value={c.id}>{c.banco || c.apelido || "Conta"}</option>)}
                </select>
              </Field>
              <Field label="Mês"><input type="month" value={periodo} onChange={(e) => e.target.value && setPeriodo(e.target.value)} style={{ ...inp, width: "auto" }} /></Field>
              <Field label="Saldo do extrato (opcional)">
                <input type="number" step="0.01" value={saldoExtrato} onChange={(e) => setSaldoExtrato(e.target.value)} placeholder="Saldo final no banco" style={{ ...inp, width: 180 }} inputMode="decimal" />
              </Field>
            </div>
          </Card>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12, marginBottom: 14 }}>
            <Card><div style={{ fontSize: 12.5, color: C.text3 }}>Saldo pelo sistema</div><div style={{ fontFamily: serif, fontSize: 23 }}>{fmt(saldoSistema)}</div><div style={{ fontSize: 11, color: C.text4, marginTop: 2 }}>abertura {fmt(saldoAbertura)}</div></Card>
            <Card><div style={{ fontSize: 12.5, color: C.text3 }}>Saldo só com conferidos</div><div style={{ fontFamily: serif, fontSize: 23, color: C.teal }}>{fmt(saldoConferido)}</div><div style={{ fontSize: 11, color: C.text4, marginTop: 2 }}>{conferidos.length}/{noMes.length} conferido(s)</div></Card>
            <Card><div style={{ fontSize: 12.5, color: C.text3 }}>Saldo do extrato</div><div style={{ fontFamily: serif, fontSize: 23 }}>{temExtrato ? fmt(saldoExtNum) : "—"}</div></Card>
            <Card style={{ borderLeft: `4px solid ${diferenca == null ? C.border : bate ? C.green : C.red}` }}>
              <div style={{ fontSize: 12.5, color: C.text3 }}>Diferença</div>
              <div style={{ fontFamily: serif, fontSize: 23, color: diferenca == null ? C.text4 : bate ? C.green : C.red }}>{diferenca == null ? "—" : fmt(diferenca)}</div>
              <div style={{ fontSize: 11, color: C.text4, marginTop: 2 }}>{diferenca == null ? "informe o saldo do extrato" : bate ? "conciliado ✓" : "sistema − extrato"}</div>
            </Card>
          </div>

          <Card style={{ padding: 0, overflow: "hidden" }}>
            <div style={{ padding: "12px 18px", borderBottom: `1px solid ${C.border2}`, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <span style={{ fontWeight: 700, fontSize: 13.5 }}>Movimentos de {MESES[mesSel]}/{anoSel} · {nomeConta} ({visiveis.length})</span>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <div style={{ display: "flex", background: C.cream, borderRadius: 9, padding: 3, gap: 2 }}>
                  {[["todos", "Todos"], ["pendentes", `Pendentes (${pendentes.length})`], ["conferidos", `Conferidos (${conferidos.length})`]].map(([v, lb]) => (
                    <button key={v} onClick={() => setFiltro(v)} className="cw-btn" style={{ padding: "5px 11px", borderRadius: 7, fontSize: 12, fontWeight: 600, border: "none", background: filtro === v ? C.white : "transparent", color: filtro === v ? C.cafe : C.text3, boxShadow: filtro === v ? "0 1px 3px rgba(0,0,0,.08)" : "none" }}>{lb}</button>
                  ))}
                </div>
                {pendentes.length > 0 && <Btn variant="soft" style={{ padding: "6px 10px", fontSize: 12 }} onClick={() => marcarTodos(true)}><Check size={13} /> Conferir todos</Btn>}
                {conferidos.length > 0 && <Btn variant="ghost" style={{ padding: "6px 10px", fontSize: 12 }} onClick={() => marcarTodos(false)}>Limpar</Btn>}
              </div>
            </div>
            <div style={{ overflowX: "auto" }}><div style={{ minWidth: 560 }}>
              <div style={{ display: "grid", gridTemplateColumns: col, gap: 8, padding: "10px 18px", background: C.cream, fontSize: 11, fontWeight: 700, color: C.text3 }}>
                <div>✓</div><div>DATA</div><div>DESCRIÇÃO</div><div style={{ textAlign: "right" }}>ENTRADA</div><div style={{ textAlign: "right" }}>SAÍDA</div>
              </div>
              {visiveis.length === 0 && <div style={{ padding: 22, textAlign: "center", fontSize: 13, color: C.text4 }}>{noMes.length === 0 ? "Nenhum movimento pago nesta conta e mês." : "Nada neste filtro."}</div>}
              {visiveis.map((l) => {
                const d = movDate(l);
                const dataBR = d ? `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}` : "—";
                return (
                  <div key={l.id} style={{ display: "grid", gridTemplateColumns: col, gap: 8, padding: "9px 18px", borderTop: `1px solid ${C.border2}`, alignItems: "center", background: l.conferidoExtrato ? `${C.green}08` : undefined }}>
                    <button onClick={() => toggle(l)} className="cw-btn" title={l.conferidoExtrato ? "Conferido no extrato — clique para desmarcar" : "Marcar como conferido no extrato"}
                      style={{ width: 22, height: 22, borderRadius: 6, border: `2px solid ${l.conferidoExtrato ? C.green : C.gray}`, background: l.conferidoExtrato ? C.green : "transparent", display: "grid", placeItems: "center", padding: 0 }}>
                      {l.conferidoExtrato && <Check size={13} color="#fff" />}
                    </button>
                    <Cel style={{ color: C.text3, fontVariantNumeric: "tabular-nums" }}>{dataBR}</Cel>
                    <Cel style={{ cursor: onAbrir ? "pointer" : "default" }} onClick={() => onAbrir && onAbrir(l)}>
                      <div style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{l.descricao || l.categoria || "—"}</div>
                      <div style={{ fontSize: 11, color: C.text4 }}>{l.subcategoria || l.categoria || ""}</div>
                    </Cel>
                    <Cel style={{ textAlign: "right", color: C.green }}>{l.tipo === "entrada" ? fmt(l.valor) : "—"}</Cel>
                    <Cel style={{ textAlign: "right", color: C.red }}>{l.tipo === "saida" ? fmt(l.valor) : "—"}</Cel>
                  </div>
                );
              })}
            </div></div>
          </Card>
        </>
      )}
    </>
  );
}

// ===== PENDÊNCIAS (fila única de trabalho) ================================
// Reúne numa tela só tudo que precisa de ação na unidade: inadimplência,
// vencimentos inconsistentes, contratos a renovar, parcelas provisionadas sem
// cobrança (a faturar), recebimentos sem cliente e movimentos a conferir no
// extrato. Cada bloco leva (irPara) à aba onde se resolve.
function Pendencias({ lancamentos = [], store, activeUnit, clientesUnidade = [], irPara }) {
  const hoje = hojeSP();
  const nomeCli = (l) => l.clienteNome || clientesUnidade.find((c) => c.id === l.clienteId)?.nome || "— sem cliente —";
  const resumo = resumoRecebiveis(lancamentos, hoje);
  const vencidos = resumo.itens.filter((x) => x.classe === "vencido");
  const inconsistentes = resumo.itens.filter((x) => x.classe === "inconsistente");
  const inadTotal = vencidos.reduce((s, x) => s + x.saldo, 0);

  const contratos = store.contratosDe(activeUnit).filter((c) => c.status === "ativo");
  const renovar = contratos.filter((c) => store.compFimContrato(c) <= COMP_ATUAL + 2).sort((a, b) => store.compFimContrato(a) - store.compFimContrato(b));

  const semCliente = lancamentos.filter((l) => l.tipo === "entrada" && l.status === "pago" && !l.clienteId && !ehNaoComercial(l));
  const semClienteTotal = semCliente.reduce((s, l) => s + (l.valor || 0), 0);

  const noMesAtual = (l) => { const c = dataCaixa(l); return c && c.ano === ANO_ATUAL && c.mes === MES_ATUAL; };
  const aConferir = lancamentos.filter((l) => l.status === "pago" && !l.conferidoExtrato && noMesAtual(l));

  const aFaturar = lancamentos.filter((l) => l.tipo === "entrada" && l.status === "previsto" && l.contratoId && !l.cobrancaId && !l.boletoId && (anoDoLancamento(l) * 12 + (Number(l.mes) || 0)) <= COMP_ATUAL);
  const aFaturarTotal = aFaturar.reduce((s, l) => s + (l.valor || 0), 0);

  const cats = [
    { show: vencidos.length > 0, icon: AlertTriangle, cor: C.red, titulo: "Inadimplência", n: vencidos.length, resumo: `${fmt(inadTotal)} vencido`, tab: "inadimplencia", acao: "Cobrar",
      itens: vencidos.slice().sort((a, b) => b.diasAtraso - a.diasAtraso).map((x) => ({ nome: nomeCli(x.l), info: `${x.diasAtraso} dias`, valor: x.l.valor })) },
    { show: aFaturar.length > 0, icon: Barcode, cor: C.cafe, titulo: "Parcelas a faturar", n: aFaturar.length, resumo: `${fmt(aFaturarTotal)} provisionado sem cobrança`, tab: "contratos", acao: "Faturar",
      itens: aFaturar.map((l) => ({ nome: nomeCli(l), info: `${MESES[l.mes]}/${anoDoLancamento(l)}`, valor: l.valor })) },
    { show: renovar.length > 0, icon: RefreshCw, cor: C.teal, titulo: "Contratos a renovar", n: renovar.length, resumo: "vencidos ou vencendo em breve", tab: "contratos", acao: "Renovar",
      itens: renovar.map((c) => ({ nome: c.cliente, info: `vence ${MESES[store.mesFimContrato(c)]}/${store.anoFimContrato(c)}`, valor: c.valorMensal })) },
    { show: semCliente.length > 0, icon: Receipt, cor: "#8a6550", titulo: "Recebimentos sem cliente", n: semCliente.length, resumo: `${fmt(semClienteTotal)} a vincular`, tab: "recebimentos", acao: "Vincular",
      itens: semCliente.map((l) => ({ nome: l.descricao || "—", info: l.dataPagamento || l.data || "", valor: l.valor })) },
    { show: aConferir.length > 0, icon: ListChecks, cor: C.blue, titulo: "A conferir no extrato", n: aConferir.length, resumo: `movimentos de ${MESES[MES_ATUAL]}`, tab: "conciliacao", acao: "Conferir",
      itens: aConferir.map((l) => ({ nome: l.descricao || l.categoria || "—", info: "", valor: l.valor })) },
    { show: inconsistentes.length > 0, icon: AlertCircle, cor: C.amber, titulo: "Vencimentos inconsistentes", n: inconsistentes.length, resumo: "sem data válida — revisar", tab: "inadimplencia", acao: "Revisar",
      itens: inconsistentes.map((x) => ({ nome: nomeCli(x.l), info: x.l.descricao || "", valor: x.l.valor })) },
  ].filter((c) => c.show);

  const totalPend = cats.reduce((s, c) => s + c.n, 0);

  return (
    <>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontFamily: serif, fontSize: 20 }}>Pendências</div>
        <div style={{ fontSize: 12.5, color: C.text3, maxWidth: 680 }}>Fila única de trabalho da unidade: tudo que precisa de ação em um lugar. Cada bloco leva à tela onde se resolve.</div>
      </div>
      {cats.length === 0 ? (
        <Card><Empty icon={CheckCircle2} title="Tudo em dia 👏" sub="Nenhuma pendência financeira nesta unidade: sem inadimplência, parcelas a faturar, renovações, recebimentos sem cliente ou movimentos a conferir." /></Card>
      ) : (
        <>
          <div style={{ fontSize: 12.5, color: C.text3, marginBottom: 12 }}>{totalPend} item(ns) pendente(s) em {cats.length} categoria(s).</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 14 }}>
            {cats.map((c) => (
              <Card key={c.titulo} style={{ padding: 0, overflow: "hidden", borderLeft: `4px solid ${c.cor}` }}>
                <div style={{ padding: "12px 16px", display: "flex", alignItems: "center", gap: 10, borderBottom: `1px solid ${C.border2}` }}>
                  <c.icon size={18} color={c.cor} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{c.titulo}</div>
                    <div style={{ fontSize: 11.5, color: C.text3 }}>{c.resumo}</div>
                  </div>
                  <span style={{ fontFamily: serif, fontSize: 20, color: c.cor }}>{c.n}</span>
                </div>
                <div style={{ padding: "6px 16px" }}>
                  {c.itens.slice(0, 4).map((it, i) => (
                    <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderTop: i === 0 ? "none" : `1px solid ${C.border2}`, fontSize: 12.5 }}>
                      <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: C.text2 }}>{it.nome}{it.info ? ` · ${it.info}` : ""}</span>
                      <span style={{ fontWeight: 600, color: C.text, whiteSpace: "nowrap" }}>{fmt(it.valor)}</span>
                    </div>
                  ))}
                  {c.itens.length > 4 && <div style={{ fontSize: 11, color: C.text4, padding: "4px 0" }}>+ {c.itens.length - 4} outro(s)</div>}
                </div>
                {irPara && (
                  <div style={{ padding: "8px 16px 12px" }}>
                    <Btn variant="soft" style={{ width: "100%", justifyContent: "center", fontSize: 12.5 }} onClick={() => irPara(c.tab)}>{c.acao} →</Btn>
                  </div>
                )}
              </Card>
            ))}
          </div>
        </>
      )}
    </>
  );
}

// ===== INCONSISTÊNCIAS FINANCEIRAS ========================================
// Relatório de leitura: o que está estranho nos dados, com a tela onde se
// resolve. Não corrige nada sozinho. A única ação aqui é MARCAR COMO TESTE um
// lançamento (a marca não apaga nem esconde o registro; só o tira dos indicadores).
function Inconsistencias({ lancamentos = [], cobrancas = [], boletos = [], store, clientesUnidade = [], irPara }) {
  const [aberto, setAberto] = useState(null);
  const nomeCliente = (l) => l.clienteNome || clientesUnidade.find((c) => c.id === l.clienteId)?.nome || "";
  const rel = relatorioInconsistencias({ lancamentos, cobrancas, boletos, nomeCliente });
  const cor = { alta: C.red, media: C.amber, info: C.blue };
  const exportarRelatorio = () => baixarCSV(`inconsistencias-${hojeArquivo()}`, [
    { titulo: "Conferência", valor: (x) => x.grupo }, { titulo: "Gravidade", valor: (x) => SEVERIDADES[x.severidade] },
    { titulo: "Registro", valor: (x) => x.nome }, { titulo: "Detalhe", valor: (x) => x.info },
    { titulo: "Valor", valor: (x) => x.valor, tipo: "dinheiro" },
  ], rel.grupos.flatMap((g) => g.itens.map((it) => ({ grupo: g.titulo, severidade: g.severidade, nome: it.nome, info: it.info || "", valor: it.valor }))));
  const marcarTeste = async (it) => {
    if (await confirmar(`Marcar "${it.nome}" (${fmt(it.valor)}) como registro de TESTE?\n\nEle sai dos indicadores, da inadimplência e das projeções. Nada é apagado e dá para desfazer.`)) {
      store.updateLancamento(it.id, { teste: true });
    }
  };
  return (
    <>
      <div style={{ marginBottom: 16, display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontFamily: serif, fontSize: 20 }}>Inconsistências financeiras</div>
          <div style={{ fontSize: 12.5, color: C.text3, maxWidth: 700 }}>
            Relatório de conferência: o que está fora do padrão nos lançamentos e nas cobranças. Nada é corrigido automaticamente; cada bloco leva à tela onde se resolve. Itens "para conferir" podem estar corretos.
          </div>
        </div>
        <Btn variant="ghost" disabled={!rel.totalItens} onClick={exportarRelatorio}><Download size={15} /> Exportar Excel (CSV)</Btn>
      </div>
      {rel.grupos.length === 0 ? (
        <Card><Empty icon={CheckCircle2} title="Nenhuma inconsistência encontrada" sub="Os lançamentos e as cobranças desta unidade passaram em todas as conferências." /></Card>
      ) : (
        <>
          <div style={{ fontSize: 12.5, color: C.text3, marginBottom: 12 }}>{rel.totalItens} item(ns) em {rel.grupos.length} conferência(s).</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(340px,1fr))", gap: 14 }}>
            {rel.grupos.map((g) => {
              const expandido = aberto === g.id;
              const itens = expandido ? g.itens : g.itens.slice(0, 4);
              return (
                <Card key={g.id} style={{ padding: 0, overflow: "hidden", borderLeft: `4px solid ${cor[g.severidade]}` }}>
                  <div style={{ padding: "12px 16px", borderBottom: `1px solid ${C.border2}` }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <div style={{ flex: 1, fontWeight: 700, fontSize: 14 }}>{g.titulo}</div>
                      <Badge color={cor[g.severidade]}>{SEVERIDADES[g.severidade]}</Badge>
                      <span style={{ fontFamily: serif, fontSize: 20, color: cor[g.severidade] }}>{g.itens.length}</span>
                    </div>
                    <div style={{ fontSize: 11.5, color: C.text3, marginTop: 4 }}>{g.explica}</div>
                    {g.total > 0 && <div style={{ fontSize: 11.5, color: C.text4, marginTop: 2 }}>Soma: {fmt(g.total)}</div>}
                  </div>
                  <div style={{ padding: "6px 16px", maxHeight: expandido ? 320 : "none", overflowY: "auto" }}>
                    {itens.map((it, i) => (
                      <div key={`${it.id}-${i}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "6px 0", borderTop: i === 0 ? "none" : `1px solid ${C.border2}`, fontSize: 12.5 }}>
                        <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: expandido ? "normal" : "nowrap", color: C.text2 }}>{it.nome}{it.info ? ` · ${it.info}` : ""}</span>
                        <span style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                          <span style={{ fontWeight: 600, color: C.text }}>{fmt(it.valor)}</span>
                          {it.marcavel === "lancamento" && <button onClick={() => marcarTeste(it)} className="cw-btn" style={{ fontSize: 11, fontWeight: 600, color: C.teal, border: `1px solid ${C.teal}55`, borderRadius: 7, padding: "2px 8px" }}>Marcar como teste</button>}
                          {it.marcavel === "cobranca" && <span title="Cobranças do Asaas só podem ser marcadas depois que o banco receber a coluna de teste (aguarda aprovação)." style={{ fontSize: 10.5, color: C.text4 }}>aguarda liberação</span>}
                        </span>
                      </div>
                    ))}
                    {g.itens.length > 4 && (
                      <button onClick={() => setAberto(expandido ? null : g.id)} className="cw-btn" style={{ fontSize: 12, color: C.teal, padding: "6px 0" }}>{expandido ? "Mostrar menos" : `Ver todos os ${g.itens.length}`}</button>
                    )}
                  </div>
                  {irPara && g.tab && (
                    <div style={{ padding: "8px 16px 12px" }}>
                      <Btn variant="soft" style={{ width: "100%", justifyContent: "center", fontSize: 12.5 }} onClick={() => irPara(g.tab)}>{g.acao} →</Btn>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

// ===== CONTROLADORIA ======================================================
// Painel gerencial da unidade: saldo (total e conciliado), projeção de caixa
// (7/30 dias), aging de recebíveis e contratado × faturado × recebido do mês.
// Os blocos de aging e projeção são clicáveis — abrem a lista que os compõe.
function Controladoria({ lancamentos = [], contas = [], store, activeUnit, unidadeNome = "" }) {
  const [mesSel, setMesSel] = useState(MES_ATUAL);
  const [anoSel, setAnoSel] = useState(ANO_ATUAL);
  const [drill, setDrill] = useState(null); // "aging" | "prox7" | "prox30" | null
  const hoje = hojeSP();
  const nomeCli = (l) => l.clienteNome || store.clientes.find((c) => c.id === l.clienteId)?.nome || "—";

  // Saldos
  const saldoCaixa = contas.reduce((s, c) => s + saldoAtualConta(c, lancamentos), 0);
  const saldoInicial = contas.reduce((s, c) => s + (c.saldo || 0), 0);
  const pagos = lancamentos.filter((l) => l.status === "pago");
  const sinal = (l) => (l.tipo === "entrada" ? 1 : -1);
  const saldoConciliado = saldoInicial + pagos.filter((l) => l.conferidoExtrato).reduce((s, l) => s + sinal(l) * (l.valor || 0), 0);
  const aConferir = pagos.filter((l) => !l.conferidoExtrato).reduce((s, l) => s + sinal(l) * (l.valor || 0), 0);

  // Resultado do mês: regime de CAIXA (dia do pagamento), fonte unica de indicadores.
  const movMes = movimentoDoPeriodo(lancamentos, { ano: anoSel, mes: mesSel, regime: "caixa" });
  const recebidoMes = movMes.entradas;
  const pagoMes = movMes.saidas;
  const resultadoMes = movMes.resultado;

  // Projeção de caixa
  const prox7 = vencimentosAte(lancamentos, hoje, 7);
  const prox30 = vencimentosAte(lancamentos, hoje, 30);

  // Aging de recebíveis
  const resumo = resumoRecebiveis(lancamentos, hoje);
  const vencidos = resumo.itens.filter((x) => x.classe === "vencido");
  const FAIXAS = [
    { lbl: "1–30", min: 1, max: 30, cor: C.amber }, { lbl: "31–60", min: 31, max: 60, cor: "#e08a00" },
    { lbl: "61–90", min: 61, max: 90, cor: C.red }, { lbl: "90+", min: 91, max: Infinity, cor: "#9a1414" },
  ];
  const faixaTot = FAIXAS.map((f) => vencidos.filter((x) => x.diasAtraso >= f.min && x.diasAtraso <= f.max).reduce((s, x) => s + x.saldo, 0));
  const totalVencido = vencidos.reduce((s, x) => s + x.saldo, 0);

  // Contratado × faturado × recebido (competência do mês)
  const comp = anoSel * 12 + mesSel;
  const contratos = store.contratosDe(activeUnit).filter((c) => c.status === "ativo");
  const contratadoMes = contratos.filter((c) => store.compInicioContrato(c) <= comp && store.compFimContrato(c) >= comp).reduce((s, c) => s + (c.valorMensal || 0), 0);
  const entradasCompMes = lancamentos.filter((l) => l.tipo === "entrada" && l.clienteId && !ehNaoComercial(l) && anoDoLancamento(l) === anoSel && l.mes === mesSel);
  const faturadoMes = entradasCompMes.reduce((s, l) => s + l.valor, 0);
  const recebidoCompMes = entradasCompMes.filter((l) => l.status === "pago").reduce((s, l) => s + l.valor, 0);

  // Receita por serviço (subcategoria) — recebido comercial no mês (regime caixa).
  const porServicoMap = new Map();
  for (const l of movMes.itensEntrada) {
    const k = (l.subcategoria || l.categoria || "Outros").trim() || "Outros";
    porServicoMap.set(k, (porServicoMap.get(k) || 0) + (l.valor || 0));
  }
  const porServico = [...porServicoMap.entries()].map(([servico, total]) => ({ servico, total: Math.round(total * 100) / 100 })).sort((a, b) => b.total - a.total);
  const totalServicos = porServico.reduce((s, x) => s + x.total, 0);

  const KPI = ({ titulo, valor, cor, sub, onClick, aberto }) => (
    <Card onClick={onClick} style={{ cursor: onClick ? "pointer" : "default", outline: aberto ? `2px solid ${C.cafe}` : "none" }}>
      <div style={{ fontSize: 12.5, color: C.text3 }}>{titulo}</div>
      <div style={{ fontFamily: serif, fontSize: 23, color: cor || C.text }}>{fmt(valor)}</div>
      {sub && <div style={{ fontSize: 11, color: C.text4, marginTop: 2 }}>{sub}</div>}
    </Card>
  );
  const listaDrill = drill === "aging" ? vencidos.map((x) => x.l) : drill === "prox7" ? prox7.itens.map((x) => x.l) : drill === "prox30" ? prox30.itens.map((x) => x.l) : drill === "mov" ? [...movMes.itensEntrada, ...movMes.itensSaida] : [];

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
        <div>
          <div style={{ fontFamily: serif, fontSize: 20 }}>Controladoria{unidadeNome ? ` · ${unidadeNome}` : ""}</div>
          <div style={{ fontSize: 12.5, color: C.text3, maxWidth: 680 }}>Visão gerencial: saldo em caixa e conciliado, projeção de caixa (7 e 30 dias), aging da inadimplência e o contratado × faturado × recebido do mês. Clique nos blocos de aging e projeção para ver o que os compõe.</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <select value={mesSel} onChange={(e) => setMesSel(+e.target.value)} style={{ ...inp, width: "auto", padding: "7px 10px", fontSize: 13 }}>{MESES.map((m, i) => <option key={i} value={i}>{m}</option>)}</select>
          <SeletorAno valor={anoSel} onChange={setAnoSel} anos={anosDisponiveis(lancamentos)} />
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12, marginBottom: 14 }}>
        <KPI titulo="Saldo em caixa" valor={saldoCaixa} />
        <KPI titulo="Saldo conciliado" valor={saldoConciliado} cor={C.teal} sub="só movimentos conferidos no extrato" />
        <KPI titulo="A conferir no extrato" valor={aConferir} cor={Math.abs(aConferir) > 0.005 ? C.amber : C.text4} sub="pagos ainda não conferidos" />
        <KPI titulo={`Resultado de ${MESES[mesSel]} (caixa)`} valor={resultadoMes} cor={resultadoMes >= 0 ? C.green : C.red} onClick={() => setDrill(drill === "mov" ? null : "mov")} aberto={drill === "mov"} sub={`recebido ${fmt(recebidoMes)} · pago ${fmt(pagoMes)} · clique para ver os lançamentos`} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12, marginBottom: 14 }}>
        <KPI titulo="A receber · 7 dias" valor={prox7.receber} cor={C.green} onClick={() => setDrill(drill === "prox7" ? null : "prox7")} aberto={drill === "prox7"} sub="vencendo em 7 dias" />
        <KPI titulo="A pagar · 7 dias" valor={prox7.pagar} cor={C.red} onClick={() => setDrill(drill === "prox7" ? null : "prox7")} aberto={drill === "prox7"} sub={`saldo projetado ${fmt(prox7.saldo)}`} />
        <KPI titulo="A receber · 30 dias" valor={prox30.receber} cor={C.green} onClick={() => setDrill(drill === "prox30" ? null : "prox30")} aberto={drill === "prox30"} sub="vencendo em 30 dias" />
        <KPI titulo="A pagar · 30 dias" valor={prox30.pagar} cor={C.red} onClick={() => setDrill(drill === "prox30" ? null : "prox30")} aberto={drill === "prox30"} sub={`saldo projetado ${fmt(prox30.saldo)}`} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 16, marginBottom: 14 }}>
        <Card onClick={() => totalVencido > 0 && setDrill(drill === "aging" ? null : "aging")} style={{ cursor: totalVencido > 0 ? "pointer" : "default", outline: drill === "aging" ? `2px solid ${C.cafe}` : "none" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
            <div style={{ fontFamily: serif, fontSize: 16 }}>Aging da inadimplência</div>
            <div style={{ fontFamily: serif, fontSize: 18, color: totalVencido > 0 ? C.red : C.text4 }}>{fmt(totalVencido)}</div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 8 }}>
            {FAIXAS.map((f, i) => (
              <div key={i} style={{ borderLeft: `3px solid ${f.cor}`, paddingLeft: 8 }}>
                <div style={{ fontSize: 10.5, color: C.text3 }}>{f.lbl} dias</div>
                <div style={{ fontSize: 13, fontWeight: 700, color: faixaTot[i] ? f.cor : C.text4 }}>{faixaTot[i] ? fmt(faixaTot[i]) : "—"}</div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <div style={{ fontFamily: serif, fontSize: 16, marginBottom: 10 }}>Contratado × faturado × recebido · {MESES[mesSel]}/{anoSel}</div>
          {[["Contratado", contratadoMes, C.text2], ["Faturado (lançado)", faturadoMes, C.cafe], ["Recebido", recebidoCompMes, C.green]].map(([lbl, val, cor]) => {
            const max = Math.max(contratadoMes, faturadoMes, recebidoCompMes, 1);
            return (
              <div key={lbl} style={{ marginBottom: 9 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 3 }}><span style={{ color: C.text3 }}>{lbl}</span><span style={{ fontWeight: 700, color: cor }}>{fmt(val)}</span></div>
                <div style={{ height: 7, background: C.cream, borderRadius: 4, overflow: "hidden" }}><div style={{ width: `${Math.min(100, (val / max) * 100)}%`, height: "100%", background: cor }} /></div>
              </div>
            );
          })}
          <div style={{ fontSize: 11, color: C.text4, marginTop: 6 }}>
            {contratadoMes > faturadoMes + 0.005 ? `Faltam ${fmt(contratadoMes - faturadoMes)} de parcelas a lançar. ` : ""}
            {faturadoMes > recebidoCompMes + 0.005 ? `${fmt(faturadoMes - recebidoCompMes)} faturado em aberto.` : (faturadoMes > 0 ? "Tudo recebido." : "")}
          </div>
        </Card>
      </div>

      <Card style={{ padding: 0, overflow: "hidden", marginBottom: 14 }}>
        <div style={{ padding: "12px 18px", borderBottom: `1px solid ${C.border2}`, display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
          <span style={{ fontWeight: 700, fontSize: 13.5 }}>Receita por serviço · {MESES[mesSel]}/{anoSel}</span>
          <span style={{ fontSize: 12.5, color: C.text3 }}>recebido {fmt(totalServicos)}</span>
        </div>
        {porServico.length === 0 ? (
          <div style={{ padding: 18, fontSize: 13, color: C.text4 }}>Nenhuma receita comercial recebida neste mês.</div>
        ) : (
          <div style={{ padding: "6px 18px 12px" }}>
            {porServico.map((s) => {
              const pct = totalServicos > 0 ? (s.total / totalServicos) * 100 : 0;
              return (
                <div key={s.servico} style={{ padding: "8px 0", borderTop: `1px solid ${C.border2}` }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 4 }}>
                    <span style={{ color: C.text2, fontWeight: 600 }}>{s.servico}</span>
                    <span style={{ fontWeight: 700 }}>{fmt(s.total)} <span style={{ fontSize: 11, color: C.text4, fontWeight: 400 }}>· {pct.toFixed(0)}%</span></span>
                  </div>
                  <div style={{ height: 7, background: C.cream, borderRadius: 4, overflow: "hidden" }}><div style={{ width: `${Math.min(100, pct)}%`, height: "100%", background: C.cafe }} /></div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {drill && (
        <Card style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "12px 18px", borderBottom: `1px solid ${C.border2}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontWeight: 700, fontSize: 13.5 }}>{drill === "aging" ? "Títulos vencidos" : drill === "prox7" ? "Vencendo em 7 dias" : drill === "mov" ? `Lançamentos pagos que compõem o resultado de ${MESES[mesSel]}/${anoSel} (caixa)` : "Vencendo em 30 dias"} ({listaDrill.length})</span>
            <button onClick={() => setDrill(null)} className="cw-btn" style={{ color: C.text3, padding: 4 }}><X size={16} /></button>
          </div>
          <div style={{ overflowX: "auto", maxHeight: 360 }}>
            {listaDrill.length === 0 && <div style={{ padding: 22, textAlign: "center", fontSize: 13, color: C.text4 }}>Nada aqui.</div>}
            {listaDrill.map((l) => (
              <div key={l.id} style={{ display: "grid", gridTemplateColumns: "1fr 110px 120px", gap: 8, padding: "9px 18px", borderTop: `1px solid ${C.border2}`, alignItems: "center" }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{nomeCli(l)}</div>
                  <div style={{ fontSize: 11.5, color: C.text3 }}>{l.descricao || l.categoria || "—"}</div>
                </div>
                <div style={{ fontSize: 12, color: C.text3, textAlign: "right" }}>{(drill === "mov" ? l.dataPagamento : null) || l.dataVencimento || l.data || "—"}</div>
                <div style={{ fontSize: 13, fontWeight: 700, color: l.tipo === "saida" ? C.red : C.green, textAlign: "right" }}>{l.tipo === "saida" ? "−" : ""}{fmt(l.valor)}</div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </>
  );
}

// ===== LIXEIRA (soft-delete) ==============================================
// Lançamentos enviados à lixeira: recuperáveis. Qualquer perfil de finanças
// restaura; excluir em definitivo é só gerente/admin (separação de poderes).
function Lixeira({ itens = [], contas = [], podeDefinitivo, onRestaurar, onExcluirDefinitivo }) {
  const nomeConta = (id) => contas.find((c) => c.id === id)?.banco || "—";
  const dt = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");
  const ordenados = itens.slice().sort((a, b) => String(b.excluidoEm || "").localeCompare(String(a.excluidoEm || "")));
  return (
    <>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontFamily: serif, fontSize: 20 }}>Lixeira</div>
        <div style={{ fontSize: 12.5, color: C.text3, maxWidth: 680 }}>Lançamentos excluídos ficam aqui e saem de todas as telas, mas podem ser restaurados. Excluir em definitivo apaga de vez — só gerente/administrador faz isso.</div>
      </div>
      {ordenados.length === 0 ? (
        <Card><Empty icon={Trash2} title="Lixeira vazia" sub="Nenhum lançamento excluído. Ao excluir um lançamento, ele vem para cá e pode ser recuperado." /></Card>
      ) : (
        <Card style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "12px 18px", borderBottom: `1px solid ${C.border2}`, fontWeight: 700, fontSize: 13.5 }}>{ordenados.length} lançamento(s) na lixeira</div>
          {ordenados.map((l) => (
            <div key={l.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "11px 18px", borderTop: `1px solid ${C.border2}`, flexWrap: "wrap" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>{l.descricao || l.categoria || "—"} · <span style={{ color: l.tipo === "entrada" ? C.green : C.red }}>{l.tipo === "entrada" ? "+" : "−"}{fmt(l.valor)}</span></div>
                <div style={{ fontSize: 11.5, color: C.text3 }}>{l.categoria || "—"} · {nomeConta(l.contaId)} · {l.data || "—"}</div>
                <div style={{ fontSize: 11, color: C.text4, marginTop: 2 }}>Excluído por {l.excluidoPor || "—"} em {dt(l.excluidoEm)}{l.excluidoMotivo ? ` · motivo: ${l.excluidoMotivo}` : ""}</div>
              </div>
              <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                <Btn variant="soft" style={{ padding: "7px 12px", fontSize: 12.5 }} onClick={() => onRestaurar(l.id)}><RefreshCw size={14} /> Restaurar</Btn>
                {podeDefinitivo && (
                  <Btn variant="ghost" style={{ padding: "7px 12px", fontSize: 12.5, color: C.red, borderColor: C.redPale }}
                    onClick={async () => { if (await confirmar(`Excluir DEFINITIVAMENTE "${l.descricao || l.categoria || ""}"?\n\nIsto apaga de vez e NÃO pode ser desfeito.`, { titulo: "Excluir definitivamente", textoConfirmar: "Excluir", perigo: true })) onExcluirDefinitivo(l.id); }}>
                    <Trash2 size={14} /> Excluir definitivo
                  </Btn>
                )}
              </div>
            </div>
          ))}
          {!podeDefinitivo && <div style={{ padding: "10px 18px", fontSize: 11.5, color: C.text4, borderTop: `1px solid ${C.border2}` }}>Só gerente/administrador pode excluir em definitivo.</div>}
        </Card>
      )}
    </>
  );
}

// ===== BANCOS / PRODUTOS ===================================================
function Bancos({ contas, lancamentos = [], saldoTotal, onNovo, onEditar, onExcluir }) {
  return (
    <>
      <Card style={{ marginBottom: 16, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontSize: 13, color: C.text3 }}>Saldo consolidado</div>
          <div style={{ fontFamily: serif, fontSize: 28, color: C.teal }}>{fmt(saldoTotal)}</div>
        </div>
        <Btn onClick={onNovo}><Plus size={16} /> Nova conta</Btn>
      </Card>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(260px,1fr))", gap: 14 }}>
        {contas.map((c) => (
          <Card key={c.id}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14 }}>
              <div style={{ width: 44, height: 44, borderRadius: 12, background: C.tealPale, display: "grid", placeItems: "center" }}><Landmark size={22} color={C.teal} /></div>
              <div style={{ display: "flex", gap: 4 }}>
                <button onClick={() => onEditar(c)} className="cw-btn" style={{ color: C.text3, padding: 6 }}><Edit3 size={15} /></button>
                <button onClick={() => onExcluir(c)} className="cw-btn" style={{ color: C.red, padding: 6 }}><Trash2 size={15} /></button>
              </div>
            </div>
            <div style={{ fontSize: 15, fontWeight: 600, color: C.text }}>{c.banco}</div>
            <div style={{ fontSize: 12, color: C.text3, marginBottom: 10 }}>{c.tipo}</div>
            {(() => { const atual = saldoAtualConta(c, lancamentos); return (
              <>
                <div style={{ fontFamily: serif, fontSize: 22, color: atual >= 0 ? C.text : C.red }}>{fmt(atual)}</div>
                <div style={{ fontSize: 11, color: C.text4, marginTop: 2 }}>Saldo atual · inicial {fmt(c.saldo || 0)}</div>
              </>
            ); })()}
          </Card>
        ))}
        {contas.length === 0 && <Empty icon={Landmark} title="Nenhuma conta" sub="Cadastre as contas bancárias da unidade." />}
      </div>
    </>
  );
}

// ===== RECEBIMENTOS POR CLIENTE ============================================
function RecebimentosCliente({ clientes = [], lancamentos = [], updateLancamento, unidadeNome }) {
  const [mesRef, setMesRef] = useState(MES_ATUAL);
  const [anoRef, setAnoRef] = useState(ANO_ATUAL);
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState("nome"); // nome | maior | sem
  const [previa, setPrevia] = useState(null); // { vinculaveis:[{l,cliente}], ambiguos, semMatch }
  const [verLista, setVerLista] = useState(false); // mostrar os recebimentos sem cliente antes de vincular
  const normTxt = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  // Fila de "vincular a cliente": só recebimentos COMERCIAIS. Transferências entre
  // contas e investimentos/aportes (não-comerciais) ficam de fora — não são
  // receita de cliente e não devem inflar a fila.
  const naoVinculados = lancamentos.filter((l) => l.tipo === "entrada" && l.status === "pago" && !l.clienteId && !ehNaoComercial(l));
  const calcularVinculos = () => {
    const vinculaveis = []; let ambiguos = 0, semMatch = 0;
    for (const l of naoVinculados) {
      const d = normTxt(l.descricao);
      const achados = clientes.filter((c) => c.nome && d.includes(normTxt(c.nome)));
      if (achados.length === 1) vinculaveis.push({ l, cliente: achados[0] });
      else if (achados.length > 1) ambiguos++;
      else semMatch++;
    }
    setPrevia({ vinculaveis, ambiguos, semMatch });
  };
  const aplicarVinculos = () => {
    (previa?.vinculaveis || []).forEach(({ l, cliente }) => updateLancamento && updateLancamento(l.id, { clienteId: cliente.id, clienteNome: cliente.nome, pagadorNome: l.pagadorNome || l.descricao || null }));
    setPrevia(null);
  };
  const [view, setView] = useState("mensal"); // "mensal" (mês a mês) | "consolidado"
  // Regime de caixa: mês/ano em que o dinheiro entrou (data de pagamento). Cai
  // na competência (l.mes + ano) quando o lançamento não tem data de pagamento.
  const caixaDe = (l) => competenciaComAno(l.dataPagamento || l.data) || { mes: l.mes, ano: anoDoLancamento(l) };
  const noCaixa = (l, mes = null) => { const c = caixaDe(l); return c.ano === anoRef && (mes == null || c.mes === mes); };
  const recebidos = lancamentos.filter((l) => l.tipo === "entrada" && l.status === "pago" && l.clienteId);
  const clientesOrd = clientes.slice().sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR"));
  const buscaN = normTxt(busca);
  const clientesFiltrados = buscaN ? clientesOrd.filter((c) => normTxt(c.nome).includes(buscaN)) : clientesOrd;
  const ordenar = (arr, totalDe) => {
    if (ordem === "maior") return arr.slice().sort((x, y) => totalDe(y) - totalDe(x));
    if (ordem === "sem") return arr.slice().sort((x, y) => (totalDe(x) === 0 ? 0 : 1) - (totalDe(y) === 0 ? 0 : 1));
    return arr;
  };
  const triIdx = Math.floor(mesRef / 3);
  const triMeses = TRIMESTRES[triIdx].meses;
  const somaCli = (cid, filtro) => recebidos.filter((l) => l.clienteId === cid && filtro(l)).reduce((s, l) => s + l.valor, 0);
  const linhas = ordenar(clientesFiltrados.map((c) => ({
    id: c.id, nome: c.nome,
    mes: somaCli(c.id, (l) => noCaixa(l, mesRef)),
    tri: somaCli(c.id, (l) => noCaixa(l) && triMeses.includes(caixaDe(l).mes)),
    ano: somaCli(c.id, (l) => noCaixa(l)),
    acum: somaCli(c.id, () => true),
  })), (r) => r.ano);
  const tot = linhas.reduce((t, r) => ({ mes: t.mes + r.mes, tri: t.tri + r.tri, ano: t.ano + r.ano, acum: t.acum + r.acum }), { mes: 0, tri: 0, ano: 0, acum: 0 });
  // Matriz mês a mês (regime de caixa): cada cliente x 12 meses + total
  const matriz = ordenar(clientesFiltrados.map((c) => {
    const meses = MESES.map((_, mi) => somaCli(c.id, (l) => noCaixa(l, mi)));
    return { id: c.id, nome: c.nome, meses, total: meses.reduce((s, v) => s + v, 0) };
  }), (r) => r.total);
  const totMes = MESES.map((_, mi) => matriz.reduce((s, r) => s + r.meses[mi], 0));
  const totGeral = totMes.reduce((s, v) => s + v, 0);
  const comReceb = matriz.filter((r) => r.total > 0).length;
  const semVinculo = lancamentos.filter((l) => l.tipo === "entrada" && l.status === "pago" && !l.clienteId && !ehNaoComercial(l)).length;
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  // Exporta a visao atual (mes a mes ou consolidado) como PDF: abre uma janela de
  // impressao ja com layout de relatorio (o usuario escolhe "Salvar como PDF").
  const exportarPDF = () => {
    const sub = unidadeNome ? `Unidade ${unidadeNome}` : "CafeWorking";
    const periodo = view === "mensal" ? `Ano ${anoRef}` : `${MESES[mesRef]}/${anoRef}`;
    const geradoEm = new Date().toLocaleString("pt-BR");
    const money = (v) => (v ? fmt(v) : "—");
    let thead, tbody, tfoot;
    if (view === "mensal") {
      thead = `<th class="l">Cliente</th>${MESES.map((m) => `<th>${m.slice(0, 3).toUpperCase()}</th>`).join("")}<th>Total ${anoRef}</th>`;
      tbody = matriz.map((r) => `<tr class="${r.total === 0 ? "zero" : ""}"><td class="l">${esc(r.nome)}</td>${r.meses.map((v) => `<td>${v ? fmtNum(v) : "·"}</td>`).join("")}<td class="b">${r.total ? fmtNum(r.total) : "—"}</td></tr>`).join("");
      tfoot = `<td class="l">TOTAL</td>${totMes.map((v) => `<td>${v ? fmtNum(v) : "·"}</td>`).join("")}<td>${fmtNum(totGeral)}</td>`;
    } else {
      thead = `<th class="l">Cliente</th><th>${MESES[mesRef].toUpperCase()}</th><th>${triIdx + 1}º Tri</th><th>Ano ${anoRef}</th><th>Acumulado</th>`;
      tbody = linhas.map((r) => `<tr class="${r.ano === 0 ? "zero" : ""}"><td class="l">${esc(r.nome)}</td><td>${money(r.mes)}</td><td>${money(r.tri)}</td><td>${money(r.ano)}</td><td class="b">${money(r.acum)}</td></tr>`).join("");
      tfoot = `<td class="l">TOTAL</td><td>${fmt(tot.mes)}</td><td>${fmt(tot.tri)}</td><td>${fmt(tot.ano)}</td><td>${fmt(tot.acum)}</td>`;
    }
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Recebimentos por Cliente — ${esc(sub)}</title>
<style>@page{size:A4 landscape;margin:12mm}*{font-family:Arial,Helvetica,sans-serif}body{margin:0;color:#222}
h1{font-size:16px;margin:0 0 2px}.meta{font-size:11px;color:#666;margin-bottom:10px}
table{width:100%;border-collapse:collapse;font-size:10px}th,td{padding:4px 6px;border-bottom:1px solid #e8e8e8;text-align:right;white-space:nowrap}
th{background:#f3efe9;font-size:9px;letter-spacing:.3px;text-transform:uppercase;color:#555}th.l,td.l{text-align:left}
td.b{font-weight:700}tr.zero td.l{color:#b23}tfoot td{font-weight:700;background:#f3efe9;border-top:2px solid #ccc}
.foot{margin-top:10px;font-size:9px;color:#999}</style></head><body>
<h1>Recebimentos por Cliente</h1>
<div class="meta">${esc(sub)} · ${periodo} · regime de caixa · ${clientesFiltrados.length} cliente(s)${busca ? ` · filtro "${esc(busca)}"` : ""} · gerado em ${geradoEm}</div>
<table><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody><tfoot><tr>${tfoot}</tr></tfoot></table>
<div class="foot">Valores em reais. Regime de caixa (valor recebido no mes do pagamento).</div>
</body></html>`;
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
    document.body.appendChild(iframe);
    const idoc = iframe.contentWindow.document;
    idoc.open(); idoc.write(html); idoc.close();
    const limpar = () => iframe.remove();
    iframe.contentWindow.onafterprint = limpar;
    setTimeout(() => {
      try { iframe.contentWindow.focus(); iframe.contentWindow.print(); }
      catch (e) { console.warn("Impressao do PDF falhou", e); limpar(); }
      setTimeout(limpar, 60000);
    }, 300);
  };
  const fmtNum = (v) => fmt(v).replace("R$ ", "").replace("R$ ", "");

  const exportarCSV = () => {
    if (view === "mensal") {
      baixarCSV(`recebimentos-por-cliente-${anoRef}-${hojeArquivo()}`, [
        { titulo: "Cliente", valor: (r) => r.nome },
        ...MESES.map((m, i) => ({ titulo: m, valor: (r) => r.meses[i], tipo: "dinheiro" })),
        { titulo: `Total ${anoRef}`, valor: (r) => r.total, tipo: "dinheiro" },
      ], [...matriz, { nome: "TOTAL", meses: totMes, total: totGeral }]);
    } else {
      baixarCSV(`recebimentos-por-cliente-${MESES[mesRef]}-${anoRef}-${hojeArquivo()}`, [
        { titulo: "Cliente", valor: (r) => r.nome }, { titulo: `${MESES[mesRef]}/${anoRef}`, valor: (r) => r.mes, tipo: "dinheiro" },
        { titulo: `${triIdx + 1}º trimestre`, valor: (r) => r.tri, tipo: "dinheiro" }, { titulo: `Ano ${anoRef}`, valor: (r) => r.ano, tipo: "dinheiro" },
        { titulo: "Acumulado", valor: (r) => r.acum, tipo: "dinheiro" },
      ], [...linhas, { nome: "TOTAL", ...tot }]);
    }
  };

  const col = "1fr 110px 110px 110px 130px";
  const Cel = ({ children, style }) => <div style={{ fontSize: 13, ...style }}>{children}</div>;

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 14 }}>
        <div>
          <div style={{ fontFamily: serif, fontSize: 20 }}>Recebimentos por cliente</div>
          <div style={{ fontSize: 12.5, color: C.text3 }}>Regime de caixa — valor recebido no mês do pagamento. Clientes sem recebimento aparecem destacados.</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ display: "flex", background: C.cream, borderRadius: 10, padding: 3, gap: 2 }}>
            {[["mensal", "Mês a mês"], ["consolidado", "Consolidado"]].map(([v, lbl]) => (
              <button key={v} onClick={() => setView(v)} className="cw-btn"
                style={{ padding: "6px 14px", borderRadius: 8, fontSize: 12.5, fontWeight: 600, border: "none",
                  background: view === v ? C.white : "transparent", color: view === v ? C.cafe : C.text3,
                  boxShadow: view === v ? "0 1px 3px rgba(0,0,0,.08)" : "none" }}>{lbl}</button>
            ))}
          </div>
          {view === "consolidado" && (
            <select value={mesRef} onChange={(e) => setMesRef(+e.target.value)} style={{ ...inp, width: "auto", padding: "7px 10px", fontSize: 13 }}>
              {MESES.map((m, i) => <option key={i} value={i}>{m}/{anoRef}</option>)}
            </select>
          )}
          <SeletorAno valor={anoRef} onChange={setAnoRef} anos={anosDisponiveis(lancamentos)} />
          <Btn variant="soft" onClick={exportarCSV} disabled={clientesFiltrados.length === 0} style={{ padding: "7px 12px", fontSize: 12.5 }}><Download size={15} /> Exportar Excel (CSV)</Btn>
          <Btn variant="soft" onClick={exportarPDF} disabled={clientesFiltrados.length === 0} style={{ padding: "7px 12px", fontSize: 12.5 }}><Download size={15} /> Exportar PDF</Btn>
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <div style={{ fontSize: 12.5, color: C.text3 }}>
          <b style={{ color: C.text2 }}>{clientesFiltrados.length}</b> cliente(s) · <b style={{ color: C.green }}>{comReceb}</b> com recebimento em {anoRef} · total <b style={{ color: C.text2 }}>{fmt(totGeral)}</b>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
            <Search size={14} style={{ position: "absolute", left: 9, color: C.text4, pointerEvents: "none" }} />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente…" style={{ ...inp, width: 200, padding: "7px 10px 7px 28px", fontSize: 13 }} />
          </div>
          <select value={ordem} onChange={(e) => setOrdem(e.target.value)} aria-label="Ordenar" style={{ ...inp, width: "auto", padding: "7px 10px", fontSize: 13 }}>
            <option value="nome">Nome (A–Z)</option>
            <option value="maior">Maior total</option>
            <option value="sem">Sem recebimento primeiro</option>
          </select>
        </div>
      </div>

      {semVinculo > 0 && !previa && (
        <div style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", background: `${C.amber}14`, color: C.amber, borderRadius: 10, padding: "9px 12px", fontSize: 12.5, marginBottom: 12 }}>
          <span style={{ display: "flex", gap: 8, alignItems: "center" }}><AlertCircle size={15} /> {semVinculo} recebimento(s) pago(s) sem cliente vinculado.</span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button onClick={() => setVerLista((v) => !v)} className="cw-btn" style={{ fontWeight: 600, fontSize: 12.5, color: C.cafe, background: "#fff", border: `1px solid ${C.cafeLine}`, borderRadius: 9, padding: "7px 12px" }}>{verLista ? "Ocultar recebimentos" : "Ver recebimentos"}</button>
            <button onClick={calcularVinculos} className="cw-btn" style={{ fontWeight: 600, fontSize: 12.5, color: "#fff", background: C.cafe, borderRadius: 9, padding: "7px 12px" }}>Vincular automaticamente</button>
          </div>
        </div>
      )}
      {verLista && naoVinculados.length > 0 && (
        <div style={{ background: C.white, border: `1px solid ${C.border2}`, borderRadius: 12, padding: 14, marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, gap: 10, flexWrap: "wrap" }}>
            <div style={{ fontSize: 13.5, fontWeight: 700 }}>Recebimentos pagos sem cliente vinculado ({naoVinculados.length})</div>
            <div style={{ fontSize: 12, color: C.text3 }}>Total {fmt(naoVinculados.reduce((s, l) => s + (l.valor || 0), 0))}</div>
          </div>
          <div style={{ fontSize: 12, color: C.text3, marginBottom: 10 }}>Confira antes de vincular. Dá para vincular manualmente aqui — útil para os que o automático não identifica.</div>
          <div style={{ maxHeight: 300, overflowY: "auto" }}>
            {naoVinculados.map((l) => (
              <div key={l.id} style={{ display: "grid", gridTemplateColumns: "88px 1fr 110px 200px", gap: 10, alignItems: "center", padding: "7px 0", borderTop: `1px solid ${C.border2}` }}>
                <span style={{ fontSize: 11.5, color: C.text3, fontVariantNumeric: "tabular-nums" }}>{l.dataPagamento || l.data || "—"}</span>
                <span style={{ fontSize: 12.5, color: C.text2, overflow: "hidden", minWidth: 0 }} title={l.descricao}>
                  <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.descricao || "—"}</span>
                  {l.pagadorNome && <span style={{ display: "block", fontSize: 11, color: C.text4 }}>Pagou: {l.pagadorNome}</span>}
                </span>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: C.green, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmt(l.valor)}</span>
                <select defaultValue="" aria-label={`Vincular ${l.descricao} a um cliente`} onChange={(e) => { const c = clientes.find((x) => x.id === e.target.value); if (c && updateLancamento) updateLancamento(l.id, { clienteId: c.id, clienteNome: c.nome, pagadorNome: l.pagadorNome || l.descricao || null }); }} style={{ ...inp, padding: "6px 8px", fontSize: 12 }}>
                  <option value="">Vincular a…</option>
                  {clientesOrd.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
            ))}
          </div>
        </div>
      )}
      {previa && (
        <div style={{ background: C.cream, border: `1px solid ${C.border2}`, borderRadius: 12, padding: 14, marginBottom: 12 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 6 }}>Vinculação automática pela descrição</div>
          <div style={{ fontSize: 12.5, color: C.text2, marginBottom: 10 }}>
            <b style={{ color: C.green }}>{previa.vinculaveis.length}</b> serão vinculados (nome do cliente encontrado na descrição).
            {previa.ambiguos > 0 && <> · <b style={{ color: C.amber }}>{previa.ambiguos}</b> ambíguos</>}
            {previa.semMatch > 0 && <> · <b style={{ color: C.text3 }}>{previa.semMatch}</b> sem correspondência</>}
            {(previa.ambiguos > 0 || previa.semMatch > 0) && " — esses ficam para vincular manualmente."}
          </div>
          {previa.vinculaveis.length > 0 && (
            <div style={{ maxHeight: 160, overflowY: "auto", marginBottom: 10, fontSize: 12 }}>
              {previa.vinculaveis.slice(0, 40).map(({ l, cliente }) => (
                <div key={l.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "3px 0", color: C.text3 }}>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.descricao}</span>
                  <span style={{ whiteSpace: "nowrap", color: C.text2 }}>→ {cliente.nome}</span>
                </div>
              ))}
            </div>
          )}
          <div style={{ display: "flex", gap: 8 }}>
            <Btn onClick={aplicarVinculos} disabled={previa.vinculaveis.length === 0} style={{ opacity: previa.vinculaveis.length ? 1 : 0.5 }}><Check size={15} /> Vincular {previa.vinculaveis.length}</Btn>
            <Btn variant="ghost" onClick={() => setPrevia(null)}>Cancelar</Btn>
          </div>
        </div>
      )}

      {view === "mensal" ? (
        <Card style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ overflowX: "auto" }}>
            <div style={{ minWidth: 240 + 12 * 84 + 120 }}>
              {(() => {
                const mcol = `220px repeat(12, 84px) 120px`;
                const mesAtualCol = anoRef === ANO_ATUAL ? MES_ATUAL : -1;
                const stickyH = { position: "sticky", left: 0, background: C.cream, zIndex: 2 };
                return (
                  <>
                    <div style={{ display: "grid", gridTemplateColumns: mcol, gap: 0, padding: "11px 18px", background: C.cream, fontSize: 10.5, fontWeight: 700, color: C.text3, letterSpacing: 0.3, position: "sticky", top: 0, zIndex: 3 }}>
                      <div style={stickyH}>CLIENTE</div>
                      {MESES.map((m, i) => <div key={i} style={{ textAlign: "right", color: i === mesAtualCol ? C.cafe : undefined }}>{m.slice(0, 3).toUpperCase()}</div>)}
                      <div style={{ textAlign: "right" }}>TOTAL {anoRef}</div>
                    </div>
                    {matriz.map((r, idx) => {
                      const semRec = r.total === 0;
                      const bgRow = semRec ? "#fdf2f2" : (idx % 2 ? "#ffffff" : "#faf8f4");
                      return (
                        <div key={r.id} style={{ display: "grid", gridTemplateColumns: mcol, gap: 0, padding: "9px 18px", borderTop: `1px solid ${C.border2}`, alignItems: "center", background: bgRow }}>
                          <Cel title={r.nome} style={{ fontWeight: 600, color: semRec ? C.red : C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", paddingRight: 8, position: "sticky", left: 0, background: bgRow, zIndex: 1 }}>{r.nome}{semRec && <span style={{ fontSize: 10, fontWeight: 700, color: C.red, marginLeft: 6 }}>· sem recebimento</span>}</Cel>
                          {r.meses.map((v, i) => <Cel key={i} style={{ textAlign: "right", fontSize: 11.5, color: v ? C.text : C.border, fontVariantNumeric: "tabular-nums", background: i === mesAtualCol ? `${C.cafe}0d` : undefined }}>{v ? fmtNum(v) : "·"}</Cel>)}
                          <Cel style={{ textAlign: "right", fontWeight: 700, fontSize: 12.5, color: r.total ? C.green : C.text4, fontVariantNumeric: "tabular-nums" }}>{r.total ? fmtNum(r.total) : "—"}</Cel>
                        </div>
                      );
                    })}
                    {matriz.length === 0 && <div style={{ padding: 24, textAlign: "center", fontSize: 13, color: C.text4 }}>{busca ? "Nenhum cliente encontrado para a busca." : "Nenhum cliente cadastrado nesta unidade."}</div>}
                    {matriz.length > 0 && (
                      <div style={{ display: "grid", gridTemplateColumns: mcol, gap: 0, padding: "12px 18px", background: C.cream, fontWeight: 700 }}>
                        <Cel style={{ fontFamily: serif, fontSize: 13.5, ...stickyH }}>TOTAL</Cel>
                        {totMes.map((v, i) => <Cel key={i} style={{ textAlign: "right", fontSize: 11, fontVariantNumeric: "tabular-nums", background: i === mesAtualCol ? `${C.cafe}0d` : undefined }}>{v ? fmtNum(v) : "·"}</Cel>)}
                        <Cel style={{ textAlign: "right", color: C.green, fontSize: 12.5, fontVariantNumeric: "tabular-nums" }}>{fmtNum(totGeral)}</Cel>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        </Card>
      ) : (
        <Card style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ overflowX: "auto" }}>
            <div style={{ minWidth: 620 }}>
              <div style={{ display: "grid", gridTemplateColumns: col, gap: 8, padding: "11px 18px", background: C.cream, fontSize: 11, fontWeight: 700, color: C.text3, letterSpacing: 0.3 }}>
                <div>CLIENTE</div>
                <div style={{ textAlign: "right" }}>{MESES[mesRef].toUpperCase()}</div>
                <div style={{ textAlign: "right" }}>{triIdx + 1}º TRI</div>
                <div style={{ textAlign: "right" }}>ANO {anoRef}</div>
                <div style={{ textAlign: "right" }}>ACUMULADO</div>
              </div>
              {linhas.map((r) => (
                <div key={r.id} style={{ display: "grid", gridTemplateColumns: col, gap: 8, padding: "11px 18px", borderTop: `1px solid ${C.border2}`, alignItems: "center" }}>
                  <Cel style={{ fontWeight: 600 }}>{r.nome}</Cel>
                  <Cel style={{ textAlign: "right", color: r.mes ? C.text : C.text4 }}>{r.mes ? fmt(r.mes) : "—"}</Cel>
                  <Cel style={{ textAlign: "right", color: r.tri ? C.text : C.text4 }}>{r.tri ? fmt(r.tri) : "—"}</Cel>
                  <Cel style={{ textAlign: "right", color: r.ano ? C.text : C.text4 }}>{r.ano ? fmt(r.ano) : "—"}</Cel>
                  <Cel style={{ textAlign: "right", fontWeight: 700, color: r.acum ? C.green : C.text4 }}>{r.acum ? fmt(r.acum) : "—"}</Cel>
                </div>
              ))}
              {linhas.length === 0 && <div style={{ padding: 24, textAlign: "center", fontSize: 13, color: C.text4 }}>Nenhum cliente cadastrado nesta unidade.</div>}
              {linhas.length > 0 && (
                <div style={{ display: "grid", gridTemplateColumns: col, gap: 8, padding: "13px 18px", background: C.cream, fontWeight: 700 }}>
                  <Cel style={{ fontFamily: serif, fontSize: 14 }}>TOTAL</Cel>
                  <Cel style={{ textAlign: "right" }}>{fmt(tot.mes)}</Cel>
                  <Cel style={{ textAlign: "right" }}>{fmt(tot.tri)}</Cel>
                  <Cel style={{ textAlign: "right" }}>{fmt(tot.ano)}</Cel>
                  <Cel style={{ textAlign: "right", color: C.green }}>{fmt(tot.acum)}</Cel>
                </div>
              )}
            </div>
          </div>
        </Card>
      )}
    </>
  );
}

// ===== RECEBIMENTOS ONLINE (ASAAS) =========================================
// Cobranças pagas/abertas no Asaas (tabela cobrancas). É uma visão à parte: NÃO
// entra nos totais dos lançamentos (Fluxo, DRE), para não somar duas vezes o que
// já foi lançado pela tela Cobranças.
function RecebimentosOnline({ cobrancas = [], lancamentos = [] }) {
  const hoje = hojeBRT();
  const anos = [...new Set([ANO_ATUAL, ...cobrancas.map((c) => competenciaDaCobranca(c, situacaoCobranca(c, hoje))?.ano).filter(Boolean)])].sort((a, b) => b - a);
  const [ano, setAno] = useState(ANO_ATUAL);
  const r = resumoOnline(cobrancas, ano, hoje);
  const jaLancadas = cobrancasJaLancadas(lancamentos);
  const recebidasNoAno = cobrancas.filter((c) => c.status === "pago" && competenciaDaCobranca(c, "recebido")?.ano === ano);
  const qtdJaLancadas = recebidasNoAno.filter((c) => jaLancadas.has(String(c.id))).length;
  const Cel = ({ children, style }) => <div style={{ fontSize: 13, ...style }}>{children}</div>;
  const val = (v, cor) => <Cel style={{ textAlign: "right", color: v ? cor : C.text4, fontVariantNumeric: "tabular-nums" }}>{v ? fmt(v) : "—"}</Cel>;
  const gcol = "90px 1fr 1fr 1fr";
  const pcol = "1fr 110px 110px 110px 60px";

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
        <div>
          <div style={{ fontFamily: serif, fontSize: 20 }}>Recebimentos online (Asaas)</div>
          <div style={{ fontSize: 12.5, color: C.text3, maxWidth: 680 }}>Cobranças do Asaas: assinaturas, vendas e reservas pelo site e cobranças criadas no app. Recebido conta no mês do pagamento; em aberto e vencido, no mês do vencimento. Esta visão não soma nos lançamentos do Fluxo de caixa e do DRE.</div>
        </div>
        <SeletorAno valor={ano} onChange={setAno} anos={anos} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12, marginBottom: 14 }}>
        <Card><div style={{ fontSize: 12.5, color: C.text3 }}>Recebido em {ano}</div><div style={{ fontFamily: serif, fontSize: 24, color: C.green }}>{fmt(r.recebido)}</div><div style={{ fontSize: 11, color: C.text4 }}>{r.qtdRecebidas} pagamento(s)</div></Card>
        <Card><div style={{ fontSize: 12.5, color: C.text3 }}>Em aberto</div><div style={{ fontFamily: serif, fontSize: 24, color: C.amber }}>{fmt(r.aberto)}</div></Card>
        <Card><div style={{ fontSize: 12.5, color: C.text3 }}>Vencido</div><div style={{ fontFamily: serif, fontSize: 24, color: r.vencido ? C.red : C.text3 }}>{fmt(r.vencido)}</div></Card>
      </div>
      {qtdJaLancadas > 0 && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", background: C.cream, borderRadius: 10, padding: "9px 12px", fontSize: 12.5, color: C.text2, marginBottom: 14 }}>
          <AlertCircle size={15} color={C.text3} /> {qtdJaLancadas} dos pagamentos de {ano} também têm lançamento pago no Fluxo de caixa (criados pela tela Cobranças). O Dashboard conta cada um uma vez só.
        </div>
      )}

      {cobrancas.length === 0 ? (
        <Card><Empty icon={CreditCard} title="Nenhuma cobrança do Asaas" sub="Quando houver cobranças (assinaturas, vendas pelo site ou criadas em Cobranças), elas aparecem aqui." /></Card>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(340px,1fr))", gap: 16 }}>
          <Card style={{ padding: 0, overflow: "hidden" }}>
            <div style={{ padding: "12px 18px", borderBottom: `1px solid ${C.border2}`, fontWeight: 700, fontSize: 13.5 }}>Mês a mês · {ano}</div>
            <div style={{ overflowX: "auto" }}><div style={{ minWidth: 420 }}>
              <div style={{ display: "grid", gridTemplateColumns: gcol, gap: 8, padding: "10px 18px", background: C.cream, fontSize: 11, fontWeight: 700, color: C.text3 }}>
                <div>MÊS</div><div style={{ textAlign: "right" }}>RECEBIDO</div><div style={{ textAlign: "right" }}>EM ABERTO</div><div style={{ textAlign: "right" }}>VENCIDO</div>
              </div>
              {r.porMes.map((m, i) => (
                <div key={i} style={{ display: "grid", gridTemplateColumns: gcol, gap: 8, padding: "9px 18px", borderTop: `1px solid ${C.border2}`, opacity: m.qtd ? 1 : 0.5 }}>
                  <Cel style={{ fontWeight: 600 }}>{MESES[i]}/{ano}</Cel>
                  {val(m.recebido, C.green)}{val(m.aberto, C.amber)}{val(m.vencido, C.red)}
                </div>
              ))}
              <div style={{ display: "grid", gridTemplateColumns: gcol, gap: 8, padding: "12px 18px", background: C.cream, fontWeight: 700 }}>
                <Cel style={{ fontFamily: serif }}>ANO</Cel>
                {val(r.recebido, C.green)}{val(r.aberto, C.amber)}{val(r.vencido, C.red)}
              </div>
            </div></div>
          </Card>

          <Card style={{ padding: 0, overflow: "hidden" }}>
            <div style={{ padding: "12px 18px", borderBottom: `1px solid ${C.border2}`, fontWeight: 700, fontSize: 13.5 }}>Por plano / serviço · {ano}</div>
            <div style={{ overflowX: "auto" }}><div style={{ minWidth: 460 }}>
              <div style={{ display: "grid", gridTemplateColumns: pcol, gap: 8, padding: "10px 18px", background: C.cream, fontSize: 11, fontWeight: 700, color: C.text3 }}>
                <div>PLANO</div><div style={{ textAlign: "right" }}>RECEBIDO</div><div style={{ textAlign: "right" }}>EM ABERTO</div><div style={{ textAlign: "right" }}>VENCIDO</div><div style={{ textAlign: "right" }}>QTD</div>
              </div>
              {r.porPlano.length === 0 && <div style={{ padding: 18, fontSize: 12.5, color: C.text4 }}>Nenhuma cobrança em {ano}.</div>}
              {r.porPlano.map((p) => (
                <div key={p.plano} style={{ display: "grid", gridTemplateColumns: pcol, gap: 8, padding: "9px 18px", borderTop: `1px solid ${C.border2}`, alignItems: "center" }}>
                  <Cel style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.plano}</Cel>
                  {val(p.recebido, C.green)}{val(p.aberto, C.amber)}{val(p.vencido, C.red)}
                  <Cel style={{ textAlign: "right", color: C.text3 }}>{p.qtd}</Cel>
                </div>
              ))}
            </div></div>
          </Card>
        </div>
      )}
    </>
  );
}

// ===== MEUS REPASSES (UNIDADE PARCEIRA) ====================================
// Cobranças pagas com split no Asaas: quanto entrou, a parte do parceiro, a
// garantia retida pela CafeWorking e o repasse líquido, mês a mês; e o extrato
// da garantia acumulada. A RLS só devolve as cobranças da unidade e a garantia
// da própria conta.
function MeusRepasses({ cobrancas = [], conta, unidadeId }) {
  const anos = [...new Set([ANO_ATUAL, ...cobrancas.filter((c) => c.parceiroContaId && c.status === "pago").map((c) => competenciaDaCobranca(c, "recebido")?.ano).filter(Boolean)])].sort((a, b) => b - a);
  const [ano, setAno] = useState(ANO_ATUAL);
  const [garantias, setGarantias] = useState(null); // null = carregando
  useEffect(() => {
    let vivo = true;
    if (!MODO_REAL) { setGarantias([]); return undefined; }
    fetchGarantiasDb().then((g) => { if (vivo) setGarantias(g); }).catch(() => { if (vivo) setGarantias([]); });
    return () => { vivo = false; };
  }, [conta?.id]);
  const r = repassesDoAno(cobrancas, ano);
  const extrato = extratoGarantia((garantias || []).filter((g) => !conta?.id || g.contaId === conta.id));
  const saldo = extrato.length ? extrato[extrato.length - 1].saldo : 0;
  const pctP = conta?.parceiroPercentual ?? 75;
  const pctG = conta?.garantiaPercentual ?? 10;
  const imediato = Math.round(pctP * (1 - pctG / 100) * 100) / 100;
  const Cel = ({ children, style }) => <div style={{ fontSize: 13, ...style }}>{children}</div>;
  const val = (v, cor) => <Cel style={{ textAlign: "right", color: v ? cor : C.text4, fontVariantNumeric: "tabular-nums" }}>{v ? fmt(v) : "—"}</Cel>;
  const gcol = "80px repeat(4, 1fr)";
  const dataBR = (iso) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
        <div>
          <div style={{ fontFamily: serif, fontSize: 20 }}>Meus repasses</div>
          <div style={{ fontSize: 12.5, color: C.text3, maxWidth: 700 }}>
            Cada pagamento pela CafeWorking é dividido no Asaas: {pctP}% é seu e {Math.round((100 - pctP) * 100) / 100}% fica com a CafeWorking (plataforma e intermediação).
            Da sua parte, {pctG}% fica retido como garantia e {imediato}% do valor vai direto para a sua conta Asaas. Conta no mês do pagamento.
          </div>
        </div>
        <SeletorAno valor={ano} onChange={setAno} anos={anos} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12, marginBottom: 14 }}>
        <Card><div style={{ fontSize: 12.5, color: C.text3 }}>Recebido em {ano}</div><div style={{ fontFamily: serif, fontSize: 22 }}>{fmt(r.total.bruto)}</div><div style={{ fontSize: 11, color: C.text4 }}>{r.total.qtd} pagamento(s)</div></Card>
        <Card><div style={{ fontSize: 12.5, color: C.text3 }}>Sua parte ({pctP}%)</div><div style={{ fontFamily: serif, fontSize: 22, color: C.cafe }}>{fmt(r.total.parceiro)}</div></Card>
        <Card><div style={{ fontSize: 12.5, color: C.text3 }}>Garantia retida</div><div style={{ fontFamily: serif, fontSize: 22, color: C.amber }}>{fmt(r.total.garantia)}</div></Card>
        <Card><div style={{ fontSize: 12.5, color: C.text3 }}>Repassado a você</div><div style={{ fontFamily: serif, fontSize: 22, color: C.green }}>{fmt(r.total.repasse)}</div></Card>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(340px,1fr))", gap: 16 }}>
        <Card style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "12px 18px", borderBottom: `1px solid ${C.border2}`, fontWeight: 700, fontSize: 13.5 }}>Mês a mês · {ano}</div>
          <div style={{ overflowX: "auto" }}><div style={{ minWidth: 500 }}>
            <div style={{ display: "grid", gridTemplateColumns: gcol, gap: 8, padding: "10px 18px", background: C.cream, fontSize: 11, fontWeight: 700, color: C.text3 }}>
              <div>MÊS</div><div style={{ textAlign: "right" }}>BRUTO</div><div style={{ textAlign: "right" }}>SUA PARTE</div><div style={{ textAlign: "right" }}>GARANTIA</div><div style={{ textAlign: "right" }}>REPASSADO</div>
            </div>
            {r.porMes.map((m, i) => (
              <div key={i} style={{ display: "grid", gridTemplateColumns: gcol, gap: 8, padding: "9px 18px", borderTop: `1px solid ${C.border2}`, opacity: m.qtd ? 1 : 0.5 }}>
                <Cel style={{ fontWeight: 600 }}>{MESES[i]}/{ano}</Cel>
                {val(m.bruto, C.text)}{val(m.parceiro, C.cafe)}{val(m.garantia, C.amber)}{val(m.repasse, C.green)}
              </div>
            ))}
            <div style={{ display: "grid", gridTemplateColumns: gcol, gap: 8, padding: "12px 18px", background: C.cream, fontWeight: 700 }}>
              <Cel style={{ fontFamily: serif }}>ANO</Cel>
              {val(r.total.bruto, C.text)}{val(r.total.parceiro, C.cafe)}{val(r.total.garantia, C.amber)}{val(r.total.repasse, C.green)}
            </div>
          </div></div>
        </Card>

        <Card style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "12px 18px", borderBottom: `1px solid ${C.border2}`, display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
            <span style={{ fontWeight: 700, fontSize: 13.5 }}>Extrato da garantia</span>
            <span style={{ fontSize: 12.5, color: C.text3 }}>Saldo acumulado <b style={{ fontFamily: serif, fontSize: 17, color: C.amber }}>{fmt(saldo)}</b></span>
          </div>
          {garantias === null ? (
            <div style={{ padding: 18, fontSize: 12.5, color: C.text4 }}>Carregando…</div>
          ) : extrato.length === 0 ? (
            <div style={{ padding: 18, fontSize: 12.5, color: C.text4 }}>Nenhuma garantia retida ainda. A retenção entra quando cada pagamento é confirmado.</div>
          ) : (
            <div style={{ maxHeight: 460, overflowY: "auto" }}>
              {[...extrato].reverse().map((g) => (
                <div key={g.id} style={{ display: "grid", gridTemplateColumns: "82px 1fr 100px 100px", gap: 8, padding: "9px 18px", borderTop: `1px solid ${C.border2}`, alignItems: "center" }}>
                  <Cel style={{ color: C.text3 }}>{dataBR(g.criadoEm)}</Cel>
                  <Cel>
                    {ROTULO_GARANTIA[g.tipo] || g.tipo}
                    {g.unidadeId && g.unidadeId !== unidadeId && <span style={{ fontSize: 11, color: C.text4 }}> · outra unidade</span>}
                    {g.observacao && <div style={{ fontSize: 11, color: C.text4 }}>{g.observacao}</div>}
                  </Cel>
                  <Cel style={{ textAlign: "right", color: g.sinal > 0 ? C.amber : C.text2, fontVariantNumeric: "tabular-nums" }}>{g.sinal > 0 ? "+" : "−"} {fmt(g.valor)}</Cel>
                  <Cel style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: C.text3 }}>{fmt(g.saldo)}</Cel>
                </div>
              ))}
            </div>
          )}
          <div style={{ padding: "10px 18px", borderTop: `1px solid ${C.border2}`, fontSize: 11.5, color: C.text4 }}>
            A garantia é devolvida 12 meses depois do último cliente, ou usada para cobrir prejuízo, conforme o contrato de parceria.
          </div>
        </Card>
      </div>
    </>
  );
}

// ===== INADIMPLÊNCIA =======================================================
function Inadimplencia({ clientes = [], lancamentos = [], contas = [], categorias = [], store, activeUnit, go }) {
  const [modal, setModal] = useState(false);
  const [cobrar, setCobrar] = useState(null); // título { l, dias } em registro de cobrança
  const [recebendo, setRecebendo] = useState(null); // título em baixa
  const [filtro, setFiltro] = useState("todos"); // todos | sem | hoje
  const [editarMsg, setEditarMsg] = useState(false);
  const [buscaInad, setBuscaInad] = useState("");
  const [faixaSel, setFaixaSel] = useState(null); // drill-down por faixa de atraso {min,max,lbl}
  // Drill-down: clicar num indicador abre a lista de títulos que o compõem.
  const irParaTitulos = () => { const el = document.getElementById("inad-titulos"); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const template = store.cobrancaTemplate || COBRANCA_TEMPLATE_DEFAULT;
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const d2 = (n) => String(n).padStart(2, "0");
  const hojeBR = `${d2(hoje.getDate())}/${d2(hoje.getMonth() + 1)}/${hoje.getFullYear()}`;
  const nomeCli = (l) => l.clienteNome || clientes.find((c) => c.id === l.clienteId)?.nome || "— sem cliente —";

  // Recebíveis vencidos pelo núcleo financeiro: compõe o vencimento real a partir
  // de (dia + competência) — recupera os títulos com `data` de dia solto que antes
  // sumiam —, usa fuso America/Sao_Paulo e NÃO considera vencido no próprio dia.
  // Títulos sem vencimento derivável vão para a fila de INCONSISTÊNCIAS (não somem).
  const hojeRef = hojeSP();
  const _resumoRec = resumoRecebiveis(lancamentos, hojeRef);
  const vencidos = _resumoRec.itens
    .filter((x) => x.classe === "vencido")
    .map((x) => ({ l: x.l, venc: new Date(x.venc.ano, x.venc.mes, x.venc.dia), dias: x.diasAtraso }))
    .sort((a, b) => b.dias - a.dias);
  const inconsistentes = _resumoRec.itens.filter((x) => x.classe === "inconsistente").map((x) => x.l);

  // Conciliação sugerida: só com mais de um sinal (cliente + valor + competência/contrato/boleto
  // + data perto do vencimento) e com o pagamento ainda livre. Mostra o porquê de cada par.
  // Sempre confirmação humana; nada é conciliado automaticamente (src/lib/conciliacao.js).
  const conciliaveis = sugerirConciliacoes(lancamentos);
  const jaConciliados = lancamentos.filter((l) => l.status === "conciliado" && l.tipo === "entrada");
  const conciliar = async (s) => {
    const aviso = s.avisos.length ? `\n\nATENÇÃO: ${s.avisos.join("; ")}.` : "";
    if (await confirmar(`Conciliar: marcar este título como já satisfeito pelo pagamento encontrado?\n\nMotivos: ${s.motivos.join(", ")}.${aviso}\n\nO título sai de "a receber"/inadimplência e aponta o pagamento. Não cria lançamento novo e é reversível.`)) {
      store.conciliarPrevisto(s.previsto.id, s.pago.id);
    }
  };
  const desfazerConciliacao = async (l) => {
    if (await confirmar(`Desfazer a conciliação de "${l.descricao || "título"}"?\n\nO título volta a "a receber" e passa a contar na inadimplência se estiver vencido. Fica registrado no histórico.`)) {
      store.desconciliarPrevisto(l.id);
    }
  };

  const total = vencidos.reduce((s, x) => s + (x.l.valor || 0), 0);
  const inadResumo = inadimplencia(vencidos); // clientes distintos; titulo sem cliente a parte
  const maiorAtraso = vencidos[0]?.dias || 0;

  // Cobranças do Asaas (assinaturas, site) vencidas e SEM lançamento: antes ficavam fora
  // desta aba. Entram no percentual da carteira, mas a lista dos lançamentos abaixo não muda.
  const cobrancasAsaas = store.cobrancasDe ? store.cobrancasDe(activeUnit) : [];
  const asaasVencidas = cobrancasEmAtraso(cobrancasAsaas, lancamentos, hojeBRT());
  const carteira = carteiraDeRecebiveis({
    lanc: { vencido: _resumoRec.vencido.total, aVencer: vencimentosAte(lancamentos, hojeSP(), 30).receber },
    cobrancas: cobrancasAsaas, lancamentos, hoje: hojeBRT(),
  });
  const corSemaforo = { verde: C.green, amarelo: C.amber, vermelho: C.red }[carteira.semaforo] || C.text3;
  const rotuloSemaforo = { verde: "saudável", amarelo: "atenção", vermelho: "crítico" }[carteira.semaforo] || "sem base";

  // Aging (faixas de atraso).
  const FAIXAS = [
    { lbl: "1–30 dias", min: 1, max: 30, cor: C.amber },
    { lbl: "31–60 dias", min: 31, max: 60, cor: "#e08a00" },
    { lbl: "61–90 dias", min: 61, max: 90, cor: C.red },
    { lbl: "90+ dias", min: 91, max: Infinity, cor: "#9a1414" },
  ];
  const faixaTot = FAIXAS.map((f) => vencidos.filter((x) => x.dias >= f.min && x.dias <= f.max).reduce((s, x) => s + x.l.valor, 0));
  const corAtraso = (dias) => (dias <= 30 ? C.amber : dias <= 60 ? "#e08a00" : dias <= 90 ? C.red : "#9a1414");

  // Resumo por cliente.
  const porClienteMap = new Map();
  for (const x of vencidos) {
    const chave = x.l.clienteId || nomeCli(x.l);
    const g = porClienteMap.get(chave) || { nome: nomeCli(x.l), total: 0, titulos: 0, maior: 0 };
    g.total += x.l.valor; g.titulos += 1; g.maior = Math.max(g.maior, x.dias);
    porClienteMap.set(chave, g);
  }
  const porCliente = [...porClienteMap.values()].sort((a, b) => b.total - a.total);

  const receber = (l, dados, encargos) => {
    const r = store.darBaixaLancamento(l.id, dados, encargos);
    if (r?.aviso) avisar.info(r.aviso);
  };
  const encargosDe = (l) => calcularEncargos({ valor: l.valor, venc: vencimentoReal(l), hoje: hojeRef });
  const excluir = async (id) => { if (await confirmar("Excluir este título de inadimplência? Esta ação não pode ser desfeita.")) store.removeLancamento(id); };

  // Régua de cobrança: registra contato e monta link de WhatsApp com a mensagem.
  const telDe = (l) => clientes.find((c) => c.id === l.clienteId)?.telefone;
  const registrarCobranca = (l, canal, obs) => store.updateLancamento(l.id, { cobrancas: [...(l.cobrancas || []), { data: hojeBR, canal, obs: obs || "" }] });
  const preencherMsg = (tpl, l, dias) => String(tpl || "")
    .replace(/\{cliente\}/g, l.clienteNome || nomeCli(l))
    .replace(/\{descricao\}/g, l.descricao || "pendência")
    .replace(/\{valor\}/g, fmt(l.valor))
    .replace(/\{vencimento\}/g, l.dataVencimento || l.data || "")
    .replace(/\{dias\}/g, String(dias));
  const waLink = (l, dias) => {
    const tel = String(telDe(l) || "").replace(/\D/g, "");
    if (!tel) return null;
    const num = tel.length <= 11 ? "55" + tel : tel;
    return `https://wa.me/${num}?text=${encodeURIComponent(preencherMsg(template, l, dias))}`;
  };
  const cobrarWhats = (l, dias) => { const link = waLink(l, dias); if (!link) return; window.open(link, "_blank", "noopener"); registrarCobranca(l, "WhatsApp"); };
  const ultimaCobranca = (l) => (l.cobrancas || []).slice(-1)[0];
  const cobradoHoje = (l) => (l.cobrancas || []).some((c) => c.data === hojeBR);
  const naFaixa = ({ dias }) => !faixaSel || (dias >= faixaSel.min && dias <= faixaSel.max);
  const vencidosFiltrados = vencidos.filter((x) => naFaixa(x) && (filtro === "sem" ? !(x.l.cobrancas || []).length : filtro === "hoje" ? !cobradoHoje(x.l) : true));
  const normTxtI = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const qi = normTxtI(buscaInad.trim());
  const porClienteExib = qi ? porCliente.filter((g) => normTxtI(g.nome).includes(qi)) : porCliente;
  const vencidosExib = qi ? vencidosFiltrados.filter(({ l }) => normTxtI(nomeCli(l)).includes(qi)) : vencidosFiltrados;

  const Cel = ({ children, style }) => <div style={{ fontSize: 13, ...style }}>{children}</div>;
  const colCli = "1fr 110px 130px 140px";
  const colTit = "1fr 100px 84px 100px 108px 132px";
  const exportarTitulos = async () => {
    try {
      const XLSX = await import("xlsx");
      const aoa = [
        ["Cliente", "Descrição", "Vencimento", "Dias de atraso", "Valor", "Multa", "Juros", "Valor atualizado", "Última cobrança"],
        ...vencidosExib.map(({ l, dias }) => {
          const e = encargosDe(l), uc = ultimaCobranca(l);
          return [nomeCli(l), l.descricao || "", l.dataVencimento || l.data || "", dias, l.valor, e.multa, e.juros, e.total, uc ? `${uc.data} · ${uc.canal}` : ""];
        }),
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "Inadimplência");
      XLSX.writeFile(wb, `inadimplencia-${hojeBR.split("/").reverse().join("-")}.xlsx`);
    } catch {
      avisar.erro("Não foi possível gerar o Excel. Tente de novo.");
    }
  };

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
        <div>
          <div style={{ fontFamily: serif, fontSize: 20 }}>Gestão de Inadimplência</div>
          <div style={{ fontSize: 12.5, color: C.text3, maxWidth: 640 }}>Recebíveis previstos cujo vencimento já passou aparecem aqui automaticamente. Você também pode lançar dívidas antigas manualmente. Ao receber, marque no ✓ — sai da inadimplência e entra no caixa.</div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Btn variant="soft" onClick={() => setEditarMsg(true)}><MessageSquare size={15} /> Modelo de mensagem</Btn>
          <Btn onClick={() => setModal(true)}><Plus size={16} /> Lançar inadimplência</Btn>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12, marginBottom: 14 }}>
        <Card style={{ borderLeft: `4px solid ${corSemaforo}` }} title="Vencido ÷ (vencido + a vencer em 30 dias), somando lançamentos e cobranças do Asaas. Verde abaixo de 5%, amarelo de 5% a 15%, vermelho acima de 15%.">
          <div style={{ fontSize: 12.5, color: C.text3 }}>Taxa de inadimplência</div>
          <div style={{ fontFamily: serif, fontSize: 26, color: corSemaforo }}>{carteira.pct == null ? "—" : `${String(carteira.pct).replace(".", ",")}%`}</div>
          <div style={{ fontSize: 11, color: C.text4, marginTop: 2 }}>{rotuloSemaforo} · {fmt(carteira.vencido)} vencido de {fmt(carteira.vencido + carteira.aVencer)}</div>
        </Card>
        <Card>
          <div style={{ fontSize: 12.5, color: C.text3 }}>Vencido nas cobranças do Asaas</div>
          <div style={{ fontFamily: serif, fontSize: 26, color: asaasVencidas.length ? C.red : C.text4 }}>{fmt(carteira.asaas.vencido)}</div>
          <div style={{ fontSize: 11, color: C.text4, marginTop: 2 }}>{asaasVencidas.length} cobrança(s) sem lançamento</div>
        </Card>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12, marginBottom: 14 }}>
        <Card onClick={vencidos.length ? () => { setFaixaSel(null); irParaTitulos(); } : undefined} title={vencidos.length ? "Ver os títulos que somam este total" : undefined} style={{ cursor: vencidos.length ? "pointer" : "default" }}><div style={{ fontSize: 12.5, color: C.text3 }}>Total vencido (lançamentos)</div><div style={{ fontFamily: serif, fontSize: 26, color: C.red }}>{fmt(total)}</div>{vencidos.length > 0 && <div style={{ fontSize: 11, color: C.text4, marginTop: 2 }}>ver {vencidos.length} título(s) →</div>}</Card>
        <Card><div style={{ fontSize: 12.5, color: C.text3 }}>Clientes inadimplentes</div><div style={{ fontFamily: serif, fontSize: 26 }}>{inadResumo.clientes}</div>{inadResumo.titulosSemCliente > 0 && <div style={{ fontSize: 11, color: C.text4, marginTop: 2 }}>+ {inadResumo.titulosSemCliente} título(s) sem cliente ({fmt(inadResumo.valorSemCliente)})</div>}</Card>
        <Card onClick={vencidos.length ? () => { setFaixaSel(null); irParaTitulos(); } : undefined} title={vencidos.length ? "Ver a lista de títulos" : undefined} style={{ cursor: vencidos.length ? "pointer" : "default" }}><div style={{ fontSize: 12.5, color: C.text3 }}>Títulos vencidos</div><div style={{ fontFamily: serif, fontSize: 26 }}>{vencidos.length}</div></Card>
        <Card><div style={{ fontSize: 12.5, color: C.text3 }}>Maior atraso</div><div style={{ fontFamily: serif, fontSize: 26 }}>{maiorAtraso} <span style={{ fontSize: 14, color: C.text3 }}>dias</span></div></Card>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, marginBottom: 18 }}>
        {FAIXAS.map((f, i) => {
          const ativa = faixaSel && faixaSel.min === f.min && faixaSel.max === f.max;
          const clicavel = faixaTot[i] > 0;
          return (
            <Card key={i} onClick={clicavel ? () => { setFaixaSel(ativa ? null : { min: f.min, max: f.max, lbl: f.lbl }); irParaTitulos(); } : undefined}
              title={clicavel ? `Ver os títulos de ${f.lbl}` : undefined}
              style={{ borderLeft: `4px solid ${f.cor}`, cursor: clicavel ? "pointer" : "default", outline: ativa ? `2px solid ${f.cor}` : "none" }}>
              <div style={{ fontSize: 12, color: C.text3 }}>{f.lbl}</div>
              <div style={{ fontFamily: serif, fontSize: 19, color: faixaTot[i] ? f.cor : C.text4 }}>{fmt(faixaTot[i])}</div>
            </Card>
          );
        })}
      </div>

      {inconsistentes.length > 0 && (
        <Card style={{ marginBottom: 18, borderLeft: `4px solid ${C.amber}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <AlertTriangle size={17} color={C.amber} />
            <div style={{ fontFamily: serif, fontSize: 17 }}>Fila de inconsistências — {inconsistentes.length} título(s) sem vencimento válido</div>
          </div>
          <div style={{ fontSize: 12.5, color: C.text3, marginBottom: 10 }}>
            Recebíveis previstos sem data de vencimento reconhecível: não entram na inadimplência (não dá para calcular atraso) e precisam de revisão — corrija a data no lançamento. Antes, estes títulos sumiam silenciosamente.
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr style={{ textAlign: "left", color: C.text3, fontSize: 11 }}>
                <th style={{ padding: "6px 8px" }}>CLIENTE</th><th style={{ padding: "6px 8px" }}>DESCRIÇÃO</th>
                <th style={{ padding: "6px 8px" }}>COMPETÊNCIA</th><th style={{ padding: "6px 8px" }}>DATA GRAVADA</th>
                <th style={{ padding: "6px 8px", textAlign: "right" }}>VALOR</th>
              </tr></thead>
              <tbody>
                {inconsistentes.slice(0, 50).map((l) => (
                  <tr key={l.id} style={{ borderTop: `1px solid ${C.border2}` }}>
                    <td style={{ padding: "6px 8px" }}>{nomeCli(l)}</td>
                    <td style={{ padding: "6px 8px", color: C.text3 }}>{l.descricao || "—"}</td>
                    <td style={{ padding: "6px 8px" }}>{MESES[l.mes] || "?"}/{anoDoLancamento(l)}</td>
                    <td style={{ padding: "6px 8px", color: C.red }}>{l.dataVencimento || l.data || "—"}</td>
                    <td style={{ padding: "6px 8px", textAlign: "right", fontWeight: 600 }}>{fmt(l.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {inconsistentes.length > 50 && <div style={{ fontSize: 12, color: C.text4, marginTop: 6 }}>+ {inconsistentes.length - 50} outros.</div>}
          </div>
        </Card>
      )}

      {conciliaveis.length > 0 && (
        <Card style={{ marginBottom: 18, borderLeft: `4px solid ${C.teal}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <RefreshCw size={16} color={C.teal} />
            <div style={{ fontFamily: serif, fontSize: 17 }}>Conciliação sugerida — {conciliaveis.length} título(s) com pagamento provável</div>
          </div>
          <div style={{ fontSize: 12.5, color: C.text3, marginBottom: 10 }}>
            Só aparecem pares com mais de um sinal: mesmo cliente e valor, mais a competência, o contrato ou o boleto, e o pagamento perto do vencimento. Parcelas mensais de mesmo valor não se confundem. Confira caso a caso: ao conciliar, o título é marcado como satisfeito pelo pagamento (sai de “a receber”, não cria lançamento, reversível). Nada é conciliado automaticamente.
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr style={{ textAlign: "left", color: C.text3, fontSize: 11 }}>
                <th style={{ padding: "6px 8px" }}>CLIENTE</th><th style={{ padding: "6px 8px" }}>PREVISTO</th>
                <th style={{ padding: "6px 8px" }}>PAGO EM</th><th style={{ padding: "6px 8px" }}>CONFIANÇA</th><th style={{ padding: "6px 8px", textAlign: "right" }}>VALOR</th>
                <th style={{ padding: "6px 8px" }}></th>
              </tr></thead>
              <tbody>
                {conciliaveis.slice(0, 50).map((s) => { const { previsto, pago } = s; return (
                  <tr key={`${previsto.id}|${pago.id}`} style={{ borderTop: `1px solid ${C.border2}` }}>
                    <td style={{ padding: "6px 8px" }}>{nomeCli(previsto)}</td>
                    <td style={{ padding: "6px 8px", color: C.text3 }}>{previsto.descricao || "—"} · {MESES[previsto.mes] || "?"}/{anoDoLancamento(previsto)}</td>
                    <td style={{ padding: "6px 8px", color: C.text3 }}>{pago.dataPagamento || pago.data || "—"}</td>
                    <td style={{ padding: "6px 8px", fontSize: 11.5 }}>
                      <div style={{ fontWeight: 700, color: s.nivel === "alta" ? C.green : C.amber }}>{s.nivel === "alta" ? "Alta" : "Média"} · {s.score}</div>
                      <div style={{ color: C.text3 }}>{s.motivos.join(" · ")}</div>
                      {s.avisos.map((a) => <div key={a} style={{ color: C.amber }}>⚠ {a}</div>)}
                    </td>
                    <td style={{ padding: "6px 8px", textAlign: "right", fontWeight: 600 }}>{fmt(previsto.valor)}</td>
                    <td style={{ padding: "6px 8px" }}>
                      <button onClick={() => conciliar(s)} className="cw-btn" style={{ fontSize: 12, fontWeight: 600, color: C.teal, border: `1px solid ${C.teal}55`, borderRadius: 8, padding: "4px 10px" }}>Conciliar</button>
                    </td>
                  </tr>
                ); })}
              </tbody>
            </table>
            {conciliaveis.length > 50 && <div style={{ fontSize: 12, color: C.text4, marginTop: 6 }}>+ {conciliaveis.length - 50} outros.</div>}
          </div>
        </Card>
      )}

      {jaConciliados.length > 0 && (
        <Card style={{ marginBottom: 18 }}>
          <div style={{ fontFamily: serif, fontSize: 16, marginBottom: 4 }}>Já conciliados — {jaConciliados.length}</div>
          <div style={{ fontSize: 12.5, color: C.text3, marginBottom: 8 }}>Títulos marcados como satisfeitos por outro pagamento. Desfazer devolve o título a “a receber” e fica no histórico.</div>
          {jaConciliados.slice(0, 20).map((l) => (
            <div key={l.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "6px 0", borderTop: `1px solid ${C.border2}`, fontSize: 12.5 }}>
              <span style={{ minWidth: 0, color: C.text2 }}>{nomeCli(l)} · {l.descricao || "—"} · {MESES[l.mes] || "?"}/{anoDoLancamento(l)}{l.conciliadoEm ? ` · conciliado em ${new Date(l.conciliadoEm).toLocaleDateString("pt-BR")}` : ""}</span>
              <span style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                <span style={{ fontWeight: 600 }}>{fmt(l.valor)}</span>
                <button onClick={() => desfazerConciliacao(l)} className="cw-btn" style={{ fontSize: 11.5, fontWeight: 600, color: C.amber, border: `1px solid ${C.amber}66`, borderRadius: 7, padding: "2px 8px" }}>Desfazer</button>
              </span>
            </div>
          ))}
        </Card>
      )}

      {asaasVencidas.length > 0 && (
        <Card style={{ padding: 0, overflow: "hidden", marginBottom: 16, borderLeft: `4px solid ${C.red}` }}>
          <div style={{ padding: "12px 18px", borderBottom: `1px solid ${C.border2}`, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <span style={{ fontWeight: 700, fontSize: 13.5 }}>Cobranças do Asaas vencidas ({asaasVencidas.length}) · {fmt(carteira.asaas.vencido)}</span>
            {go && <Btn variant="soft" onClick={() => go("cobrancas")}>Gerenciar em Cobranças</Btn>}
          </div>
          <div style={{ padding: "8px 18px", fontSize: 12, color: C.text3 }}>
            Assinaturas e vendas pelo site que venceram sem pagamento. Não têm lançamento, por isso não apareciam nesta lista. O link de pagamento já leva multa de 2% e juros de 1% ao mês.
          </div>
          <div style={{ overflowX: "auto" }}><div style={{ minWidth: 560 }}>
            {asaasVencidas.map(({ c, dias }) => (
              <div key={c.id} style={{ display: "grid", gridTemplateColumns: "1fr 100px 100px 110px 36px", gap: 8, padding: "9px 18px", borderTop: `1px solid ${C.border2}`, alignItems: "center", fontSize: 13 }}>
                <div><div style={{ fontWeight: 600 }}>{c.cliente}</div><div style={{ fontSize: 11.5, color: C.text3 }}>{c.descricao || "Cobrança"}</div></div>
                <div style={{ textAlign: "right" }}>{brDeISO(c.vencimento)}</div>
                <div style={{ textAlign: "right" }}><Badge color={corAtraso(dias)}>{dias} dia(s)</Badge></div>
                <div style={{ textAlign: "right", fontWeight: 700, color: C.red }}>{fmt(c.valor)}</div>
                <div style={{ textAlign: "right" }}>{c.invoiceUrl ? <a href={c.invoiceUrl} target="_blank" rel="noreferrer" title="Abrir link de pagamento" className="cw-btn" style={{ color: C.teal, display: "inline-flex", padding: 4 }}><ExternalLink size={14} /></a> : null}</div>
              </div>
            ))}
          </div></div>
        </Card>
      )}

      {vencidos.length === 0 ? (
        asaasVencidas.length === 0 && <Empty icon={CheckCircle2} title="Nenhuma inadimplência em aberto" sub="Não há recebíveis vencidos. Assim que um recebível passar do vencimento sem pagamento, ele aparece aqui." />
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
            <div style={{ position: "relative", display: "flex", alignItems: "center", flex: "1 1 240px", minWidth: 200 }}>
              <Search size={15} style={{ position: "absolute", left: 10, color: C.text4, pointerEvents: "none" }} />
              <input value={buscaInad} onChange={(e) => setBuscaInad(e.target.value)} placeholder="Buscar cliente inadimplente…" style={{ ...inp, paddingLeft: 32 }} />
            </div>
            {qi && <span style={{ fontSize: 12.5, color: C.text3 }}>{porClienteExib.length} cliente(s)</span>}
          </div>
          <Card style={{ padding: 0, overflow: "hidden", marginBottom: 16 }}>
            <div style={{ padding: "12px 18px", borderBottom: `1px solid ${C.border2}`, fontWeight: 700, fontSize: 13.5 }}>Resumo por cliente</div>
            <div style={{ overflowX: "auto" }}><div style={{ minWidth: 540 }}>
              <div style={{ display: "grid", gridTemplateColumns: colCli, gap: 8, padding: "10px 18px", background: C.cream, fontSize: 11, fontWeight: 700, color: C.text3 }}>
                <div>CLIENTE</div><div style={{ textAlign: "right" }}>TÍTULOS</div><div style={{ textAlign: "right" }}>MAIOR ATRASO</div><div style={{ textAlign: "right" }}>TOTAL VENCIDO</div>
              </div>
              {porClienteExib.length === 0 && <div style={{ padding: "12px 18px", fontSize: 13, color: C.text4 }}>Nenhum cliente com esse nome.</div>}
              {porClienteExib.map((g, i) => (
                <div key={i} onClick={() => { setBuscaInad(g.nome); setFaixaSel(null); irParaTitulos(); }} title="Ver os títulos deste cliente" className="cw-row-hover"
                  style={{ display: "grid", gridTemplateColumns: colCli, gap: 8, padding: "10px 18px", borderTop: `1px solid ${C.border2}`, alignItems: "center", cursor: "pointer" }}>
                  <Cel style={{ fontWeight: 600 }}>{g.nome}</Cel>
                  <Cel style={{ textAlign: "right" }}>{g.titulos}</Cel>
                  <Cel style={{ textAlign: "right", color: corAtraso(g.maior), fontWeight: 600 }}>{g.maior} dias</Cel>
                  <Cel style={{ textAlign: "right", fontWeight: 700, color: C.red }}>{fmt(g.total)}</Cel>
                </div>
              ))}
            </div></div>
          </Card>

          <Card id="inad-titulos" style={{ padding: 0, overflow: "hidden", scrollMarginTop: 12 }}>
            <div style={{ padding: "12px 18px", borderBottom: `1px solid ${C.border2}`, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <span style={{ fontWeight: 700, fontSize: 13.5, display: "inline-flex", alignItems: "center", gap: 8 }}>
                Títulos vencidos ({vencidosExib.length}{(filtro !== "todos" || qi || faixaSel) ? ` de ${vencidos.length}` : ""})
                {faixaSel && <button onClick={() => setFaixaSel(null)} className="cw-btn" title="Limpar faixa de atraso" style={{ fontSize: 11, fontWeight: 600, color: C.cafe, background: C.cafePale, border: "none", borderRadius: 999, padding: "3px 9px" }}>{faixaSel.lbl} ✕</button>}
              </span>
              <Btn variant="soft" disabled={!vencidosExib.length} onClick={exportarTitulos}><Download size={15} /> Exportar Excel</Btn>
              <div style={{ display: "flex", background: C.cream, borderRadius: 9, padding: 3, gap: 2 }}>
                {[["todos", "Todos"], ["sem", "Sem cobrança"], ["hoje", "A cobrar hoje"]].map(([v, lb]) => (
                  <button key={v} onClick={() => setFiltro(v)} className="cw-btn"
                    style={{ padding: "5px 11px", borderRadius: 7, fontSize: 12, fontWeight: 600, border: "none", background: filtro === v ? C.white : "transparent", color: filtro === v ? C.cafe : C.text3, boxShadow: filtro === v ? "0 1px 3px rgba(0,0,0,.08)" : "none" }}>{lb}</button>
                ))}
              </div>
            </div>
            <div style={{ overflowX: "auto" }}><div style={{ minWidth: 780 }}>
              <div style={{ display: "grid", gridTemplateColumns: colTit, gap: 8, padding: "10px 18px", background: C.cream, fontSize: 11, fontWeight: 700, color: C.text3 }}>
                <div>CLIENTE · DESCRIÇÃO</div><div style={{ textAlign: "right" }}>VENCIMENTO</div><div style={{ textAlign: "right" }}>ATRASO</div><div style={{ textAlign: "right" }}>VALOR</div><div style={{ textAlign: "right" }} title="Valor com multa de 2% e juros de 1% ao mês, até hoje">ATUALIZADO</div><div style={{ textAlign: "right" }}>AÇÕES</div>
              </div>
              {vencidosExib.length === 0 && <div style={{ padding: 22, textAlign: "center", fontSize: 13, color: C.text4 }}>{qi ? "Nenhum título para esse cliente." : faixaSel ? `Nenhum título na faixa ${faixaSel.lbl}.` : filtro === "sem" ? "Todos os títulos já têm ao menos uma cobrança registrada." : filtro === "hoje" ? "Nenhum título pendente de cobrança hoje. 👏" : "Nenhum título."}</div>}
              {vencidosExib.map(({ l, dias }) => { const uc = ultimaCobranca(l); const temTel = !!telDe(l); return (
                <div key={l.id} style={{ display: "grid", gridTemplateColumns: colTit, gap: 8, padding: "10px 18px", borderTop: `1px solid ${C.border2}`, alignItems: "center" }}>
                  <Cel>
                    <div style={{ fontWeight: 600 }}>{nomeCli(l)}</div>
                    <div style={{ fontSize: 11.5, color: C.text3 }}>{l.descricao || "—"}{l.origem === "inadimplencia_manual" ? " · manual" : ""}</div>
                    {uc && <div style={{ fontSize: 10.5, color: C.text4, marginTop: 2 }}>Cobrado: {uc.canal} · {uc.data}{(l.cobrancas || []).length > 1 ? ` (${l.cobrancas.length}×)` : ""}</div>}
                  </Cel>
                  <Cel style={{ textAlign: "right" }}>{l.dataVencimento || l.data || "—"}</Cel>
                  <Cel style={{ textAlign: "right" }}><Badge color={corAtraso(dias)}>{dias} dias</Badge></Cel>
                  <Cel style={{ textAlign: "right", fontWeight: 700, color: C.red }}>{fmt(l.valor)}</Cel>
                  <Cel style={{ textAlign: "right", color: C.text2 }}>{(() => { const e = encargosDe(l); return <span title={`Multa ${fmt(e.multa)} · juros ${fmt(e.juros)}`}>{fmt(e.total)}</span>; })()}</Cel>
                  <Cel style={{ display: "flex", gap: 2, justifyContent: "flex-end" }}>
                    <button onClick={() => cobrarWhats(l, dias)} disabled={!temTel} className="cw-btn" title={temTel ? "Cobrar por WhatsApp (abre a conversa e registra)" : "Cliente sem telefone cadastrado"} style={{ color: temTel ? "#25863f" : C.text4, padding: 5, opacity: temTel ? 1 : 0.4 }}><MessageSquare size={15} /></button>
                    <button onClick={() => setCobrar({ l, dias })} className="cw-btn" title="Registrar cobrança (ligação, e-mail…)" style={{ color: C.cafe, padding: 5 }}><Phone size={15} /></button>
                    <button onClick={() => setRecebendo(l)} className="cw-btn" title="Dar baixa (recebido)" style={{ color: C.green, padding: 5 }}><Check size={16} /></button>
                    <button onClick={() => excluir(l.id)} className="cw-btn" title="Excluir título" style={{ color: C.red, padding: 5 }}><Trash2 size={15} /></button>
                  </Cel>
                </div>
              ); })}
            </div></div>
          </Card>
        </>
      )}

      {modal && (
        <LancarInadimplenciaModal clientes={clientes} categorias={categorias} contas={contas}
          onClose={() => setModal(false)}
          onSave={(base) => { store.addLancamento(activeUnit, base); setModal(false); }} />
      )}
      {recebendo && (
        <BaixaModal lanc={recebendo} contas={contas} onClose={() => setRecebendo(null)}
          onConfirmar={(dados, extra) => { receber(recebendo, dados, extra); setRecebendo(null); }} />
      )}
      {cobrar && (
        <RegistrarCobrancaModal titulo={cobrar} nomeCli={nomeCli} historico={cobrar.l.cobrancas || []}
          onClose={() => setCobrar(null)}
          onSave={(canal, obs) => { registrarCobranca(cobrar.l, canal, obs); setCobrar(null); }} />
      )}
      {editarMsg && (
        <TemplateCobrancaModal atual={template} exemplo={vencidos[0]} preencher={preencherMsg}
          onClose={() => setEditarMsg(false)}
          onSave={(txt) => { store.setCobrancaTemplate(txt); setEditarMsg(false); }} />
      )}
    </>
  );
}

function TemplateCobrancaModal({ atual, exemplo, preencher, onClose, onSave }) {
  const [txt, setTxt] = useState(atual || COBRANCA_TEMPLATE_DEFAULT);
  const previa = exemplo
    ? preencher(txt, exemplo.l, exemplo.dias)
    : preencher(txt, { clienteNome: "Cliente Exemplo", descricao: "Mensalidade abril", valor: 250, dataVencimento: "10/04/2026" }, 32);
  const TAGS = ["{cliente}", "{descricao}", "{valor}", "{vencimento}", "{dias}"];
  return (
    <Modal title="Modelo da mensagem de cobrança" onClose={onClose} maxWidth={520}>
      <div style={{ fontSize: 12.5, color: C.text3, marginBottom: 10 }}>Texto usado no WhatsApp. Use os campos abaixo — eles são trocados pelos dados de cada título.</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
        {TAGS.map((t) => (
          <button key={t} onClick={() => setTxt((s) => s + " " + t)} className="cw-btn" style={{ fontSize: 11.5, fontWeight: 600, color: C.cafe, background: C.cafePale, borderRadius: 8, padding: "4px 9px" }}>{t}</button>
        ))}
      </div>
      <textarea value={txt} onChange={(e) => setTxt(e.target.value)} rows={5} style={{ ...inp, resize: "vertical", fontFamily: sans, lineHeight: 1.4 }} />
      <div style={{ marginTop: 12, background: "#e8f6ee", border: `1px solid #bfe6cd`, borderRadius: 12, padding: "10px 12px" }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "#25863f", marginBottom: 4 }}>PRÉVIA</div>
        <div style={{ fontSize: 13, color: C.text2, whiteSpace: "pre-wrap" }}>{previa}</div>
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
        <Btn variant="ghost" onClick={() => setTxt(COBRANCA_TEMPLATE_DEFAULT)}>Restaurar padrão</Btn>
        <Btn style={{ flex: 1, justifyContent: "center" }} disabled={!txt.trim()} onClick={() => txt.trim() && onSave(txt.trim())}>Salvar modelo</Btn>
      </div>
    </Modal>
  );
}

function RegistrarCobrancaModal({ titulo, nomeCli, historico = [], onClose, onSave }) {
  const [canal, setCanal] = useState("Ligação");
  const [obs, setObs] = useState("");
  const l = titulo.l;
  return (
    <Modal title="Registrar cobrança" onClose={onClose} maxWidth={460}>
      <div style={{ fontSize: 12.5, color: C.text3, marginBottom: 12 }}>
        <b>{nomeCli(l)}</b> · {l.descricao || "—"} · {fmt(l.valor)} · {titulo.dias} dia(s) em atraso.
      </div>
      <Field label="Canal do contato">
        <select value={canal} onChange={(e) => setCanal(e.target.value)} style={inp}>
          {["Ligação", "WhatsApp", "E-mail", "Presencial", "Outro"].map((c) => <option key={c}>{c}</option>)}
        </select>
      </Field>
      <Field label="Observação (opcional)">
        <input value={obs} onChange={(e) => setObs(e.target.value)} style={inp} placeholder="Ex: cliente prometeu pagar até sexta" />
      </Field>
      {historico.length > 0 && (
        <div style={{ marginBottom: 12, background: C.cream, borderRadius: 10, padding: 10, maxHeight: 130, overflowY: "auto" }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.text3, marginBottom: 6 }}>HISTÓRICO ({historico.length})</div>
          {historico.slice().reverse().map((h, i) => (
            <div key={i} style={{ fontSize: 12, color: C.text2, padding: "2px 0" }}>{h.data} · <b>{h.canal}</b>{h.obs ? ` — ${h.obs}` : ""}</div>
          ))}
        </div>
      )}
      <Btn style={{ width: "100%", justifyContent: "center" }} onClick={() => onSave(canal, obs)}>Registrar cobrança</Btn>
    </Modal>
  );
}

function LancarInadimplenciaModal({ clientes = [], categorias = [], contas = [], onClose, onSave }) {
  const catReceita = categorias.find((c) => { const s = SECOES.find((x) => x.key === c.secao); return !s || s.tipo === "ambos" || s.tipo === "entrada"; });
  const [f, setF] = useState({ clienteId: "", descricao: "", valor: 0, dataVencimento: "" });
  const podeSalvar = f.descricao.trim() && f.valor > 0 && f.dataVencimento.trim().length >= 8;
  const salvar = () => {
    if (!podeSalvar) return;
    const cli = clientes.find((c) => c.id === f.clienteId);
    onSave({
      tipo: "entrada", status: "previsto",
      descricao: f.descricao, valor: f.valor,
      categoria: catReceita?.nome || "", subcategoria: (catReceita?.subs || [])[0] || "",
      clienteId: f.clienteId || null, clienteNome: cli?.nome || null,
      contaId: contas[0]?.id || "",
      dataVencimento: f.dataVencimento, data: f.dataVencimento, dataCompetencia: f.dataVencimento,
      origem: "inadimplencia_manual",
    });
  };
  return (
    <Modal title="Lançar inadimplência" onClose={onClose} maxWidth={480}>
      <div style={{ fontSize: 12.5, color: C.text3, marginBottom: 14 }}>Registre uma dívida em aberto (do passado ou atual). Ela aparece como inadimplente pelo vencimento e sai daqui quando você marcar como recebida.</div>
      <Field label="Cliente">
        <select value={f.clienteId} onChange={(e) => setF({ ...f, clienteId: e.target.value })} style={inp}>
          <option value="">— sem cliente —</option>
          {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
      </Field>
      <Field label="Descrição">
        <input value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} style={inp} placeholder="Ex: Mensalidade atrasada · maio/2026" />
      </Field>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Valor (R$)"><input type="number" min="0" step="0.01" value={f.valor} onChange={(e) => setF({ ...f, valor: +e.target.value })} style={inp} /></Field>
        <Field label="Vencimento"><input value={f.dataVencimento} onChange={(e) => setF({ ...f, dataVencimento: maskData(e.target.value) })} style={inp} placeholder="DD/MM/AAAA" inputMode="numeric" /></Field>
      </div>
      <Btn disabled={!podeSalvar} style={{ width: "100%", justifyContent: "center", marginTop: 6, opacity: podeSalvar ? 1 : 0.5 }} onClick={salvar}>Lançar inadimplência</Btn>
    </Modal>
  );
}

// ===== PROVISÃO / DRE PROVISIONADO =========================================
function Provisao({ store, activeUnit, lancamentos = [], categorias = [], unidadeNome = "", onNovaDespesa }) {
  const [incluirRealizado, setIncluirRealizado] = useState(false);
  const [anoSel, setAnoSel] = useState(ANO_ATUAL);
  const contratos = store.contratosDe(activeUnit).filter((c) => c.status === "ativo");
  // Faixa de competências do contrato DENTRO do ano projetado (anoSel). Contratos
  // que atravessam a virada do ano aparecem só com os meses que caem neste ano.
  const faixaAno = (c) => {
    const ci = Math.max(store.compInicioContrato(c), anoSel * 12);
    const cf = Math.min(store.compFimContrato(c), anoSel * 12 + 11);
    return { ci, cf, meses: Math.max(0, cf - ci + 1) };
  };

  // Base da provisão: lançamentos PREVISTOS (já incluem contratos recorrentes e
  // despesas recorrentes). Opcionalmente soma os realizados (pagos) p/ ver a
  // projeção total do ano.
  const base = semTransferencias(lancamentos).filter((l) => anoDoLancamento(l) === anoSel && (incluirRealizado ? true : l.status === "previsto"));

  const linhasMes = MESES.map((lbl, m) => {
    const rec = base.filter((l) => l.tipo === "entrada" && l.mes === m).reduce((s, l) => s + l.valor, 0);
    const desp = base.filter((l) => l.tipo === "saida" && l.mes === m).reduce((s, l) => s + l.valor, 0);
    return { m, lbl, rec, desp, res: rec - desp };
  });
  const totRec = linhasMes.reduce((s, x) => s + x.rec, 0);
  const totDesp = linhasMes.reduce((s, x) => s + x.desp, 0);
  const totRes = totRec - totDesp;

  const dre = calcDRE(base, categorias);
  const margem = dre.rb > 0 ? (dre.lucroLiq / dre.rb) * 100 : 0;

  // Despesas recorrentes agrupadas (por grupo de recorrência ou descrição).
  const despRecMap = new Map();
  base.filter((l) => l.tipo === "saida" && l.recorrente).forEach((l) => {
    const k = l.grupoRecorrencia || l.descricao;
    const g = despRecMap.get(k) || { descricao: l.descricao, categoria: l.categoria, valorMensal: l.valor, meses: 0, total: 0, mesesSet: new Set() };
    g.meses += 1; g.total += l.valor; g.mesesSet.add(Number(l.mes) || 0); despRecMap.set(k, g);
  });
  // Meses SEM provisão: buracos dentro do intervalo coberto pela recorrência
  // (ex.: aluguel provisionado jan–dez mas faltando maio). Fora do intervalo
  // (antes do início ou depois do fim) não é buraco.
  const despRec = [...despRecMap.values()].map((g) => ({ ...g, gaps: mesesSemProvisao([...g.mesesSet]) })).sort((a, b) => b.total - a.total);
  const despComGap = despRec.filter((g) => g.gaps.length > 0);
  const totContratos = contratos.reduce((s, c) => s + c.valorMensal * faixaAno(c).meses, 0);
  const totDespRec = despRec.reduce((s, g) => s + g.total, 0);

  const Cel = ({ children, style }) => <div style={{ fontSize: 13, ...style }}>{children}</div>;
  const Linha = ({ label, valor, tipo }) => (
    <div style={{ display: "flex", justifyContent: "space-between", padding: "9px 0", borderBottom: `1px solid ${C.border2}` }}>
      <span style={{ fontSize: 13.5, fontWeight: tipo === "b" || tipo === "f" ? 700 : 500, color: tipo === "f" ? C.text : C.text2 }}>{label}</span>
      <span style={{ fontFamily: serif, fontSize: tipo === "f" ? 16 : 14, color: valor < 0 ? C.red : (tipo === "f" ? C.teal : C.text) }}>{fmt(valor)}</span>
    </div>
  );
  const modo = incluirRealizado ? "tudo" : "prev";
  const gcol = "90px 1fr 1fr 1fr";
  const exportar = () => exportarProvisaoExcel({
    ano: anoSel, modo: incluirRealizado ? "Provisionado + realizado" : "Só provisionado",
    projRows: linhasMes.map((x) => ({ mes: `${x.lbl}/${anoSel}`, rec: x.rec, desp: x.desp, res: x.res })),
    dre,
    contratoRows: contratos.map((c) => { const r = faixaAno(c); return { cliente: c.cliente, plano: c.plano, periodo: `${MESES[((r.ci % 12) + 12) % 12]}–${MESES[((r.cf % 12) + 12) % 12]}/${anoSel}`, valorMensal: c.valorMensal, meses: r.meses, total: c.valorMensal * r.meses }; }).filter((row) => row.meses > 0),
    despRows: despRec.map((g) => ({ descricao: g.descricao, categoria: g.categoria, valorMensal: g.valorMensal, meses: g.meses, total: g.total })),
    unidadeNome,
  }).catch((e) => avisar.erro("Não foi possível exportar: " + (e?.message || e)));

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
        <div>
          <div style={{ fontFamily: serif, fontSize: 20 }}>Provisão · DRE Provisionado</div>
          <div style={{ fontSize: 12.5, color: C.text3, maxWidth: 680 }}>Projeção do ano pelos lançamentos previstos — contratos recorrentes (receita) e despesas recorrentes. Planeje o resultado antes de acontecer. Ao dar baixa (receber/pagar), o valor sai da provisão e vira caixa.</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ display: "flex", background: C.cream, borderRadius: 10, padding: 3, gap: 2 }}>
            {[["prev", "Só provisionado"], ["tudo", "Provisionado + realizado"]].map(([v, lb]) => (
              <button key={v} onClick={() => setIncluirRealizado(v === "tudo")} className="cw-btn"
                style={{ padding: "6px 12px", borderRadius: 8, fontSize: 12, fontWeight: 600, border: "none",
                  background: modo === v ? C.white : "transparent", color: modo === v ? C.cafe : C.text3, boxShadow: modo === v ? "0 1px 3px rgba(0,0,0,.08)" : "none" }}>{lb}</button>
            ))}
          </div>
          <SeletorAno valor={anoSel} onChange={setAnoSel} anos={anosDisponiveis(lancamentos)} />
          <Btn variant="soft" onClick={exportar}><Download size={15} /> Exportar Excel</Btn>
          <Btn variant="soft" onClick={onNovaDespesa}><Plus size={15} /> Despesa recorrente</Btn>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12, marginBottom: 16 }}>
        <Card><div style={{ fontSize: 12.5, color: C.text3 }}>Receita provisionada ({anoSel})</div><div style={{ fontFamily: serif, fontSize: 24, color: C.green }}>{fmt(totRec)}</div></Card>
        <Card><div style={{ fontSize: 12.5, color: C.text3 }}>Despesa provisionada ({anoSel})</div><div style={{ fontFamily: serif, fontSize: 24, color: C.red }}>{fmt(totDesp)}</div></Card>
        <Card><div style={{ fontSize: 12.5, color: C.text3 }}>Resultado provisionado</div><div style={{ fontFamily: serif, fontSize: 24, color: totRes >= 0 ? C.teal : C.red }}>{fmt(totRes)}</div></Card>
        <Card><div style={{ fontSize: 12.5, color: C.text3 }}>Margem projetada</div><div style={{ fontFamily: serif, fontSize: 24 }}>{margem.toFixed(1)}%</div></Card>
      </div>

      <Card style={{ padding: 0, overflow: "hidden", marginBottom: 16 }}>
        <div style={{ padding: "12px 18px", borderBottom: `1px solid ${C.border2}`, fontWeight: 700, fontSize: 13.5 }}>Projeção mês a mês</div>
        <div style={{ overflowX: "auto" }}><div style={{ minWidth: 560 }}>
          <div style={{ display: "grid", gridTemplateColumns: gcol, gap: 8, padding: "10px 18px", background: C.cream, fontSize: 11, fontWeight: 700, color: C.text3 }}>
            <div>MÊS</div><div style={{ textAlign: "right" }}>RECEITAS</div><div style={{ textAlign: "right" }}>DESPESAS</div><div style={{ textAlign: "right" }}>RESULTADO</div>
          </div>
          {linhasMes.map((x) => (
            <div key={x.m} style={{ display: "grid", gridTemplateColumns: gcol, gap: 8, padding: "9px 18px", borderTop: `1px solid ${C.border2}`, alignItems: "center", opacity: (x.rec || x.desp) ? 1 : 0.5 }}>
              <Cel style={{ fontWeight: 600 }}>{x.lbl}/{anoSel}</Cel>
              <Cel style={{ textAlign: "right", color: x.rec ? C.green : C.text4 }}>{x.rec ? fmt(x.rec) : "—"}</Cel>
              <Cel style={{ textAlign: "right", color: x.desp ? C.red : C.text4 }}>{x.desp ? fmt(x.desp) : "—"}</Cel>
              <Cel style={{ textAlign: "right", fontWeight: 700, color: x.res > 0 ? C.teal : x.res < 0 ? C.red : C.text4 }}>{(x.rec || x.desp) ? fmt(x.res) : "—"}</Cel>
            </div>
          ))}
          <div style={{ display: "grid", gridTemplateColumns: gcol, gap: 8, padding: "12px 18px", background: C.cream, fontWeight: 700 }}>
            <Cel style={{ fontFamily: serif }}>ANO</Cel>
            <Cel style={{ textAlign: "right", color: C.green }}>{fmt(totRec)}</Cel>
            <Cel style={{ textAlign: "right", color: C.red }}>{fmt(totDesp)}</Cel>
            <Cel style={{ textAlign: "right", color: totRes >= 0 ? C.teal : C.red }}>{fmt(totRes)}</Cel>
          </div>
        </div></div>
      </Card>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 16, marginBottom: 16 }}>
        <Card>
          <div style={{ fontFamily: serif, fontSize: 17, marginBottom: 10 }}>DRE Provisionado ({anoSel})</div>
          <Linha label="Receita Operacional Bruta" valor={dre.rb} />
          <Linha label="(−) Tributos" valor={-dre.trib} />
          <Linha label="= Receita Líquida" valor={dre.recLiq} tipo="b" />
          <Linha label="(−) Custo Direto" valor={-dre.cd} />
          <Linha label="= Lucro Bruto" valor={dre.lucroBruto} tipo="b" />
          <Linha label="(−) Despesas Operacionais" valor={-dre.dop} />
          <Linha label="= Resultado Provisionado" valor={dre.lucroLiq} tipo="f" />
        </Card>

        <Card style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", borderBottom: `1px solid ${C.border2}`, fontWeight: 700, fontSize: 13.5, display: "flex", justifyContent: "space-between" }}>
            <span>Contratos recorrentes (receita)</span><span style={{ color: C.green }}>{fmt(totContratos)}</span>
          </div>
          {contratos.filter((c) => faixaAno(c).meses > 0).length === 0 && <div style={{ padding: 16, fontSize: 12.5, color: C.text4 }}>Nenhum contrato ativo em {anoSel}. Crie em Financeiro → Contratos; as parcelas entram na provisão automaticamente.</div>}
          {contratos.map((c) => { const r = faixaAno(c); if (r.meses <= 0) return null; return (
            <div key={c.id} style={{ padding: "10px 16px", borderTop: `1px solid ${C.border2}`, display: "flex", justifyContent: "space-between", gap: 10 }}>
              <div><div style={{ fontSize: 13, fontWeight: 600 }}>{c.cliente}</div><div style={{ fontSize: 11.5, color: C.text3 }}>{c.plano} · {MESES[((r.ci % 12) + 12) % 12]}–{MESES[((r.cf % 12) + 12) % 12]}/{anoSel}</div></div>
              <div style={{ textAlign: "right" }}><div style={{ fontFamily: serif, fontSize: 14 }}>{fmt(c.valorMensal)}<span style={{ fontSize: 11, color: C.text3 }}>/mês</span></div><div style={{ fontSize: 11, color: C.text3 }}>{r.meses} {r.meses === 1 ? "mês" : "meses"}</div></div>
            </div>
          ); })}
        </Card>
      </div>

      {despComGap.length > 0 && (
        <Card style={{ marginBottom: 16, padding: 14, borderLeft: `4px solid ${C.amber}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <AlertTriangle size={16} color={C.amber} />
            <div style={{ fontWeight: 700, fontSize: 13.5 }}>{despComGap.length} despesa(s) recorrente(s) com mês sem provisão em {anoSel}</div>
          </div>
          <div style={{ fontSize: 12.5, color: C.text3 }}>
            Há buracos no meio da recorrência — provável parcela não gerada. Revise a despesa e complete os meses faltantes:
            <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
              {despComGap.map((g, i) => <li key={i}><b>{g.descricao}</b>: falta {g.gaps.map((m) => `${MESES[m]}`).join(", ")}</li>)}
            </ul>
          </div>
        </Card>
      )}

      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "12px 18px", borderBottom: `1px solid ${C.border2}`, fontWeight: 700, fontSize: 13.5, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>Despesas recorrentes</span>
          <span style={{ display: "flex", gap: 10, alignItems: "center" }}><span style={{ color: C.red }}>{fmt(totDespRec)}</span><Btn variant="soft" onClick={onNovaDespesa} style={{ padding: "5px 10px", fontSize: 12 }}><Plus size={13} /> Nova</Btn></span>
        </div>
        {despRec.length === 0 ? (
          <div style={{ padding: 16, fontSize: 12.5, color: C.text4 }}>Nenhuma despesa recorrente provisionada. Clique em “Nova” (aluguel, energia, folha…), escolhendo <b>Mensal</b> e o nº de meses — cada parcela entra na provisão.</div>
        ) : (
          <div style={{ overflowX: "auto" }}><div style={{ minWidth: 560 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 120px 80px 120px", gap: 8, padding: "10px 18px", background: C.cream, fontSize: 11, fontWeight: 700, color: C.text3 }}>
              <div>DESCRIÇÃO · CATEGORIA</div><div style={{ textAlign: "right" }}>VALOR/MÊS</div><div style={{ textAlign: "right" }}>MESES</div><div style={{ textAlign: "right" }}>TOTAL</div>
            </div>
            {despRec.map((g, i) => {
              const ms = [...g.mesesSet].sort((a, b) => a - b);
              const ini = ms[0], fim = ms[ms.length - 1];
              return (
              <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 120px 80px 120px", gap: 8, padding: "9px 18px", borderTop: `1px solid ${C.border2}`, alignItems: "center" }}>
                <Cel>
                  <div style={{ fontWeight: 600 }}>{g.descricao}{g.gaps.length > 0 && <span style={{ marginLeft: 8, fontSize: 10.5, fontWeight: 700, color: C.amber }}>● falta {g.gaps.map((m) => MESES[m]).join(", ")}</span>}</div>
                  <div style={{ fontSize: 11.5, color: C.text3, marginBottom: 3 }}>{g.categoria || "—"}</div>
                  <div style={{ display: "flex", gap: 2 }} title="Meses provisionados no ano; vermelho = buraco na recorrência">
                    {MESES.map((lbl, m) => {
                      const dentro = ms.length > 0 && m >= ini && m <= fim;
                      const tem = g.mesesSet.has(m);
                      const cor = tem ? C.teal : dentro ? C.red : C.border;
                      return <span key={m} title={`${lbl}${tem ? "" : dentro ? " — sem provisão" : ""}`} style={{ width: 9, height: 9, borderRadius: 2, background: cor, opacity: tem || dentro ? 1 : 0.4 }} />;
                    })}
                  </div>
                </Cel>
                <Cel style={{ textAlign: "right" }}>{fmt(g.valorMensal)}</Cel>
                <Cel style={{ textAlign: "right" }}>{g.meses}</Cel>
                <Cel style={{ textAlign: "right", fontWeight: 700, color: C.red }}>{fmt(g.total)}</Cel>
              </div>
            ); })}
          </div></div>
        )}
      </Card>
    </>
  );
}

// ===== FORMULÁRIOS =========================================================
function LancamentoForm({ inicial, contas, categorias, clientes = [], fornecedores = [], onSave }) {
  const permite = (secaoKey, tipo) => {
    const s = SECOES.find((x) => x.key === secaoKey);
    return !s || s.tipo === "ambos" || s.tipo === tipo;
  };
  const catsDoTipo = (tipo) => categorias.filter((c) => permite(c.secao, tipo));
  const subsDe = (catNome) => categorias.find((c) => c.nome === catNome)?.subs || [];
  // `inicial` é usado tanto na edição (tem id) quanto na DUPLICAÇÃO (vem com os
  // dados, mas sem id) e no novo lançamento (objeto vazio {}). Antes isto
  // descartava `inicial` quando não havia id, zerando a duplicação.
  const init = inicial || {};
  const [f, setF] = useState(() => {
    const tipo = init.tipo || "entrada";
    const cat = init.categoria || catsDoTipo(tipo)[0]?.nome || "";
    const subList = subsDe(cat);
    return {
      tipo,
      descricao: init.descricao || "",
      categoria: cat,
      subcategoria: init.subcategoria || subList[0] || "",
      valor: init.valor || 0,
      contaId: init.contaId || contas[0]?.id || "",
      dataCompetencia: init.dataCompetencia || init.data || "",
      dataVencimento: init.dataVencimento || "",
      dataPagamento: init.dataPagamento || (init.status !== "previsto" ? (init.data || "") : ""),
      status: init.status || "pago",
      clienteId: init.clienteId || "",
      fornecedorId: init.fornecedorId || "",
      pagadorNome: init.pagadorNome || "",
      anexo: init.anexo || null,
    };
  });

  const cats = catsDoTipo(f.tipo);
  const subs = subsDe(f.categoria);

  const trocaTipo = (tipo) => {
    const cat = catsDoTipo(tipo)[0]?.nome || "";
    setF({ ...f, tipo, categoria: cat, subcategoria: subsDe(cat)[0] || "" });
  };
  const trocaCat = (cat) => {
    setF({ ...f, categoria: cat, subcategoria: subsDe(cat)[0] || "" });
  };

  return (
    <>
      <Field label="Tipo">
        <div style={{ display: "flex", gap: 8 }}>
          {[["entrada", "Entrada", C.green], ["saida", "Saída", C.red]].map(([v, lb, cor]) => (
            <button key={v} type="button" onClick={() => trocaTipo(v)}
              style={{ flex: 1, padding: "10px 0", borderRadius: 10, fontFamily: sans, fontSize: 14, fontWeight: 600, border: `1px solid ${f.tipo === v ? cor : C.border}`, background: f.tipo === v ? cor : C.white, color: f.tipo === v ? "#fff" : C.text2 }}>
              {lb}
            </button>
          ))}
        </div>
      </Field>
      <Field label="Descrição — do que se trata">
        <input value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} style={inp} placeholder="Ex: Mensalidade da Sala 3 · Ciatos Log" />
      </Field>
      {f.tipo === "entrada" && (
        <>
          <Field label="Pagador (quem pagou) — opcional, se for diferente do cliente">
            <input value={f.pagadorNome} onChange={(e) => setF({ ...f, pagadorNome: e.target.value })} style={inp} placeholder="Nome de quem efetuou o pagamento" />
          </Field>
          <Field label="Cliente (opcional) — a quem o recebimento é atribuído">
            <select value={f.clienteId} onChange={(e) => setF({ ...f, clienteId: e.target.value })} style={inp}>
              <option value="">— sem cliente —</option>
              {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
            {clientes.length === 0 && <div style={{ fontSize: 11, color: C.text4, marginTop: 4 }}>Nenhum cliente cadastrado nesta unidade ainda.</div>}
          </Field>
        </>
      )}
      {f.tipo === "saida" && (
        <Field label="Fornecedor (opcional)">
          <select value={f.fornecedorId} onChange={(e) => setF({ ...f, fornecedorId: e.target.value })} style={inp}>
            <option value="">— sem fornecedor —</option>
            {fornecedores.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
        </Field>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Valor (R$)">
          <input type="number" min="0" step="0.01" value={f.valor} onChange={(e) => setF({ ...f, valor: +e.target.value })} style={inp} />
        </Field>
        <Field label="Conta">
          <select value={f.contaId} onChange={(e) => setF({ ...f, contaId: e.target.value })} style={inp}>
            {contas.map((c) => <option key={c.id} value={c.id}>{c.banco}</option>)}
          </select>
        </Field>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Categoria (grupo no DRE)" style={{ marginBottom: 4 }}>
          <select value={f.categoria} onChange={(e) => trocaCat(e.target.value)} style={inp}>
            {cats.map((c) => <option key={c.id} value={c.nome}>{c.nome}</option>)}
          </select>
        </Field>
        <Field label="Subcategoria" style={{ marginBottom: 4 }}>
          <select value={f.subcategoria} onChange={(e) => setF({ ...f, subcategoria: e.target.value })} style={inp}>
            {subs.length === 0 && <option value="">—</option>}
            {subs.map((s) => <option key={s}>{s}</option>)}
          </select>
        </Field>
      </div>
      <div style={{ fontSize: 11, color: C.text4, marginBottom: 12 }}>
        A subcategoria aparece <b>dentro</b> da categoria na DRE. Gerencie na aba Categorias.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
        <Field label="Competência">
          <input value={f.dataCompetencia} onChange={(e) => setF({ ...f, dataCompetencia: maskData(e.target.value) })} style={inp} placeholder="DD/MM/AAAA" inputMode="numeric" />
        </Field>
        <Field label="Vencimento">
          <input value={f.dataVencimento} onChange={(e) => setF({ ...f, dataVencimento: maskData(e.target.value) })} style={inp} placeholder="DD/MM/AAAA" inputMode="numeric" />
        </Field>
        <Field label="Pagamento">
          <input value={f.dataPagamento} onChange={(e) => setF({ ...f, dataPagamento: maskData(e.target.value) })} style={inp} placeholder="DD/MM/AAAA" inputMode="numeric" />
        </Field>
      </div>
      <div style={{ fontSize: 11, color: C.text4, marginBottom: 10 }}>
        <b>Competência</b> = mês a que se refere (entra no DRE). <b>Vencimento</b> = quando vence. <b>Pagamento</b> = quando foi pago/recebido.
      </div>
      <Field label="Situação">
        <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} style={inp}>
          <option value="pago">Pago/recebido</option>
          <option value="previsto">Previsto</option>
        </select>
      </Field>
      <Field label="Anexo / comprovante (opcional)">
        <FileInput value={f.anexo} onChange={(v) => setF({ ...f, anexo: v })} label="Anexar comprovante" />
      </Field>
      <Btn style={{ width: "100%", justifyContent: "center", marginTop: 4 }} onClick={() => {
        if (!f.descricao.trim() || !(f.valor > 0)) return;
        const clienteId = f.tipo === "entrada" ? (f.clienteId || null) : null;
        const clienteNome = clienteId ? (clientes.find((c) => c.id === clienteId)?.nome || "") : null;
        const pagadorNome = f.tipo === "entrada" ? (f.pagadorNome || "").trim() || null : null;
        // `data` (usado no extrato/dia) = pagamento, senão competência/vencimento.
        const data = f.dataPagamento || f.dataCompetencia || f.dataVencimento || "";
        onSave({ ...f, clienteId, clienteNome, pagadorNome, fornecedorId: f.tipo === "saida" ? (f.fornecedorId || null) : null, data });
      }}>
        {inicial.id ? "Salvar lançamento" : "Adicionar lançamento"}
      </Btn>
    </>
  );
}

function ContaForm({ inicial, onSave }) {
  const [f, setF] = useState({ banco: inicial.banco || "", tipo: inicial.tipo || "Conta corrente", saldo: inicial.saldo || 0 });
  return (
    <>
      <Field label="Banco / Instituição">
        <input value={f.banco} onChange={(e) => setF({ ...f, banco: e.target.value })} style={inp} placeholder="Ex: Itaú, Sicoob, Caixa da loja" />
      </Field>
      <Field label="Tipo de conta">
        <select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })} style={inp}>
          {["Conta corrente", "Conta poupança", "Conta digital", "Dinheiro", "Cartão"].map((t) => <option key={t}>{t}</option>)}
        </select>
      </Field>
      <Field label="Saldo inicial (R$)">
        <input type="number" step="0.01" value={f.saldo} onChange={(e) => setF({ ...f, saldo: +e.target.value })} style={inp} />
        <div style={{ fontSize: 11, color: C.text4, marginTop: 4 }}>Saldo de abertura desta conta. O Fluxo de caixa parte dele e soma os lançamentos — o saldo atual é calculado automaticamente.</div>
      </Field>
      <Btn style={{ width: "100%", justifyContent: "center", marginTop: 4 }} onClick={() => f.banco.trim() && onSave(f)}>
        {inicial.id ? "Salvar conta" : "Adicionar conta"}
      </Btn>
    </>
  );
}
