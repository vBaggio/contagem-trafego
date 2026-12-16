// Funções usadas por todas as páginas: identificação, chamadas à API, topo, avisos.

export const $ = (sel, raiz = document) => raiz.querySelector(sel);
export const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];
export const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  );
export const params = new URLSearchParams(location.search);
import { ic, aplicarIcones } from './icones.js';
export { ic, aplicarIcones };

const CHAVE_PESSOA = 'contagem.pessoa';

export function pessoa() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_PESSOA));
  } catch (e) {
    return null;
  }
}

export async function api(metodo, url, corpo) {
  const p = pessoa();
  const r = await fetch(url, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(p ? { 'X-Pessoa': String(p.id) } : {}) },
    body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
  });
  let dados = null;
  try {
    dados = await r.json();
  } catch (e) {
    /* sem corpo */
  }
  if (!r.ok) {
    const e = new Error((dados && dados.erro) || 'Erro ' + r.status);
    e.status = r.status;
    e.dados = dados || {};
    throw e;
  }
  return dados;
}

// Envia mesmo com a página fechando (ex.: liberar a sessão ao sair)
export function enviarAoSair(url, corpo) {
  const p = pessoa();
  const blob = new Blob([JSON.stringify({ ...corpo, pessoa_id: p && p.id })], {
    type: 'application/json',
  });
  try {
    navigator.sendBeacon(url, blob);
  } catch (e) {
    /* ignora */
  }
}

// Identificador desta aba do navegador
export function janelaId() {
  let j = null;
  try {
    j = sessionStorage.getItem('contagem.janela');
  } catch (e) {
    /* ignora */
  }
  if (!j) {
    j = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now();
    try {
      sessionStorage.setItem('contagem.janela', j);
    } catch (e) {
      /* ignora */
    }
  }
  return j;
}

export function novoId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return [...crypto.getRandomValues(new Uint8Array(16))]
    .map(x => x.toString(16).padStart(2, '0'))
    .join('');
}

// ---------- Nome de quem está usando ----------
function pedirNome(atual) {
  return new Promise(resolve => {
    const dlg = document.createElement('dialog');
    dlg.className = 'dlg-nome';
    dlg.innerHTML = `
      <form method="dialog">
        <h2>Quem está contando?</h2>
        <p class="muted">Seu nome fica registrado em cada contagem que você fizer.</p>
        <input name="nome" required minlength="2" maxlength="40" placeholder="Seu nome" autocomplete="name" value="${esc(atual || '')}">
        <p class="erro-form" hidden></p>
        <div class="dlg-acoes"><button class="primario" type="submit">Entrar</button></div>
      </form>`;
    document.body.appendChild(dlg);
    dlg.addEventListener('cancel', e => {
      if (!pessoa()) e.preventDefault();
    });
    dlg.querySelector('form').addEventListener('submit', async e => {
      e.preventDefault();
      const nome = dlg.querySelector('input').value.trim();
      try {
        const p = await api('POST', '/api/pessoas', { nome });
        localStorage.setItem(CHAVE_PESSOA, JSON.stringify(p));
        dlg.close();
        dlg.remove();
        resolve(p);
      } catch (err) {
        const msg = dlg.querySelector('.erro-form');
        msg.textContent = err.message;
        msg.hidden = false;
      }
    });
    dlg.showModal();
  });
}

export async function garantirPessoa() {
  const p = pessoa();
  if (p) {
    try {
      // o nome pode ter mudado no servidor (ex.: correção de acento): atualiza o guardado aqui
      const s = await api('GET', '/api/pessoas/eu');
      if (s && s.nome && s.nome !== p.nome) {
        p.nome = s.nome;
        try {
          localStorage.setItem(CHAVE_PESSOA, JSON.stringify(p));
        } catch (_e) {
          // ignorado de propósito
        }
      }
      await carregarCores();
      return p;
    } catch (e) {
      if (e.status !== 401) return p;
    }
  }
  const novo = await pedirNome(p && p.nome);
  await carregarCores();
  return novo;
}

