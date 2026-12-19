// Aba Origens e destinos: cadastro de origens e dos destinos (movimentos) de cada uma.
import { $, $campo, $form, esc, editando, alvo, ancestral } from '../../lib/dom.js';
import { plural } from '../../lib/format.js';
import { ic } from '../../lib/icons.js';
import { api } from '../../lib/api.js';
import { aviso, avisarErro } from '../../components/toast.js';
import { TIPOS } from '/domain/categorias.js';
import { estado, projetoId } from './state.js';
import { tentar } from '../../components/tentar.js';

// Código sugerido para a próxima origem: o maior número já usado + 1
export function proximoNumero(origens) {
  const numeros = origens.map(o => parseInt(o.codigo, 10)).filter(n => isFinite(n));
  return String(numeros.length ? Math.max(...numeros) + 1 : 1);
}

// Primeira letra de destino (A–Z) ainda livre nesta origem
export function proximaLetra(movimentos, origemId) {
  const usadas = new Set(movimentos.filter(m => m.origem_id === origemId).map(m => m.destino));
  for (let i = 0; i < 26; i++) {
    const letra = String.fromCharCode(65 + i);
    if (!usadas.has(letra)) return letra;
  }
  return '';
}

function htmlDestino(movimento) {
  return `<div class="linha-destino" data-mov="${movimento.id}">
          <input class="editavel letra" data-campo="destino" value="${esc(movimento.destino)}" maxlength="6" title="Letra do destino (movimento ${esc(movimento.codigo)})">
          <input class="editavel desc-ed" data-campo="nome" value="${esc(movimento.nome || '')}" maxlength="120" aria-label="Descrição do movimento" placeholder="sem descrição">
          <span class="cont-mov${movimento.sessoes ? '' : ' zero'}" title="Contagens deste movimento">${movimento.sessoes ? plural(movimento.sessoes, 'contagem', 'contagens') : 'nenhuma'}</span>
          <button class="btn-ic perigo-suave" data-acao="excluir-mov" title="Excluir o movimento ${esc(movimento.codigo)}" aria-label="Excluir o movimento ${esc(movimento.codigo)}" aria-label="Excluir destino">${ic('lixeira', 15)}</button>
        </div>`;
}

function htmlOrigem(origem) {
  const { base } = estado;
  const movimentos = base.movimentos.filter(m => m.origem_id === origem.id);
  const travado = movimentos.some(m => m.sessoes);
  const totalContagens = movimentos.reduce((n, m) => n + (m.sessoes || 0), 0);
  return `<div class="origem" data-origem="${origem.id}">
      <div class="origem-cab">
        <label class="cod-origem" title="Número da origem (clique para mudar)"><input class="editavel" data-campo="codigo" value="${esc(origem.codigo)}" maxlength="12"></label>
        <div class="origem-tit">
          <input class="editavel desc-ed forte" data-campo="nome" value="${esc(origem.nome || '')}" maxlength="120" aria-label="Descrição da origem" placeholder="Origem ${esc(origem.codigo)} — descrição (opcional)">
          <div class="origem-meta">
            <select class="mini sel-tipo" data-campo="tipo" title="${travado ? 'Já tem contagens: o tipo não muda' : 'Tipo de contagem'}" ${travado ? 'disabled' : ''}>
              ${Object.values(TIPOS)
                .map(
                  tipo =>
                    `<option value="${tipo.id}" ${tipo.id === origem.tipo ? 'selected' : ''}>${tipo.nome}</option>`,
                )
                .join('')}
            </select>
            <span>${plural(movimentos.length, 'destino', 'destinos')}</span>${totalContagens ? `<span>${plural(totalContagens, 'contagem', 'contagens')}</span>` : ''}
          </div>
        </div>
        <button class="btn-ic perigo-suave" data-acao="excluir-origem" title="Excluir a origem ${esc(origem.codigo)} e seus destinos" aria-label="Excluir a origem ${esc(origem.codigo)} e seus destinos" aria-label="Excluir origem">${ic('lixeira')}</button>
      </div>
      <div class="destinos">
        ${
          movimentos.length
            ? movimentos.map(htmlDestino).join('')
            : '<div class="vazio-mini">Nenhum destino ainda. Adicione abaixo.</div>'
        }
      </div>
      <form class="novo-destino" data-acao="novo-destino">
        <input name="destinos" class="letra" required maxlength="40" value="${proximaLetra(base.movimentos, origem.id)}" title="Letra do destino. Para vários de uma vez: A, B, C">
        <input name="nome" maxlength="120" aria-label="Descrição do destino" placeholder="Descrição do destino (opcional) — ou &quot;A, B, C&quot; ao lado para vários">
        <button class="btn-ic primario" title="Adicionar destino" aria-label="Adicionar destino" aria-label="Adicionar destino">${ic('mais')}</button>
      </form>
    </div>`;
}

