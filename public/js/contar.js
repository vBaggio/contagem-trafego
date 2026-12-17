// Página de contagem: assistente para começar uma contagem (movimento → vídeo → trecho)
// e a tela de contar, com o vídeo embutido.
import {
  $,
  $$,
  esc,
  params,
  api,
  garantirPessoa,
  montarTopo,
  aviso,
  janelaId,
  novoId,
  enviarAoSair,
  repetir,
  plural,
  pct,
  STATUS_SESSAO,
} from './comum.js';
import { TIPOS, nomeCategoria, zeros, somar } from '/domain/categorias.js';
import { descricaoMov } from '/domain/rotulos.js';
import {
  fmtHMS,
  fmtDur,
  juntar,
  subtrair,
  preencherPulos,
  montarFaixas,
  faixaExata,
  faixaMaisPerto,
} from '/domain/faixas.js';

const eu = await garantirPessoa();
const PROJETO = Number(params.get('projeto'));
const SESSAO = Number(params.get('sessao'));
if (!PROJETO) location.href = '/';

const base = await api('GET', '/api/projetos/' + PROJETO);
montarTopo([
  { texto: 'Visão geral', href: '/' },
  { texto: base.projeto.nome, href: '/projeto?id=' + PROJETO + '#contagens' },
  { texto: SESSAO ? 'Contagem #' + SESSAO : 'Nova contagem' },
]);

// Converte trechos de relógio [{i,f}] em segundos de um vídeo que começa em "inicio"
const paraVideo = (lista, inicio) =>
  juntar(lista.map(t => [(t.i - inicio) / 1000, (t.f - inicio) / 1000]));
const recortar = (lista, a, b) =>
  lista.map(([x, y]) => [Math.max(a, x), Math.min(b, y)]).filter(([x, y]) => y > x);
const somaTrechos = lista => lista.reduce((s, [a, b]) => s + (b - a), 0);
const lerHora = (valor, ref) => {
  const [h, mi, s] = valor.split(':').map(Number);
  const d = new Date(ref);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h, mi, s || 0);
};

if (SESSAO) await telaContagem();
else await assistente();

