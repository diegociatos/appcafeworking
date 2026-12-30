import { test } from "node:test";
import assert from "node:assert/strict";
import { ehDoCliente, fichaDoCliente } from "../src/lib/ficha360.js";

const hoje = { ano: 2026, mes: 11, dia: 30, chave: 20261230 };
const cli = { id: "c1", nome: "Mendes Advocacia", cnpj: "12.345.678/0001-90", email: "a@b.com", status: "ativo" };
const lanc = (id, extra) => ({
  id, tipo: "entrada", status: "previsto", valor: 100, mes: 11, ano: 2026, clienteId: "c1", descricao: `P${id}`,
  data: "10/12/2026", dataVencimento: "10/12/2026", categoria: "Receita Operacional Bruta", ...extra,
});
const fimDe = (c) => c.fim;

test("registro com id casa só pelo id; sem id, por CNPJ ou nome", () => {
  assert.equal(ehDoCliente(cli, { id: "c1" }), true);
  assert.equal(ehDoCliente(cli, { id: "c2", nome: "Mendes Advocacia", doc: "12345678000190" }), false);
  assert.equal(ehDoCliente(cli, { doc: "12.345.678/0001-90" }), true);
  assert.equal(ehDoCliente(cli, { nome: "  MENDES   advocacia " }), true);
  assert.equal(ehDoCliente(cli, { nome: "Outra Empresa" }), false);
  assert.equal(ehDoCliente(cli, {}), false);
  assert.equal(ehDoCliente(null, { id: "c1" }), false);
});

test("documento curto ou vazio não casa por engano", () => {
  const semDoc = { id: "c9", nome: "Fulano", cnpj: "" };
  assert.equal(ehDoCliente(semDoc, { doc: "" }), false);
  assert.equal(ehDoCliente({ ...semDoc, cnpj: "123" }, { doc: "123" }), false);
});

test("financeiro: aberto, vencido, pago no ano e últimos lançamentos (só deste cliente, sem teste)", () => {
  const dados = { lancamentos: [
    lanc("a"),                                                         // vencido 10/12
    lanc("b", { data: "05/01/2027", dataVencimento: "05/01/2027", mes: 0, ano: 2027 }), // futuro
    lanc("c", { status: "pago", dataPagamento: "02/03/2026", valor: 300 }),
    lanc("d", { clienteId: "c2" }),                                    // outro cliente
    lanc("e", { teste: true }),                                        // teste
    lanc("f", { tipo: "saida" }),                                      // não é receita
  ] };
  const f = fichaDoCliente(cli, dados, hoje).financeiro;
  assert.equal(f.vencido, 100);
  assert.equal(f.titulosVencidos, 1);
  assert.equal(f.aberto, 100);
  assert.equal(f.pagoAno, 300);
  assert.deepEqual(f.ultimos.map((l) => l.id).sort(), ["a", "b", "c"]);
});

test("contratos, boletos, notas e reservas do cliente (por id, CNPJ ou nome)", () => {
  const dados = {
    contratos: [{ id: "k1", clienteId: "c1", status: "ativo", valorMensal: 500 }, { id: "k2", cliente: "Mendes Advocacia", status: "encerrado" }, { id: "k3", clienteId: "c2", cliente: "Mendes Advocacia" }],
    boletos: [{ id: "b1", sacadoDocumento: "12345678000190", valor: 500, vencimento: "2026-12-10" }, { id: "b2", sacadoDocumento: "99999999000199", sacado: "Outro" }],
    notas: [{ id: "n1", tomador: "mendes advocacia", valor: 500, numero: "10" }, { id: "n2", tomadorDoc: "1" }],
    reservas: [
      { id: "r1", clienteId: "c1", startAt: "2027-01-10T10:00:00Z", status: "confirmada" },
      { id: "r2", clienteId: "c1", startAt: "2025-01-10T10:00:00Z", status: "confirmada" },
      { id: "r3", clienteId: "c1", startAt: "2027-02-10T10:00:00Z", status: "cancelada" },
      { id: "r4", cliente: "Mendes Advocacia", startAt: "2027-03-10T10:00:00Z" }, // sem clienteId, nome igual
      { id: "r5", clienteId: "c2", startAt: "2027-04-10T10:00:00Z" },
    ],
  };
  const f = fichaDoCliente(cli, dados, hoje);
  assert.deepEqual(f.contratos.map((c) => c.id), ["k1", "k2"]); // k3 é de outro cliente
  assert.deepEqual(f.boletos.map((b) => b.id), ["b1"]);
  assert.deepEqual(f.notas.map((n) => n.id), ["n1"]);
  assert.equal(f.reservas.total, 4);
  assert.deepEqual(f.reservas.proximas.map((r) => r.id), ["r1", "r4"]);
});

test("alertas: inadimplência, contrato vencido, sem faturamento no mês, sem e-mail e sem documento", () => {
  const dados = {
    contratos: [{ id: "k1", clienteId: "c1", status: "ativo", valorMensal: 500, fim: 2026 * 12 + 10 }], // venceu em nov
    lancamentos: [lanc("a")],
    compFimContrato: fimDe,
  };
  const tipos = (c, d) => fichaDoCliente(c, d, hoje).alertas.map((a) => a.tipo).sort();
  assert.deepEqual(tipos(cli, dados), ["contrato_vencido", "inadimplencia"]);
  assert.deepEqual(tipos({ ...cli, email: "", cnpj: "" }, { ...dados, lancamentos: [] }).sort(), ["contrato_vencido", "sem_documento", "sem_email"]);
});

test("contrato longe do fim sem parcela no mês gera 'sem faturamento'; com parcela, não", () => {
  const contratos = [{ id: "k1", clienteId: "c1", status: "ativo", valorMensal: 500, fim: 2027 * 12 + 5 }];
  const sem = fichaDoCliente(cli, { contratos, lancamentos: [], compFimContrato: fimDe }, hoje).alertas.map((a) => a.tipo);
  assert.deepEqual(sem, ["sem_faturamento"]);
  const com = fichaDoCliente(cli, { contratos, lancamentos: [lanc("x", { contratoId: "k1", status: "pago", dataPagamento: "03/12/2026" })], compFimContrato: fimDe }, hoje).alertas.map((a) => a.tipo);
  assert.deepEqual(com, []);
});

test("cliente ativo sem nenhum contrato ativo recebe aviso leve", () => {
  const a = fichaDoCliente(cli, {}, hoje).alertas;
  assert.deepEqual(a.map((x) => x.tipo), ["sem_contrato"]);
  assert.equal(a[0].nivel, "baixa");
});
