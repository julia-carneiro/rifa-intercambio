const ABA = { NUM: 'Números', VENDAS: 'Vendas', PAINEL: 'Painel' };
const LIMITE_POR_RESERVA = 50;
const LIMITE_RESERVAS_ABERTAS = 3;
const CACHE_KEY = 'status_v1';
const CACHE_TTL = 30;

const COL = { ID: 1, DATA: 2, NOME: 3, ZAP: 4, NUMS: 5, QTD: 6, VALOR: 7, STATUS: 8, PAGO: 9, OBS: 10 };

// ---------- Menu e instalação ----------

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Rifa')
    .addItem('Configurar automações (rodar 1x)', 'setup')
    .addItem('Cancelar reserva da linha selecionada', 'cancelarVenda')
    .addItem('Liberar reservas vencidas agora', 'liberarExpirados')
    .addToUi();
}

function setup() {
  const ss = SpreadsheetApp.getActive();
  ss.getSheetByName(ABA.VENDAS).getRange('D2:E').setNumberFormat('@');
  ss.getSheetByName(ABA.NUM).getRange('D2:D').setNumberFormat('@');
  instalarFormulaStatus_(ss);
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('aoEditar').forSpreadsheet(ss).onEdit().create();
  ScriptApp.newTrigger('liberarExpirados').timeBased().everyMinutes(15).create();
  limparCache_();
}

// Status da aba Números é calculado: sem venda = Livre; com venda, olha o checkbox Pago da aba Vendas.
// O script nunca escreve na coluna B. A planilha é pt_BR, então a fórmula usa ';'.
function instalarFormulaStatus_(ss) {
  const sh = ss.getSheetByName(ABA.NUM);
  const total = config_().total;
  sh.getRange(3, 2, total - 1, 1).clearContent();
  sh.getRange(2, 2).setFormula(`=ARRAYFORMULA(IF(E2:E${total + 1}="";"Livre";IF(IFERROR(VLOOKUP(E2:E${total + 1};Vendas!A:I;9;FALSE);FALSE)=TRUE;"Pago";"Reservado")))`);
}

// ---------- API pública ----------

function doGet(e) {
  try {
    const action = (e.parameter.action || 'status').toLowerCase();
    if (action === 'status') return json_(statusPublico_());
    if (action === 'meus') return json_(minhasReservas_(e.parameter.zap));
    return json_({ ok: false, erro: 'Ação inválida' });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, erro: 'Erro inesperado. Tente de novo.' });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    if (body.action === 'reservar') return json_(reservar_(body));
    return json_({ ok: false, erro: 'Ação inválida' });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, erro: 'Erro inesperado. Tente de novo.' });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- Configuração (lida do Painel) ----------

function config_() {
  const v = SpreadsheetApp.getActive().getSheetByName(ABA.PAINEL).getRange('B5:B15').getDisplayValues().map(r => r[0]);
  const num = s => Number(String(s).replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.')) || 0;
  return {
    preco: num(v[0]),
    comboQtd: num(v[1]),
    comboPreco: num(v[2]),
    premio: num(v[3]),
    total: num(v[4]),
    pixChave: v[5].trim(),
    pixNome: v[6].trim(),
    pixCidade: v[7].trim(),
    whatsapp: v[8].replace(/\D/g, ''),
    dataSorteio: v[9].trim(),
    horasReserva: num(v[10]) || 24,
  };
}

function valor_(qtd, c) {
  if (c.comboQtd > 0 && c.comboPreco > 0) {
    return Math.floor(qtd / c.comboQtd) * c.comboPreco + (qtd % c.comboQtd) * c.preco;
  }
  return qtd * c.preco;
}

const pad_ = (n, total) => String(n).padStart(String(total - 1).length, '0');
const normZap_ = z => {
  let d = String(z || '').replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return d;
};

// ---------- Leitura ----------

function statusPublico_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get(CACHE_KEY);
  if (hit) return JSON.parse(hit);

  const c = config_();
  const st = SpreadsheetApp.getActive().getSheetByName(ABA.NUM)
    .getRange(2, 2, c.total, 1).getValues()
    .map(r => (r[0] === 'Pago' ? 'P' : r[0] === 'Reservado' ? 'R' : 'L')).join('');
  const out = { ok: true, config: c, status: st, atualizadoEm: new Date().toISOString() };
  cache.put(CACHE_KEY, JSON.stringify(out), CACHE_TTL);
  return out;
}

