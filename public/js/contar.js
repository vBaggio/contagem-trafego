// Página de contagem: assistente para começar uma contagem (movimento → vídeo → trecho)
// e a tela de contar, com o vídeo embutido.
import { $, $$, esc, params, api, garantirPessoa, montarTopo, aviso, janelaId, novoId, enviarAoSair, repetir, plural, STATUS_SESSAO } from './comum.js';
import { TIPOS, nomeCategoria, zeros, somar } from './categorias.js';
import { descricaoMov } from './rotulos.js';
import { fmtHMS, fmtDur, juntar, subtrair, preencherPulos, montarFaixas, faixaExata, faixaMaisPerto } from './faixas.js';

const eu = await garantirPessoa();
const PROJETO = Number(params.get('projeto'));
const SESSAO = Number(params.get('sessao'));
if (!PROJETO) location.href = '/';

const base = await api('GET', '/api/projetos/' + PROJETO);
montarTopo([{ texto: 'Visão geral', href: '/' }, { texto: base.projeto.nome, href: '/projeto?id=' + PROJETO + '#contagens' }, { texto: SESSAO ? 'Contagem #' + SESSAO : 'Nova contagem' }]);

// Converte trechos de relógio [{i,f}] em segundos de um vídeo que começa em "inicio"
const paraVideo = (lista, inicio) => juntar(lista.map(t => [(t.i - inicio) / 1000, (t.f - inicio) / 1000]));
const recortar = (lista, a, b) => lista.map(([x, y]) => [Math.max(a, x), Math.min(b, y)]).filter(([x, y]) => y > x);
const somaTrechos = lista => lista.reduce((s, [a, b]) => s + (b - a), 0);
const lerHora = (valor, ref) => {
  const [h, mi, s] = valor.split(':').map(Number);
  const d = new Date(ref);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h, mi, s || 0);
};

if (SESSAO) await telaContagem(); else await assistente();

