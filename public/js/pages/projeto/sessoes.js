// Aba Contagens: lista de sessões com filtros (situação, movimento, pessoa, vídeo) e paginação.
import { $, $campo, esc, editando, alvo } from '../../lib/dom.js';
import { quando, plural } from '../../lib/format.js';
import { ic } from '../../lib/icons.js';
import { STATUS_SESSAO } from '../../lib/status.js';
import { api } from '../../lib/api.js';
import { avatar } from '../../components/avatar.js';
import { fmtHMS, fmtDur } from '/domain/faixas.js';
import { estado, projetoId } from './state.js';
import { tentar } from '../../components/tentar.js';

const POR_PAGINA = 25;
let paginaAtual = 1;

// só redesenha se as opções mudaram, mantendo o que estava escolhido
function preencherOpcoes(seletor, rotuloTodas, itens) {
  const html =
    `<option value="">${rotuloTodas}</option>` +
    itens.map(([valor, texto]) => `<option value="${esc(valor)}">${esc(texto)}</option>`).join('');
  if (seletor.dataset.html === html) return;
  const atual = seletor.value;
  seletor.innerHTML = html;
  seletor.dataset.html = html;
  seletor.value = itens.some(([valor]) => String(valor) === atual) ? atual : '';
}

function montarFiltros() {
  const { base, painel } = estado;
  const sessoes = painel.sessoes;
  const movimentos = base.movimentos.filter(m => sessoes.some(s => s.movimento_id === m.id));
  preencherOpcoes(
    $campo('#filtroMov'),
    'Todos os movimentos',
    movimentos.map(m => [m.id, m.codigo + (m.nome ? ' · ' + m.nome : '')]),
  );
  const pessoas = [...new Map(sessoes.map(s => [s.pessoa_id, s.pessoa])).entries()].sort((a, b) =>
    a[1].localeCompare(b[1]),
  );
  preencherOpcoes($campo('#filtroPessoa'), 'Todas as pessoas', pessoas);
  const videos = [...new Map(sessoes.map(s => [s.video_id, s.video])).entries()].sort((a, b) =>
    a[1].localeCompare(b[1], 'pt-BR', { numeric: true }),
  );
  preencherOpcoes($campo('#filtroVideo'), 'Todos os vídeos', videos);
}

function htmlPaginacao(paginas, de, mostrando, total) {
  if (paginas <= 1) return '';
  return `<button class="mini" data-pag="${paginaAtual - 1}" ${paginaAtual === 1 ? 'disabled' : ''}>‹ Anterior</button>
    <span class="muted pequeno">${de + 1}–${de + mostrando} de ${total}</span>
    ${Array.from({ length: paginas }, (_, k) => k + 1)
      .filter(n => n === 1 || n === paginas || Math.abs(n - paginaAtual) <= 2)
      .map(
        (n, k, numeros) =>
          (k && n - numeros[k - 1] > 1 ? '<span class="muted">…</span>' : '') +
          `<button class="mini${n === paginaAtual ? ' primario' : ''}" data-pag="${n}">${n}</button>`,
      )
      .join('')}
    <button class="mini" data-pag="${paginaAtual + 1}" ${paginaAtual === paginas ? 'disabled' : ''}>Próxima ›</button>`;
}

function htmlLinhaSessao(sessao) {
  const { base, eu } = estado;
  const status = STATUS_SESSAO[sessao.status];
  const minha = sessao.pessoa_id === eu.id;
  return `<tr data-id="${sessao.id}">
        <td class="muted">${sessao.id}</td>
        <td><b>${esc(sessao.codigo)}</b> <span class="muted">${esc(sessao.descricao)}</span></td>
        <td>${esc(sessao.video)}</td>
        <td class="num sem-quebra">${sessao.relogio_ini != null ? fmtHMS(sessao.relogio_ini) + '–' + fmtHMS(sessao.relogio_fim) : '—'}${sessao.substitui ? ' <span class="selo andamento" title="Ao salvar, substitui o que já estava salvo neste horário">recontagem</span>' : ''}</td>
        <td class="sem-quebra">${avatar(sessao.pessoa)} ${esc(sessao.pessoa)}</td>
        <td><span class="selo ${status.classe}">${status.rotulo}</span>${sessao.aberta_agora ? ' <span class="selo vivo">aberta</span>' : ''}</td>
        <td class="n">${sessao.contagens}</td>
        <td class="n">${fmtDur(sessao.segundos)}</td>
        <td class="muted">${quando(sessao.atualizado_em)}</td>
        <td><div class="acoes-linha">
          ${
            sessao.status !== 'descartada'
              ? base.projeto.encerrado || !(minha && sessao.status === 'andamento')
                ? `<a class="botao mini" href="/contar?projeto=${projetoId}&sessao=${sessao.id}" title="Abrir para ver ou corrigir">${ic('olho', 14)}${base.projeto.encerrado ? 'Ver' : 'Revisar'}</a>`
                : `<a class="botao mini primario" href="/contar?projeto=${projetoId}&sessao=${sessao.id}" title="Continuar contando">${ic('play', 14)}Continuar</a>`
              : ''
          }
          ${sessao.status === 'andamento' && !base.projeto.encerrado ? `<button class="mini btn-ic ok" data-acao="salvar" title="Salvar contagem" aria-label="Salvar contagem">${ic('check')}</button>` : ''}
          ${sessao.status !== 'descartada' && !base.projeto.encerrado ? `<button class="mini btn-ic perigo" data-acao="descartar" title="Descartar contagem" aria-label="Descartar contagem">${ic('lixeira')}</button>` : ''}
        </div></td></tr>`;
}