function limparCache_() {
  CacheService.getScriptCache().remove(CACHE_KEY);
}

function minhasReservas_(zapRaw) {
  const zap = normZap_(zapRaw);
  if (zap.length < 12) return { ok: false, erro: 'WhatsApp inválido' };
  const c = config_();
  const sh = SpreadsheetApp.getActive().getSheetByName(ABA.VENDAS);
  const last = sh.getLastRow();
  if (last < 2) return { ok: true, reservas: [] };
  const reservas = sh.getRange(2, 1, last - 1, 10).getValues()
    .filter(l => l[COL.ID - 1] && normZap_(l[COL.ZAP - 1]) === zap && l[COL.STATUS - 1] !== 'CONFLITO')
    .map(l => ({
      id: l[COL.ID - 1],
      numeros: String(l[COL.NUMS - 1]).split(',').map(s => s.trim()).filter(s => /^\d+$/.test(s)).map(s => pad_(Number(s), c.total)),
      valor: valor_(l[COL.QTD - 1] || 0, c),
      status: l[COL.STATUS - 1] === 'OK' ? (l[COL.PAGO - 1] === true ? 'Pago' : 'Reservado') : l[COL.STATUS - 1],
      criadoEm: l[COL.DATA - 1] instanceof Date ? l[COL.DATA - 1].toISOString() : null,
    }));
  return { ok: true, reservas };
}

// ---------- Reserva (com trava contra concorrência) ----------