export async function trocarPessoa() {
  const p = pessoa();
  await pedirNome(p && p.nome);
  location.reload();
}

// ---------- Topo ----------
export function montarTopo(trilha = []) {
  const p = pessoa();
  const topo = document.createElement('header');
  topo.className = 'topo-app';
  topo.innerHTML = `
    <a class="marca" href="/"><img class="logo" src="/img/icone.svg" alt="" aria-hidden="true">Contagem de Tráfego</a>
    <nav class="trilha">${trilha.map(t => (t.href ? `<a href="${t.href}">${esc(t.texto)}</a>` : `<span>${esc(t.texto)}</span>`)).join('<span class="sep">/</span>')}</nav>
    <div class="eu">${p ? `<span class="avatar" style="--cor:${corPessoa(p.nome)}">${esc(iniciais(p.nome))}</span><span>${esc(p.nome)}</span>` : ''}
      <button class="mini fantasma" id="btnTrocarPessoa">trocar</button></div>`;
  document.body.prepend(topo);
  topo.querySelector('#btnTrocarPessoa').addEventListener('click', trocarPessoa);
  aplicarIcones();
}

// ---------- Avisos ----------
let timerToast;
export function aviso(texto, tipo = '') {
  let t = document.getElementById('toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    document.body.appendChild(t);
  }
  t.textContent = texto;
  t.className = 'show ' + tipo;
  clearTimeout(timerToast);
  timerToast = setTimeout(
    () => {
      t.className = '';
    },
    tipo === 'erro' ? 4500 : 2200,
  );
}

// ---------- Formatação ----------
export function quando(ms) {
  if (!ms) return '—';
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 10) return 'agora';
  if (s < 60) return 'há ' + s + ' s';
  if (s < 3600) return 'há ' + Math.round(s / 60) + ' min';
  if (s < 86400) return 'há ' + Math.round(s / 3600) + ' h';
  const d = new Date(ms);
  return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0');
}
// Porcentagem para mostrar: valores pequenos com uma casa ("0,2%"), sem virar "0%" à toa
export function pct(x) {
  const v = Math.max(0, (x || 0) * 100);
  if (v === 0) return '0%';
  if (v < 0.1) return '<0,1%';
  if (v < 10) return v.toFixed(1).replace('.', ',').replace(',0', '') + '%';
  return Math.round(v) + '%';
}
// Largura de barra (CSS)
export const largura = x => (Math.min(1, Math.max(0, x || 0)) * 100).toFixed(2) + '%';
// "1 pessoa", "3 pessoas"
export const plural = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);

export function iniciais(nome) {
  return String(nome)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(p => p[0].toUpperCase())
    .join('');
}
// Cores bem diferentes entre si; cada pessoa recebe uma pela ordem de cadastro (ver carregarCores)
const PALETA = [
  '#3e7bfa',
  '#e93d82',
  '#f5a524',
  '#12a5b0',
  '#8e4ec6',
  '#f76b15',
  '#30a46c',
  '#e5484d',
  '#5b5bd6',
  '#7ab800',
  '#ad7f58',
  '#6f8099',
];
let ordemCores = {};
export async function carregarCores() {
  try {
    ordemCores = await api('GET', '/api/pessoas/cores');
  } catch (e) {
    /* fica com a cor pelo nome */
  }
}
export function corPessoa(nome) {
  if (nome in ordemCores) return PALETA[ordemCores[nome] % PALETA.length];
  let h = 2166136261; // pessoa nova ainda não carregada: cor pelo nome
  for (const ch of String(nome)) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return PALETA[h % PALETA.length];
}

export const STATUS_SESSAO = {
  andamento: { rotulo: 'Em andamento', classe: 'andamento' },
  salva: { rotulo: 'Salva', classe: 'salva' },
  descartada: { rotulo: 'Descartada', classe: 'descartada' },
};