// ===========================================================================
// Assistente: escolher movimento, vídeo e trecho
// ===========================================================================
async function assistente() {
  $('#assistente').hidden = false;
  $('#subAssist').textContent = base.projeto.nome;
  if (base.projeto.encerrado) {
    $('#listaMov').innerHTML = '<div class="aviso-caixa amarelo">Este projeto está encerrado. Reabra o projeto para contar.</div>';
    return;
  }
  const painel = await api('GET', `/api/projetos/${PROJETO}/painel`);
  let mov = null, ocup = null, video = null;

  const passo = n => $$('.passo').forEach(p => {
    const k = Number(p.dataset.p);
    p.classList.toggle('atual', k === n); p.classList.toggle('feito', k < n);
  });
  passo(1);

  // ---- 1. movimento
  if (!base.movimentos.length) {
    $('#listaMov').innerHTML = `<div class="vazio">Nenhum movimento cadastrado. <a href="/projeto?id=${PROJETO}#movimentos">Cadastre origens e destinos</a>.</div>`;
    return;
  }
  const htmlMov = base.origens.map(o => {
    const movs = base.movimentos.filter(m => m.origem_id === o.id);
    if (!movs.length) return '';
    return `<div class="grupo-origem"><div class="tit-origem">Origem ${esc(o.codigo)}${o.nome ? ' <span class="muted">· ' + esc(o.nome) + '</span>' : ''} <span class="selo">${TIPOS[o.tipo].nome}</span></div>
      <div class="lista-escolha">${movs.map(m => {
        const pm = painel.movimentos.find(x => x.id === m.id) || { cobertura: 0 };
        const andam = painel.sessoes.filter(s => s.movimento_id === m.id && s.status === 'andamento');
        return `<button class="escolha" data-mov="${m.id}">
          <span class="cod">${esc(m.codigo)}</span>
          <span class="corpo">→ destino ${esc(m.destino)}${m.nome ? ' <span class="muted">· ' + esc(m.nome) + '</span>' : ''}<small>${Math.round(pm.cobertura * 100)}% do período já contado${andam.length ? ' · ' + andam.map(s => esc(s.pessoa)).join(', ') + ' contando' : ''}</small></span>
          <span class="mini-trilho" style="width:120px"><span class="s" style="left:0;width:${Math.round(pm.cobertura * 100)}%"></span></span>
        </button>`;
      }).join('')}</div></div>`;
  }).join('');
  $('#listaMov').innerHTML = htmlMov;

  $('#listaMov').addEventListener('click', async e => {
    const b = e.target.closest('[data-mov]');
    if (!b) return;
    $$('#listaMov .escolha').forEach(x => x.classList.toggle('sel', x === b));
    mov = base.movimentos.find(m => m.id === Number(b.dataset.mov));
    ocup = await api('GET', `/api/movimentos/${mov.id}/ocupacao`);
    video = null;
    $('#cartaoTrecho').hidden = true;
    mostrarVideos();
    passo(2);
  });

  // ---- 2. vídeo
  function mostrarVideos() {
    $('#cartaoVideos').hidden = false;
    $('#listaVid').innerHTML = ocup.videos.map(v => {
      if (v.inicio == null || !v.duracao) {
        return `<div class="escolha" style="cursor:default;opacity:.6"><span class="corpo"><b>${esc(v.nome)}</b><small>sem horário de início — ajuste na aba Vídeos do projeto</small></span></div>`;
      }
      const dur = v.duracao;
      const salvos = recortar(paraVideo(ocup.salvas, v.inicio), 0, dur);
      const rasc = recortar(paraVideo(ocup.rascunhos, v.inicio), 0, dur);
      const livre = dur - somaTrechos(juntar([...salvos, ...rasc]));
      const L = x => (x / dur * 100).toFixed(2) + '%';
      return `<button class="escolha" data-video="${v.id}">
        <span class="corpo"><b>${esc(v.nome)}</b><small>${fmtHMS(v.inicio)} – ${fmtHMS(v.fim)} · ${fmtDur(dur)} · falta contar ${fmtDur(livre)}</small></span>
        <span class="mini-trilho">${salvos.map(([a, b]) => `<span class="s" style="left:${L(a)};width:${L(b - a)}"></span>`).join('')}${rasc.map(([a, b]) => `<span class="r" style="left:${L(a)};width:${L(b - a)}"></span>`).join('')}</span>
      </button>`;
    }).join('') || '<div class="vazio">Nenhum vídeo no projeto.</div>';
  }

  $('#listaVid').addEventListener('click', e => {
    const b = e.target.closest('[data-video]');
    if (!b) return;
    $$('#listaVid .escolha').forEach(x => x.classList.toggle('sel', x === b));
    video = ocup.videos.find(v => v.id === Number(b.dataset.video));
    prepararTrecho();
    passo(3);
  });

  // ---- 3. trecho
  let ini = 0, fim = 0, salvos = [], rasc = [];
  function maiorLivre(bloq, dur) {
    const livres = subtrair([[0, dur]], bloq).filter(([a, b]) => b - a >= 1);
    return livres.sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))[0] || null;
  }
  function prepararTrecho() {
    $('#cartaoTrecho').hidden = false;
    const dur = video.duracao;
    salvos = recortar(paraVideo(ocup.salvas, video.inicio), 0, dur);
    rasc = recortar(paraVideo(ocup.rascunhos, video.inicio), 0, dur);
    // Sugestão: maior pedaço sem ninguém contando; o que já foi salvo o vídeo pula sozinho
    const sug = maiorLivre(rasc, dur) || [0, dur];
    ini = sug[0]; fim = sug[1];
    $('#planoIni').textContent = fmtHMS(video.inicio);
    $('#planoFim').textContent = fmtHMS(video.fim);
    $('input[name="modo"][value="livre"]').checked = true;
    atualizarTrecho();
    $('#cartaoTrecho').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function atualizarTrecho() {
    const dur = video.duracao;
    const L = x => (x / dur * 100).toFixed(2) + '%';
    $('#barraPlano').innerHTML =
      `<div class="z fora" style="left:0;width:${L(ini)}"></div><div class="z fora" style="left:${L(fim)};width:${L(dur - fim)}"></div>` +
      salvos.map(([a, b]) => `<div class="z meu" style="left:${L(a)};width:${L(b - a)};height:100%;opacity:.55"></div>`).join('') +
      rasc.map(([a, b]) => `<div class="z bloq" style="left:${L(a)};width:${L(b - a)}"></div>`).join('') +
      `<div class="cabeca" style="left:${L(ini)};background:var(--brand);width:3px"></div><div class="cabeca" style="left:${L(fim)};background:var(--brand);width:3px"></div>`;
    $('#inIni').value = fmtHMS(video.inicio + ini * 1000);
    $('#inFim').value = fmtHMS(video.inicio + fim * 1000);
    const w1 = video.inicio + ini * 1000, w2 = video.inicio + fim * 1000;
    const salvoNoTrecho = recortar(salvos, ini, fim);
    const rascNoTrecho = ocup.rascunhos.filter(r => r.i < w2 && r.f > w1);
    const contNoTrecho = ocup.contagens_salvas.filter(t => t >= w1 && t <= w2).length;
    const quem = [...new Set(ocup.salvas.filter(s => s.i < w2 && s.f > w1).map(s => s.pessoa + ' (' + s.video + ')'))];
    let h = `<div class="aviso-caixa azul">Trecho de <b>${fmtHMS(w1)}</b> a <b>${fmtHMS(w2)}</b> (${fmtDur(fim - ini)}).`;
    h += salvoNoTrecho.length
      ? ` Destes, <b>${fmtDur(somaTrechos(salvoNoTrecho))}</b> já foram contados e salvos por ${esc(quem.join(', '))} — ${plural(contNoTrecho, 'item', 'itens')}.</div>`
      : ' Nada contado ainda neste horário.</div>';
    if (rascNoTrecho.length) {
      h += `<div class="aviso-caixa vermelho">${esc(rascNoTrecho.map(r => r.pessoa + ' está contando ' + fmtHMS(r.i) + '–' + fmtHMS(r.f) + ' (' + r.video + ')').join('; '))}. Escolha um trecho fora desse horário.</div>`;
    }
    $('#resumoTrecho').innerHTML = h;
    $('#opcSubst').hidden = !salvoNoTrecho.length;
    if (!salvoNoTrecho.length) $('input[name="modo"][value="livre"]').checked = true;
    $('#btnComecar').disabled = !!rascNoTrecho.length || fim - ini < 1;
    $('#erroTrecho').hidden = true;
  }
  const campoTrecho = () => {
    const a = (lerHora($('#inIni').value, video.inicio) - video.inicio) / 1000;
    const b = (lerHora($('#inFim').value, video.inicio) - video.inicio) / 1000;
    ini = Math.max(0, Math.min(a, video.duracao));
    fim = Math.max(0, Math.min(b, video.duracao));
    if (fim < ini) [ini, fim] = [fim, ini];
    atualizarTrecho();
  };
  $('#inIni').addEventListener('change', campoTrecho);
  $('#inFim').addEventListener('change', campoTrecho);
  $('#btnVideoTodo').addEventListener('click', () => { ini = 0; fim = video.duracao; atualizarTrecho(); });
  $('#btnSoFalta').addEventListener('click', () => {
    const m = maiorLivre(juntar([...salvos, ...rasc]), video.duracao);
    if (!m) { aviso('Este vídeo já foi todo contado neste movimento'); return; }
    ini = m[0]; fim = m[1]; atualizarTrecho();
  });
  $('#barraPlano').addEventListener('click', e => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * video.duracao;
    if (Math.abs(x - ini) < Math.abs(x - fim)) ini = x; else fim = x;
    atualizarTrecho();
  });
  $('#btnComecar').addEventListener('click', async () => {
    try {
      const r = await api('POST', '/api/sessoes', {
        movimento_id: mov.id, video_id: video.id, ini, fim,
        substitui: $('input[name="modo"]:checked').value === 'substituir',
      });
      location.replace(`/contar?projeto=${PROJETO}&sessao=${r.id}`);
    } catch (err) {
      const m = $('#erroTrecho'); m.textContent = err.message; m.hidden = false;
    }
  });

  // Atalho: ?movimento=ID já escolhe o movimento
  const mPre = Number(params.get('movimento'));
  if (mPre) { const b = $(`#listaMov [data-mov="${mPre}"]`); if (b) b.click(); }
}

