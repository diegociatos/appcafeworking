import { useState } from "react";
import { confirmar, avisar } from "../../lib/dialogos.js";
import { Edit3, Plus, Search, Trash2, Truck } from "lucide-react";
import { Card, Btn, Field, Empty, Modal } from "../../components/ui.jsx";
import { C, fmt, inp } from "../../lib/theme.js";
import { validarFornecedor, filtrarFornecedores, fornecedorDuplicado } from "../../lib/fornecedores.js";

export default function Fornecedores({ store, activeUnit, lancamentos }) {
  const lista = store.fornecedoresDe(activeUnit);
  const [busca, setBusca] = useState("");
  const [editando, setEditando] = useState(null);
  const visiveis = filtrarFornecedores(lista, busca);

  const resumo = (id) => {
    let aberto = 0, pago = 0;
    for (const l of lancamentos) {
      if (l.fornecedorId !== id || l.tipo !== "saida") continue;
      if (l.status === "pago") pago += l.valor; else if (l.status === "previsto") aberto += l.valor;
    }
    return { aberto, pago };
  };
  const excluir = async (f) => {
    const n = lancamentos.filter((l) => l.fornecedorId === f.id).length;
    if (n) { avisar.erro(`${f.nome} está em ${n} lançamento(s) e não pode ser excluído. Troque o fornecedor desses lançamentos antes.`); return; }
    if (await confirmar(`Excluir o fornecedor ${f.nome}?`)) store.removeFornecedor(f.id);
  };

  const td = { padding: "11px 14px", fontSize: 13, borderTop: `1px solid ${C.border2}`, verticalAlign: "top" };
  const th = { textAlign: "left", padding: "10px 14px", fontSize: 10.5, fontWeight: 700, color: C.text3, letterSpacing: 0.6, whiteSpace: "nowrap" };

  return (
    <>
      <Card style={{ padding: 12, marginBottom: 14, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <div style={{ position: "relative", flex: "1 1 240px" }}>
          <Search size={15} color={C.text3} style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)" }} />
          <input aria-label="Buscar fornecedor" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome, CPF/CNPJ ou e-mail" style={{ ...inp, width: "100%", paddingLeft: 34 }} />
        </div>
        <Btn onClick={() => setEditando({})}><Plus size={16} /> Novo Fornecedor</Btn>
      </Card>

      {visiveis.length === 0 ? (
        <Card><Empty icon={Truck} title={lista.length ? "Nada encontrado" : "Nenhum fornecedor"} sub={lista.length ? "Ajuste a busca." : "Cadastre quem você paga para escolher o fornecedor nas contas a pagar."} /></Card>
      ) : (
        <Card style={{ padding: 0, overflowX: "auto" }}>
          <table style={{ width: "100%", minWidth: 760, borderCollapse: "collapse" }}>
            <thead><tr>{["FORNECEDOR", "CONTATO", "PAGAMENTO", "EM ABERTO", "JÁ PAGO", ""].map((h, i) => <th key={i} style={th}>{h}</th>)}</tr></thead>
            <tbody>
              {visiveis.map((f) => {
                const r = resumo(f.id);
                return (
                  <tr key={f.id} className="cw-row">
                    <td style={td}>
                      <div style={{ fontWeight: 600 }}>{f.nome}</div>
                      {f.documento && <div style={{ fontSize: 11, color: C.text4 }}>{f.documento}</div>}
                    </td>
                    <td style={td}>
                      {f.telefone && <div>{f.telefone}</div>}
                      {f.email && <div style={{ fontSize: 11.5, color: C.text3, overflowWrap: "anywhere" }}>{f.email}</div>}
                    </td>
                    <td style={td}>
                      {f.pix && <div style={{ overflowWrap: "anywhere" }}>Pix: {f.pix}</div>}
                      {(f.banco || f.agencia || f.conta) && <div style={{ fontSize: 11.5, color: C.text3 }}>{[f.banco, f.agencia && `ag. ${f.agencia}`, f.conta && `conta ${f.conta}`].filter(Boolean).join(" · ")}</div>}
                    </td>
                    <td style={{ ...td, whiteSpace: "nowrap", color: r.aberto ? C.red : C.text4 }}>{fmt(r.aberto)}</td>
                    <td style={{ ...td, whiteSpace: "nowrap", color: r.pago ? C.text2 : C.text4 }}>{fmt(r.pago)}</td>
                    <td style={{ ...td, whiteSpace: "nowrap", textAlign: "right" }}>
                      <button type="button" className="cw-btn" onClick={() => setEditando(f)} title="Editar" aria-label={`Editar ${f.nome}`} style={{ color: C.text3, padding: 6 }}><Edit3 size={15} /></button>
                      <button type="button" className="cw-btn" onClick={() => excluir(f)} title="Excluir" aria-label={`Excluir ${f.nome}`} style={{ color: C.red, padding: 6 }}><Trash2 size={15} /></button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      {editando && (
        <Modal title={editando.id ? "Editar Fornecedor" : "Novo Fornecedor"} onClose={() => setEditando(null)} maxWidth={520}>
          <FornecedorForm inicial={editando} lista={lista} onSalvar={(dados) => {
            if (editando.id) store.updateFornecedor(editando.id, dados); else store.addFornecedor(activeUnit, dados);
            setEditando(null);
          }} />
        </Modal>
      )}
    </>
  );
}

function FornecedorForm({ inicial, lista, onSalvar }) {
  const [f, setF] = useState(() => ({ nome: "", tipoPessoa: "PJ", documento: "", email: "", telefone: "", endereco: "", banco: "", agencia: "", conta: "", pix: "", observacoes: "", ...inicial }));
  const [erro, setErro] = useState("");
  const campo = (k, label, placeholder = "") => (
    <Field label={label}>
      <input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} style={inp} placeholder={placeholder} />
    </Field>
  );
  const salvar = async (e) => {
    e.preventDefault();
    const r = validarFornecedor(f);
    if (!r.ok) { setErro(r.erro); return; }
    const dup = fornecedorDuplicado(lista, f);
    if (dup && !await confirmar(`Já existe o fornecedor "${dup.nome}"${dup.documento ? ` (${dup.documento})` : ""}.\n\nSalvar mesmo assim?`)) return;
    onSalvar(r.dados);
  };
  const duas = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 };
  return (
    <form onSubmit={salvar}>
      {campo("nome", "Nome ou razão social")}
      <div style={duas}>
        <Field label="Tipo">
          <select value={f.tipoPessoa} onChange={(e) => setF({ ...f, tipoPessoa: e.target.value })} style={inp}>
            <option value="PJ">Pessoa jurídica</option>
            <option value="PF">Pessoa física</option>
          </select>
        </Field>
        {campo("documento", f.tipoPessoa === "PF" ? "CPF" : "CNPJ")}
      </div>
      <div style={duas}>{campo("telefone", "Telefone")}{campo("email", "E-mail")}</div>
      {campo("endereco", "Endereço")}
      {campo("pix", "Chave Pix")}
      <div style={{ display: "grid", gridTemplateColumns: "1.3fr 0.8fr 1fr", gap: 12 }}>
        {campo("banco", "Banco")}{campo("agencia", "Agência")}{campo("conta", "Conta")}
      </div>
      {campo("observacoes", "Observações", "Contrato, prazo, com quem falar…")}
      {erro && <div role="alert" style={{ fontSize: 12.5, color: C.red, marginBottom: 12 }}>{erro}</div>}
      <Btn type="submit" style={{ width: "100%", justifyContent: "center" }}>Salvar Fornecedor</Btn>
    </form>
  );
}
