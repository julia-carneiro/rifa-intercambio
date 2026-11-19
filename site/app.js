// ===== Configuração =====
// API_URL: link do Web App do Apps Script (termina em /exec). Vazio = modo demonstração.
// TURNSTILE_SITEKEY: sitekey pública do Turnstile. Vazio = sem verificação anti-robô.
const CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbwp9WUU__m44LLcPkJ1-8Ncn142x8FXT8j6QDBH7anFkl_YDNs6Ghc_IMwZ6uGTD3oK/exec',
  TURNSTILE_SITEKEY: '0x4AAAAAAGGXCEVnanRHK8mF',
  POLL_MS: 20000,
};

// Segura a primeira pintura até as fontes chegarem (no máximo 1,5 s), para não piscar a fonte do sistema.
const liberarTela = () => document.documentElement.classList.remove('carregando');
if (document.fonts && document.fonts.ready) {
  Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]).then(() => {
    if (typeof enquadrarMapa === 'function') enquadrarMapa();
    liberarTela();
  });
} else liberarTela();

const DEMO = !CONFIG.API_URL;
const MAX_RESERVA = 50;
const mqCelular = window.matchMedia('(max-width: 599px)');
const porPagina = () => (mqCelular.matches ? 50 : 100);

const state = {
  cfg: {
    preco: 10, comboQtd: 0, comboPreco: 0, premio: 500, total: 500,
    pixChave: '', pixNome: '', pixCidade: '', whatsapp: '', dataSorteio: '20/01/2027', horasReserva: 24,
  },
  status: '',
  selected: new Set(),
  faixa: 0,
  tela: 'intro',
  carregado: false,
  reserva: null,
  turnstileId: null,
};

const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sem armazenamento */ } },
};

const digits = () => String(state.cfg.total - 1).length;
const pad = n => String(n).padStart(digits(), '0');
const brl = v => v.toLocaleString('pt-BR', {
  style: 'currency', currency: 'BRL',
  minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2,
});
const brl2 = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function valor(qtd) {
  const c = state.cfg;
  if (c.comboQtd > 0 && c.comboPreco > 0) {
    return Math.floor(qtd / c.comboQtd) * c.comboPreco + (qtd % c.comboQtd) * c.preco;
  }
  return qtd * c.preco;
}

// ===== API (real ou demonstração) =====

const api = {
  async status() {
    if (DEMO) return demo.status();
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(`${CONFIG.API_URL}?action=status`, { cache: 'no-store', signal: ctl.signal });
      return await r.json();
    } finally {
      clearTimeout(t);
    }
  },
  async reservar(body) {
    if (DEMO) return demo.reservar(body);
    const r = await fetch(CONFIG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'reservar', ...body }),
    });
    return r.json();
  },
  async meus(zap) {
    if (DEMO) return demo.meus(zap);
    const r = await fetch(`${CONFIG.API_URL}?action=meus&zap=${encodeURIComponent(zap)}`, { cache: 'no-store' });
    return r.json();
  },
};

// Simula outras pessoas comprando, para testar a página sem a planilha.
const demo = (() => {
  const total = 500;
  let st = Array.from({ length: total }, () => {
    const r = Math.random();
    return r < 0.3 ? 'P' : r < 0.36 ? 'R' : 'L';
  });
  const reservas = [];
  const livres = () => st.map((s, i) => (s === 'L' ? i : -1)).filter(i => i >= 0);
  const wait = ms => new Promise(r => setTimeout(r, ms));

  function outrosCompram() {
    const l = livres();
    const qtd = 1 + Math.floor(Math.random() * 3);
    const sel = [...state.selected].filter(n => st[n] === 'L');
    for (let i = 0; i < qtd && l.length; i++) {
      const n = sel.length && Math.random() < 0.2 ? sel.pop() : l.splice(Math.floor(Math.random() * l.length), 1)[0];
      st[n] = Math.random() < 0.6 ? 'R' : 'P';
    }
  }

  return {
    async status() {
      await wait(250);
      if (state.carregado) outrosCompram();
      return {
        ok: true,
        config: {
          preco: 10, comboQtd: 0, comboPreco: 0, premio: 500, total,
          pixChave: '+5575900000000', pixNome: 'Julia Carneiro', pixCidade: 'Feira de Santana',
          whatsapp: '5575900000000', dataSorteio: '20/01/2027', horasReserva: 24,
        },
        status: st.join(''),
      };
    },
    async reservar(body) {
      await wait(700);
      const nums = body.numeros;
      if (Math.random() < 0.15 && nums.length > 1) st[nums[0]] = 'R';
      const conflito = nums.filter(n => st[n] !== 'L');
      if (conflito.length) return { ok: false, conflito, erro: 'Alguns números acabaram de ser reservados por outra pessoa' };
      nums.forEach(n => { st[n] = 'R'; });
      const id = 'R' + String(reservas.length + 1).padStart(4, '0');
      const agora = new Date();
      const r = {
        id, numeros: nums.map(n => String(n).padStart(3, '0')), valor: valor(nums.length),
        criadoEm: agora.toISOString(), expiraEm: new Date(agora.getTime() + 24 * 3600e3).toISOString(),
        zap: String(body.zap).replace(/\D/g, ''), status: 'Reservado',
      };
      reservas.push(r);
      return { ok: true, ...r };
    },
    async meus(zap) {
      await wait(300);
      const z = String(zap).replace(/\D/g, '');
      return { ok: true, reservas: reservas.filter(r => r.zap.endsWith(z.slice(-9))) };
    },
  };
})();

