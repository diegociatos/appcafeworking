import { test } from "node:test";
import assert from "node:assert/strict";
import { rotuloAcao, rotuloEntidade, detalheLegivel, resumoLinha, filtrarLogs, opcoesDeFiltro, auditoriaCSV } from "../src/lib/auditoriaView.js";

const LOGS = [
  { id: 1, acao: "nfse.emitida", entidade: "nota_fiscal", ator_email: null, created_at: "2026-12-10T12:00:00Z", detalhe: { valor: 65, numero: "166", tomador: "Anna Laura", origem: "asaas-webhook", cobranca_id: "df75", serie_dps: "00001" } },
  { id: 2, acao: "reserva.criada", entidade: "reserva", ator_email: "gabriela@x.com", created_at: "2026-12-20T09:00:00Z", detalhe: { sala_id: "s1", cliente_nome: "ANDREA", valor: 50, start_at: "2026-12-28T18:00:00.000Z" } },
  { id: 3, acao: "abertura.status", entidade: "abertura", ator_email: "gabriela@x.com", created_at: "2026-12-21T09:00:00Z", detalhe: { de: "em_analise", para: "em_registro", texto: "protocolo" } },
  { id: 4, acao: "coisa.nova_estranha", entidade: "xpto_modulo", ator_email: "ana@x.com", created_at: "2026-12-22T09:00:00Z", detalhe: null },
];

test("ações conhecidas e desconhecidas viram texto legível, nunca o código cru", () => {
  assert.equal(rotuloAcao("reserva.cancelada_equipe"), "Reserva cancelada pela equipe");
  assert.equal(rotuloAcao("coisa.nova_estranha"), "Coisa: nova estranha");
  assert.equal(rotuloAcao(""), "Ação não informada");
  assert.equal(rotuloEntidade("nota_fiscal"), "Nota Fiscal");
  assert.equal(rotuloEntidade("xpto_modulo"), "Xpto modulo");
  assert.equal(rotuloEntidade(null), "Outros");
});

test("detalhe legível: sem ids técnicos, valores formatados e traduzidos", () => {
  const l = detalheLegivel(LOGS[0].detalhe);
  assert.deepEqual(l.map((x) => x.rotulo), ["Valor", "Número", "Tomador", "Origem"]);
  assert.equal(l[0].valor, "R$ 65,00");
  assert.equal(l[3].valor, "Cobrança paga no Asaas");
  assert.equal(l.some((x) => /df75|00001/.test(x.valor)), false, "ids técnicos não aparecem");
});

test("resolvedor troca o id pelo nome; sem nome, o id some", () => {
  const com = detalheLegivel(LOGS[1].detalhe, { sala_id: (id) => (id === "s1" ? "Sala Master" : "") });
  assert.deepEqual(com.find((x) => x.rotulo === "Sala"), { rotulo: "Sala", valor: "Sala Master" });
  const sem = detalheLegivel(LOGS[1].detalhe, { sala_id: () => "" });
  assert.equal(sem.some((x) => x.rotulo === "Sala"), false);
});

test("antes/depois legível e resumo em uma linha", () => {
  assert.equal(resumoLinha(LOGS[2].detalhe), "Em análise → Em registro");
  assert.equal(resumoLinha(LOGS[0].detalhe), "Anna Laura · nº 166 · R$ 65,00");
  assert.equal(resumoLinha(null), "");
  assert.deepEqual(detalheLegivel(null), []);
  assert.deepEqual(detalheLegivel([1, 2]), []);
});

test("filtros por usuário, módulo, ação, período e texto; sistema é o ator vazio", () => {
  assert.deepEqual(filtrarLogs(LOGS, { ator: "gabriela@x.com" }).map((l) => l.id), [2, 3]);
  assert.deepEqual(filtrarLogs(LOGS, { ator: "sistema" }).map((l) => l.id), [1]);
  assert.deepEqual(filtrarLogs(LOGS, { entidade: "reserva" }).map((l) => l.id), [2]);
  assert.deepEqual(filtrarLogs(LOGS, { acao: "abertura.status" }).map((l) => l.id), [3]);
  assert.deepEqual(filtrarLogs(LOGS, { de: "2026-12-20", ate: "2026-12-21" }).map((l) => l.id), [2, 3]);
  assert.deepEqual(filtrarLogs(LOGS, { busca: "anna" }).map((l) => l.id), [1]);
  assert.deepEqual(filtrarLogs(LOGS, { busca: "NOTA fiscal" }).map((l) => l.id), [1], "busca vale pelo rótulo traduzido, sem acento");
  assert.equal(filtrarLogs(LOGS, {}).length, 4);
});

test("opções de filtro com contagem e rótulos", () => {
  const o = opcoesDeFiltro(LOGS);
  assert.equal(o.atores[0].valor, "gabriela@x.com");
  assert.equal(o.atores[0].n, 2);
  assert.equal(o.atores.find((a) => a.valor === "sistema").rotulo, "Sistema (automático)");
  assert.equal(o.entidades.find((e) => e.valor === "nota_fiscal").rotulo, "Nota Fiscal");
});

test("CSV: BOM, cabeçalho, escape de ; e aspas", () => {
  const csv = auditoriaCSV([{ ...LOGS[1], detalhe: { cliente_nome: 'A "B"; C', valor: 10 } }]);
  assert.ok(csv.startsWith("\uFEFFData e Hora;Ação;Módulo;Usuário;Resumo;Detalhe"));
  assert.ok(csv.includes('"A ""B""; C'));
  assert.ok(csv.includes("Reserva criada;Reserva;gabriela@x.com"));
  assert.equal(csv.split("\r\n").length, 2);
});

test("alteração financeira e de contrato: ação traduzida e linhas antes → depois", () => {
  assert.equal(rotuloAcao("lancamento.enviado_lixeira"), "Lançamento enviado para a lixeira");
  assert.equal(rotuloAcao("contrato.excluido_definitivo"), "Contrato excluído definitivamente");
  assert.equal(rotuloEntidade("conta_bancaria"), "Conta Bancária");
  const detalhe = {
    resumo: "Aluguel sala", cliente_nome: "ACME", valor: 120, registro_id: "l1",
    mudancas: [{ campo: "valor", antes: 100, depois: 120 }, { campo: "status", antes: "previsto", depois: "pago" }, { campo: "dataPagamento", antes: null, depois: "25/12/2026" }],
  };
  const linhas = detalheLegivel(detalhe);
  const por = Object.fromEntries(linhas.map((l) => [l.rotulo, l.valor]));
  assert.equal(por["Valor"], "R$ 100,00 → R$ 120,00");               // sem linha solta repetindo o valor atual
  assert.equal(linhas.filter((l) => l.rotulo === "Valor").length, 1);
  assert.equal(por["Situação"], "previsto → pago");
  assert.equal(por["Pagamento"], "— → 25/12/2026");
  assert.ok(!linhas.some((l) => /registro|resumo/i.test(l.rotulo)));   // ids internos não aparecem
  assert.equal(resumoLinha(detalhe), "Aluguel sala · ACME · R$ 120,00");
});