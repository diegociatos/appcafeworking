import test from "node:test";
import assert from "node:assert/strict";
import {
  partesBRT, diasComercial, validarJanela, fechamentoDoDia, feriadosNacionais, fechamentosDeFeriados, problemasDoFuncionamento, statusDoDia,
} from "../src/lib/funcionamento.js";

// Horário de São Paulo é UTC-3 (sem horário de verão desde 2019).
const brt = (data, hhmm) => new Date(`${data}T${hhmm}:00-03:00`).toISOString();
const CFG = { dias: diasComercial(), fechamentos: [{ id: "x", de: "2026-12-24", ate: "2026-12-26", motivo: "Recesso de Natal" }] };

test("partesBRT lê data, dia da semana e minutos no horário de São Paulo", () => {
  // 2026-12-31 é quinta-feira; 02:30 UTC ainda é o dia anterior em São Paulo
  assert.deepEqual(partesBRT("2027-01-01T02:30:00Z"), { data: "2026-12-31", dia: 3, minutos: 23 * 60 + 30 });
  assert.deepEqual(partesBRT(brt("2026-12-28", "00:00")), { data: "2026-12-28", dia: 0, minutos: 0 });
});

test("sem configuração não há restrição (comportamento de antes)", () => {
  assert.deepEqual(validarJanela(null, brt("2026-12-27", "22:00"), brt("2026-12-27", "23:00")), { ok: true });
});

test("dentro do horário comercial passa, inclusive terminando às 18h em ponto", () => {
  assert.equal(validarJanela(CFG, brt("2026-12-29", "08:00"), brt("2026-12-29", "09:00")).ok, true);
  assert.equal(validarJanela(CFG, brt("2026-12-29", "17:00"), brt("2026-12-29", "18:00")).ok, true);
});

test("antes de abrir e depois de fechar são recusados, com o horário na mensagem", () => {
  const cedo = validarJanela(CFG, brt("2026-12-29", "07:00"), brt("2026-12-29", "08:00"));
  assert.equal(cedo.ok, false);
  assert.match(cedo.motivo, /08:00 às 18:00/);
  assert.equal(validarJanela(CFG, brt("2026-12-29", "17:00"), brt("2026-12-29", "19:00")).ok, false);
  assert.equal(validarJanela(CFG, brt("2026-12-29", "18:00"), brt("2026-12-29", "19:00")).ok, false);
});

test("dia fechado na semana (sábado e domingo) é recusado", () => {
  const r = validarJanela(CFG, brt("2026-12-27", "10:00"), brt("2026-12-27", "11:00")); // domingo
  assert.equal(r.ok, false);
  assert.match(r.motivo, /aos domingos/);
  assert.match(validarJanela(CFG, brt("2026-12-26", "10:00"), brt("2026-12-26", "11:00")).motivo, /Recesso de Natal/); // sábado, mas o fechamento vem primeiro
});

test("fechamento por data vale mesmo em dia útil e mostra o motivo", () => {
  const r = validarJanela(CFG, brt("2026-12-24", "10:00"), brt("2026-12-24", "11:00"));
  assert.equal(r.ok, false);
  assert.match(r.motivo, /24\/12\/2026 \(Recesso de Natal\)/);
  assert.equal(validarJanela(CFG, brt("2026-12-28", "10:00"), brt("2026-12-28", "11:00")).ok, true);
  assert.equal(fechamentoDoDia(CFG, "2026-12-25").id, "x");
  assert.equal(fechamentoDoDia(CFG, "2026-12-27"), null);
});

test("fuso: reserva às 22h de São Paulo cai no dia certo (não no dia seguinte em UTC)", () => {
  const cfg = { dias: [{ abre: "07:00", fecha: "23:00" }, null, null, null, null, null, null], fechamentos: [] }; // só segunda
  assert.equal(validarJanela(cfg, brt("2026-12-28", "22:00"), brt("2026-12-28", "23:00")).ok, true); // 01:00Z de terça
});

test("feriados nacionais de 2026 e 2027 (datas móveis conferidas pela Páscoa)", () => {
  const f26 = Object.fromEntries(feriadosNacionais(2026).map((f) => [f.nome, f.data]));
  assert.equal(f26["Sexta-feira Santa"], "2026-04-03");
  assert.equal(f26["Carnaval (terça-feira)"], "2026-02-17");
  assert.equal(f26["Corpus Christi"], "2026-06-04");
  assert.equal(f26["Natal"], "2026-12-25");
  const f27 = Object.fromEntries(feriadosNacionais(2027).map((f) => [f.nome, f.data]));
  assert.equal(f27["Sexta-feira Santa"], "2027-03-26");
  assert.equal(f27["Carnaval (segunda-feira)"], "2027-02-08");
  assert.equal(f27["Corpus Christi"], "2027-05-27");
  const datas = feriadosNacionais(2027).map((f) => f.data);
  assert.deepEqual(datas, [...datas].sort());
});

test("importar feriados não repete o que já está fechado", () => {
  const cfg = { dias: diasComercial(), fechamentos: [{ id: "x", de: "2027-12-24", ate: "2027-12-26", motivo: "Recesso" }] };
  const novos = fechamentosDeFeriados(cfg, 2027);
  assert.equal(novos.some((n) => n.de === "2027-12-25"), false); // coberto pelo recesso
  assert.equal(novos.some((n) => n.de === "2027-11-15"), true);
  assert.deepEqual(fechamentosDeFeriados({ fechamentos: [...cfg.fechamentos, ...novos] }, 2027), []); // idempotente
});

test("validação do cadastro: horário invertido e período invertido", () => {
  const dias = diasComercial(); dias[2] = { abre: "18:00", fecha: "08:00" };
  const erros = problemasDoFuncionamento({ dias, fechamentos: [{ de: "2027-01-10", ate: "2027-01-05" }, { de: "" }] });
  assert.equal(erros.length, 3);
  assert.match(erros[0], /Quarta/);
  assert.deepEqual(problemasDoFuncionamento({ dias: diasComercial(), fechamentos: [] }), []);
});

test("status do dia para a agenda: fim de semana, recesso e dia útil", () => {
  assert.equal(statusDoDia(null, "2026-12-27").aberto, true);
  assert.equal(statusDoDia(CFG, "2026-12-28").aberto, true); // segunda
  assert.equal(statusDoDia(CFG, "2026-12-27").aberto, false); // domingo
  assert.equal(statusDoDia(CFG, "2026-12-25").motivo, "Recesso de Natal");
});