// ===========================================================================
// Tela de contagem
// ===========================================================================
async function telaContagem() {
  $('#contagem').hidden = false;
  document.body.classList.add('modo-contar');
  divisorArrastavel();
  const janela = janelaId();
  const video = $('#video');
  let E = await api('GET', `/api/sessoes/${SESSAO}/estado?janela=${encodeURIComponent(janela)}`);
  const T = TIPOS[E.movimento.tipo];
  const POR_CODE = Object.fromEntries(T.categorias.map(c => [c.code, c]));
  const POR_ID = Object.fromEntries(T.categorias.map(c => [c.id, c]));

  let pendentes = [];            // contagens enviadas ainda sem resposta (ou à espera de reenvio)
  const desfazerDepois = new Set();
  let cobPend = [];              // trechos assistidos ainda não enviados
  let ultimoT = null;
  let presencaOk = false;
  let falhas = 0;
  let mostrarFim = false;        // chegou ao fim do trecho: mostra "Salvar"
  let abertaPor = null;          // outra pessoa com esta contagem aberta agora

  const S = () => E.sessao;
  const podeContar = () => E.pode_editar && presencaOk && S().status !== 'descartada';
  const inicio = () => E.video.inicio;

  // ---------- trechos ----------
  // Bloqueado: o que outras contagens salvas já cobrem (se esta não substitui) + rascunhos de outras pessoas
  function bloqueados() {
    const lista = [...(S().substitui ? [] : E.salvas), ...E.rascunhos];
    return lista.map(t => ({ a: (t.i - inicio()) / 1000, b: (t.f - inicio()) / 1000, pessoa: t.pessoa, video: t.video, rascunho: !E.salvas.includes(t) }))
      .filter(t => t.b > 0 && t.a < (E.video.duracao || Infinity));
  }
  const minhaCobertura = () => preencherPulos([...E.coberturas, ...cobPend], bloqueados().map(z => [z.a, z.b]));
  function estadoEm(t) {
    if (t < S().ini - 0.2 || t > S().fim + 0.2) return { tipo: 'fora' };
    const b = bloqueados().find(z => t > z.a + 0.3 && t < z.b - 0.3);
    if (b) return { tipo: 'bloq', ...b };
    return { tipo: 'livre' };
  }
  function contagens() {
    const ids = new Set(E.contagens.map(c => c.id));
    return [...E.contagens, ...pendentes.filter(p => !ids.has(p.id))].filter(c => !desfazerDepois.has(c.id));
  }

  // ---------- cabeçalho ----------
  function renderTopo() {
    const s = S(), m = E.movimento;
    const w1 = inicio() + s.ini * 1000, w2 = inicio() + s.fim * 1000;
    document.title = m.codigo + ' · Contagem #' + s.id;
    $('#sTitulo').innerHTML = `<span class="mov-cod">${esc(m.codigo)}</span> <span class="mov-desc">origem ${esc(m.origem_codigo)} → destino ${esc(m.destino)}${descricaoMov(m) ? ' · ' + esc(descricaoMov(m)) : ''}</span>`;
    $('#sDet').innerHTML = `Contagem #${s.id} de ${esc(s.pessoa)} · ${esc(E.video.nome)} · trecho <b>${fmtHMS(w1)}–${fmtHMS(w2)}</b>` +
      (s.substitui ? ' · <span class="selo andamento">recontagem: substitui o que já existia ao salvar</span>' : '');
    const st = STATUS_SESSAO[s.status];
    $('#sStatus').className = 'selo ' + st.classe;
    $('#sStatus').textContent = st.rotulo;
    $('#btnSalvar').hidden = !E.pode_editar || s.status !== 'andamento';
    $('#btnReiniciar').hidden = !E.pode_editar || s.status === 'descartada';
    $('#btnDescartar').hidden = s.status === 'descartada' || E.projeto.encerrado;
    $('#bIni').textContent = fmtHMS(inicio());
    $('#bFim').textContent = fmtHMS(inicio() + (E.video.duracao || 0) * 1000);
    const av = $('#avisoSessao');
    $('#painelContagem').classList.toggle('somente-leitura', !podeContar());
    if (mostrarFim && podeContar() && s.status === 'andamento') { avisoFim(av); ajustarAltura(); return; }
    let txt = '', cls = '';
    if (s.status === 'descartada') { txt = 'Esta contagem foi descartada e não vale nos totais.'; cls = 'amarelo'; }
    else if (E.projeto.encerrado) { txt = 'O projeto está encerrado: só consulta.'; cls = 'amarelo'; }
    else if (!E.pode_editar) { txt = `Você está vendo a contagem de <b>${esc(s.pessoa)}</b> (somente leitura).`; cls = 'azul'; }
    else if (!presencaOk && abertaPor) { txt = `<b>${esc(abertaPor)}</b> está com esta contagem aberta agora. Você pode assistir, mas só uma pessoa conta por vez.`; cls = 'vermelho'; }
    else if (!presencaOk) { txt = 'Esta contagem está aberta em outra janela sua. <button class="mini" id="btnAssumir">Contar nesta janela</button>'; cls = 'vermelho'; }
    else if (s.pessoa_id !== eu.id && s.status === 'andamento') { txt = `Revisando a contagem de <b>${esc(s.pessoa)}</b>. O que você contar ou desfizer fica registrado em seu nome.`; cls = 'azul'; }
    else if (s.pessoa_id !== eu.id) { txt = `Revisando a contagem <b>salva</b> de <b>${esc(s.pessoa)}</b>. O que você contar ou desfizer já vale nos totais e fica registrado em seu nome.`; cls = 'azul'; }
    else if (s.status === 'salva') { txt = 'Contagem <b>salva</b>. Você ainda pode corrigir: o que fizer agora já vale nos totais.'; cls = 'verde'; }
    av.hidden = !txt; av.className = 'aviso-caixa ' + cls; av.innerHTML = txt;
    const bA = $('#btnAssumir');
    if (bA) bA.addEventListener('click', () => abrir(true));
    ajustarAltura();
  }

  // ---------- teclas e totais (coluna lateral compacta) ----------
  const cards = {};
  (function montar() {
    const q = $('#quadro');
    let h = '<div class="cab-teclas"><span>Tecla</span><span>Categoria</span><span>Faixa</span><span>Total</span></div>';
    for (const g of T.grupos) {
      h += `<h4>${g.nome}</h4>`;
      for (const c of T.categorias.filter(c => c.grupo === g.id)) {
        h += `<div class="tecla-linha" data-cat="${c.id}" style="--c:${c.cor || g.cor}">
          <kbd>${c.tecla}</kbd><span class="nome-cat">${c.nome}</span><span class="nf">0</span><span class="nt">0</span></div>`;
      }
    }
    q.innerHTML = h;
    for (const c of T.categorias) cards[c.id] = q.querySelector(`[data-cat="${c.id}"]`);
    $('#totais').innerHTML = T.cartoesTotais.map(([k, rot]) =>
      `<div class="t" title="${rot}: nesta faixa / no total"><span class="rot">${rot}</span><span class="val" data-tp="${k}">0</span><span class="sub" data-tt="${k}">/ 0</span></div>`).join('');
  })();

  // O vídeo ocupa toda a altura que sobra na janela, deixando os controles visíveis
  function ajustarAltura() {
    const player = $('.player'), lateral = $('#painelContagem');
    if (window.matchMedia('(max-width: 900px)').matches) { player.style.height = ''; lateral.style.maxHeight = ''; return; }
    const topo = player.getBoundingClientRect().top + window.scrollY;
    const abaixo = $('#barra').offsetHeight + $('.player-barra').offsetHeight + 16;
    player.style.height = Math.max(300, window.innerHeight - topo - abaixo) + 'px';
    lateral.style.maxHeight = Math.max(300, window.innerHeight - lateral.getBoundingClientRect().top - window.scrollY - 8) + 'px';
  }
  window.addEventListener('resize', ajustarAltura);

  function piscar(id, classe) {
    const card = cards[id];
    if (!card) return;
    card.classList.remove('pisca', 'desfeito', 'recusa');
    void card.offsetWidth;
    card.classList.add(classe);
    setTimeout(() => card.classList.remove(classe), 200);
  }

  // ---------- faixas e totais ----------
  function calcular() {
    const vMap = new Map([[E.video.id, { nome: E.video.nome, inicio_manual: inicio() }]]);
    const cob = minhaCobertura().map(([a, b]) => ({ video_id: E.video.id, ini: a, fim: b, pessoa: S().pessoa }));
    const fx = montarFaixas(cob, vMap, E.projeto);
    const porFaixa = fx.map(() => zeros(T.id));
    const total = zeros(T.id);
    for (const c of contagens()) {
      const k = faixaMaisPerto(fx, inicio() + c.t * 1000);
      if (k >= 0) porFaixa[k][c.categoria]++;
      total[c.categoria]++;
    }
    return { fx, porFaixa, total };
  }

  function render() {
    const { fx, porFaixa, total } = calcular();
    const agora = inicio() + video.currentTime * 1000;
    const k = faixaExata(fx, agora);
    const cont = k >= 0 ? porFaixa[k] : zeros(T.id);
    for (const c of T.categorias) {
      cards[c.id].querySelector('.nf').textContent = cont[c.id];
      cards[c.id].querySelector('.nt').textContent = total[c.id];
    }
    const st = somar(T.id, total), sp = somar(T.id, cont);
    for (const [kk] of T.cartoesTotais) {
      $(`[data-tp="${kk}"]`).textContent = sp[kk];
      $(`[data-tt="${kk}"]`).textContent = '/ ' + st[kk];
    }
    const lista = contagens();
    renderPerto(lista);
    const ult = lista.length ? lista.reduce((a, b) => (a.criado_em > b.criado_em ? a : b)) : null;
    $('#ultimo').textContent = ult ? 'Último: ' + nomeCategoria(T.id, POR_ID[ult.categoria]) + ' às ' + fmtHMS(inicio() + ult.t * 1000) : 'Nenhum item contado ainda.';
    $('#blocoAtual').innerHTML = k >= 0 ? `Faixa atual <b>${fmtHMS(fx[k].i)} – ${fmtHMS(fx[k].f)}</b>` : 'Faixa atual <b>—</b>';

    const seg = somaTrechos(minhaCobertura());
    $('#resumoSessao').textContent = `${plural(lista.length, 'item', 'itens')} · ${fmtDur(seg)} assistidos de ${fmtDur(S().fim - S().ini)}`;
    $('#tabelaFaixas').innerHTML = fx.length ? `<table><thead><tr><th>Faixa</th><th class="n">Duração</th>${T.categorias.map(c => `<th class="n">${nomeCategoria(T.id, c)}</th>`).join('')}${T.colunasResumo.map(([, r]) => `<th class="n">${r}</th>`).join('')}</tr></thead><tbody>
      ${fx.map((f, i) => { const s = somar(T.id, porFaixa[i]); return `<tr${i === k ? ' class="atual"' : ''}><td class="num">${fmtHMS(f.i)} – ${fmtHMS(f.f)}</td><td class="n">${fmtDur((f.f - f.i) / 1000)}</td>${T.categorias.map(c => `<td class="n">${porFaixa[i][c.id]}</td>`).join('')}${T.colunasResumo.map(([kk]) => `<td class="n"><b>${s[kk]}</b></td>`).join('')}</tr>`; }).join('')}
      <tr class="soma"><td>Total</td><td class="n">${fmtDur(seg)}</td>${T.categorias.map(c => `<td class="n">${total[c.id]}</td>`).join('')}${T.colunasResumo.map(([kk]) => `<td class="n">${st[kk]}</td>`).join('')}</tr></tbody></table>`
      : '<div class="vazio">As faixas aparecem conforme você assiste o vídeo.</div>';
    renderBarra();
  }

  function renderBarra() {
    const dur = E.video.duracao || video.duration || 1;
    const L = x => (Math.max(0, Math.min(dur, x)) / dur * 100).toFixed(3) + '%';
    const W = (a, b) => (Math.max(0, Math.min(dur, b) - Math.max(0, a)) / dur * 100).toFixed(3) + '%';
    const s = S();
    $('#barra').innerHTML =
      `<div class="z fora" style="left:0;width:${W(0, s.ini)}"></div><div class="z fora" style="left:${L(s.fim)};width:${W(s.fim, dur)}"></div>` +
      bloqueados().map(z => `<div class="z bloq" style="left:${L(z.a)};width:${W(z.a, z.b)}" title="${z.rascunho ? 'Em andamento' : 'Já contado'}: ${esc(z.pessoa)} (${esc(z.video)})"></div>`).join('') +
      minhaCobertura().map(([a, b]) => `<div class="z meu" style="left:${L(a)};width:${W(a, b)}"></div>`).join('') +
      contagens().map(c => `<div class="tick" style="left:${L(c.t)}"></div>`).join('') +
      `<div class="cabeca" id="cabeca" style="left:${L(video.currentTime)}"></div>`;
  }

  function atualizarRelogio() {
    const t = video.currentTime;
    $('#relogio').textContent = fmtHMS(inicio() + t * 1000);
    const st = estadoEm(t);
    const el = $('#estadoTrecho');
    if (st.tipo === 'fora') { el.className = 'faixa-estado fora'; el.textContent = 'Fora do trecho desta contagem'; }
    else if (st.tipo === 'bloq') { el.className = 'faixa-estado bloq'; el.textContent = (st.rascunho ? 'Em contagem por ' : 'Já contado por ') + st.pessoa + ' — bloqueado'; }
    else { el.className = 'faixa-estado'; el.textContent = podeContar() ? 'Contando' : 'Somente leitura'; }
    const dur = E.video.duracao || video.duration || 1;
    const cab = $('#cabeca');
    if (cab) cab.style.left = (t / dur * 100).toFixed(3) + '%';
  }

  // ---------- sincronização ----------
  function marcarSync() {
    const n = pendentes.length + (cobPend.length ? 1 : 0);
    const el = $('#sync');
    if (falhas > 0) { el.className = 'sync erro'; el.textContent = '✖ sem conexão com o servidor — guardando aqui e tentando de novo'; }
    else if (n) { el.className = 'sync'; el.textContent = '⏳ enviando…'; }
    else { el.className = 'sync'; el.textContent = '✔ tudo salvo no servidor'; }
  }

  async function abrir(forcar = false) {
    if (!E.pode_editar) { presencaOk = false; renderTopo(); return; }
    try {
      await api('POST', `/api/sessoes/${SESSAO}/abrir`, { janela, forcar });
      presencaOk = true;
      abertaPor = null;
    } catch (err) {
      presencaOk = false;
      abertaPor = err.dados && err.dados.aberta_por || null;
      if (!(err.status === 409 && err.dados.outra_janela)) aviso(err.message, 'erro');
    }
    renderTopo();
    atualizarRelogio();
  }

  async function enviarContagem(item) {
    item.enviando = true;
    try {
      await api('POST', `/api/sessoes/${SESSAO}/contagens`, { janela, id: item.id, t: item.t, categoria: item.categoria });
      falhas = 0;
      pendentes = pendentes.filter(p => p.id !== item.id);
      E.contagens.push({ id: item.id, t: item.t, categoria: item.categoria, pessoa_id: eu.id, pessoa: eu.nome, criado_em: item.criado_em });
      if (desfazerDepois.has(item.id)) {
        desfazerDepois.delete(item.id);
        E.contagens = E.contagens.filter(c => c.id !== item.id);
        api('DELETE', '/api/contagens/' + item.id).catch(() => aviso('Não consegui desfazer no servidor', 'erro'));
      }
    } catch (err) {
      item.enviando = false;
      if (err.status && err.status < 500) {
        // recusada pelo servidor (trecho já contado, fora do trecho, janela trocada…)
        pendentes = pendentes.filter(p => p.id !== item.id);
        piscar(item.categoria, 'recusa');
        aviso(err.message, 'erro');
        if (err.dados.sem_presenca) { presencaOk = false; renderTopo(); }
      } else { falhas++; }
    }
    marcarSync();
    render();
  }

  async function enviarCobertura() {
    if (!cobPend.length || !presencaOk) return;
    const lote = cobPend; cobPend = [];
    try {
      await api('POST', `/api/sessoes/${SESSAO}/coberturas`, { janela, trechos: lote });
      E.coberturas = juntar([...E.coberturas, ...lote], 0.6);
      falhas = 0;
    } catch (err) {
      if (err.status && err.status < 500) { if (err.dados.sem_presenca) { presencaOk = false; renderTopo(); } }
      else { cobPend = juntar([...lote, ...cobPend]); falhas++; }
    }
    marcarSync();
  }

  async function atualizarEstado() {
    const novo = await api('GET', `/api/sessoes/${SESSAO}/estado?janela=${encodeURIComponent(janela)}`);
    E = novo;
    if (presencaOk && novo.presenca && !novo.presenca.minha) { presencaOk = false; }
    renderTopo();
    render();
  }

  async function salvarTudo() {
    for (const p of pendentes.filter(x => !x.enviando)) await enviarContagem(p);
    await enviarCobertura();
  }

  // ---------- contar ----------
  function contar(cat) {
    if (!podeContar()) { aviso(E.pode_editar ? 'Esta contagem não está aberta nesta janela' : 'Somente leitura', 'erro'); return; }
    if (!video.src) return;
    const t = video.currentTime;
    const st = estadoEm(t);
    if (st.tipo === 'fora') { piscar(cat.id, 'recusa'); aviso('Fora do trecho desta contagem', 'erro'); return; }
    if (st.tipo === 'bloq') { piscar(cat.id, 'recusa'); aviso('Este horário já foi contado por ' + st.pessoa + ' (' + st.video + ')', 'erro'); return; }
    const item = { id: novoId(), t, categoria: cat.id, criado_em: Date.now(), pessoa_id: eu.id, pessoa: eu.nome };
    pendentes.push(item);
    cobPend = juntar([...cobPend, [t, t]]);
    piscar(cat.id, 'pisca');
    render();
    marcarSync();
    enviarContagem(item);
  }

  // Itens a até 15 s do ponto atual do vídeo: clicar leva até o item; ✕ remove (de qualquer pessoa)
  let chavePerto = '';
  function renderPerto(lista) {
    const t = video.currentTime;
    const perto = lista.filter(c => Math.abs(c.t - t) <= 15).sort((a, b) => a.t - b.t);
    const maisPerto = perto.length ? perto.reduce((a, b) => (Math.abs(a.t - t) <= Math.abs(b.t - t) ? a : b)).id : null;
    const chave = perto.map(c => c.id).join(',') + '|' + maisPerto + '|' + podeContar();
    if (chave === chavePerto) return;
    chavePerto = chave;
    $('#perto').innerHTML = perto.length ? perto.map(c => {
      const cat = POR_ID[c.categoria];
      const nome = c.pessoa || (c.pessoa_id === eu.id ? eu.nome : '');
      return `<div class="item-perto${c.id === maisPerto ? ' agora' : ''}" data-id="${c.id}" data-t="${c.t}" title="Ir até este item">
        <span class="hora">${fmtHMS(inicio() + c.t * 1000)}</span>
        <span class="cat" style="--c:${cat.cor || 'var(--text)'}">${esc(nomeCategoria(T.id, cat))}</span>
        <span class="quem">${esc(nome)}</span>
        ${podeContar() ? '<button class="mini fantasma" data-acao="remover" title="Remover este item">✕</button>' : '<span></span>'}
      </div>`;
    }).join('') : '<div class="nenhum">Nenhum item aqui.</div>';
  }
  $('#perto').addEventListener('click', e => {
    const linha = e.target.closest('.item-perto');
    if (!linha) return;
    if (e.target.closest('button[data-acao="remover"]')) removerItem(linha.dataset.id);
    else { video.pause(); video.currentTime = Number(linha.dataset.t); }
  });

  function removerItem(id) {
    if (!podeContar()) return;
    const u = contagens().find(c => c.id === id);
    if (!u) return;
    const pend = pendentes.find(p => p.id === id);
    if (pend) {
      if (pend.enviando) desfazerDepois.add(id);
      else pendentes = pendentes.filter(p => p.id !== id);
    } else {
      E.contagens = E.contagens.filter(c => c.id !== id);
      api('DELETE', '/api/contagens/' + id).catch(err => { aviso(err.message, 'erro'); atualizarEstado(); });
    }
    piscar(u.categoria, 'desfeito');
    aviso('Removido: ' + nomeCategoria(T.id, POR_ID[u.categoria]) + ' às ' + fmtHMS(inicio() + u.t * 1000) + (u.pessoa_id !== eu.id && u.pessoa ? ' (de ' + u.pessoa + ')' : ''));
    render();
  }

  function desfazer() {
    if (!podeContar()) return;
    const minhas = contagens().filter(c => c.pessoa_id === eu.id);
    if (!minhas.length) { aviso('Não há nada para desfazer'); return; }
    const u = minhas.reduce((a, b) => (a.criado_em > b.criado_em ? a : b));
    const pend = pendentes.find(p => p.id === u.id);
    if (pend) {
      if (pend.enviando) desfazerDepois.add(u.id);
      else pendentes = pendentes.filter(p => p.id !== u.id);
    } else {
      E.contagens = E.contagens.filter(c => c.id !== u.id);
      api('DELETE', '/api/contagens/' + u.id).catch(err => { aviso(err.message, 'erro'); atualizarEstado(); });
    }
    piscar(u.categoria, 'desfeito');
    aviso('Desfeito: ' + nomeCategoria(T.id, POR_ID[u.categoria]) + ' às ' + fmtHMS(inicio() + u.t * 1000));
    render();
  }

  // ---------- player ----------
  video.src = `/api/videos/${E.video.id}/arquivo`;
  video.addEventListener('loadedmetadata', () => {
    // Retoma de onde parou (fim do que já foi assistido), senão do começo do trecho
    const cob = minhaCobertura();
    const ondeParou = cob.length ? Math.max(...cob.map(([, b]) => b)) : S().ini;
    video.currentTime = Math.min(Math.max(S().ini, ondeParou), S().fim);
    if (video.videoWidth === 0) aviso('O navegador não conseguiu mostrar a imagem deste vídeo (talvez H.265). Tente o Edge ou converta o vídeo.', 'erro');
    render(); atualizarRelogio();
  });
  video.addEventListener('error', () => aviso('Não consegui carregar o vídeo do servidor.', 'erro'));

  function registrarAssistido() {
    if (video.seeking) { ultimoT = null; return; }
    const cur = video.currentTime;
    if (ultimoT != null && podeContar()) {
      const d = cur - ultimoT;
      if (d > 0 && d <= 2 * Math.max(1, video.playbackRate) + 1) {
        let novo = recortar([[ultimoT, cur]], S().ini, S().fim);
        novo = subtrair(novo, bloqueados().map(z => [z.a, z.b]));
        if (novo.length) cobPend = juntar([...cobPend, ...novo], 0.6);
      }
    }
    ultimoT = video.paused ? null : cur;
  }

  function chegouAoFim() {
    if (mostrarFim) return;
    mostrarFim = true;
    renderTopo();
  }

  video.addEventListener('timeupdate', () => {
    registrarAssistido();
    const t = video.currentTime;
    if (!video.paused) {
      const st = estadoEm(t);
      if (st.tipo === 'bloq' && $('#chkPular').checked) {
        if (st.b < S().fim) { video.currentTime = st.b + 0.05; aviso('Pulando o que ' + st.pessoa + ' já contou'); }
        else { video.pause(); chegouAoFim(); }
      }
      if (t >= S().fim - 0.05) { video.pause(); chegouAoFim(); }
    }
    atualizarRelogio();
    render();
  });
  video.addEventListener('ended', chegouAoFim);
  video.addEventListener('seeking', () => {
    ultimoT = null;
    if (mostrarFim && video.currentTime < S().fim - 0.5) { mostrarFim = false; renderTopo(); }
    atualizarRelogio();
  });
  video.addEventListener('seeked', () => { ultimoT = video.paused ? null : video.currentTime; });
  video.addEventListener('play', () => { ultimoT = video.currentTime; $('#btnPlay').textContent = '❚❚ Pausa'; });
  video.addEventListener('pause', () => { registrarAssistido(); ultimoT = null; $('#btnPlay').textContent = '▶ Play'; });
  video.addEventListener('ratechange', () => { $('#selVel').value = String(video.playbackRate); });

  // Aviso de fim do trecho, com "Salvar" e, se houver, "Salvar e continuar no próximo vídeo"
  function avisoFim(av) {
    // Próximo vídeo que continua este (ex.: DJI_0001 → DJI_0002)
    const fimRel = inicio() + (E.video.duracao || 0) * 1000;
    const prox = S().fim >= (E.video.duracao || 0) - 1
      ? E.videos.find(v => v.id !== E.video.id && v.inicio != null && Math.abs(v.inicio - fimRel) <= 5000) : null;
    av.hidden = false; av.className = 'aviso-caixa verde';
    av.innerHTML = '<b>Fim do trecho.</b> Confira os números e salve. ' +
      '<button class="mini sucesso" id="btnSalvarFim">Salvar contagem</button>' +
      (prox ? ` <button class="mini primario" id="btnSalvarProx">Salvar e continuar em ${esc(prox.nome)}</button>` : '');
    $('#btnSalvarFim').addEventListener('click', salvar);
    if (prox) {
      $('#btnSalvarProx').addEventListener('click', async () => {
        if (!(await salvar())) return;
        try {
          const r = await api('POST', '/api/sessoes', { movimento_id: E.movimento.id, video_id: prox.id, ini: 0, fim: prox.duracao, substitui: S().substitui });
          location.href = `/contar?projeto=${PROJETO}&sessao=${r.id}`;
        } catch (err) { aviso(err.message, 'erro'); }
      });
    }
  }

  function playPausa() { if (video.paused) video.play().catch(() => {}); else video.pause(); }
  function pular(seg) { if (isFinite(video.duration)) video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + seg)); }
  const VEL = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
  function velocidade(dir) {
    let k = VEL.indexOf(video.playbackRate); if (k < 0) k = 3;
    video.playbackRate = VEL[Math.max(0, Math.min(VEL.length - 1, k + dir))];
    aviso('Velocidade ' + String(video.playbackRate).replace('.', ',') + '×');
  }
  $('#btnPlay').addEventListener('click', playPausa);
  $('#btnVoltar').addEventListener('click', () => pular(-5));
  $('#btnAvancar').addEventListener('click', () => pular(5));
  $('#selVel').addEventListener('change', e => { video.playbackRate = Number(e.target.value); });
  $('#barra').addEventListener('click', e => {
    const r = e.currentTarget.getBoundingClientRect();
    video.currentTime = (e.clientX - r.left) / r.width * (E.video.duracao || video.duration);
  });

  // ---------- salvar / descartar ----------
  // O que ficou sem assistir dentro do trecho (fora o que outras contagens já cobrem)
  function faltando() {
    const livre = subtrair([[S().ini, S().fim]], bloqueados().map(z => [z.a, z.b]));
    return subtrair(livre, minhaCobertura()).filter(([a, b]) => b - a >= 1);
  }

  async function salvar() {
    await salvarTudo();
    if (pendentes.length || cobPend.length) { aviso('Ainda há itens sem enviar ao servidor. Verifique a conexão e tente de novo.', 'erro'); return false; }
    const falta = faltando();
    const seg = falta.reduce((t, [a, b]) => t + b - a, 0);
    if (seg >= 10) {
      const lista = falta.slice(0, 4).map(([a, b]) => fmtHMS(inicio() + a * 1000) + '–' + fmtHMS(inicio() + b * 1000)).join(', ') + (falta.length > 4 ? '…' : '');
      if (!confirm(`Faltou assistir ${fmtDur(seg)} deste trecho (${lista}).\n\nParece que a contagem foi feita pela metade. Salvar mesmo assim?\n\n(O que não foi assistido continua livre para ser contado depois.)`)) return false;
    }
    try {
      const r = await api('POST', `/api/sessoes/${SESSAO}/salvar`);
      aviso('Contagem salva' + (r.substituidas ? ` (${r.substituidas} itens antigos do mesmo horário foram substituídos)` : ''), 'ok');
      mostrarFim = false;
      await atualizarEstado();
      return true;
    } catch (err) { aviso(err.message, 'erro'); return false; }
  }
  $('#btnSalvar').addEventListener('click', salvar);
  $('#btnReiniciar').addEventListener('click', async () => {
    const n = contagens().length;
    if (!confirm(`Reiniciar esta contagem?\n\nOs ${n} itens contados e o trecho já assistido serão zerados, e o vídeo volta para o começo do trecho (${fmtHMS(inicio() + S().ini * 1000)}).` +
      (S().status === 'salva' ? '\n\nATENÇÃO: esta contagem já está salva — os totais dela também serão zerados.' : '') +
      '\n\nOs itens ficam guardados no banco para conferência.')) return;
    video.pause();
    await salvarTudo();
    try {
      const r = await api('POST', `/api/sessoes/${SESSAO}/reiniciar`, { janela });
      pendentes = []; cobPend = []; desfazerDepois.clear();
      mostrarFim = false;
      await atualizarEstado();
      video.currentTime = S().ini;
      aviso(`Contagem reiniciada (${plural(r.zerados, 'item zerado', 'itens zerados')})`, 'ok');
    } catch (err) { aviso(err.message, 'erro'); }
  });
  $('#btnDescartar').addEventListener('click', async () => {
    const de = S().pessoa_id !== eu.id;
    if (!confirm(`Descartar a contagem #${SESSAO} (${contagens().length} itens)?` + (de ? `\n\nATENÇÃO: ela é de ${S().pessoa}.` : '') + '\n\nEla deixa de valer nos totais (fica guardada para conferência).')) return;
    try {
      await api('POST', `/api/sessoes/${SESSAO}/descartar`, { confirmar_de_outra_pessoa: de });
      location.href = `/projeto?id=${PROJETO}#contagens`;
    } catch (err) { aviso(err.message, 'erro'); }
  });

  // ---------- teclado (fase de captura: antes do player nativo) ----------
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (document.querySelector('dialog[open]')) return;
    const campo = e.target.closest && e.target.closest('input, select, textarea');
    if (campo) { if (!POR_CODE[e.code]) return; campo.blur(); }
    switch (e.code) {
      case 'KeyK': case 'Enter': case 'NumpadEnter': e.preventDefault(); if (!e.repeat) playPausa(); return;
      case 'ArrowLeft': e.preventDefault(); pular(e.shiftKey ? -1 : -5); return;
      case 'ArrowRight': e.preventDefault(); pular(e.shiftKey ? 1 : 5); return;
      case 'ArrowUp': e.preventDefault(); if (!e.repeat) velocidade(1); return;
      case 'ArrowDown': e.preventDefault(); if (!e.repeat) velocidade(-1); return;
      case 'Comma': e.preventDefault(); video.pause(); pular(-1 / 30); return;
      case 'Period': e.preventDefault(); video.pause(); pular(1 / 30); return;
      case 'Backspace': e.preventDefault(); if (!e.repeat) desfazer(); return;
    }
    const cat = POR_CODE[e.code];
    if (!cat) return;
    e.preventDefault();
    if (!e.repeat) contar(cat);
  }, true);
  document.addEventListener('keyup', e => { if (e.code === 'Space' && !(e.target.closest && e.target.closest('input, textarea'))) e.preventDefault(); }, true);
  document.addEventListener('click', e => {
    if (e.target.closest('input, select, textarea')) return;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  });

  // ---------- ciclo ----------
  window.addEventListener('pagehide', () => {
    if (cobPend.length && presencaOk) enviarAoSair(`/api/sessoes/${SESSAO}/coberturas`, { janela, trechos: cobPend });
    enviarAoSair('/api/presencas/liberar', { janela });
  });
  setInterval(enviarCobertura, 2000);
  setInterval(() => { for (const p of pendentes.filter(x => !x.enviando)) enviarContagem(p); }, 4000);
  setInterval(async () => {
    if (!E.pode_editar) return;
    try {
      const r = await api('POST', '/api/presencas/sinal', { janela, posicao: video.currentTime });
      falhas = 0;
      if (!r.ok && presencaOk) await abrir(false);
    } catch (e) { falhas++; }
    marcarSync();
  }, 10000);
  repetir(atualizarEstado, 6000);

  renderTopo();
  render();
  marcarSync();
  await abrir(false);
}

