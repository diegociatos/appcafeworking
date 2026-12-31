// Grupo empresarial do cliente (auditoria 30/12, seção 5): liga empresas do mesmo grupo SEM misturá-las.
// Cada empresa segue sendo um cliente com CPF/CNPJ, contratos e cobranças próprios; aqui só se vê o conjunto.
import { useState } from "react";
import { Link2, Unlink } from "lucide-react";
import { Btn } from "./ui.jsx";
import { C, fmt, inp } from "../lib/theme.js";
import { useStore } from "../lib/store.jsx";
import { podeGravarEntidade } from "../lib/permissoes.js";
import { fichaDoCliente } from "../lib/ficha360.js";
import { grupoDoCliente, gruposDaUnidade, irmaosDoGrupo } from "../lib/clientesGrupo.js";
import { formatarDocumento } from "../lib/documentoBr.js";
import { confirmar } from "../lib/dialogos.js";
import { mensagemDe } from "../lib/erros.js";

export default function GrupoEmpresarialCliente({ cli, veFinanceiro }) {
  const store = useStore();
  const { perfil, clientes, gruposEmpresariais, vincularClienteAoGrupo, desvincularClienteDoGrupo } = store;
  const podeEditar = podeGravarEntidade(perfil, "gruposEmpresariais", {});
  const grupo = grupoDoCliente(gruposEmpresariais, cli.id);
  const irmaos = irmaosDoGrupo(grupo, clientes, cli.id);
  const gruposUnidade = gruposDaUnidade(gruposEmpresariais, cli.unidadeId);
  const lancamentos = veFinanceiro ? store.lancamentosDe(cli.unidadeId) : [];
  const [escolha, setEscolha] = useState(""); // "" = ainda não escolheu | id do grupo | "__novo"
  const [novoNome, setNovoNome] = useState("");
  const [erro, setErro] = useState("");

  const vincular = () => {
    setErro("");
    try {
      vincularClienteAoGrupo(cli.unidadeId, cli.id, escolha === "__novo" ? { novoNome } : { grupoId: escolha });
      setEscolha(""); setNovoNome("");
    } catch (e) { setErro(mensagemDe(e, "Não foi possível vincular ao grupo.")); }
  };
  const remover = async () => {
    if (!(await confirmar(`Tirar ${cli.nome} do grupo “${grupo.nome}”? Os cadastros, contratos e cobranças das empresas não mudam.`, { titulo: "Remover do grupo", textoConfirmar: "Remover do grupo" }))) return;
    desvincularClienteDoGrupo(cli.id);
  };
  const aberto = (c) => (veFinanceiro ? fichaDoCliente(c, { lancamentos }).financeiro : null);

  return (
    <div style={{ border: `1px solid ${C.border2}`, borderRadius: 12, padding: "12px 14px", marginBottom: 12 }}>
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.4, color: C.text3, marginBottom: 8 }}>GRUPO EMPRESARIAL</div>
      {grupo ? (
        <>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 2 }}>{grupo.nome}</div>
          <div style={{ fontSize: 12, color: C.text3, marginBottom: 8 }}>Cada empresa segue com cadastro, contratos e cobranças próprios; o grupo só liga as empresas.</div>
          {irmaos.length === 0 ? (
            <div style={{ fontSize: 12.5, color: C.text4, marginBottom: 8 }}>Esta é a única empresa do grupo até agora. Vincule as outras abrindo o cadastro de cada uma.</div>
          ) : irmaos.map((c) => {
            const f = aberto(c);
            return (
              <div key={c.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "4px 0", fontSize: 12.5, flexWrap: "wrap" }}>
                <span style={{ color: C.text2 }}>{c.nome}{c.cnpj ? ` · ${formatarDocumento(c.cnpj)}` : ""}</span>
                {f && <span style={{ fontWeight: 600, color: f.vencido ? C.red : C.text }}>{f.aberto ? `${fmt(f.aberto)} em aberto${f.vencido ? ` (${fmt(f.vencido)} vencido)` : ""}` : "Em dia"}</span>}
              </div>
            );
          })}
          {podeEditar && <div style={{ marginTop: 8 }}><Btn variant="ghost" onClick={remover}><Unlink size={14} /> Remover do Grupo</Btn></div>}
        </>
      ) : podeEditar ? (
        <>
          <div style={{ fontSize: 12.5, color: C.text3, marginBottom: 8 }}>Sem grupo. Vincule se esta empresa pertence a um grupo empresarial com outras empresas clientes.</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <select aria-label="Grupo empresarial" value={escolha} onChange={(e) => setEscolha(e.target.value)} style={{ ...inp, width: "auto", minWidth: 200, padding: "7px 8px" }}>
              <option value="">Escolher grupo…</option>
              {gruposUnidade.map((g) => <option key={g.id} value={g.id}>{g.nome} ({g.clienteIds.length})</option>)}
              <option value="__novo">+ Novo grupo…</option>
            </select>
            {escolha === "__novo" && <input aria-label="Nome do novo grupo" value={novoNome} onChange={(e) => setNovoNome(e.target.value)} placeholder="Nome do grupo (ex.: Grupo Mendes)" maxLength={80} style={{ ...inp, width: "auto", minWidth: 220, padding: "7px 10px" }} />}
            <Btn variant="soft" disabled={!escolha || (escolha === "__novo" && novoNome.trim().length < 2)} onClick={vincular}><Link2 size={14} /> Vincular ao Grupo</Btn>
          </div>
          {erro && <div role="alert" style={{ color: C.red, fontSize: 12.5, marginTop: 6 }}>{erro}</div>}
        </>
      ) : (
        <div style={{ fontSize: 12.5, color: C.text4 }}>Esta empresa não está em nenhum grupo.</div>
      )}
    </div>
  );
}