export function renderSessoes() {
  const { painel } = estado;
  montarFiltros();
  const filtro = $campo('#filtroStatus').value;
  const filtroMov = Number($campo('#filtroMov').value),
    filtroPessoa = Number($campo('#filtroPessoa').value),
    filtroVideo = Number($campo('#filtroVideo').value);
  let lista = painel.sessoes.filter(
    s =>
      (filtro === 'todas' ||
        (filtro === 'ativas' ? s.status !== 'descartada' : s.status === filtro)) &&
      (!filtroMov || s.movimento_id === filtroMov) &&
      (!filtroPessoa || s.pessoa_id === filtroPessoa) &&
      (!filtroVideo || s.video_id === filtroVideo),
  );
  // num movimento só, a ordem do horário ajuda a ver o que falta
  if (filtroMov) lista = [...lista].sort((a, b) => (a.relogio_ini ?? 0) - (b.relogio_ini ?? 0));
  $('#contSessoes').textContent = painel.sessoes.filter(s => s.status !== 'descartada').length;
  $('#limparFiltros').hidden = !(filtroMov || filtroPessoa || filtroVideo || filtro !== 'ativas');
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  paginaAtual = Math.min(Math.max(1, paginaAtual), paginas);
  const de = (paginaAtual - 1) * POR_PAGINA;
  const total = lista.length;
  $('#resumoFiltro').textContent = total
    ? `${plural(total, 'contagem', 'contagens')} · ${plural(
        lista.reduce((n, s) => n + s.contagens, 0),
        'item',
        'itens',
      )}`
    : '';
  lista = lista.slice(de, de + POR_PAGINA);
  const caixa = $('#tabelaSessoes');
  if (editando(caixa)) return;
  $('#paginacao').innerHTML = htmlPaginacao(paginas, de, lista.length, total);
  caixa.innerHTML = lista.length
    ? `<table><thead><tr><th>#</th><th>Movimento</th><th>Vídeo</th><th>Trecho</th><th>Pessoa</th><th>Situação</th><th class="n">Itens</th><th class="n">Assistido</th><th>Atualizada</th><th></th></tr></thead><tbody>
    ${lista.map(htmlLinhaSessao).join('')}</tbody></table>`
    : '<div class="vazio">Nenhuma contagem neste filtro. Clique em <b>▶ Nova contagem</b> para começar.</div>';
}

// Salvar a contagem de outra pessoa pede confirmação (mesma regra do descarte; ADR 0008)
async function salvarSessao(id) {
  const { eu, painel } = estado;
  const sessao = painel.sessoes.find(x => x.id === id);
  const deOutraPessoa = sessao.pessoa_id !== eu.id;

  if (deOutraPessoa && !confirm(`Esta contagem é de ${sessao.pessoa}. Salvar mesmo assim?`)) {
    return false;
  }

  await tentar(
    () => api('POST', `/api/sessoes/${id}/salvar`, { confirmar_de_outra_pessoa: deOutraPessoa }),
    'Contagem #' + id + ' salva',
  );

  return true;
}

async function descartarSessao(id) {
  const { eu, painel } = estado;
  const sessao = painel.sessoes.find(x => x.id === id);
  const deOutraPessoa = sessao.pessoa_id !== eu.id;
  const aviso = deOutraPessoa ? '\n\nATENÇÃO: esta contagem é de ' + sessao.pessoa + '.' : '';
  if (
    !confirm(
      'Descartar a contagem #' +
        id +
        ' (' +
        sessao.codigo +
        ', ' +
        sessao.video +
        ', ' +
        sessao.contagens +
        ' itens)?' +
        aviso +
        '\n\nEla deixa de valer nos totais (fica guardada para conferência).',
    )
  )
    return false;
  await tentar(
    () => api('POST', `/api/sessoes/${id}/descartar`, { confirmar_de_outra_pessoa: deOutraPessoa }),
    'Contagem #' + id + ' descartada',
  );
  return true;
}

export function iniciarSessoes({ recarregarPainel }) {
  for (const id of ['#filtroStatus', '#filtroMov', '#filtroPessoa', '#filtroVideo']) {
    $(id).addEventListener('change', e => {
      paginaAtual = 1;
      /** @type {HTMLElement} */ (e.target).blur();
      renderSessoes();
    });
  }
  $('#limparFiltros').addEventListener('click', () => {
    $campo('#filtroStatus').value = 'ativas';
    for (const id of ['#filtroMov', '#filtroPessoa', '#filtroVideo']) $campo(id).value = '';
    paginaAtual = 1;
    renderSessoes();
  });
  $('#paginacao').addEventListener('click', e => {
    const botao = /** @type {HTMLButtonElement} */ (alvo(e, '[data-pag]'));
    if (!botao || botao.disabled) return;
    paginaAtual = Number(botao.dataset.pag);
    renderSessoes();
    $('#tabelaSessoes').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#tabelaSessoes').addEventListener('click', async e => {
    const botao = alvo(e, 'button[data-acao]');
    if (!botao) return;
    const id = Number(botao.closest('tr').dataset.id);
    if (botao.dataset.acao === 'salvar') {
      if (!(await salvarSessao(id))) return;
    } else if (botao.dataset.acao === 'descartar') {
      if (!(await descartarSessao(id))) return;
    }
    recarregarPainel();
  });
}