// Barra entre o vídeo e a coluna lateral: arraste para mudar a largura (fica lembrado)
function divisorArrastavel() {
  const area = $('#areaContar'), div = $('#divisor');
  const CHAVE = 'contagem.larguraLateral', PADRAO = 290, MIN = 210;
  const max = () => Math.max(MIN, Math.round(area.clientWidth * 0.6));
  const aplicar = px => { area.style.setProperty('--lateral', Math.round(Math.min(max(), Math.max(MIN, px))) + 'px'); };
  let salvo = null;
  try { salvo = Number(localStorage.getItem(CHAVE)); } catch (e) { /* ignora */ }
  aplicar(salvo || PADRAO);
  div.addEventListener('pointerdown', e => {
    e.preventDefault();
    div.setPointerCapture(e.pointerId);
    div.classList.add('arrastando');
    document.body.classList.add('arrastando-divisor');
  });
  div.addEventListener('pointermove', e => {
    if (!div.hasPointerCapture(e.pointerId)) return;
    const r = area.getBoundingClientRect();
    aplicar(r.right - e.clientX - 5);
  });
  const soltar = e => {
    if (!div.hasPointerCapture(e.pointerId)) return;
    div.releasePointerCapture(e.pointerId);
    div.classList.remove('arrastando');
    document.body.classList.remove('arrastando-divisor');
    try { localStorage.setItem(CHAVE, parseInt(area.style.getPropertyValue('--lateral'), 10)); } catch (err) { /* ignora */ }
  };
  div.addEventListener('pointerup', soltar);
  div.addEventListener('pointercancel', soltar);
  div.addEventListener('dblclick', () => { aplicar(PADRAO); try { localStorage.removeItem(CHAVE); } catch (e) { /* ignora */ } });
  window.addEventListener('resize', () => aplicar(parseInt(area.style.getPropertyValue('--lateral'), 10) || PADRAO));
}
