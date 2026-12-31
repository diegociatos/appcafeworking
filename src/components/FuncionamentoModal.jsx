// Horário de funcionamento e fechamentos da unidade (feriado, recesso, manutenção).
// Quem abre: só a gestão (entidade "funcionamento"). Sem configuração a agenda fica livre, como antes.
import { useState } from "react";
import { Plus, Trash2, CalendarOff } from "lucide-react";
import { Btn, Modal, Field } from "./ui.jsx";
import { C, inp } from "../lib/theme.js";
import { HORARIOS } from "../lib/data.js";
import {
  DIAS_NOME, diasComercial, diasSemRestricao, feriadosNacionais, fechamentosDeFeriados, problemasDoFuncionamento, formatarData,
} from "../lib/funcionamento.js";

const HORAS_ABRIR = HORARIOS; // 07:00 .. 22:00
const HORAS_FECHAR = [...HORARIOS.slice(1), "23:00"]; // 08:00 .. 23:00

export default function FuncionamentoModal({ unidadeNome, config, onSalvar, onClose }) {
  const [dias, setDias] = useState(() => (config?.dias ? config.dias.map((d) => (d ? { ...d } : null)) : diasSemRestricao()));
  const [fechamentos, setFechamentos] = useState(() => (config?.fechamentos || []).map((f) => ({ ...f })));
  const anoAtual = new Date().getFullYear();
  const problemas = problemasDoFuncionamento({ dias, fechamentos });

  const setDia = (i, patch) => setDias((ds) => ds.map((d, k) => (k === i ? (patch === null ? null : { ...d, ...patch }) : d)));
  const abrirDia = (i) => setDia(i, { abre: "08:00", fecha: "18:00" });
  const setFech = (id, patch) => setFechamentos((fs) => fs.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  const novoFechamento = () => setFechamentos((fs) => [...fs, { id: `fc_${Date.now()}_${fs.length}`, de: "", ate: "", motivo: "" }]);
  const importarFeriados = (ano) => setFechamentos((fs) => [...fs, ...fechamentosDeFeriados({ fechamentos: fs }, ano)]);
  const feriadosNovos = (ano) => fechamentosDeFeriados({ fechamentos }, ano).length;

  const salvar = () => {
    const ordenados = fechamentos
      .filter((f) => f.de)
      .map((f) => ({ ...f, ate: f.ate || f.de, motivo: (f.motivo || "").trim() }))
      .sort((a, b) => a.de.localeCompare(b.de));
    onSalvar({ dias, fechamentos: ordenados });
    onClose();
  };

  const selMini = { ...inp, width: "auto", padding: "7px 8px" };

  return (
    <Modal title="Funcionamento da Unidade" onClose={onClose} maxWidth={620}>
      <div style={{ fontSize: 13, color: C.text2, marginBottom: 12 }}>
        {unidadeNome ? `${unidadeNome}: ` : ""}reservas feitas pela recepção só são aceitas nos dias e horários abertos e fora dos fechamentos.
        {!config && <b> Hoje não há restrição configurada (a agenda aceita qualquer horário).</b>}
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <Btn variant="soft" onClick={() => setDias(diasComercial())}>Padrão Comercial (Seg a Sex, 08h às 18h)</Btn>
        <Btn variant="ghost" onClick={() => setDias(diasSemRestricao())}>Liberar Todos os Dias</Btn>
      </div>

      <div style={{ border: `1px solid ${C.border}`, borderRadius: 12, padding: "4px 12px", marginBottom: 18 }}>
        {dias.map((d, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "8px 0", borderTop: i ? `1px solid ${C.border2}` : "none" }}>
            <label style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 130, fontSize: 13.5, fontWeight: 600 }}>
              <input type="checkbox" checked={Boolean(d)} onChange={(e) => (e.target.checked ? abrirDia(i) : setDia(i, null))} aria-label={`${DIAS_NOME[i]} aberto`} />
              {DIAS_NOME[i]}
            </label>
            {d ? (
              <>
                <select aria-label={`${DIAS_NOME[i]} abre`} value={d.abre} onChange={(e) => setDia(i, { abre: e.target.value })} style={selMini}>
                  {HORAS_ABRIR.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
                <span style={{ fontSize: 13, color: C.text3 }}>às</span>
                <select aria-label={`${DIAS_NOME[i]} fecha`} value={d.fecha} onChange={(e) => setDia(i, { fecha: e.target.value })} style={selMini}>
                  {HORAS_FECHAR.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </>
            ) : (
              <span style={{ fontSize: 13, color: C.text3, display: "flex", alignItems: "center", gap: 6 }}><CalendarOff size={14} /> Fechado</span>
            )}
          </div>
        ))}
      </div>

      <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>Fechamentos (feriados, recessos, manutenção)</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <Btn variant="ghost" onClick={novoFechamento}><Plus size={14} /> Adicionar Fechamento</Btn>
        {[anoAtual, anoAtual + 1].map((ano) => (
          <Btn key={ano} variant="soft" disabled={feriadosNovos(ano) === 0} onClick={() => importarFeriados(ano)}>
            Importar Feriados de {ano}{feriadosNovos(ano) ? ` (${feriadosNovos(ano)})` : " (já importados)"}
          </Btn>
        ))}
      </div>
      {fechamentos.length === 0 && <div style={{ fontSize: 13, color: C.text3, marginBottom: 12 }}>Nenhum fechamento cadastrado.</div>}
      {[...fechamentos].sort((a, b) => (a.de || "9").localeCompare(b.de || "9")).map((f) => (
        <div key={f.id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
          <input type="date" aria-label="Fechado a partir de" value={f.de} onChange={(e) => setFech(f.id, { de: e.target.value, ate: f.ate && f.ate >= e.target.value ? f.ate : e.target.value })} style={selMini} />
          <span style={{ fontSize: 12.5, color: C.text3 }}>até</span>
          <input type="date" aria-label="Fechado até" value={f.ate || f.de} min={f.de || undefined} onChange={(e) => setFech(f.id, { ate: e.target.value })} style={selMini} />
          <input aria-label="Motivo do fechamento" value={f.motivo} onChange={(e) => setFech(f.id, { motivo: e.target.value })} placeholder="Motivo (ex.: Recesso de fim de ano)" style={{ ...inp, flex: 1, minWidth: 160, padding: "7px 10px" }} maxLength={80} />
          <button type="button" className="cw-btn" onClick={() => setFechamentos((fs) => fs.filter((x) => x.id !== f.id))} aria-label={`Remover fechamento${f.de ? ` de ${formatarData(f.de)}` : ""}`} style={{ color: C.text4, padding: 4 }}><Trash2 size={15} /></button>
        </div>
      ))}
      <div style={{ fontSize: 12, color: C.text3, margin: "4px 0 14px" }}>
        Os feriados importados são os nacionais ({feriadosNacionais(anoAtual).length} por ano, com Carnaval e Corpus Christi). Feriado municipal ou recesso próprio entra em “Adicionar Fechamento”.
      </div>

      {problemas.length > 0 && <div role="alert" style={{ color: C.red, fontSize: 13, marginBottom: 12 }}>{problemas.map((p) => <div key={p}>{p}</div>)}</div>}
      <Btn style={{ width: "100%", justifyContent: "center" }} disabled={problemas.length > 0} onClick={salvar}>Salvar Funcionamento</Btn>
    </Modal>
  );
}