// ===== Estado vindo do servidor =====

// Enquanto o status nunca chegou, tenta de novo com espera crescente (3 s, 6 s, 12 s, até 20 s).
let tentativaInicial = 0;
let retryTimer = null;

async function atualizar({ silencioso = false } = {}) {
  clearTimeout(retryTimer);
  try {
    const res = await api.status();
    const total = res && res.config && Number(res.config.total);
    if (!res || res.ok !== true || typeof res.status !== 'string' || !total || res.status.length !== total) {
      throw new Error((res && res.erro) || 'Resposta inválida');
    }
    const anterior = state.status;
    const primeiraCarga = !state.carregado;
    state.cfg = { ...state.cfg, ...res.config };
    state.status = res.status;
    state.carregado = true;
    if (primeiraCarga) state.faixa = paginaComLivre();
    reconciliar(anterior);
    tentativaInicial = 0;
    $('grid').classList.remove('esperando');
    $('grid').removeAttribute('aria-busy');
    $('sync').classList.remove('erro');
    renderTudo();
    $('sync').textContent = `Atualizado às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
  } catch (e) {
    if (!silencioso || !state.carregado) {
      $('sync').textContent = state.carregado
        ? 'Não foi possível atualizar agora. Tentando de novo em instantes.'
        : 'Não consegui carregar os números. Tentando de novo...';
      $('sync').classList.add('erro');
    }
    if (!state.carregado) {
      const espera = Math.min(20000, 3000 * 2 ** tentativaInicial++);
      retryTimer = setTimeout(() => atualizar({ silencioso: true }), espera);
    }
  }
}

const aindaCarregando = () => {
  if (state.carregado) return false;
  toast('Carregando os números, só um instante...');
  return true;
};

// Se alguém comprou um número que estava no seu carrinho, ele sai do carrinho com aviso.
let perdidosRecentes = [];

const avisoPerdidos = (gone, sobrou) =>
  `Ops, ${gone.length === 1 ? `o número ${pad(gone[0])} acabou de ser reservado` : `os números ${gone.map(pad).join(', ')} acabaram de ser reservados`} por outra pessoa. ` +
  (sobrou ? 'Tirei da sua lista, confira antes de reservar.' : 'Feche e escolha outros números na lista.');

function reconciliar() {
  const perdidos = [...state.selected].filter(n => state.status[n] !== 'L');
  if (!perdidos.length) return;
  perdidos.forEach(n => state.selected.delete(n));
  perdidosRecentes = [...new Set([...perdidosRecentes, ...perdidos])];
  // Se a janela de reserva está aberta, ela mostra na hora o que saiu e por quê.
  if (sheet.open && !$('stepDados').hidden) {
    renderResumo(perdidosRecentes);
    erroForm(avisoPerdidos(perdidosRecentes, state.selected.size > 0));
    return;
  }
  toast(perdidos.length === 1
    ? `O número ${pad(perdidos[0])} acabou de ser reservado por outra pessoa e saiu da sua lista.`
    : `Os números ${perdidos.map(pad).join(', ')} acabaram de ser reservados por outras pessoas e saíram da sua lista.`);
}

// ===== Renderização =====

function renderTudo() {
  renderCabecalho();
  renderProgresso();
  renderPagina();
  renderGrade();
  renderCarrinho();
}

function renderCabecalho() {
  const c = state.cfg;
  $('fPreco').textContent = brl(c.preco);
  $('fPremio').textContent = brl(c.premio);
  $('fData').textContent = c.dataSorteio;
  const combo = $('fCombo');
  combo.hidden = !(c.comboQtd > 0 && c.comboPreco > 0);
  combo.textContent = `Leve ${c.comboQtd} por ${brl(c.comboPreco)}`;
  document.querySelectorAll('.dataSorteio').forEach(el => { el.textContent = c.dataSorteio; });
  document.querySelectorAll('.hRes').forEach(el => { el.textContent = c.horasReserva; });
  document.querySelectorAll('.maxNum').forEach(el => { el.textContent = pad(c.total - 1); });
  document.querySelectorAll('.totalNum').forEach(el => { el.textContent = c.total; });
}

function renderProgresso() {
  const total = state.cfg.total;
  const vendidos = [...state.status].filter(s => s !== 'L').length;
  const path = $('routePath');
  const len = path.getTotalLength();
  const t = Math.min(1, Math.max(0.04, total ? vendidos / total : 0));
  const p = path.getPointAtLength(len * t);
  const q = path.getPointAtLength(Math.min(len, len * t + 1));
  const ang = Math.atan2(q.y - p.y, q.x - p.x) * 180 / Math.PI;
  $('routePlane').setAttribute('transform', `translate(${p.x} ${p.y}) rotate(${ang})`);

  const trecho = $('trecho');
  trecho.style.setProperty('--p', state.carregado && total ? vendidos / total : 0);
  const faltam = total - vendidos;
  $('trechoTxt').textContent = !state.carregado ? ''
    : faltam === 0 ? 'Todos os números vendidos! Salzburg, aí vou eu'
    : `${faltam === 1 ? 'Falta 1 número' : `Faltam ${faltam} números`} para chegar em Salzburg`;
}

const reduzMovimento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const nPaginas = () => Math.ceil(state.cfg.total / porPagina());

function temLivre(pagina) {
  const ini = pagina * porPagina();
  return state.status.slice(ini, ini + porPagina()).includes('L');
}

// Se a página atual está toda vendida, vai para a mais próxima com número livre (prefere as da frente).
function paginaComLivre() {
  if (!state.carregado || temLivre(state.faixa)) return state.faixa;
  const n = nPaginas();
  for (let d = 1; d < n; d++) {
    if (state.faixa + d < n && temLivre(state.faixa + d)) return state.faixa + d;
    if (state.faixa - d >= 0 && temLivre(state.faixa - d)) return state.faixa - d;
  }
  return state.faixa;
}

const algumLivre = (de, ate) => { for (let i = de; i <= ate; i++) if (temLivre(i)) return true; return false; };

function renderPagina() {
  const total = state.cfg.total;
  const n = nPaginas();
  if (state.faixa >= n) state.faixa = n - 1;
  const ini = state.faixa * porPagina();
  const fim = Math.min(total, ini + porPagina()) - 1;
  $('pageLabel').textContent = `${pad(ini)} – ${pad(fim)}`;
  $('totalLivres').textContent = state.carregado ? ` (${[...state.status].filter(s => s === 'L').length})` : '';
  $('prev').disabled = state.faixa === 0;
  $('next').disabled = state.faixa === n - 1;
  const cheia = state.carregado && !temLivre(state.faixa);
  $('prev').classList.toggle('chama', cheia && algumLivre(0, state.faixa - 1));
  $('next').classList.toggle('chama', cheia && algumLivre(state.faixa + 1, n - 1));

  const dots = $('dots');
  if (dots.children.length !== n) dots.replaceChildren(...Array.from({ length: n }, () => document.createElement('i')));
  [...dots.children].forEach((d, i) => {
    d.classList.toggle('atual', i === state.faixa);
    d.classList.toggle('tem', [...state.selected].some(s => Math.floor(s / porPagina()) === i));
    d.classList.toggle('cheia', state.carregado && !temLivre(i));
  });
}

function renderGrade({ entrada = false } = {}) {
  const grid = $('grid');
  const total = state.cfg.total;
  const ini = state.faixa * porPagina();
  const fim = Math.min(total, ini + porPagina());
  const frag = document.createDocumentFragment();
  for (let n = ini; n < fim; n++) {
    const s = state.status[n] || 'L';
    const sel = state.selected.has(n);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'num' + (s === 'R' ? ' res' : s === 'P' ? ' pago' : '');
    b.textContent = pad(n);
    b.dataset.n = n;
    b.style.setProperty('--i', n - ini);
    if (s === 'L') {
      b.setAttribute('aria-pressed', String(sel));
      b.setAttribute('aria-label', `Número ${pad(n)}, disponível`);
    } else {
      b.setAttribute('aria-disabled', 'true');
      b.setAttribute('aria-label', `Número ${pad(n)}, ${s === 'R' ? 'reservado' : 'vendido'}`);
    }
    frag.appendChild(b);
  }
  grid.replaceChildren(frag);
  grid.classList.toggle('esperando', !state.carregado);
  if (state.carregado) grid.removeAttribute('aria-busy'); else grid.setAttribute('aria-busy', 'true');
  if (entrada && !reduzMovimento()) {
    grid.classList.remove('entrada');
    void grid.offsetWidth;
    grid.classList.add('entrada');
    clearTimeout(renderGrade.t);
    renderGrade.t = setTimeout(() => grid.classList.remove('entrada'), 1200);
  }
}

function renderCarrinho() {
  const nums = [...state.selected].sort((a, b) => a - b);
  $('cartbar').hidden = nums.length === 0 || state.tela !== 'numeros';
  document.body.classList.toggle('com-carrinho', !$('cartbar').hidden);
  $('cartQtd').textContent = nums.length === 1 ? '1 número' : `${nums.length} números`;
  $('cartNums').textContent = nums.length > 6 ? `${nums.slice(0, 5).map(pad).join(', ')} e mais ${nums.length - 5}` : nums.map(pad).join(', ');
  $('cartTotal').textContent = brl(valor(nums.length));
  $('btnLimpar').disabled = nums.length === 0;
  renderPagina();
}

// ===== Páginas de 100 números, navegadas pelas setas =====

let animandoPagina = false;

function irPara(pagina, { depois } = {}) {
  const n = nPaginas();
  pagina = Math.max(0, Math.min(n - 1, pagina));
  if (pagina === state.faixa) { if (depois) depois(); return; }
  const dir = pagina > state.faixa ? 1 : -1;
  const grid = $('grid');
  const troca = () => { state.faixa = pagina; renderPagina(); renderGrade(); };

  if (reduzMovimento() || !grid.animate) { troca(); if (depois) depois(); return; }
  if (animandoPagina) return;
  animandoPagina = true;
  grid.animate(
    [{ transform: 'translateX(0)', opacity: 1 }, { transform: `translateX(${-dir * 40}px)`, opacity: 0 }],
    { duration: 160, easing: 'ease-in' },
  ).onfinish = () => {
    troca();
    grid.animate(
      [{ transform: `translateX(${dir * 40}px)`, opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }],
      { duration: 260, easing: 'cubic-bezier(.22, 1, .36, 1)' },
    ).onfinish = () => { animandoPagina = false; if (depois) depois(); };
  };
}

$('prev').addEventListener('click', () => irPara(state.faixa - 1));
$('next').addEventListener('click', () => irPara(state.faixa + 1));

(() => {
  let x0 = null, y0 = null;
  const pager = $('pager');
  pager.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  pager.addEventListener('touchend', e => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    const dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) irPara(state.faixa + (dx < 0 ? 1 : -1));
  });
})();

document.addEventListener('keydown', e => {
  if (state.tela !== 'numeros' || sheet.open) return;
  if (e.target.closest('input, textarea')) return;
  if (e.key === 'ArrowLeft') irPara(state.faixa - 1);
  if (e.key === 'ArrowRight') irPara(state.faixa + 1);
});

// ===== Interação com a grade =====

$('grid').addEventListener('click', e => {
  const b = e.target.closest('.num');
  if (!b) return;
  if (aindaCarregando()) return;
  const n = Number(b.dataset.n);
  if (state.status[n] !== 'L') {
    toast(`O número ${pad(n)} já foi ${state.status[n] === 'R' ? 'reservado' : 'vendido'}.`);
    return;
  }
  if (state.selected.has(n)) state.selected.delete(n);
  else if (state.selected.size >= MAX_RESERVA) { toast(`Dá pra reservar até ${MAX_RESERVA} números por vez.`); return; }
  else state.selected.add(n);
  b.setAttribute('aria-pressed', String(state.selected.has(n)));
  renderCarrinho();
});

function piscar(nums) {
  nums.forEach(n => {
    const el = $('grid').querySelector(`[data-n="${n}"]`);
    if (!el) return;
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
  });
}

document.querySelectorAll('[data-lucky]').forEach(btn => btn.addEventListener('click', () => {
  if (aindaCarregando()) return;
  const qtd = Math.min(Number(btn.dataset.lucky), MAX_RESERVA - state.selected.size);
  if (qtd <= 0) { toast(`Dá pra reservar até ${MAX_RESERVA} números por vez.`); return; }
  const livres = [];
  for (let n = 0; n < state.cfg.total; n++) if (state.status[n] === 'L' && !state.selected.has(n)) livres.push(n);
  if (!livres.length) { toast('Não há mais números disponíveis.'); return; }
  const escolhidos = [];
  for (let i = 0; i < qtd && livres.length; i++) escolhidos.push(livres.splice(Math.floor(Math.random() * livres.length), 1)[0]);
  escolhidos.sort((a, b) => a - b).forEach(n => state.selected.add(n));
  renderCarrinho();
  const pagina = Math.floor(escolhidos[0] / porPagina());
  if (pagina === state.faixa) { renderGrade(); piscar(escolhidos); } else irPara(pagina, { depois: () => piscar(escolhidos) });
  toast(`Adicionamos ${escolhidos.map(pad).join(', ')} à sua lista.`);
}));

$('btnLimpar').addEventListener('click', () => {
  if (!state.selected.size) return;
  state.selected.clear();
  renderGrade();
  renderCarrinho();
  toast('Lista limpa.');
});

// ===== Bilhete: virar para ver o verso =====

function virar(verso) {
  const t = $('ticket');
  t.classList.toggle('virado', verso);
  t.querySelector('.front').inert = verso;
  t.querySelector('.verso').inert = !verso;
  $('btnVirar').setAttribute('aria-expanded', String(verso));
}
$('btnVirar').addEventListener('click', () => virar(true));
$('btnDesvirar').addEventListener('click', () => virar(false));

const mqLargo = window.matchMedia('(min-width: 700px)');
function posicionarEmbarque() {
  const embark = document.querySelector('.embark');
  if (mqLargo.matches) document.querySelector('.ticket-stub').appendChild(embark);
  else document.querySelector('.ticket-wrap').after(embark);
}
mqLargo.addEventListener('change', () => { posicionarEmbarque(); requestAnimationFrame(() => enquadrarMapa()); });
// ===== Mapa do fundo =====
// No embarque, mostra a rota inteira. Na tela do bilhete, enquadra Feira de Santana abaixo dele e Salzburg acima.
const mapa = $('mapa');
const mapaAnim = $('mapaAnim');
const pinos = () => [mapa.dataset.fsa.split(',').map(Number), mapa.dataset.szg.split(',').map(Number)];
let viewBoxAtual = null;

const MAPA_W = 2400, MAPA_H = 1450;

// Mantém o enquadramento dentro da área desenhada do mapa, sem sobrar fundo vazio.
function dentroDoMapa([x, y, w, h]) {
  const k = Math.max(w / MAPA_W, h / MAPA_H, 1);
  w /= k; h /= k;
  return [Math.min(Math.max(x, 0), MAPA_W - w), Math.min(Math.max(y, 0), MAPA_H - h), w, h];
}

function quadroRota() {
  const [[fx, fy], [sx, sy]] = pinos();
  const W = window.innerWidth, H = window.innerHeight;
  const s = Math.min((W * (mqLargo.matches ? 0.62 : 0.84)) / (sx - fx), (H * 0.62) / (fy - sy));
  const cx = (fx + sx) / 2, cy = (fy + sy) / 2;
  return dentroDoMapa([cx - W / 2 / s, cy - H / 2 / s, W / s, H / s]);
}

function quadroBilhete() {
  const [[fx, fy], [sx, sy]] = pinos();
  const ticket = document.querySelector('.ticket');
  const W = window.innerWidth, H = window.innerHeight;
  const r = rectLayout(ticket);
  const fim = rectLayout(document.querySelector('.embark'));
  const baixo = Math.max(r.bottom, mqLargo.matches ? 0 : fim.bottom);
  const yS = Math.max(24, r.top / 2);
  const yF = Math.min(H - 24, baixo + (H - baixo) / 2);
  const s = Math.max(0.6, (yF - yS) / (fy - sy));
  const xS = mqLargo.matches ? W / 2 + (s * (sx - fx)) / 2 : W - 34;
  return dentroDoMapa([sx - xS / s, sy - yS / s, W / s, H / s]);
}

// Posição pelo layout, ignorando transforms de animação (flutuação, entrada da tela).
function rectLayout(el) {
  let top = 0, left = 0, n = el;
  while (n) { top += n.offsetTop; left += n.offsetLeft; n = n.offsetParent; }
  top -= window.scrollY; left -= window.scrollX;
  return { top, left, bottom: top + el.offsetHeight, right: left + el.offsetWidth };
}

function aplicarViewBox(vb) {
  viewBoxAtual = vb;
  const v = vb.join(' ');
  mapa.setAttribute('viewBox', v);
  mapaAnim.setAttribute('viewBox', v);
}

// Zoom ancorado em Salzburg: o pino anda em linha reta na tela enquanto a escala muda em ritmo constante.
// Para não redesenhar os ~8 mil pontos a cada quadro, o SVG é desenhado UMA vez no enquadramento maior
// (origem ou destino) e o zoom acontece com transform (placa de vídeo). No fim, o destino é aplicado de verdade.
function animarViewBox(destino, ms) {
  const origem = viewBoxAtual || destino;
  const [, [ax, ay]] = pinos();
  const W = window.innerWidth;
  const s0 = W / origem[2], s1 = W / destino[2];
  const p0 = [(ax - origem[0]) * s0, (ay - origem[1]) * s0];
  const p1 = [(ax - destino[0]) * s1, (ay - destino[1]) * s1];
  const razao = destino[3] / destino[2];
  const quadro = e => {
    const sc = Math.exp(Math.log(s0) + (Math.log(s1) - Math.log(s0)) * e);
    const px = p0[0] + (p1[0] - p0[0]) * e, py = p0[1] + (p1[1] - p0[1]) * e;
    const w = W / sc;
    return [ax - px / sc, ay - py / sc, w, w * razao];
  };
  const base = origem[2] >= destino[2] ? origem : destino;
  const sBase = W / base[2];
  const transform = vb => {
    const sv = W / vb[2];
    return `translate(${(base[0] - vb[0]) * sv}px, ${(base[1] - vb[1]) * sv}px) scale(${sv / sBase})`;
  };
  const passos = 24;
  const frames = Array.from({ length: passos + 1 }, (_, i) => {
    const t = i / passos;
    const e = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    return { transform: transform(quadro(e)) };
  });

  const camadas = [mapa, mapaAnim];
  camadas.forEach(el => el.getAnimations().forEach(a => a.cancel()));
  aplicarViewBox(base);
  if (!mapa.animate || reduzMovimento()) { aplicarViewBox(destino); return; }
  let feitas = 0;
  camadas.forEach(el => {
    const a = el.animate(frames, { duration: ms, easing: 'linear', fill: 'forwards' });
    a.onfinish = () => {
      if (++feitas < camadas.length) return;
      aplicarViewBox(destino);
      camadas.forEach(c => c.getAnimations().forEach(x => x.cancel()));
    };
  });
}

function enquadrarMapa(ms = 0) {
  if (state.tela !== 'intro' || !document.querySelector('.ticket').offsetHeight) return;
  if (ms && !reduzMovimento()) animarViewBox(quadroBilhete(), ms);
  else aplicarViewBox(quadroBilhete());
}


let resizeRaf = 0;
window.addEventListener('resize', () => {
  if (document.documentElement.classList.contains('carregando')) return;
  cancelAnimationFrame(resizeRaf);
  resizeRaf = requestAnimationFrame(() => {
    [mapa, mapaAnim].forEach(el => el.getAnimations().forEach(a => a.cancel()));
    if (state.tela === 'intro') enquadrarMapa();
    else aplicarViewBox(quadroRota());
  });
});
posicionarEmbarque();

mqCelular.addEventListener('change', () => {
  const primeiro = state.faixa * (mqCelular.matches ? 100 : 50);
  state.faixa = Math.floor(primeiro / porPagina());
  state.faixa = paginaComLivre();
  renderPagina();
  renderGrade();
});

// ===== Telas: bilhete e números =====

function mostrarTela(tela, { voo = false } = {}) {
  if (tela === state.tela) return;
  const intro = $('telaIntro');
  const board = $('telaNumeros');
  const de = tela === 'numeros' ? intro : board;
  const para = tela === 'numeros' ? board : intro;

  const finalizar = () => {
    de.hidden = true;
    de.classList.remove('sai');
    para.hidden = false;
    para.classList.remove('entra');
    void para.offsetWidth;
    para.classList.add('entra');
    state.tela = tela;
    document.body.classList.toggle('na-grade', tela === 'numeros');
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (tela === 'numeros') { state.faixa = paginaComLivre(); renderPagina(); renderGrade({ entrada: true }); }
    else enquadrarMapa(800);
    renderCarrinho();
  };

  if (!voo || reduzMovimento()) { finalizar(); return; }
  // Embarque: o bilhete sai, o mapa abre a rota inteira e o avião voa até Salzburg.
  de.classList.add('sai');
  document.body.classList.add('voando');
  animarViewBox(quadroRota(), 600);
  const animVoo = $('vooIntro');
  setTimeout(() => { if (animVoo.beginElement) animVoo.beginElement(); }, 250);
  setTimeout(() => { finalizar(); document.body.classList.remove('voando'); }, 1450);
}

function embarcar() {
  history.pushState({ tela: 'numeros' }, '', '#numeros');
  mostrarTela('numeros', { voo: true });
}

const sheetMeus = $('sheetMeus');
function abrirMeus() {
  sheetMeus.showModal();
  if ($('zapMeus').value && !$('meusLista').children.length) $('formMeus').requestSubmit();
}
$('btnMeus').addEventListener('click', abrirMeus);
sheetMeus.querySelector('[data-fechar]').addEventListener('click', () => sheetMeus.close());
sheetMeus.addEventListener('click', e => { if (e.target === sheetMeus) sheetMeus.close(); });

$('btnEmbarcar').addEventListener('click', () => embarcar());
$('linkMeus').addEventListener('click', abrirMeus);
$('btnVoltar').addEventListener('click', () => {
  if (history.state && history.state.tela === 'numeros') history.back();
  else { history.replaceState(null, '', location.pathname); mostrarTela('intro'); }
});
window.addEventListener('popstate', () => mostrarTela(location.hash === '#numeros' ? 'numeros' : 'intro'));

// ===== Reserva =====

// Mesma regra do servidor: só letras (com acento), espaço, apóstrofo, ponto e hífen.
const limparNome = v => String(v).normalize('NFC').replace(/[^\p{L}\p{M} '.-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80);

const sheet = $('sheet');

function chips(el, nums, gone = [], { max = 0 } = {}) {
  const mostrar = max && nums.length > max + 2 ? nums.slice(0, max) : nums;
  const filhos = mostrar.map(n => {
    const s = document.createElement('span');
    s.className = 'chip' + (gone.includes(n) ? ' gone' : '');
    s.textContent = typeof n === 'number' || /^\d+$/.test(n) ? pad(Number(n)) : n;
    return s;
  });
  if (mostrar.length < nums.length) {
    const mais = document.createElement('button');
    mais.type = 'button';
    mais.className = 'chip chip-mais';
    mais.textContent = `+ ${nums.length - mostrar.length}`;
    mais.setAttribute('aria-label', `Mostrar mais ${nums.length - mostrar.length} números`);
    mais.addEventListener('click', () => { chips(el, nums, gone); el.classList.add('aberto'); });
    filhos.push(mais);
  }
  el.classList.remove('aberto');
  el.replaceChildren(...filhos);
}

function renderResumo(gone = []) {
  const nums = [...state.selected].sort((a, b) => a - b);
  chips($('resumoNums'), [...nums, ...gone].sort((a, b) => a - b), gone, { max: 12 });
  const qtd = nums.length;
  $('resumoValor').innerHTML = `${qtd === 1 ? '1 número' : `${qtd} números`} · Total <strong>${brl(valor(qtd))}</strong>`;
}

$('btnReservar').addEventListener('click', () => {
  if (!state.selected.size) return;
  perdidosRecentes = [];
  $('stepDados').hidden = false;
  $('stepPix').hidden = true;
  $('formError').hidden = true;
  const salvo = store.get('rifa_comprador', {});
  if (salvo.nome && !$('nome').value) $('nome').value = salvo.nome;
  if (salvo.zap && !$('zap').value) $('zap').value = salvo.zap;
  renderResumo();
  sheet.showModal();
  montarTurnstile();
});

$('sheetClose').addEventListener('click', () => sheet.close());
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });

function erroForm(msg) {
  const el = $('formError');
  el.textContent = msg;
  el.hidden = false;
}

$('formReserva').addEventListener('submit', async e => {
  e.preventDefault();
  const nome = limparNome($('nome').value);
  $('nome').value = nome;
  const zap = $('zap').value.replace(/\D/g, '');
  if (nome.replace(/[^\p{L}]/gu, '').length < 2) return erroForm('Escreva seu nome só com letras.');
  if (zap.length < 10 || zap.length > 13) return erroForm('Confira seu WhatsApp com DDD.');
  if (!state.selected.size) {
    return erroForm(perdidosRecentes.length ? avisoPerdidos(perdidosRecentes, false) : 'Sua lista está vazia. Escolha pelo menos um número.');
  }

  let turnstile = '';
  if (CONFIG.TURNSTILE_SITEKEY && window.turnstile) {
    turnstile = window.turnstile.getResponse(state.turnstileId) || '';
    if (!turnstile) return erroForm('Aguarde a verificação anti-robô terminar.');
  }

  store.set('rifa_comprador', { nome, zap: $('zap').value });
  const btn = $('btnConfirmar');
  btn.disabled = true;
  btn.textContent = 'Reservando...';
  $('formError').hidden = true;

  try {
    const numeros = [...state.selected].sort((a, b) => a - b);
    const res = await api.reservar({ nome, zap, numeros, site: $('site').value, turnstile });

    if (res.ok) {
      state.selected.clear();
      const reserva = { ...res, zap };
      const lista = store.get('rifa_reservas', []);
      lista.unshift(reserva);
      store.set('rifa_reservas', lista.slice(0, 10));
      mostrarPix(reserva);
      atualizar({ silencioso: true });
      return;
    }

    if (res.conflito && res.conflito.length) {
      const gone = res.conflito.map(Number);
      gone.forEach(n => state.selected.delete(n));
      await atualizar({ silencioso: true });
      perdidosRecentes = [...new Set([...perdidosRecentes, ...gone])];
      renderResumo(perdidosRecentes);
      erroForm(avisoPerdidos(perdidosRecentes, state.selected.size > 0));
    } else {
      erroForm(res.erro || 'Não foi possível reservar. Tente de novo.');
    }
    if (res.turnstile && window.turnstile) window.turnstile.reset(state.turnstileId);
  } catch (err) {
    erroForm('Sem conexão com o servidor. Confira sua internet e tente de novo.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Reservar e gerar Pix';
    renderGrade();
    renderCarrinho();
  }
});

function montarTurnstile() {
  if (!CONFIG.TURNSTILE_SITEKEY) return;
  const render = () => {
    if (state.turnstileId !== null) { window.turnstile.reset(state.turnstileId); return; }
    let tentativas = 0;
    state.turnstileId = window.turnstile.render('#cfTurnstile', {
      sitekey: CONFIG.TURNSTILE_SITEKEY, action: 'reservar', theme: 'light', language: 'pt-br',
      retry: 'auto', 'refresh-expired': 'auto',
      callback: () => { tentativas = 0; $('formError').hidden = true; },
      'error-callback': code => {
        console.warn('Turnstile falhou', code);
        if (tentativas++ < 2) { setTimeout(() => window.turnstile.reset(state.turnstileId), 800); return true; }
        erroForm('A verificação anti-robô não carregou. Atualize a página e tente de novo.');
        return true;
      },
    });
  };
  if (window.turnstile) return render();
  window.onTurnstileLoad = render;
  const s = document.createElement('script');
  s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad';
  s.async = true;
  document.head.appendChild(s);
}

// ===== Pix =====

function qrSvg(texto) {
  const qr = new window.QRCode(-1, window.QRErrorCorrectLevel.M);
  qr.addData(texto);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges" role="img" aria-label="QR Code do Pix"><path d="${d}" fill="#1f2b27"/></svg>`;
}

function prazo(expiraEm) {
  const ms = new Date(expiraEm).getTime() - Date.now();
  if (ms <= 0) return 'prazo encerrado';
  const h = Math.floor(ms / 3600e3);
  const m = Math.floor((ms % 3600e3) / 60e3);
  return h > 0 ? `${h}h ${m}min` : `${m} min`;
}

let prazoTimer = null;

function mostrarPix(reserva) {
  const c = state.cfg;
  state.reserva = reserva;
  const codigo = window.Pix.brcode({
    chave: c.pixChave, nome: c.pixNome, cidade: c.pixCidade, valor: reserva.valor, txid: reserva.id,
  });
  reserva.codigo = codigo;
  if (!reserva.expiraEm && reserva.criadoEm) {
    reserva.expiraEm = new Date(new Date(reserva.criadoEm).getTime() + c.horasReserva * 3600e3).toISOString();
  }

  $('pixId').textContent = reserva.id;
  $('pixValor').textContent = brl2(reserva.valor);
  $('pixPrazo').textContent = prazo(reserva.expiraEm);
  chips($('pixNums'), reserva.numeros, [], { max: 12 });
  $('qr').innerHTML = qrSvg(codigo);

  const msg = `Oi, Júlia! Fiz a reserva ${reserva.id} na rifa do intercâmbio.\nNúmeros: ${reserva.numeros.join(', ')}\nValor: ${brl2(reserva.valor)}\nSegue o comprovante do Pix.`;
  $('btnComprovante').href = `https://wa.me/${c.whatsapp}?text=${encodeURIComponent(msg)}`;

  clearInterval(prazoTimer);
  prazoTimer = setInterval(() => { $('pixPrazo').textContent = prazo(reserva.expiraEm); }, 30000);

  $('stepDados').hidden = true;
  $('stepPix').hidden = false;
  if (!sheet.open) sheet.showModal();
}

async function copiar(texto, ok) {
  try {
    await navigator.clipboard.writeText(texto);
  } catch (e) {
    const t = document.createElement('textarea');
    t.value = texto;
    t.setAttribute('readonly', '');
    t.style.position = 'fixed';
    t.style.opacity = '0';
    document.body.appendChild(t);
    t.select();
    document.execCommand('copy');
    t.remove();
  }
  toast(ok);
}

$('btnCopiarCodigo').addEventListener('click', () => copiar(state.reserva.codigo, 'Código Pix copiado. Cole no app do seu banco.'));
$('btnCopiarChave').addEventListener('click', () => copiar(state.cfg.pixChave, 'Chave Pix copiada.'));
$('btnDoar').addEventListener('click', () => copiar(state.cfg.pixChave || '+5575982098137', 'Chave Pix copiada. Obrigada <3'));

// ===== Meus números =====

$('formMeus').addEventListener('submit', async e => {
  e.preventDefault();
  const zap = $('zapMeus').value.replace(/\D/g, '');
  const box = $('meusLista');
  if (zap.length < 10) { box.innerHTML = '<p class="form-error">Digite o WhatsApp com DDD.</p>'; return; }
  box.innerHTML = '<p class="hint">Procurando...</p>';
  try {
    const res = await api.meus(zap);
    if (!res.ok) throw new Error(res.erro);
    if (!res.reservas.length) {
      box.innerHTML = '<p class="hint">Nenhuma reserva com esse WhatsApp.</p>';
      return;
    }
    const rotulo = { Reservado: 'Aguardando Pix', Pago: 'Pago', EXPIRADA: 'Expirada', CANCELADA: 'Cancelada' };
    box.replaceChildren(...res.reservas.map(r => {
      const card = document.createElement('article');
      card.className = `res-card st-${r.status}`;
      const head = document.createElement('header');
      const titulo = document.createElement('span');
      titulo.textContent = `${r.id} · ${brl2(r.valor)}`;
      head.appendChild(titulo);
      const badge = document.createElement('span');
      badge.className = `badge st-${r.status}`;
      badge.textContent = rotulo[r.status] || r.status;
      head.appendChild(badge);
      const cs = document.createElement('div');
      cs.className = 'chips';
      chips(cs, r.numeros, [], { max: 10 });
      card.append(head, cs);
      return card;
    }));
    // Um Pix só, com a soma de todas as reservas aguardando pagamento.
    const pendentes = res.reservas.filter(r => r.status === 'Reservado');
    if (pendentes.length) {
      const total = pendentes.reduce((t, r) => t + r.valor, 0);
      const datas = pendentes.map(r => r.criadoEm).filter(Boolean).sort();
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-red btn-block pagar-tudo';
      b.textContent = `Pagar ${brl2(total)} no Pix`;
      b.addEventListener('click', () => {
        sheetMeus.close();
        mostrarPix({
          id: pendentes.map(r => r.id).join(' + '),
          numeros: pendentes.flatMap(r => r.numeros),
          valor: total,
          criadoEm: datas[0] || null,
        });
      });
      box.prepend(b);
    }
  } catch (err) {
    box.innerHTML = '<p class="form-error">Não foi possível buscar agora. Tente de novo em instantes.</p>';
  }
});

// ===== Avisos =====

let toastTimer = null;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.remove('saindo');
  t.hidden = false;
  void t.offsetWidth;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    t.classList.add('saindo');
    toastTimer = setTimeout(() => { t.hidden = true; t.classList.remove('saindo'); }, 220);
  }, Math.min(3200, 1600 + msg.length * 18));
}

// ===== Início =====


if (DEMO) $('demoBanner').hidden = false;
const zapSalvo = store.get('rifa_comprador', {}).zap;
if (zapSalvo) $('zapMeus').value = zapSalvo;

if (location.hash === '#numeros') { history.replaceState({ tela: 'numeros' }, '', '#numeros'); mostrarTela('numeros'); }

atualizar();
setInterval(() => { if (!document.hidden) atualizar({ silencioso: true }); }, CONFIG.POLL_MS);
document.addEventListener('visibilitychange', () => { if (!document.hidden) atualizar({ silencioso: true }); });