function reservar_(body) {
  if (body.site) return { ok: false, erro: 'Requisição inválida' };
  if (!limiteGlobalOk_()) return { ok: false, erro: 'Muitas reservas em pouco tempo. Tente de novo em alguns minutos.' };
  const humano = verificarTurnstile_(body.turnstile);
  if (!humano.ok) return { ok: false, erro: humano.erro, turnstile: true };

  // Nome: só letras (com acento), espaço, apóstrofo, ponto e hífen. Isso já descarta =, +, @, <, >, aspas,
  // parênteses e números, que é o que viraria fórmula na planilha ou código numa página.
  const nome = String(body.nome || '').normalize('NFC').replace(/[^\p{L}\p{M} '.-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80);
  // Defesa extra: célula que começa com - ou ' ainda poderia ser lida como fórmula; o apóstrofo força texto.
  const nomeCelula = /^[=+\-@']/.test(nome) ? "'" + nome : nome;
  const zap = normZap_(body.zap);
  if (nome.replace(/[^\p{L}]/gu, '').length < 2) return { ok: false, erro: 'Escreva seu nome só com letras.' };
  if (zap.length < 12 || zap.length > 13) return { ok: false, erro: 'WhatsApp inválido' };

  const c = config_();
  const pedidos = [...new Set((body.numeros || []).map(Number))].filter(n => Number.isInteger(n));
  if (!pedidos.length) return { ok: false, erro: 'Escolha pelo menos um número' };
  if (pedidos.length > LIMITE_POR_RESERVA) return { ok: false, erro: `Máximo de ${LIMITE_POR_RESERVA} números por reserva` };
  if (pedidos.some(n => n < 0 || n >= c.total)) return { ok: false, erro: 'Número fora da faixa' };

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, erro: 'Muita gente reservando agora. Tente de novo em alguns segundos.' };
  let resultado = null;
  try {
    liberarExpiradosSemLock_();

    const ss = SpreadsheetApp.getActive();
    const shN = ss.getSheetByName(ABA.NUM);
    const shV = ss.getSheetByName(ABA.VENDAS);
    const dados = shN.getRange(2, 1, c.total, 6).getValues();

    const ocupados = pedidos.filter(n => dados[n][1] !== 'Livre');
    if (ocupados.length) {
      limparCache_();
      return { ok: false, conflito: ocupados, erro: 'Alguns números acabaram de ser reservados por outra pessoa' };
    }

    const last = shV.getLastRow();
    const abertas = last < 2 ? 0 : shV.getRange(2, 1, last - 1, 10).getValues()
      .filter(l => l[COL.STATUS - 1] === 'OK' && l[COL.PAGO - 1] !== true && normZap_(l[COL.ZAP - 1]) === zap).length;
    if (abertas >= LIMITE_RESERVAS_ABERTAS) {
      return { ok: false, erro: 'Você já tem reservas aguardando Pix. Fala comigo no WhatsApp!' };
    }

    const row = last + 1;
    const id = 'R' + String(row - 1).padStart(4, '0');
    const agora = new Date();
    const nums = pedidos.sort((a, b) => a - b).map(n => pad_(n, c.total));
    const valor = valor_(nums.length, c);

    if (row > shV.getMaxRows()) shV.insertRowsAfter(shV.getMaxRows(), 200);
    shV.getRange(row, COL.ZAP, 1, 2).setNumberFormat('@');
    shV.getRange(row, 1, 1, 7).setValues([[id, agora, nomeCelula, zap, nums.join(', '), nums.length, valor]]);
    shV.getRange(row, COL.STATUS).setValue('OK');
    shV.getRange(row, COL.PAGO).insertCheckboxes();
    shV.getRange(row, COL.OBS).setValue('Reserva pelo site');

    const extra = dados.map(d => d.slice(2, 6));
    pedidos.forEach(n => { extra[n] = [nomeCelula, zap, id, agora]; });
    shN.getRange(2, 3, c.total, 4).setValues(extra);
    SpreadsheetApp.flush();
    limparCache_();

    const expiraEm = new Date(agora.getTime() + c.horasReserva * 3600 * 1000);
    resultado = { ok: true, id, numeros: nums, valor, criadoEm: agora.toISOString(), expiraEm: expiraEm.toISOString() };
  } finally {
    lock.releaseLock();
  }
  if (resultado && resultado.ok) notificarReserva_(resultado, nome, zap);
  return resultado;
}

// E-mail a cada reserva nova. Vai para NOTIFICAR_EMAIL (Script Properties) ou para a dona do script.
function notificarReserva_(r, nome, zap) {
  try {
    const para = PropertiesService.getScriptProperties().getProperty('NOTIFICAR_EMAIL') || Session.getEffectiveUser().getEmail();
    if (!para) return;
    const valor = r.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const plural = r.numeros.length === 1 ? 'número' : 'números';
    MailApp.sendEmail({
      to: para,
      subject: `Rifa: ${nome} reservou ${r.numeros.length} ${plural} (${valor})`,
      body: `Reserva ${r.id}\nNome: ${nome}\nWhatsApp: ${zap} (https://wa.me/${zap})\nNúmeros: ${r.numeros.join(', ')}\nValor: ${valor}\n\nQuando o Pix cair, marque "Pago" na aba Vendas:\n${SpreadsheetApp.getActive().getUrl()}`,
    });
  } catch (e) {
    console.error('Falha ao notificar reserva', e);
  }
}

// ---------- Proteção contra bots e excesso de requisições ----------

// Secret do Turnstile fica nas Propriedades do script (TURNSTILE_SECRET), nunca no site.
// HOSTS_PERMITIDOS: domínios separados por vírgula, ex.: rifa-julia.pages.dev
function verificarTurnstile_(token) {
  const props = PropertiesService.getScriptProperties();
  const secret = props.getProperty('TURNSTILE_SECRET');
  if (!secret) return { ok: true };
  if (!token || String(token).length > 2048) return { ok: false, erro: 'Confirme que você não é um robô e tente de novo.' };
  const res = UrlFetchApp.fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'post',
    payload: { secret, response: String(token) },
    muteHttpExceptions: true,
  });
  let out = {};
  try { out = JSON.parse(res.getContentText()); } catch (e) { out = {}; }
  if (!out.success) return { ok: false, erro: 'Verificação anti-robô falhou. Atualize a página e tente de novo.' };
  const hosts = (props.getProperty('HOSTS_PERMITIDOS') || '').split(',').map(s => s.trim()).filter(Boolean);
  if (hosts.length && !hosts.includes(out.hostname)) return { ok: false, erro: 'Origem não permitida.' };
  return { ok: true };
}

