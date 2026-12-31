// Calendário de funcionamento da unidade (auditoria 30/12, seção 13).
//
// Define em que dias e horários a unidade abre e em que datas fecha (feriado, recesso, manutenção).
// A reserva feita pela recepção é bloqueada fora disso. Funções puras (tests/funcionamento.test.js);
// horários sempre no fuso de São Paulo, como o resto do app.
//
// Documento (entidade "funcionamento", um por unidade):
//   { id, unidadeId, dias: [ {abre:"08:00", fecha:"18:00"} | null ] x7 (Seg..Dom; null = fechado),
//     fechamentos: [ { id, de:"AAAA-MM-DD", ate:"AAAA-MM-DD", motivo } ], atualizadoEm, atualizadoPor }
// Sem documento = sem restrição (comportamento de antes): nada muda até a gestão configurar.

const TZ = "America/Sao_Paulo";

export const DIAS_NOME = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
const DIA_EM_FRASE = ["às segundas-feiras", "às terças-feiras", "às quartas-feiras", "às quintas-feiras", "às sextas-feiras", "aos sábados", "aos domingos"];
const SEMANA_CURTA = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

const fmtBRT = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23",
});

/** Data, hora e dia da semana (0=Seg..6=Dom) de um instante, no horário de São Paulo. */
export function partesBRT(instante) {
  const p = Object.fromEntries(fmtBRT.formatToParts(new Date(instante)).map((x) => [x.type, x.value]));
  const hora = Number(p.hour) % 24;
  return { data: `${p.year}-${p.month}-${p.day}`, dia: SEMANA_CURTA[p.weekday], minutos: hora * 60 + Number(p.minute) };
}

const emMinutos = (hhmm) => { const [h, m] = String(hhmm).split(":").map(Number); return h * 60 + (m || 0); };

/** Padrão comercial: segunda a sexta, 08h às 18h; sábado e domingo fechados. */
export const diasComercial = () => [0, 1, 2, 3, 4].map(() => ({ abre: "08:00", fecha: "18:00" })).concat([null, null]);

/** Todos os dias, 07h às 23h (a grade inteira da agenda). */
export const diasSemRestricao = () => Array.from({ length: 7 }, () => ({ abre: "07:00", fecha: "23:00" }));

/** Data caiu em algum fechamento? Devolve o fechamento ou null. */
export function fechamentoDoDia(cfg, data) {
  return (cfg?.fechamentos || []).find((f) => f.de && data >= f.de && data <= (f.ate || f.de)) || null;
}

/**
 * A reserva cabe no funcionamento da unidade?
 * @returns {{ok:true}|{ok:false, motivo:string}}
 */
export function validarJanela(cfg, startAt, endAt) {
  if (!cfg) return { ok: true };
  const s = partesBRT(startAt);
  const e = partesBRT(endAt);
  const fech = fechamentoDoDia(cfg, s.data);
  if (fech) return { ok: false, motivo: `Unidade fechada em ${formatarData(s.data)}${fech.motivo ? ` (${fech.motivo})` : ""}.` };
  const horario = (cfg.dias || [])[s.dia];
  if (!horario) return { ok: false, motivo: `A unidade não funciona ${DIA_EM_FRASE[s.dia]}.` };
  // reserva que termina à meia-noite do dia seguinte conta como 24:00
  const fim = e.data === s.data ? e.minutos : (e.minutos === 0 ? 1440 : null);
  if (fim == null) return { ok: false, motivo: "A reserva precisa começar e terminar no mesmo dia." };
  if (s.minutos < emMinutos(horario.abre) || fim > emMinutos(horario.fecha)) {
    return { ok: false, motivo: `Fora do horário de funcionamento (${horario.abre} às ${horario.fecha}).` };
  }
  return { ok: true };
}

/** A unidade abre nesta data ("AAAA-MM-DD")? Para marcar dias fechados na agenda. */
export function statusDoDia(cfg, data) {
  if (!cfg) return { aberto: true, motivo: "" };
  const fech = fechamentoDoDia(cfg, data);
  if (fech) return { aberto: false, motivo: fech.motivo || "Fechado" };
  const dia = partesBRT(`${data}T12:00:00-03:00`).dia;
  return (cfg.dias || [])[dia] ? { aberto: true, motivo: "" } : { aberto: false, motivo: "Fora dos dias de funcionamento" };
}

/** "AAAA-MM-DD" → "DD/MM/AAAA". */
export const formatarData = (iso) => String(iso).split("-").reverse().join("/");

// --- Feriados -----------------------------------------------------------------

// Páscoa (algoritmo gregoriano anônimo) como Date em UTC, para somar dias sem efeito de fuso.
function pascoa(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(ano, mes - 1, dia));
}
const isoUTC = (d) => d.toISOString().slice(0, 10);
const somaDias = (d, n) => new Date(d.getTime() + n * 86_400_000);

/** Feriados nacionais do ano (e pontos facultativos de Carnaval e Corpus Christi), em ordem de data. */
export function feriadosNacionais(ano) {
  const fixos = [
    ["01-01", "Confraternização Universal"], ["04-21", "Tiradentes"], ["05-01", "Dia do Trabalho"],
    ["09-07", "Independência do Brasil"], ["10-12", "Nossa Senhora Aparecida"], ["11-02", "Finados"],
    ["11-15", "Proclamação da República"], ["11-20", "Consciência Negra"], ["12-25", "Natal"],
  ].map(([md, nome]) => ({ data: `${ano}-${md}`, nome }));
  const p = pascoa(ano);
  const moveis = [
    [-48, "Carnaval (segunda-feira)"], [-47, "Carnaval (terça-feira)"], [-2, "Sexta-feira Santa"], [60, "Corpus Christi"],
  ].map(([n, nome]) => ({ data: isoUTC(somaDias(p, n)), nome }));
  return [...fixos, ...moveis].sort((x, y) => x.data.localeCompare(y.data));
}

/** Fechamentos dos feriados do ano que ainda não estão cobertos por nenhum fechamento existente. */
export function fechamentosDeFeriados(cfg, ano) {
  return feriadosNacionais(ano)
    .filter((f) => !fechamentoDoDia(cfg, f.data))
    .map((f) => ({ id: `fer_${f.data}`, de: f.data, ate: f.data, motivo: f.nome }));
}

/** Valida o que a gestão digitou antes de salvar. Devolve a lista de problemas (vazia = ok). */
export function problemasDoFuncionamento({ dias, fechamentos }) {
  const erros = [];
  (dias || []).forEach((d, i) => {
    if (d && emMinutos(d.fecha) <= emMinutos(d.abre)) erros.push(`${DIAS_NOME[i]}: o horário de fechar precisa ser depois do de abrir.`);
  });
  (fechamentos || []).forEach((f) => {
    if (!f.de) erros.push("Há um fechamento sem data.");
    else if (f.ate && f.ate < f.de) erros.push(`Fechamento de ${formatarData(f.de)}: a data final é anterior à inicial.`);
  });
  return erros;
}