// Repete uma função a cada "ms", sem acumular chamadas se a anterior ainda não terminou
export function repetir(fn, ms) {
  let rodando = false;
  const tique = async () => {
    if (rodando || document.hidden) return;
    rodando = true;
    try {
      await fn();
    } catch (e) {
      /* tenta de novo no próximo */
    } finally {
      rodando = false;
    }
  };
  const id = setInterval(tique, ms);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) tique();
  });
  return () => clearInterval(id);
}

// Tela de "campo em edição": não redesenhar enquanto a pessoa digita
export const editando = raiz =>
  !!(
    document.activeElement &&
    raiz.contains(document.activeElement) &&
    document.activeElement.matches('input, select, textarea')
  );

// ---------- Pedaços de tela usados em mais de uma página ----------
export function avatar(nome, pequeno = true) {
  return `<span class="avatar${pequeno ? ' p' : ''}" style="--cor:${corPessoa(nome)}" title="${esc(nome)}">${esc(iniciais(nome))}</span>`;
}
// Dia de um horário: "Hoje", "Ontem" ou "16/10"
function diaDe(ms) {
  const d = new Date(ms),
    h = new Date();
  const so = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dif = Math.round((so(h) - so(d)) / 86400000);
  if (dif === 0) return 'Hoje';
  if (dif === 1) return 'Ontem';
  return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0');
}
// Lista de atividade, separada por dia; comProjeto = mostra o nome do projeto
export function htmlFeed(eventos, comProjeto = false) {
  if (!eventos.length) return '<li class="vazio-feed">Nada por aqui ainda.</li>';
  let dia = null,
    h = '';
  for (const e of eventos) {
    const d = diaDe(e.criado_em);
    if (d !== dia) {
      h += `<li class="dia">${d}</li>`;
      dia = d;
    }
    const quem = e.pessoa
      ? avatar(e.pessoa)
      : `<span class="avatar p sistema" title="Sistema">${ic('sistema', 12)}</span>`;
    h += `<li>${quem}<span class="txt" title="${esc((e.pessoa || 'Sistema') + ' ' + e.texto)}"><b>${esc(e.pessoa || 'Sistema')}</b> ${esc(e.texto)}${comProjeto && e.projeto ? ` <a href="/projeto?id=${e.projeto_id}" class="muted">· ${esc(e.projeto)}</a>` : ''}</span><span class="q" title="${new Date(e.criado_em).toLocaleString('pt-BR')}">${quando(e.criado_em)}</span></li>`;
  }
  return h;
}

// ---------- Pasta dos vídeos ----------
// Dados do servidor: se este navegador está no próprio computador do servidor e os endereços na rede
let infoServidor = null;
export async function dadosServidor() {
  if (!infoServidor) infoServidor = await api('GET', '/api/servidor');
  return infoServidor;
}

// Põe ao lado do campo de pasta o botão que abre a janela "Selecionar pasta" do Windows.
// A janela abre no computador do servidor, então o botão só aparece para quem está nele;
// quem acessa pela rede continua digitando (ou colando) o caminho.
export async function prepararCampoPasta(campo, aoEscolher) {
  let s = {};
  try {
    s = await dadosServidor();
  } catch {
    /* sem o botão */
  }
  if (!s.escolher_pasta) return;
  const botao = document.createElement('button');
  botao.type = 'button';
  botao.className = 'btn-pasta';
  botao.innerHTML = ic('pasta') + 'Escolher pasta…';
  campo.insertAdjacentElement('afterend', botao);
  botao.addEventListener('click', async () => {
    const antes = botao.innerHTML;
    botao.disabled = true;
    botao.textContent = 'Escolha na janela que abriu…';
    try {
      const r = await api('POST', '/api/escolher-pasta', { inicial: campo.value });
      if (r.pasta) {
        campo.value = r.pasta;
        if (aoEscolher) await aoEscolher(r.pasta);
      }
    } catch (e) {
      aviso(e.message, 'erro');
    } finally {
      botao.disabled = false;
      botao.innerHTML = antes;
    }
  });
}