// Freio de emergência contra enxurrada: no máximo 150 reservas a cada 10 minutos no site inteiro.
// Bem acima de qualquer pico real de vendas; só pega abuso automatizado que passe do Turnstile.
function limiteGlobalOk_() {
  const cache = CacheService.getScriptCache();
  const janela = Math.floor(Date.now() / 600000);
  const key = 'rl_' + janela;
  const n = Number(cache.get(key) || 0);
  if (n >= 150) return false;
  cache.put(key, String(n + 1), 660);
  return true;
}

// ---------- Mudanças de status ----------

// Apaga comprador, WhatsApp, venda e data dos números dessa venda; a fórmula do Status volta para Livre.
function liberarNumeros_(idVenda) {
  const c = config_();
  const rng = SpreadsheetApp.getActive().getSheetByName(ABA.NUM).getRange(2, 3, c.total, 4);
  const dados = rng.getValues();
  let mudou = false;
  dados.forEach((d, i) => {
    if (d[2] !== idVenda) return;
    dados[i] = ['', '', '', ''];
    mudou = true;
  });
  if (mudou) rng.setValues(dados);
}

// O Status já muda sozinho pela fórmula; aqui só limpa o cache para o site mostrar na hora.
function aoEditar(e) {
  const sh = e.range.getSheet();
  if (sh.getName() !== ABA.VENDAS || e.range.getColumn() > COL.PAGO || e.range.getLastColumn() < COL.PAGO) return;
  limparCache_();
}

function liberarExpirados() {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    liberarExpiradosSemLock_();
  } finally {
    lock.releaseLock();
  }
}

function liberarExpiradosSemLock_() {
  const c = config_();
  const shV = SpreadsheetApp.getActive().getSheetByName(ABA.VENDAS);
  const last = shV.getLastRow();
  const linhas = last < 2 ? [] : shV.getRange(2, 1, last - 1, 10).getValues();
  const limite = Date.now() - c.horasReserva * 3600 * 1000;
  let mudou = false;
  linhas.forEach((l, i) => {
    const data = l[COL.DATA - 1];
    if (l[COL.STATUS - 1] !== 'OK' || l[COL.PAGO - 1] === true || !(data instanceof Date) || data.getTime() > limite) return;
    liberarNumeros_(l[COL.ID - 1]);
    const r = i + 2;
    shV.getRange(r, COL.QTD, 1, 2).setValues([[0, 0]]);
    shV.getRange(r, COL.STATUS).setValue('EXPIRADA');
    shV.getRange(r, COL.OBS).setValue('Liberada sem Pix em ' + new Date().toLocaleString('pt-BR'));
    mudou = true;
  });
  if (liberarOrfaos_(linhas, c)) mudou = true;
  if (mudou) limparCache_();
}

// Números cuja venda foi apagada à mão da aba Vendas voltam a ficar livres.
function liberarOrfaos_(linhas, c) {
  const ids = new Set(linhas.map(l => l[COL.ID - 1]).filter(Boolean));
  const rng = SpreadsheetApp.getActive().getSheetByName(ABA.NUM).getRange(2, 3, c.total, 4);
  const dados = rng.getValues();
  let mudou = false;
  dados.forEach((d, i) => {
    if (d[2] && !ids.has(d[2])) { dados[i] = ['', '', '', '']; mudou = true; }
  });
  if (mudou) rng.setValues(dados);
  return mudou;
}


function cancelarVenda() {
  const ss = SpreadsheetApp.getActive();
  const ui = SpreadsheetApp.getUi();
  const sh = ss.getActiveSheet();
  const row = sh.getActiveRange().getRow();
  if (sh.getName() !== ABA.VENDAS || row < 2) return ui.alert('Selecione uma linha na aba Vendas.');
  const id = sh.getRange(row, COL.ID).getValue();
  if (ui.alert(`Cancelar ${id} e liberar os números?`, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    liberarNumeros_(id);
    sh.getRange(row, COL.QTD, 1, 2).setValues([[0, 0]]);
    sh.getRange(row, COL.STATUS).setValue('CANCELADA');
    sh.getRange(row, COL.PAGO).setValue(false);
    sh.getRange(row, COL.OBS).setValue('Cancelada em ' + new Date().toLocaleDateString('pt-BR'));
    limparCache_();
  } finally {
    lock.releaseLock();
  }
}