// ===========================================================================
// Assistente: escolher movimento, vídeo e trecho
// ===========================================================================
async function assistente() {
  $('#assistente').hidden = false;
  $('#subAssist').textContent = base.projeto.nome;
  if (base.projeto.encerrado) {
    $('#listaMov').innerHTML =
      '<div class="aviso-caixa amarelo">Este projeto está encerrado. Reabra o projeto para contar.</div>';
    return;
  }
  const painel = await api('GET', `/api/projetos/${PROJETO}/painel`);
  let mov = null,
    ocup = null,
    video = null;

  // Etapas: só a atual fica aberta; as anteriores viram um resumo com "Trocar"
  function irPara(n, rolar = true) {
    for (const k of [1, 2, 3]) {
      const el = $('#etapa' + k);
      el.classList.toggle('ativa', k === n);
      el.classList.toggle('feita', k < n);
      el.classList.toggle('futura', k > n);
    }
    if (rolar && n > 1)
      requestAnimationFrame(() =>
        $('#etapa' + n).scrollIntoView({ behavior: 'smooth', block: 'start' }),
      );
  }
  $$('[data-trocar]').forEach(b =>
    b.addEventListener('click', () => irPara(Number(b.dataset.trocar))),
  );
  irPara(1, false);

  // ---- 1. movimento: uma linha por origem, um botão por destino
  if (!base.movimentos.length) {
    $('#listaMov').innerHTML =
      `<div class="vazio">Nenhum movimento cadastrado. <a href="/projeto?id=${PROJETO}#movimentos">Cadastre origens e destinos</a>.</div>`;
    return;
  }
  const estadoMov = m => {
    const pm = painel.movimentos.find(x => x.id === m.id) || { cobertura: 0 };
    const quem = painel.sessoes
      .filter(s => s.movimento_id === m.id && s.status === 'andamento')
      .map(s => s.pessoa);
    const c = pm.cobertura || 0;
    return { c, quem, classe: c >= 0.995 ? 'feito' : c > 0.005 ? 'parcial' : 'nada' };
  };
  $('#listaMov').innerHTML = base.origens
    .map(o => {
      const movs = base.movimentos.filter(m => m.origem_id === o.id);
      if (!movs.length) return '';
      return `<div class="linha-origem">
      <div class="rot-origem"><b>Origem ${esc(o.codigo)}</b>${o.nome ? `<span class="muted">${esc(o.nome)}</span>` : ''}<span class="selo">${TIPOS[o.tipo].nome}</span></div>
      <div class="mov-chips">${movs
        .map(m => {
          const st = estadoMov(m);
          const dica = `${m.codigo}: origem ${o.codigo} → destino ${m.destino}${m.nome ? ' · ' + m.nome : ''} — ${pct(st.c)} contado${st.quem.length ? ' · ' + st.quem.join(', ') + ' contando agora' : ''}`;
          return `<button type="button" class="mov-chip ${st.classe}${st.quem.length ? ' vivo' : ''}" data-mov="${m.id}" title="${esc(dica)}">
          <span class="mc-cod">${esc(m.codigo)}</span>
          <span class="mc-desc">${esc(m.nome || '')}</span>
          <span class="mc-pct">${st.classe === 'feito' ? '✓' : pct(st.c)}</span>
          <span class="mc-barra"><i style="width:${Math.round(st.c * 100)}%"></i></span>
        </button>`;
        })
        .join('')}</div>
    </div>`;
    })
    .join('');

  async function escolherMov(id) {
    mov = base.movimentos.find(m => m.id === id);
    if (!mov) return;
    $$('#listaMov .mov-chip').forEach(x => x.classList.toggle('sel', Number(x.dataset.mov) === id));
    const st = estadoMov(mov);
    $('#resumo1').innerHTML =
      `<b class="cod-grande">${esc(mov.codigo)}</b>${descricaoMov(mov) ? ' ' + esc(descricaoMov(mov)) : ''} <span class="muted">· ${pct(st.c)} contado</span>`;
    ocup = await api('GET', `/api/movimentos/${mov.id}/ocupacao`);
    video = null;
    mostrarVideos();
    irPara(2);
  }
  $('#listaMov').addEventListener('click', e => {
    const b = e.target.closest('[data-mov]');
    if (b) escolherMov(Number(b.dataset.mov));
  });

  // Parte do vídeo dentro do período da contagem, em segundos do vídeo: [a, b] (ou null se ficar fora)
  function dentroDoPeriodo(v) {
    const per = ocup.projeto.periodo;
    const a = per ? Math.max(0, (per.i - v.inicio) / 1000) : 0;
    const b = per ? Math.min(v.duracao, (per.f - v.inicio) / 1000) : v.duracao;
    return b - a >= 1 ? [a, b] : null;
  }

  // ---- 2. vídeo: cartões com o que já foi contado neste movimento
  function mostrarVideos() {
    $('#listaVid').innerHTML =
      ocup.videos
        .map(v => {
          if (v.inicio == null || !v.duracao) {
            return `<div class="vid-card desab"><b>${esc(v.nome)}</b><small>sem horário de início — ajuste na aba Vídeos do projeto</small></div>`;
          }
          const dur = v.duracao;
          const L = x => ((x / dur) * 100).toFixed(2) + '%';
          const lim = dentroDoPeriodo(v);
          if (!lim) {
            return `<div class="vid-card desab" title="O período da contagem é definido nas Configurações do projeto"><span class="vc-nome">${esc(v.nome)}</span>
          <span class="vc-hora num">${fmtHMS(v.inicio)} – ${fmtHMS(v.fim)}</span><span class="mini-trilho"><span class="fp" style="left:0;width:100%"></span></span>
          <span class="vc-situ">fora do período da contagem</span></div>`;
          }
          const [a0, b0] = lim,
            util = b0 - a0;
          const salvos = recortar(paraVideo(ocup.salvas, v.inicio), a0, b0);
          const rasc = recortar(paraVideo(ocup.rascunhos, v.inicio), a0, b0);
          const livre = Math.max(0, util - somaTrechos(juntar([...salvos, ...rasc])));
          const corte = a0 > 1 || b0 < dur - 1;
          const situ =
            livre < 5
              ? '<span class="vc-ok">✓ todo contado</span>'
              : livre >= util - 5
                ? `falta tudo · ${fmtDur(util)}`
                : `falta <b>${fmtDur(livre)}</b> de ${fmtDur(util)}`;
          return `<button type="button" class="vid-card${livre < 5 ? ' contado' : ''}${v.problema ? ' problema' : ''}" data-video="${v.id}">
        <span class="vc-nome">${esc(v.nome)}</span>
        <span class="vc-hora num">${fmtHMS(v.inicio)} – ${fmtHMS(v.fim)}</span>
        <span class="mini-trilho">${a0 > 0 ? `<span class="fp" style="left:0;width:${L(a0)}"></span>` : ''}${b0 < dur ? `<span class="fp" style="left:${L(b0)};width:${L(dur - b0)}"></span>` : ''}${salvos.map(([a, b]) => `<span class="s" style="left:${L(a)};width:${L(b - a)}"></span>`).join('')}${rasc.map(([a, b]) => `<span class="r" style="left:${L(a)};width:${L(b - a)}"></span>`).join('')}</span>
        <span class="vc-situ">${situ}${corte ? ` <span class="vc-corte" title="Só esta parte está no período da contagem">· conta ${fmtHMS(v.inicio + a0 * 1000)}–${fmtHMS(v.inicio + b0 * 1000)}</span>` : ''}</span>
        ${v.problema ? `<span class="vc-prob">⚠ ${esc(v.problema)}</span>` : ''}
      </button>`;
        })
        .join('') ||
      '<div class="vazio">Nenhum vídeo no projeto. Leia a pasta na aba Vídeos do projeto.</div>';
  }

  $('#listaVid').addEventListener('click', e => {
    const b = e.target.closest('[data-video]');
    if (!b) return;
    $$('#listaVid .vid-card').forEach(x => x.classList.toggle('sel', x === b));
    video = ocup.videos.find(v => v.id === Number(b.dataset.video));
    $('#resumo2').innerHTML =
      `<b>${esc(video.nome)}</b> <span class="muted num">${fmtHMS(video.inicio)} – ${fmtHMS(video.fim)} · ${fmtDur(video.duracao)}</span>`;
    prepararTrecho();
    irPara(3);
  });

  // ---- 3. trecho
  let ini = 0,
    fim = 0,
    salvos = [],
    rasc = [],
    lim = [0, 0]; // lim: parte do vídeo dentro do período
  function maiorLivre(bloq, a0, b0) {
    const livres = subtrair([[a0, b0]], bloq).filter(([a, b]) => b - a >= 1);
    return livres.sort((x, y) => y[1] - y[0] - (x[1] - x[0]))[0] || null;
  }
  // Buracos: pedaços deste vídeo que ninguém contou nem está contando (sobras de menos de 5 s ficam de fora).
  // Recontar: pedaços contados só em vídeos marcados com problema, que este vídeo também cobre.
  let faltam = [],
    recontar = [];
  const FALTA_MIN = 5;
  function prepararTrecho() {
    lim = dentroDoPeriodo(video) || [0, video.duracao];
    const [a0, b0] = lim;
    salvos = recortar(paraVideo(ocup.salvas, video.inicio), a0, b0);
    rasc = recortar(paraVideo(ocup.rascunhos, video.inicio), a0, b0);
    faltam = subtrair([[a0, b0]], juntar([...salvos, ...rasc])).filter(
      ([a, b]) => b - a >= FALTA_MIN,
    );
    const comProblema = new Set(ocup.videos.filter(v => v.problema).map(v => v.id));
    const salvosDe = ruim =>
      recortar(
        paraVideo(
          ocup.salvas.filter(s => comProblema.has(s.video_id) === ruim),
          video.inicio,
        ),
        a0,
        b0,
      );
    recontar = video.problema
      ? []
      : subtrair(salvosDe(true), [...salvosDe(false), ...rasc]).filter(
          ([a, b]) => b - a >= FALTA_MIN,
        );
    // Sugestão: vídeo sem nada contado → o vídeo todo (ou o maior pedaço sem ninguém contando);
    // vídeo que sobrepõe o que já foi contado → o primeiro buraco (cada buraco é uma contagem)
    const sug = (salvos.length && faltam[0]) || maiorLivre(rasc, a0, b0) || [a0, b0];
    ini = sug[0];
    fim = sug[1];
    $('#planoIni').textContent = fmtHMS(video.inicio);
    $('#planoFim').textContent = fmtHMS(video.fim);
    $('input[name="modo"][value="livre"]').checked = true;
    atualizarTrecho();
  }
  function atualizarTrecho() {
    const dur = video.duracao;
    const L = x => ((x / dur) * 100).toFixed(2) + '%';
    $('#barraPlano').innerHTML =
      `<div class="z fora" style="left:0;width:${L(ini)}"></div><div class="z fora" style="left:${L(fim)};width:${L(dur - fim)}"></div>` +
      (lim[0] > 0
        ? `<div class="z fora-periodo" style="left:0;width:${L(lim[0])}" title="Antes do início da contagem"></div>`
        : '') +
      (lim[1] < dur
        ? `<div class="z fora-periodo" style="left:${L(lim[1])};width:${L(dur - lim[1])}" title="Depois do fim da contagem"></div>`
        : '') +
      salvos
        .map(
          ([a, b]) =>
            `<div class="z meu" style="left:${L(a)};width:${L(b - a)};height:100%;opacity:.55"></div>`,
        )
        .join('') +
      rasc
        .map(([a, b]) => `<div class="z bloq" style="left:${L(a)};width:${L(b - a)}"></div>`)
        .join('') +
      `<div class="cabeca" style="left:${L(ini)};background:var(--brand);width:3px"></div><div class="cabeca" style="left:${L(fim)};background:var(--brand);width:3px"></div>`;
    $('#inIni').value = fmtHMS(video.inicio + ini * 1000);
    $('#inFim').value = fmtHMS(video.inicio + fim * 1000);
    renderFaltam();
    const w1 = video.inicio + ini * 1000,
      w2 = video.inicio + fim * 1000;
    const salvoNoTrecho = recortar(salvos, ini, fim);
    const rascNoTrecho = ocup.rascunhos.filter(r => r.i < w2 && r.f > w1);
    const contNoTrecho = ocup.contagens_salvas.filter(t => t >= w1 && t <= w2).length;
    const quem = [
      ...new Set(
        ocup.salvas.filter(s => s.i < w2 && s.f > w1).map(s => s.pessoa + ' (' + s.video + ')'),
      ),
    ];
    const per = ocup.projeto.periodo;
    const cortado = per && (lim[0] > 0.5 || lim[1] < dur - 0.5);
    let h = cortado
      ? `<div class="aviso-caixa amarelo" style="margin-bottom:8px">O período da contagem vai de <b>${fmtHMS(per.i)}</b> a <b>${fmtHMS(per.f)}</b>: deste vídeo só vale de ${fmtHMS(video.inicio + lim[0] * 1000)} a ${fmtHMS(video.inicio + lim[1] * 1000)}.</div>`
      : '';
    h += `<div class="aviso-caixa azul">Trecho de <b>${fmtHMS(w1)}</b> a <b>${fmtHMS(w2)}</b> (${fmtDur(fim - ini)}).`;
    h += salvoNoTrecho.length
      ? ` Destes, <b>${fmtDur(somaTrechos(salvoNoTrecho))}</b> já foram contados e salvos por ${esc(quem.join(', '))} — ${plural(contNoTrecho, 'item', 'itens')}.</div>`
      : ' Nada contado ainda neste horário.</div>';
    if (rascNoTrecho.length) {
      h += `<div class="aviso-caixa vermelho">${esc(rascNoTrecho.map(r => r.pessoa + ' está contando ' + fmtHMS(r.i) + '–' + fmtHMS(r.f) + ' (' + r.video + ')').join('; '))}. Escolha um trecho fora desse horário.</div>`;
    }
    $('#resumoTrecho').innerHTML = h;
    // a escolha de modo só aparece quando há algo já contado no trecho
    $('#modo').hidden = !salvoNoTrecho.length;
    if (!salvoNoTrecho.length) $('input[name="modo"][value="livre"]').checked = true;
    $('#comecarResumo').innerHTML =
      `<b>${esc(mov.codigo)}</b> · ${esc(video.nome)} · <span class="num">${fmtHMS(w1)}–${fmtHMS(w2)}</span> <span class="muted">(${fmtDur(fim - ini)})</span>`;
    $('#btnComecar').disabled = !!rascNoTrecho.length || fim - ini < 1;
    $('#erroTrecho').hidden = true;
  }
  // Buracos deste vídeo: cada um vira uma contagem própria
  const perto = (x, y) => Math.abs(x - y) < 0.5;
  function renderFaltam() {
    const el = $('#faltam');
    const avisoProb = video.problema
      ? `<div class="aviso-caixa amarelo" style="margin:10px 0 0">⚠ Este vídeo está marcado com problema: ${esc(video.problema)}.</div>`
      : '';
    if (!salvos.length && !rasc.length) {
      el.innerHTML = avisoProb;
      return;
    }
    const hora = x => fmtHMS(video.inicio + x * 1000);
    const chip = (tipo, [a, b], k, extra = '') =>
      `<button type="button" class="chip${tipo === 'recontar' ? ' ruim' : ''}${perto(a, ini) && perto(b, fim) ? ' sel' : ''}" data-${tipo}="${k}">${extra}${hora(a)} – ${hora(b)} <small>${fmtDur(b - a)}</small></button>`;
    let h = avisoProb;
    h += faltam.length
      ? `<div class="rot-faltam">${faltam.length > 1 ? 'Faltam ' + faltam.length + ' trechos' : 'Falta 1 trecho'} neste vídeo (${fmtDur(somaTrechos(faltam))}). Escolha um: cada trecho é uma contagem.</div>
        <div class="chips">${faltam.map((t, k) => chip('falta', t, k)).join('')}</div>`
      : '<div class="aviso-caixa verde" style="margin:10px 0 0">Este vídeo já foi todo contado neste movimento.</div>';
    if (recontar.length) {
      h += `<div class="rot-faltam">Contados num vídeo com problema — dá para recontar com este vídeo (substitui ao salvar):</div>
        <div class="chips">${recontar.map((t, k) => chip('recontar', t, k, '⚠ ')).join('')}</div>`;
    }
    el.innerHTML = h;
  }
  $('#faltam').addEventListener('click', e => {
    const b = e.target.closest('[data-falta], [data-recontar]');
    if (!b) return;
    const subst = b.dataset.recontar != null;
    const sel = subst ? recontar[Number(b.dataset.recontar)] : faltam[Number(b.dataset.falta)];
    if (!sel) return;
    [ini, fim] = sel;
    $('input[name="modo"][value="' + (subst ? 'substituir' : 'livre') + '"]').checked = true;
    atualizarTrecho();
  });
  const campoTrecho = () => {
    const a = (lerHora($('#inIni').value, video.inicio) - video.inicio) / 1000;
    const b = (lerHora($('#inFim').value, video.inicio) - video.inicio) / 1000;
    ini = Math.max(lim[0], Math.min(a, lim[1]));
    fim = Math.max(lim[0], Math.min(b, lim[1]));
    if (fim < ini) [ini, fim] = [fim, ini];
    atualizarTrecho();
  };
  $('#inIni').addEventListener('change', campoTrecho);
  $('#inFim').addEventListener('change', campoTrecho);
  $('#btnVideoTodo').addEventListener('click', () => {
    [ini, fim] = lim;
    atualizarTrecho();
  });
  $('#barraPlano').addEventListener('click', e => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * video.duracao;
    if (Math.abs(x - ini) < Math.abs(x - fim)) ini = x;
    else fim = x;
    atualizarTrecho();
  });
  $('#btnComecar').addEventListener('click', async () => {
    try {
      const r = await api('POST', '/api/sessoes', {
        movimento_id: mov.id,
        video_id: video.id,
        ini,
        fim,
        substitui: $('input[name="modo"]:checked').value === 'substituir',
      });
      location.replace(`/contar?projeto=${PROJETO}&sessao=${r.id}`);
    } catch (err) {
      const m = $('#erroTrecho');
      m.textContent = err.message;
      m.hidden = false;
    }
  });

  // Atalho: ?movimento=ID já escolhe o movimento
  const mPre = Number(params.get('movimento'));
  if (mPre) escolherMov(mPre);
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

  let pendentes = []; // contagens enviadas ainda sem resposta (ou à espera de reenvio)
  const desfazerDepois = new Set();
  let cobPend = []; // trechos assistidos ainda não enviados
  let ultimoT = null;
  let presencaOk = false;
  let falhas = 0;
  let mostrarFim = false; // chegou ao fim do trecho: mostra "Salvar"
  let abertaPor = null; // outra pessoa com esta contagem aberta agora
  let selApagar = null; // [a, b] em segundos: trecho escolhido para apagar itens

  const S = () => E.sessao;
  const podeContar = () => E.pode_editar && presencaOk && S().status !== 'descartada';
  const inicio = () => E.video.inicio;

  // ---------- trechos ----------
  // Bloqueado: o que outras contagens salvas já cobrem (se esta não substitui) + rascunhos de outras pessoas
  function bloqueados() {
    const lista = [...(S().substitui ? [] : E.salvas), ...E.rascunhos];
    return lista
      .map(t => ({
        a: (t.i - inicio()) / 1000,
        b: (t.f - inicio()) / 1000,
        pessoa: t.pessoa,
        video: t.video,
        sid: t.sessao_id,
        rascunho: !E.salvas.includes(t),
      }))
      .filter(t => t.b > 0 && t.a < (E.video.duracao || Infinity));
  }
  const minhaCobertura = () =>
    preencherPulos(
      [...E.coberturas, ...cobPend],
      bloqueados().map(z => [z.a, z.b]),
    );
  function estadoEm(t) {
    if (t < S().ini - 0.2 || t > S().fim + 0.2) return { tipo: 'fora' };
    const b = bloqueados().find(z => t > z.a + 0.3 && t < z.b - 0.3);
    if (b) return { tipo: 'bloq', ...b };
    return { tipo: 'livre' };
  }
  function contagens() {
    const ids = new Set(E.contagens.map(c => c.id));
    return [...E.contagens, ...pendentes.filter(p => !ids.has(p.id))].filter(
      c => !desfazerDepois.has(c.id),
    );
  }

  // ---------- cabeçalho ----------
  function renderTopo() {
    const s = S(),
      m = E.movimento;
    const w1 = inicio() + s.ini * 1000,
      w2 = inicio() + s.fim * 1000;
    document.title = m.codigo + ' · Contagem #' + s.id;
    $('#sTitulo').innerHTML =
      `<span class="mov-cod">${esc(m.codigo)}</span> ${descricaoMov(m) ? `<span class="mov-desc">${esc(descricaoMov(m))}</span>` : ''}`;
    $('#sDet').innerHTML =
      `Contagem #${s.id} de ${esc(s.pessoa)} · ${esc(E.video.nome)} · trecho <b>${fmtHMS(w1)}–${fmtHMS(w2)}</b>` +
      (s.substitui
        ? ' · <span class="selo andamento">recontagem: substitui o que já existia ao salvar</span>'
        : '');
    const st = STATUS_SESSAO[s.status];
    $('#sStatus').className = 'selo ' + st.classe;
    $('#sStatus').textContent = st.rotulo;
    $('#btnSalvar').hidden = !E.pode_editar || s.status !== 'andamento';
    $('#btnReiniciar').hidden = !E.pode_editar || s.status === 'descartada';
    $('#btnDescartar').hidden = s.status === 'descartada' || E.projeto.encerrado;
    $('#bIni').textContent = fmtHMS(inicio() + vista()[0] * 1000);
    $('#bFim').textContent = fmtHMS(inicio() + vista()[1] * 1000);
    const av = $('#avisoSessao');
    $('#painelContagem').classList.toggle('somente-leitura', !podeContar());
    if (mostrarFim && podeContar() && s.status === 'andamento') {
      avisoFim(av);
      ajustarAltura();
      return;
    }
    let txt = '',
      cls = '';
    if (s.status === 'descartada') {
      txt = 'Esta contagem foi descartada e não vale nos totais.';
      cls = 'amarelo';
    } else if (E.projeto.encerrado) {
      txt = 'O projeto está encerrado: só consulta.';
      cls = 'amarelo';
    } else if (!E.pode_editar) {
      txt = `Você está vendo a contagem de <b>${esc(s.pessoa)}</b> (somente leitura).`;
      cls = 'azul';
    } else if (!presencaOk && abertaPor) {
      txt = `<b>${esc(abertaPor)}</b> está com esta contagem aberta agora. Você pode assistir, mas só uma pessoa conta por vez.`;
      cls = 'vermelho';
    } else if (!presencaOk) {
      txt =
        'Esta contagem está aberta em outra janela sua. <button class="mini" id="btnAssumir">Contar nesta janela</button>';
      cls = 'vermelho';
    } else if (s.status === 'salva') {
      txt =
        '<b>Contagem salva.</b> Ainda dá para corrigir: o que fizer agora já vale nos totais. ' +
        botoesProximos(false);
      cls = 'verde';
    }
    av.hidden = !txt;
    av.className = 'aviso-caixa ' + cls;
    av.innerHTML = txt;
    const bA = $('#btnAssumir');
    if (bA) bA.addEventListener('click', () => abrir(true));
    ajustarAltura();
  }

  // ---------- teclas e totais (coluna lateral compacta) ----------
  const cards = {};
  (function montar() {
    const q = $('#quadro');
    let h =
      '<div class="cab-teclas"><span>Tecla</span><span>Categoria</span><span>Faixa</span><span>Total</span></div>';
    for (const g of T.grupos) {
      h += `<h4>${g.nome}</h4>`;
      for (const c of T.categorias.filter(c => c.grupo === g.id)) {
        h += `<div class="tecla-linha" data-cat="${c.id}" style="--c:${c.cor || g.cor}">
          <kbd>${c.tecla}</kbd><span class="nome-cat">${c.nome}</span><span class="nf">0</span><span class="nt">0</span></div>`;
      }
    }
    q.innerHTML = h;
    for (const c of T.categorias) cards[c.id] = q.querySelector(`[data-cat="${c.id}"]`);
    $('#totais').innerHTML = T.cartoesTotais
      .map(
        ([k, rot]) =>
          `<div class="t" title="${rot}: nesta faixa / no total"><span class="rot">${rot}</span><span class="val" data-tp="${k}">0</span><span class="sub" data-tt="${k}">/ 0</span></div>`,
      )
      .join('');
  })();

  // O vídeo ocupa toda a altura que sobra na janela, deixando os controles visíveis
  function ajustarAltura() {
    const player = $('.player'),
      lateral = $('#painelContagem');
    if (window.matchMedia('(max-width: 900px)').matches) {
      player.style.height = '';
      lateral.style.maxHeight = '';
      return;
    }
    const topo = player.getBoundingClientRect().top + window.scrollY;
    const abaixo = $('#barra').offsetHeight + $('.player-barra').offsetHeight + 16;
    player.style.height = Math.max(300, window.innerHeight - topo - abaixo) + 'px';
    lateral.style.maxHeight =
      Math.max(300, window.innerHeight - lateral.getBoundingClientRect().top - window.scrollY - 8) +
      'px';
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
    const cob = minhaCobertura().map(([a, b]) => ({
      video_id: E.video.id,
      ini: a,
      fim: b,
      pessoa: S().pessoa,
    }));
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
      if (!cards[c.id].classList.contains('editando'))
        cards[c.id].querySelector('.nf').textContent = cont[c.id];
      cards[c.id].querySelector('.nt').textContent = total[c.id];
    }
    const st = somar(T.id, total),
      sp = somar(T.id, cont);
    for (const [kk] of T.cartoesTotais) {
      $(`[data-tp="${kk}"]`).textContent = sp[kk];
      $(`[data-tt="${kk}"]`).textContent = '/ ' + st[kk];
    }
    const lista = contagens();
    const ult = lista.length ? lista.reduce((a, b) => (a.criado_em > b.criado_em ? a : b)) : null;
    $('#ultimo').textContent = ult
      ? 'Último: ' +
        nomeCategoria(T.id, POR_ID[ult.categoria]) +
        ' às ' +
        fmtHMS(inicio() + ult.t * 1000)
      : 'Nenhum item contado ainda.';
    $('#blocoAtual').innerHTML =
      k >= 0
        ? `Faixa atual <b>${fmtHMS(fx[k].i)} – ${fmtHMS(fx[k].f)}</b>`
        : 'Faixa atual <b>—</b>';

    const seg = somaTrechos(minhaCobertura());
    $('#resumoSessao').textContent =
      `${plural(lista.length, 'item', 'itens')} · ${fmtDur(seg)} assistidos de ${fmtDur(S().fim - S().ini)}`;
    $('#tabelaFaixas').innerHTML = fx.length
      ? `<table><thead><tr><th>Faixa</th><th class="n">Duração</th>${T.categorias.map(c => `<th class="n">${nomeCategoria(T.id, c)}</th>`).join('')}${T.colunasResumo.map(([, r]) => `<th class="n">${r}</th>`).join('')}</tr></thead><tbody>
      ${fx
        .map((f, i) => {
          const s = somar(T.id, porFaixa[i]);
          return `<tr${i === k ? ' class="atual"' : ''}><td class="num">${fmtHMS(f.i)} – ${fmtHMS(f.f)}</td><td class="n">${fmtDur((f.f - f.i) / 1000)}</td>${T.categorias.map(c => `<td class="n">${porFaixa[i][c.id]}</td>`).join('')}${T.colunasResumo.map(([kk]) => `<td class="n"><b>${s[kk]}</b></td>`).join('')}</tr>`;
        })
        .join('')}
      <tr class="soma"><td>Total</td><td class="n">${fmtDur(seg)}</td>${T.categorias.map(c => `<td class="n">${total[c.id]}</td>`).join('')}${T.colunasResumo.map(([kk]) => `<td class="n">${st[kk]}</td>`).join('')}</tr></tbody></table>`
      : '<div class="vazio">As faixas aparecem conforme você assiste o vídeo.</div>';
    renderBarra();
  }

  // A barra e o vídeo ficam só no trecho desta contagem, com 10 s de margem de cada lado
  // (para ver quem está chegando na borda; na margem não se conta)
  const MARGEM = 10;
  const vista = () => [
    Math.max(0, S().ini - MARGEM),
    Math.min(E.video.duracao || video.duration || S().fim, S().fim + MARGEM),
  ];
  const prender = t => {
    const [a, b] = vista();
    return Math.max(a, Math.min(b, t));
  };
  const pos = t => {
    const [a, b] = vista();
    return (((prender(t) - a) / Math.max(1, b - a)) * 100).toFixed(3) + '%';
  };
  function renderBarra() {
    const [va, vb] = vista();
    const L = pos;
    const W = (a, b) =>
      (((Math.min(vb, b) - Math.max(va, a)) / Math.max(1, vb - va)) * 100).toFixed(3) + '%';
    const dentro = (a, b) => b > va && a < vb;
    const s = S();
    $('#barra').innerHTML =
      `<div class="z fora" style="left:0;width:${W(va, s.ini)}"></div><div class="z fora" style="left:${L(s.fim)};width:${W(s.fim, vb)}"></div>` +
      bloqueados()
        .filter(z => dentro(z.a, z.b))
        .map(
          z =>
            `<div class="z bloq" data-sid="${z.sid}" style="left:${L(z.a)};width:${W(z.a, z.b)}" title="${z.rascunho ? 'Em andamento' : 'Já contado'} na contagem #${z.sid} (${esc(z.pessoa)} · ${esc(z.video)}) — duplo clique abre essa contagem"></div>`,
        )
        .join('') +
      minhaCobertura()
        .filter(([a, b]) => dentro(a, b))
        .map(([a, b]) => `<div class="z meu" style="left:${L(a)};width:${W(a, b)}"></div>`)
        .join('') +
      contagens()
        .filter(c => c.t >= s.ini - 0.05 && c.t <= s.fim + 0.05)
        .map(
          c =>
            `<div class="tick${c.estimado ? ' est' : ''}" style="left:${L(c.t)}"${c.estimado ? ' title="estimado (valor corrigido à mão)"' : ''}></div>`,
        )
        .join('') +
      (selApagar
        ? `<div class="z sel-apagar" style="left:${L(selApagar[0])};width:${W(selApagar[0], selApagar[1])}"></div>`
        : '') +
      `<div class="cabeca" id="cabeca" style="left:${L(video.currentTime)}"></div>`;
  }

  function atualizarRelogio() {
    const t = video.currentTime;
    $('#relogio').textContent = fmtHMS(inicio() + t * 1000);
    const st = estadoEm(t);
    const el = $('#estadoTrecho');
    // só redesenha o aviso quando muda (o botão "Abrir" precisa continuar clicável)
    const txt =
      st.tipo === 'fora'
        ? 'Fora do trecho desta contagem'
        : st.tipo === 'bloq'
          ? (st.rascunho ? 'Em andamento na contagem #' : 'Já contado na contagem #') +
            st.sid +
            ' (' +
            st.pessoa +
            ') — bloqueado'
          : podeContar()
            ? 'Contando'
            : 'Somente leitura';
    if (el.dataset.txt !== txt) {
      el.dataset.txt = txt;
      el.className =
        'faixa-estado' + (st.tipo === 'fora' ? ' fora' : st.tipo === 'bloq' ? ' bloq' : '');
      el.innerHTML =
        esc(txt) +
        (st.tipo === 'bloq'
          ? ` <button type="button" class="ir-dona" data-ir-sessao="${st.sid}" title="Abrir a contagem #${st.sid}, dona deste trecho">Abrir #${st.sid} ›</button>`
          : '');
    }
    const cab = $('#cabeca');
    if (cab) cab.style.left = pos(t);
  }

  // ---------- sincronização ----------
  function marcarSync() {
    const n = pendentes.length + (cobPend.length ? 1 : 0);
    const el = $('#sync');
    if (falhas > 0) {
      el.className = 'sync erro';
      el.textContent = '✖ sem conexão com o servidor — guardando aqui e tentando de novo';
    } else if (n) {
      el.className = 'sync';
      el.textContent = '⏳ enviando…';
    } else {
      el.className = 'sync';
      el.textContent = '✔ tudo salvo no servidor';
    }
  }

  async function abrir(forcar = false) {
    if (!E.pode_editar) {
      presencaOk = false;
      renderTopo();
      return;
    }
    try {
      await api('POST', `/api/sessoes/${SESSAO}/abrir`, { janela, forcar });
      presencaOk = true;
      abertaPor = null;
    } catch (err) {
      presencaOk = false;
      abertaPor = (err.dados && err.dados.aberta_por) || null;
      if (!(err.status === 409 && err.dados.outra_janela)) aviso(err.message, 'erro');
    }
    renderTopo();
    atualizarRelogio();
  }

  async function enviarContagem(item) {
    item.enviando = true;
    try {
      await api('POST', `/api/sessoes/${SESSAO}/contagens`, {
        janela,
        id: item.id,
        t: item.t,
        categoria: item.categoria,
        estimado: item.estimado ? 1 : 0,
      });
      falhas = 0;
      pendentes = pendentes.filter(p => p.id !== item.id);
      E.contagens.push({
        id: item.id,
        t: item.t,
        categoria: item.categoria,
        pessoa_id: eu.id,
        pessoa: eu.nome,
        criado_em: item.criado_em,
        estimado: item.estimado ? 1 : 0,
      });
      if (desfazerDepois.has(item.id)) {
        desfazerDepois.delete(item.id);
        E.contagens = E.contagens.filter(c => c.id !== item.id);
        api('DELETE', '/api/contagens/' + item.id).catch(() =>
          aviso('Não consegui desfazer no servidor', 'erro'),
        );
      }
    } catch (err) {
      item.enviando = false;
      if (err.status && err.status < 500) {
        // recusada pelo servidor (trecho já contado, fora do trecho, janela trocada…)
        pendentes = pendentes.filter(p => p.id !== item.id);
        piscar(item.categoria, 'recusa');
        aviso(err.message, 'erro');
        if (err.dados.sem_presenca) {
          presencaOk = false;
          renderTopo();
        }
      } else {
        falhas++;
      }
    }
    marcarSync();
    render();
  }

  async function enviarCobertura() {
    if (!cobPend.length || !presencaOk) return;
    const lote = cobPend;
    cobPend = [];
    try {
      await api('POST', `/api/sessoes/${SESSAO}/coberturas`, { janela, trechos: lote });
      E.coberturas = juntar([...E.coberturas, ...lote], 0.6);
      falhas = 0;
    } catch (err) {
      if (err.status && err.status < 500) {
        if (err.dados.sem_presenca) {
          presencaOk = false;
          renderTopo();
        }
      } else {
        cobPend = juntar([...lote, ...cobPend]);
        falhas++;
      }
    }
    marcarSync();
  }

  async function atualizarEstado() {
    const novo = await api(
      'GET',
      `/api/sessoes/${SESSAO}/estado?janela=${encodeURIComponent(janela)}`,
    );
    E = novo;
    if (presencaOk && novo.presenca && !novo.presenca.minha) {
      presencaOk = false;
    }
    renderTopo();
    render();
  }

  async function salvarTudo() {
    for (const p of pendentes.filter(x => !x.enviando)) await enviarContagem(p);
    await enviarCobertura();
  }

  // ---------- contar ----------
  function contar(cat) {
    if (!podeContar()) {
      aviso(
        E.pode_editar ? 'Esta contagem não está aberta nesta janela' : 'Somente leitura',
        'erro',
      );
      return;
    }
    if (!video.src) return;
    const t = video.currentTime;
    const st = estadoEm(t);
    if (st.tipo === 'fora') {
      piscar(cat.id, 'recusa');
      aviso('Fora do trecho desta contagem', 'erro');
      return;
    }
    if (st.tipo === 'bloq') {
      piscar(cat.id, 'recusa');
      aviso(
        'Este horário já foi contado na contagem #' +
          st.sid +
          ' (' +
          st.pessoa +
          ', ' +
          st.video +
          ')',
        'erro',
      );
      return;
    }
    const item = {
      id: novoId(),
      t,
      categoria: cat.id,
      criado_em: Date.now(),
      pessoa_id: eu.id,
      pessoa: eu.nome,
    };
    pendentes.push(item);
    cobPend = juntar([...cobPend, [t, t]]);
    piscar(cat.id, 'pisca');
    render();
    marcarSync();
    enviarContagem(item);
  }

  // ---------- corrigir à mão o valor de uma categoria na faixa atual (estimativa) ----------
  // Clique no número da coluna "Faixa", digite o valor certo e Enter. A diferença para mais vira itens
  // "estimados" no ponto atual do vídeo; para menos, saem itens da faixa (primeiro os estimados).
  function faixaAtual() {
    const { fx, porFaixa } = calcular();
    const k = faixaExata(fx, inicio() + video.currentTime * 1000);
    return { fx, k, valor: cat => (k >= 0 ? porFaixa[k][cat] : 0) };
  }
  function tirarItem(c) {
    const pend = pendentes.find(p => p.id === c.id);
    if (pend) {
      if (pend.enviando) desfazerDepois.add(c.id);
      else pendentes = pendentes.filter(p => p.id !== c.id);
      return;
    }
    E.contagens = E.contagens.filter(x => x.id !== c.id);
    api('DELETE', '/api/contagens/' + c.id + '?motivo=ajuste').catch(err => {
      aviso(err.message, 'erro');
      atualizarEstado();
    });
  }
  function aplicarValor(cat, novo) {
    const { fx, k, valor } = faixaAtual();
    const atual = valor(cat),
      delta = novo - atual;
    const nome = nomeCategoria(T.id, POR_ID[cat]);
    if (!delta) return;
    const t = video.currentTime;
    if (delta > 0) {
      const st = estadoEm(t);
      if (st.tipo === 'fora') {
        aviso('Leve o vídeo para dentro do trecho desta contagem', 'erro');
        return;
      }
      if (st.tipo === 'bloq') {
        aviso('Este ponto já foi contado na contagem #' + st.sid + ' (' + st.pessoa + ')', 'erro');
        return;
      }
      if (delta > 300 && !confirm(`Lançar ${delta} itens de ${nome} de uma vez?`)) return;
      const agora = Date.now();
      for (let i = 0; i < delta; i++) {
        const item = {
          id: novoId(),
          t,
          categoria: cat,
          criado_em: agora + i,
          pessoa_id: eu.id,
          pessoa: eu.nome,
          estimado: 1,
        };
        pendentes.push(item);
        enviarContagem(item);
      }
      cobPend = juntar([...cobPend, [t, t]]);
      aviso(
        `${nome} nesta faixa: ${atual} → ${novo} (+${delta} estimado${delta > 1 ? 's' : ''} às ${fmtHMS(inicio() + t * 1000)})`,
        'ok',
      );
    } else {
      const dela = contagens()
        .filter(c => c.categoria === cat && faixaMaisPerto(fx, inicio() + c.t * 1000) === k)
        .sort((a, b) => (b.estimado ? 1 : 0) - (a.estimado ? 1 : 0) || b.criado_em - a.criado_em)
        .slice(0, -delta);
      dela.forEach(tirarItem);
      aviso(
        `${nome} nesta faixa: ${atual} → ${atual - dela.length} (${plural(dela.length, 'item tirado', 'itens tirados')})`,
        'ok',
      );
    }
    piscar(cat, 'pisca');
    marcarSync();
    render();
  }
  function editarValor(cat) {
    if (!podeContar()) {
      aviso(
        E.pode_editar ? 'Esta contagem não está aberta nesta janela' : 'Somente leitura',
        'erro',
      );
      return;
    }
    const linha = cards[cat];
    if (!linha || linha.classList.contains('editando')) return;
    video.pause();
    const nf = linha.querySelector('.nf');
    const inp = document.createElement('input');
    Object.assign(inp, {
      type: 'number',
      min: '0',
      step: '1',
      className: 'nf-edit',
      value: String(faixaAtual().valor(cat)),
      title: 'Valor certo desta categoria na faixa atual · Enter aplica · Esc cancela',
    });
    linha.classList.add('editando');
    nf.textContent = '';
    nf.appendChild(inp);
    let feito = false;
    const fechar = () => {
      if (feito) return;
      feito = true;
      linha.classList.remove('editando');
      render();
    };
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const v = parseInt(inp.value, 10);
        fechar();
        if (Number.isFinite(v) && v >= 0) aplicarValor(cat, v);
        else aviso('Digite um número inteiro', 'erro');
      } else if (e.key === 'Escape') {
        e.preventDefault();
        fechar();
      }
    });
    // o clique que abriu o campo ainda tira o foco de campos; foca logo depois
    setTimeout(() => {
      inp.focus();
      inp.select();
      inp.addEventListener('blur', fechar);
    }, 0);
  }
  $('#quadro').addEventListener('click', e => {
    const nf = e.target.closest('.nf');
    if (nf && !e.target.closest('.nf-edit')) editarValor(nf.closest('[data-cat]').dataset.cat);
  });

  // ---------- apagar os itens de um trecho do vídeo (de qualquer pessoa) ----------
  const dlgApagar = $('#dlgApagar');
  const segDe = valor => (lerHora(valor, inicio()) - inicio()) / 1000;
  function itensNoTrecho() {
    if (!selApagar) return [];
    const cat = $('#apCategoria').value;
    return contagens().filter(
      c =>
        c.t >= selApagar[0] - 0.05 && c.t <= selApagar[1] + 0.05 && (!cat || c.categoria === cat),
    );
  }
  function atualizarApagar() {
    let a = segDe($('#apIni').value),
      b = segDe($('#apFim').value);
    if (!isFinite(a) || !isFinite(b)) return;
    if (b < a) [a, b] = [b, a];
    selApagar = [a, b];
    const n = itensNoTrecho().length;
    $('#apResumo').textContent =
      `${fmtHMS(inicio() + a * 1000)} a ${fmtHMS(inicio() + b * 1000)} (${fmtDur(b - a)}): ${plural(n, 'item será apagado', 'itens serão apagados')}.`;
    $('#apConfirmar').disabled = !n;
    $('#apConfirmar').textContent = n ? `Apagar ${plural(n, 'item', 'itens')}` : 'Nada para apagar';
    renderBarra();
  }
  $('#btnApagarTrecho').addEventListener('click', () => {
    if (!podeContar()) {
      aviso('Abra a contagem nesta janela para editar', 'erro');
      return;
    }
    video.pause();
    const t = video.currentTime;
    $('#apIni').value = fmtHMS(inicio() + Math.max(S().ini, t - 30) * 1000);
    $('#apFim').value = fmtHMS(inicio() + t * 1000);
    $('#apCategoria').innerHTML =
      '<option value="">todas as categorias</option>' +
      T.categorias
        .map(c => `<option value="${c.id}">só ${esc(nomeCategoria(T.id, c))}</option>`)
        .join('');
    atualizarApagar();
    dlgApagar.show(); // não trava o vídeo: dá para navegar até o início e o fim do trecho
  });
  $('#apIni').addEventListener('change', atualizarApagar);
  $('#apFim').addEventListener('change', atualizarApagar);
  $('#apCategoria').addEventListener('change', atualizarApagar);
  $('#apIniAqui').addEventListener('click', () => {
    $('#apIni').value = fmtHMS(inicio() + video.currentTime * 1000);
    atualizarApagar();
  });
  $('#apFimAqui').addEventListener('click', () => {
    $('#apFim').value = fmtHMS(inicio() + video.currentTime * 1000);
    atualizarApagar();
  });
  $('#apCancelar').addEventListener('click', () => dlgApagar.close());
  dlgApagar.addEventListener('close', () => {
    selApagar = null;
    renderBarra();
  });
  $('#apConfirmar').addEventListener('click', async () => {
    const [a, b] = selApagar;
    const cat = $('#apCategoria').value;
    await salvarTudo();
    try {
      const r = await api('POST', `/api/sessoes/${SESSAO}/apagar-trecho`, {
        janela,
        ini: a,
        fim: b,
        categoria: cat || null,
      });
      dlgApagar.close();
      await atualizarEstado();
      aviso(
        `${plural(r.apagados, 'item apagado', 'itens apagados')} de ${fmtHMS(inicio() + a * 1000)} a ${fmtHMS(inicio() + b * 1000)}`,
        'ok',
      );
    } catch (err) {
      aviso(err.message, 'erro');
    }
  });

  function desfazer() {
    if (!podeContar()) return;
    const minhas = contagens().filter(c => c.pessoa_id === eu.id);
    if (!minhas.length) {
      aviso('Não há nada para desfazer');
      return;
    }
    const u = minhas.reduce((a, b) => (a.criado_em > b.criado_em ? a : b));
    const pend = pendentes.find(p => p.id === u.id);
    if (pend) {
      if (pend.enviando) desfazerDepois.add(u.id);
      else pendentes = pendentes.filter(p => p.id !== u.id);
    } else {
      E.contagens = E.contagens.filter(c => c.id !== u.id);
      api('DELETE', '/api/contagens/' + u.id).catch(err => {
        aviso(err.message, 'erro');
        atualizarEstado();
      });
    }
    piscar(u.categoria, 'desfeito');
    aviso(
      'Desfeito: ' +
        nomeCategoria(T.id, POR_ID[u.categoria]) +
        ' às ' +
        fmtHMS(inicio() + u.t * 1000),
    );
    render();
  }

  // ---------- player ----------
  // sempre sem som
  video.muted = true;
  video.addEventListener('volumechange', () => {
    if (!video.muted) video.muted = true;
  });
  video.src = `/api/videos/${E.video.id}/arquivo`;
  video.addEventListener('loadedmetadata', () => {
    // Retoma de onde parou (fim do que já foi assistido), senão do começo do trecho
    const cob = minhaCobertura();
    const ondeParou = cob.length ? Math.max(...cob.map(([, b]) => b)) : S().ini;
    video.currentTime = Math.min(Math.max(S().ini, ondeParou), S().fim);
    definirVel(velGuardada());
    if (video.videoWidth === 0)
      aviso(
        'O navegador não conseguiu mostrar a imagem deste vídeo (talvez H.265). Tente o Edge ou converta o vídeo.',
        'erro',
      );
    render();
    atualizarRelogio();
  });
  video.addEventListener('error', () =>
    aviso('Não consegui carregar o vídeo do servidor.', 'erro'),
  );

  function registrarAssistido() {
    if (video.seeking) {
      ultimoT = null;
      return;
    }
    const cur = video.currentTime;
    if (ultimoT != null && podeContar()) {
      const d = cur - ultimoT;
      if (d > 0 && d <= 2 * Math.max(1, video.playbackRate) + 1) {
        let novo = recortar([[ultimoT, cur]], S().ini, S().fim);
        novo = subtrair(
          novo,
          bloqueados().map(z => [z.a, z.b]),
        );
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
        if (st.b < S().fim) {
          video.currentTime = st.b + 0.05;
          aviso('Pulando o que já foi contado na contagem #' + st.sid + ' (' + st.pessoa + ')');
        } else {
          video.pause();
          chegouAoFim();
        }
      }
      if (t >= S().fim - 0.05) {
        video.pause();
        chegouAoFim();
      }
    }
    atualizarRelogio();
    render();
  });
  video.addEventListener('ended', chegouAoFim);
  video.addEventListener('seeking', () => {
    ultimoT = null;
    // não sai do trecho (nem pela barra nativa do player)
    const t = video.currentTime,
      [va, vb] = vista();
    if (t < va - 0.3 || t > vb + 0.3) {
      video.currentTime = prender(t);
      return;
    }
    if (mostrarFim && video.currentTime < S().fim - 0.5) {
      mostrarFim = false;
      renderTopo();
    }
    atualizarRelogio();
  });
  video.addEventListener('seeked', () => {
    ultimoT = video.paused ? null : video.currentTime;
  });
  video.addEventListener('play', () => {
    ultimoT = video.currentTime;
    $('#btnPlay').textContent = '❚❚ Pausa';
  });
  video.addEventListener('pause', () => {
    registrarAssistido();
    ultimoT = null;
    $('#btnPlay').textContent = '▶ Play';
  });
  video.addEventListener('ratechange', marcarVel);

  // Próximo buraco deste vídeo depois deste trecho (sem contagem salva nem ninguém contando)
  function proximoBuraco() {
    const per = E.projeto.periodo;
    const dur = Math.min(E.video.duracao || 0, per ? (per.f - inicio()) / 1000 : Infinity);
    const ocupado = [...E.salvas, ...E.rascunhos].map(t => [
      (t.i - inicio()) / 1000,
      (t.f - inicio()) / 1000,
    ]);
    return subtrair([[S().fim + 0.5, dur]], ocupado).find(([a, b]) => b - a >= 5) || null;
  }

  // Para onde ir depois desta contagem: o próximo buraco deste vídeo ou o vídeo que continua este
  function proximos() {
    const buraco = proximoBuraco();
    const fimRel = inicio() + (E.video.duracao || 0) * 1000; // ex.: DJI_0001 → DJI_0002
    const seguinte =
      !buraco && S().fim >= (E.video.duracao || 0) - 1
        ? E.videos.find(
            v =>
              v.id !== E.video.id &&
              v.inicio != null &&
              v.duracao &&
              Math.abs(v.inicio - fimRel) <= 5000,
          )
        : null;
    let prox = null;
    if (seguinte) {
      // recontagem: o vídeo seguinte inteiro; senão, o primeiro buraco dele (se tiver)
      const ocupado = [...E.salvas, ...E.rascunhos].map(t => [
        (t.i - seguinte.inicio) / 1000,
        (t.f - seguinte.inicio) / 1000,
      ]);
      const per = E.projeto.periodo;
      const ate = Math.min(seguinte.duracao, per ? (per.f - seguinte.inicio) / 1000 : Infinity);
      const livre =
        ate < 5
          ? null
          : S().substitui
            ? [0, ate]
            : subtrair([[0, ate]], ocupado).find(([a, b]) => b - a >= 5);
      if (livre) prox = { ...seguinte, ini: livre[0], fim: livre[1] };
    }
    return { buraco, prox };
  }
  // Botões do aviso; "salvarAntes" = a contagem ainda está em andamento
  function botoesProximos(salvarAntes) {
    const { buraco, prox } = proximos();
    const pre = salvarAntes ? 'Salvar e ' : '';
    const nova = `/contar?projeto=${PROJETO}&movimento=${E.movimento.id}`;
    return (
      '<span class="acoes-aviso">' +
      (salvarAntes
        ? '<button class="mini sucesso" data-prox="salvar">Salvar contagem</button>'
        : '') +
      (buraco
        ? `<button class="mini primario" data-prox="buraco" data-salvar="${salvarAntes ? 1 : ''}">${pre}${salvarAntes ? 'contar' : 'Contar'} o próximo buraco <small>${fmtHMS(inicio() + buraco[0] * 1000)}–${fmtHMS(inicio() + buraco[1] * 1000)}</small></button>`
        : '') +
      (prox
        ? `<button class="mini primario" data-prox="video" data-salvar="${salvarAntes ? 1 : ''}">${pre}${salvarAntes ? 'continuar' : 'Continuar'} em ${esc(prox.nome)}</button>`
        : '') +
      (!salvarAntes
        ? `<a class="botao mini${buraco || prox ? '' : ' primario'}" href="${nova}">▶ Nova contagem do ${esc(E.movimento.codigo)}</a>
        <a class="botao mini" href="/contar?projeto=${PROJETO}">Outro movimento</a>
        <a class="botao mini fantasma" href="/projeto?id=${PROJETO}#contagens">Voltar ao projeto</a>`
        : '') +
      '</span>'
    );
  }
  async function iniciarNova(video_id, ini, fim, substitui) {
    try {
      const r = await api('POST', '/api/sessoes', {
        movimento_id: E.movimento.id,
        video_id,
        ini,
        fim,
        substitui,
      });
      location.href = `/contar?projeto=${PROJETO}&sessao=${r.id}`;
    } catch (err) {
      aviso(err.message, 'erro');
    }
  }
  $('#avisoSessao').addEventListener('click', async e => {
    const b = e.target.closest('[data-prox]');
    if (!b) return;
    const { buraco, prox } = proximos();
    if (b.dataset.prox === 'salvar') {
      await salvar();
      return;
    }
    if (b.dataset.salvar && !(await salvar())) return;
    if (b.dataset.prox === 'buraco' && buraco)
      await iniciarNova(E.video.id, buraco[0], buraco[1], false);
    if (b.dataset.prox === 'video' && prox)
      await iniciarNova(prox.id, prox.ini, prox.fim, S().substitui);
  });

  // Aviso de fim do trecho (ainda não salva)
  function avisoFim(av) {
    av.hidden = false;
    av.className = 'aviso-caixa verde';
    av.innerHTML = '<b>Fim do trecho.</b> Confira os números e salve. ' + botoesProximos(true);
  }

  function playPausa() {
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  }
  function pular(seg) {
    if (isFinite(video.duration)) video.currentTime = prender(video.currentTime + seg);
  }
  // Velocidade: botões, e a última escolhida fica guardada neste navegador para as próximas contagens
  const VEL = [0.25, 0.5, 1, 1.5, 2, 3, 4, 8, 16];
  const CHAVE_VEL = 'contagem.velocidade';
  const velGuardada = () => {
    try {
      const v = Number(localStorage.getItem(CHAVE_VEL));
      return VEL.includes(v) ? v : 1;
    } catch (e) {
      return 1;
    }
  };
  const rotVel = v => String(v).replace('.', ',') + '×';
  $('#velGrupo').innerHTML = VEL.map(
    v => `<button type="button" data-vel="${v}">${rotVel(v)}</button>`,
  ).join('');
  function marcarVel() {
    $$('#velGrupo [data-vel]').forEach(b =>
      b.classList.toggle('sel', Number(b.dataset.vel) === video.playbackRate),
    );
  }
  function definirVel(v) {
    video.playbackRate = v;
    try {
      localStorage.setItem(CHAVE_VEL, String(v));
    } catch (_e) {
      // ignorado de propósito
    }
    marcarVel();
  }
  function velocidade(dir) {
    let k = VEL.indexOf(video.playbackRate);
    if (k < 0) k = VEL.indexOf(1);
    definirVel(VEL[Math.max(0, Math.min(VEL.length - 1, k + dir))]);
    aviso('Velocidade ' + rotVel(video.playbackRate));
  }
  $('#velGrupo').addEventListener('click', e => {
    const b = e.target.closest('[data-vel]');
    if (b) definirVel(Number(b.dataset.vel));
  });
  $('#btnPlay').addEventListener('click', playPausa);
  $('#btnVoltar').addEventListener('click', () => pular(-5));
  $('#btnAvancar').addEventListener('click', () => pular(5));
  // clique no vídeo = play/pausa (mas não quando foi um arraste da lupa)
  let arrastou = false;
  video.addEventListener('click', () => {
    if (arrastou) {
      arrastou = false;
      return;
    }
    playPausa();
  });

  // ---------- lupa: zoom num ponto do vídeo ----------
  // roda do mouse = zoom no cursor; arrastar = mover; + − 0 no teclado; fica guardada por vídeo
  const player = $('.player'),
    mapa = $('#miniMapa');
  const CHAVE_ZOOM = 'contagem.zoom.' + E.video.id;
  const ZMIN = 1,
    ZMAX = 8;
  let zoom = { z: 1, x: 0, y: 0 }; // escala e deslocamento (px do player)
  try {
    const z = JSON.parse(localStorage.getItem(CHAVE_ZOOM));
    if (z && z.z >= 1) zoom = z;
  } catch (_e) {
    // ignorado de propósito
  }
  function prenderZoom() {
    const W = player.clientWidth,
      H = player.clientHeight;
    zoom.z = Math.max(ZMIN, Math.min(ZMAX, zoom.z));
    zoom.x = Math.min(0, Math.max(W - W * zoom.z, zoom.x));
    zoom.y = Math.min(0, Math.max(H - H * zoom.z, zoom.y));
  }
  function aplicarZoom(guardar = true) {
    prenderZoom();
    video.style.transformOrigin = '0 0';
    video.style.transform =
      zoom.z > 1.001 ? `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.z})` : '';
    player.classList.toggle('com-zoom', zoom.z > 1.001);
    $('#zoomNivel').textContent =
      '🔍 ' + String(Math.round(zoom.z * 10) / 10).replace('.', ',') + '×';
    $('#zoomNivel').classList.toggle('sel', zoom.z > 1.001);
    mapa.hidden = zoom.z <= 1.001;
    desenharMapa();
    if (guardar)
      try {
        localStorage.setItem(CHAVE_ZOOM, JSON.stringify(zoom));
      } catch (_e) {
        // ignorado de propósito
      }
  }
  // zoom mantendo parado o ponto (px, py) do player
  function zoomEm(fator, px, py) {
    const z1 = zoom.z,
      z2 = Math.max(ZMIN, Math.min(ZMAX, z1 * fator));
    zoom.x = px - (px - zoom.x) * (z2 / z1);
    zoom.y = py - (py - zoom.y) * (z2 / z1);
    zoom.z = z2;
    aplicarZoom();
  }
  const noCentro = fator => zoomEm(fator, player.clientWidth / 2, player.clientHeight / 2);
  const zerarZoom = () => {
    zoom = { z: 1, x: 0, y: 0 };
    aplicarZoom();
  };
  player.addEventListener(
    'wheel',
    e => {
      e.preventDefault();
      const r = player.getBoundingClientRect();
      zoomEm(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top);
    },
    { passive: false },
  );
  let arraste = null;
  video.addEventListener('pointerdown', e => {
    if (zoom.z <= 1.001 || e.button !== 0) return;
    arraste = { px: e.clientX, py: e.clientY, x: zoom.x, y: zoom.y, moveu: false };
    video.setPointerCapture(e.pointerId);
  });
  video.addEventListener('pointermove', e => {
    if (!arraste) return;
    const dx = e.clientX - arraste.px,
      dy = e.clientY - arraste.py;
    if (Math.abs(dx) + Math.abs(dy) > 4) arraste.moveu = true;
    if (!arraste.moveu) return;
    zoom.x = arraste.x + dx;
    zoom.y = arraste.y + dy;
    aplicarZoom(false);
    player.classList.add('arrastando');
  });
  const soltar = () => {
    if (!arraste) return;
    if (arraste.moveu) {
      arrastou = true;
      aplicarZoom();
    }
    arraste = null;
    player.classList.remove('arrastando');
  };
  video.addEventListener('pointerup', soltar);
  video.addEventListener('pointercancel', soltar);
  $('#zoomMais').addEventListener('click', () => noCentro(1.5));
  $('#zoomMenos').addEventListener('click', () => noCentro(1 / 1.5));
  $('#zoomNivel').addEventListener('click', zerarZoom);
  window.addEventListener('resize', () => aplicarZoom(false));

  // mapa pequeno no canto: o quadro inteiro e o retângulo da parte ampliada
  function desenharMapa() {
    if (mapa.hidden || !video.videoWidth) return;
    const W = player.clientWidth,
      H = player.clientHeight;
    const mw = 168,
      mh = Math.round((mw * H) / W);
    if (mapa.width !== mw || mapa.height !== mh) {
      mapa.width = mw;
      mapa.height = mh;
    }
    const ctx = mapa.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, mw, mh);
    // o vídeo dentro do player fica "contido" (com faixas pretas); repete isso no mapa
    const fe = Math.min(mw / video.videoWidth, mh / video.videoHeight);
    const vw = video.videoWidth * fe,
      vh = video.videoHeight * fe;
    try {
      ctx.drawImage(video, (mw - vw) / 2, (mh - vh) / 2, vw, vh);
    } catch (_e) {
      // ignorado de propósito
    }
    const k = mw / W;
    ctx.strokeStyle = '#ffd34d';
    ctx.lineWidth = 2;
    ctx.strokeRect(
      (-zoom.x / zoom.z) * k + 1,
      (-zoom.y / zoom.z) * k + 1,
      (W / zoom.z) * k - 2,
      (H / zoom.z) * k - 2,
    );
  }
  mapa.addEventListener('click', e => {
    e.stopPropagation();
    const r = mapa.getBoundingClientRect();
    const W = player.clientWidth,
      H = player.clientHeight;
    // centraliza a lupa no ponto clicado
    const cx = ((e.clientX - r.left) / r.width) * W,
      cy = ((e.clientY - r.top) / r.height) * H;
    zoom.x = W / 2 - cx * zoom.z;
    zoom.y = H / 2 - cy * zoom.z;
    aplicarZoom();
  });
  mapa.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
  video.addEventListener('timeupdate', desenharMapa);
  video.addEventListener('seeked', desenharMapa);
  video.addEventListener('loadeddata', () => aplicarZoom(false));
  // Ir até a contagem dona de um trecho bloqueado (botão no aviso ou duplo clique na barra)
  async function irParaSessao(sid) {
    if (!sid || Number(sid) === SESSAO) return;
    video.pause();
    try {
      await salvarTudo();
    } catch (e) {
      /* o que faltar é reenviado depois */
    }
    location.href = `/contar?projeto=${PROJETO}&sessao=${sid}`;
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-ir-sessao]');
    if (b) irParaSessao(b.dataset.irSessao);
  });
  $('#barra').addEventListener('dblclick', e => {
    const z = e.target.closest('.z.bloq');
    if (z) irParaSessao(z.dataset.sid);
  });
  $('#barra').addEventListener('click', e => {
    const r = e.currentTarget.getBoundingClientRect();
    const [va, vb] = vista();
    video.currentTime = prender(va + ((e.clientX - r.left) / r.width) * (vb - va));
  });

  // ---------- salvar / descartar ----------
  // O que ficou sem assistir dentro do trecho (fora o que outras contagens já cobrem)
  function faltando() {
    const livre = subtrair(
      [[S().ini, S().fim]],
      bloqueados().map(z => [z.a, z.b]),
    );
    return subtrair(livre, minhaCobertura()).filter(([a, b]) => b - a >= 1);
  }

  async function salvar() {
    await salvarTudo();
    if (pendentes.length || cobPend.length) {
      aviso('Ainda há itens sem enviar ao servidor. Verifique a conexão e tente de novo.', 'erro');
      return false;
    }
    const falta = faltando();
    const seg = falta.reduce((t, [a, b]) => t + b - a, 0);
    if (seg >= 10) {
      const lista =
        falta
          .slice(0, 4)
          .map(([a, b]) => fmtHMS(inicio() + a * 1000) + '–' + fmtHMS(inicio() + b * 1000))
          .join(', ') + (falta.length > 4 ? '…' : '');
      if (
        !confirm(
          `Faltou assistir ${fmtDur(seg)} deste trecho (${lista}).\n\nParece que a contagem foi feita pela metade. Salvar mesmo assim?\n\n(O que não foi assistido continua livre para ser contado depois.)`,
        )
      )
        return false;
    }
    try {
      const r = await api('POST', `/api/sessoes/${SESSAO}/salvar`);
      aviso(
        'Contagem salva' +
          (r.substituidas
            ? ` (${r.substituidas} itens antigos do mesmo horário foram substituídos)`
            : ''),
        'ok',
      );
      mostrarFim = false;
      await atualizarEstado();
      return true;
    } catch (err) {
      aviso(err.message, 'erro');
      return false;
    }
  }
  $('#btnSalvar').addEventListener('click', salvar);
  $('#btnReiniciar').addEventListener('click', async () => {
    const n = contagens().length;
    if (
      !confirm(
        `Reiniciar esta contagem?\n\nOs ${n} itens contados e o trecho já assistido serão zerados, e o vídeo volta para o começo do trecho (${fmtHMS(inicio() + S().ini * 1000)}).` +
          (S().status === 'salva'
            ? '\n\nATENÇÃO: esta contagem já está salva — os totais dela também serão zerados.'
            : '') +
          '\n\nOs itens ficam guardados no banco para conferência.',
      )
    )
      return;
    video.pause();
    await salvarTudo();
    try {
      const r = await api('POST', `/api/sessoes/${SESSAO}/reiniciar`, { janela });
      pendentes = [];
      cobPend = [];
      desfazerDepois.clear();
      mostrarFim = false;
      await atualizarEstado();
      video.currentTime = S().ini;
      aviso(`Contagem reiniciada (${plural(r.zerados, 'item zerado', 'itens zerados')})`, 'ok');
    } catch (err) {
      aviso(err.message, 'erro');
    }
  });
  $('#btnDescartar').addEventListener('click', async () => {
    const de = S().pessoa_id !== eu.id;
    if (
      !confirm(
        `Descartar a contagem #${SESSAO} (${contagens().length} itens)?` +
          (de ? `\n\nATENÇÃO: ela é de ${S().pessoa}.` : '') +
          '\n\nEla deixa de valer nos totais (fica guardada para conferência).',
      )
    )
      return;
    try {
      await api('POST', `/api/sessoes/${SESSAO}/descartar`, { confirmar_de_outra_pessoa: de });
      location.href = `/projeto?id=${PROJETO}#contagens`;
    } catch (err) {
      aviso(err.message, 'erro');
    }
  });

  // ---------- teclado (fase de captura: antes do player nativo) ----------
  document.addEventListener(
    'keydown',
    e => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.target.classList && e.target.classList.contains('nf-edit')) return; // digitando o valor da faixa
      const dlg = document.querySelector('dialog[open]');
      if (dlg && dlg.id !== 'dlgApagar') return;
      const apagando = !!dlg; // com "Apagar trecho" aberto, só as teclas do player funcionam
      const campo = e.target.closest && e.target.closest('input, select, textarea');
      if (campo) {
        if (!POR_CODE[e.code]) return;
        campo.blur();
      }
      switch (e.code) {
        case 'KeyK':
        case 'Enter':
        case 'NumpadEnter':
          e.preventDefault();
          if (!e.repeat) playPausa();
          return;
        case 'ArrowLeft':
          e.preventDefault();
          pular(e.shiftKey ? -1 : -5);
          return;
        case 'ArrowRight':
          e.preventDefault();
          pular(e.shiftKey ? 1 : 5);
          return;
        case 'ArrowUp':
          e.preventDefault();
          if (!e.repeat) velocidade(1);
          return;
        case 'ArrowDown':
          e.preventDefault();
          if (!e.repeat) velocidade(-1);
          return;
        case 'Comma':
          e.preventDefault();
          video.pause();
          pular(-1 / 30);
          return;
        case 'Period':
          e.preventDefault();
          video.pause();
          pular(1 / 30);
          return;
        case 'Backspace':
          e.preventDefault();
          if (!e.repeat && !apagando) desfazer();
          return;
        case 'Equal':
        case 'NumpadAdd':
          e.preventDefault();
          noCentro(1.25);
          return;
        case 'Minus':
        case 'NumpadSubtract':
          e.preventDefault();
          noCentro(1 / 1.25);
          return;
        case 'Digit0':
        case 'Numpad0':
          e.preventDefault();
          zerarZoom();
          return;
      }
      const cat = POR_CODE[e.code];
      if (!cat || apagando) return;
      e.preventDefault();
      if (!e.repeat) contar(cat);
    },
    true,
  );
  document.addEventListener(
    'keyup',
    e => {
      if (e.code === 'Space' && !(e.target.closest && e.target.closest('input, textarea')))
        e.preventDefault();
    },
    true,
  );
  document.addEventListener('click', e => {
    if (e.target.closest('input, select, textarea')) return;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  });

  // ---------- ciclo ----------
  window.addEventListener('pagehide', () => {
    if (cobPend.length && presencaOk)
      enviarAoSair(`/api/sessoes/${SESSAO}/coberturas`, { janela, trechos: cobPend });
    enviarAoSair('/api/presencas/liberar', { janela });
  });
  setInterval(enviarCobertura, 2000);
  setInterval(() => {
    for (const p of pendentes.filter(x => !x.enviando)) enviarContagem(p);
  }, 4000);
  setInterval(async () => {
    if (!E.pode_editar) return;
    try {
      const r = await api('POST', '/api/presencas/sinal', { janela, posicao: video.currentTime });
      falhas = 0;
      if (!r.ok && presencaOk) await abrir(false);
    } catch (e) {
      falhas++;
    }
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
  const area = $('#areaContar'),
    div = $('#divisor');
  const CHAVE = 'contagem.larguraLateral',
    PADRAO = 290,
    MIN = 210;
  const max = () => Math.max(MIN, Math.round(area.clientWidth * 0.6));
  const aplicar = px => {
    area.style.setProperty('--lateral', Math.round(Math.min(max(), Math.max(MIN, px))) + 'px');
  };
  let salvo = null;
  try {
    salvo = Number(localStorage.getItem(CHAVE));
  } catch (e) {
    /* ignora */
  }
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
    try {
      localStorage.setItem(CHAVE, parseInt(area.style.getPropertyValue('--lateral'), 10));
    } catch (err) {
      /* ignora */
    }
  };
  div.addEventListener('pointerup', soltar);
  div.addEventListener('pointercancel', soltar);
  div.addEventListener('dblclick', () => {
    aplicar(PADRAO);
    try {
      localStorage.removeItem(CHAVE);
    } catch (e) {
      /* ignora */
    }
  });
  window.addEventListener('resize', () =>
    aplicar(parseInt(area.style.getPropertyValue('--lateral'), 10) || PADRAO),
  );
}