export function renderOrigens() {
  const { base } = estado;
  const caixa = $('#origens');
  if (editando(caixa)) return;
  const formulario = $form('#formOrigem');
  if (!editando(formulario)) formulario.codigo.value = proximoNumero(base.origens);
  if (!base.origens.length) {
    caixa.innerHTML = `<div class="cartao vazio">${ic('rota', 28)}<p>Nenhuma origem ainda. Origens são números (1, 2…) e destinos, letras (A, B…); cada par, como <b>1A</b>, é um movimento.</p></div>`;
    return;
  }
  caixa.innerHTML = base.origens.map(htmlOrigem).join('');
}

// Foca o campo de destinos da origem, pronto para digitar a próxima letra
function focarNovoDestino(origemId) {
  const campo = $campo(`#origens [data-origem="${origemId}"] form [name="destinos"]`);
  if (campo) {
    campo.focus();
    campo.select();
  }
}

// Exclui via API; se o servidor avisa que há contagens (409), pergunta se exclui mesmo assim
async function excluirComConfirmacao(url) {
  try {
    await api('DELETE', url);
  } catch (err) {
    if (
      err.status !== 409 ||
      !confirm(err.message + '.\n\nExcluir mesmo assim, com todas as contagens?')
    ) {
      if (err.status !== 409) avisarErro(err);
      return false;
    }
    await tentar(() => api('DELETE', url + '?forcar=1'));
  }
  return true;
}

export function iniciarMovimentos({ recarregarBase }) {
  $('#formOrigem').addEventListener('submit', async e => {
    e.preventDefault();
    const formulario = /** @type {any} */ (e.target);
    const origem = await tentar(() =>
      api('POST', `/api/projetos/${projetoId}/origens`, {
        codigo: formulario.codigo.value,
        nome: formulario.nome.value,
        tipo: formulario.tipo.value,
      }),
    );
    aviso('Origem ' + origem.codigo + ' cadastrada', 'ok');
    formulario.nome.value = '';
    /** @type {HTMLElement} */ (document.activeElement).blur();
    await recarregarBase();
    focarNovoDestino(origem.id);
  });

  $('#origens').addEventListener('submit', async e => {
    const formulario = /** @type {any} */ (alvo(e, 'form[data-acao="novo-destino"]'));
    if (!formulario) return;
    e.preventDefault();
    const origemId = Number(formulario.closest('[data-origem]').dataset.origem);
    const letras = formulario.destinos.value
      .split(/[\s,;]+/)
      .map(x => x.trim())
      .filter(Boolean);
    const nome = letras.length === 1 ? formulario.nome.value : '';
    const feitos = [];
    for (const letra of letras) {
      try {
        feitos.push(
          (await api('POST', `/api/origens/${origemId}/movimentos`, { destino: letra, nome }))
            .codigo,
        );
      } catch (err) {
        avisarErro(err);
      }
    }
    if (feitos.length)
      aviso(
        plural(feitos.length, 'movimento cadastrado', 'movimentos cadastrados') +
          ': ' +
          feitos.join(', '),
        'ok',
      );
    /** @type {HTMLElement} */ (document.activeElement).blur();
    await recarregarBase();
    focarNovoDestino(origemId);
  });

  $('#origens').addEventListener('change', async e => {
    const alterado = /** @type {HTMLInputElement} */ (e.target);
    const campo = alterado.dataset.campo;
    if (!campo) return;
    const movimento = alvo(e, '[data-mov]');
    const origem = alvo(e, '[data-origem]');
    try {
      if (movimento)
        await api('PUT', '/api/movimentos/' + movimento.dataset.mov, { [campo]: alterado.value });
      else await api('PUT', '/api/origens/' + origem.dataset.origem, { [campo]: alterado.value });
      aviso('Salvo', 'ok');
    } catch (err) {
      avisarErro(err);
    }
    alterado.blur();
    await recarregarBase();
  });
  $('#origens').addEventListener('keydown', e => {
    const alterado = /** @type {HTMLElement} */ (e.target);
    if (e.key === 'Enter' && alterado.matches('.editavel')) {
      e.preventDefault();
      alterado.blur();
    }
  });
  $('#origens').addEventListener('focusout', e => {
    if (/** @type {HTMLElement} */ (e.target).matches('.editavel'))
      setTimeout(() => {
        if (!editando($('#origens'))) renderOrigens();
      }, 50);
  });

  $('#origens').addEventListener('click', async e => {
    const { base } = estado;
    const botao = alvo(e, 'button[data-acao]');
    if (!botao) return;
    if (botao.dataset.acao === 'excluir-mov') {
      const id = ancestral(botao, '[data-mov]').dataset.mov;
      const movimento = base.movimentos.find(x => x.id === Number(id));
      if (!confirm('Excluir o movimento ' + movimento.codigo + '?')) return;
      if (!(await excluirComConfirmacao('/api/movimentos/' + id))) return;
    } else if (botao.dataset.acao === 'excluir-origem') {
      const id = ancestral(botao, '[data-origem]').dataset.origem;
      const origem = base.origens.find(x => x.id === Number(id));
      if (!confirm('Excluir a origem ' + origem.codigo + ' e todos os seus destinos?')) return;
      if (!(await excluirComConfirmacao('/api/origens/' + id))) return;
    }
    aviso('Excluído', 'ok');
    await recarregarBase();
  });
}
