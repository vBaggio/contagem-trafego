// Cartão "Período da contagem" da aba Vídeos: data, começo e fim, faixas e ajustes de horário.
import { $, $form, editando } from '../../lib/dom.js';
import { api } from '../../lib/api.js';
import { fmtData } from '/domain/faixas.js';
import {
  montarPeriodoCampos,
  ajustarPeriodoCampos,
  preencherPeriodo,
  lerPeriodo,
  htmlPreviaPeriodo,
} from '../../components/periodo-campos.js';
import { tentar } from '../../components/tentar.js';
import { estado, projetoId } from './state.js';

export function renderPeriodo() {
  const formulario = $form('#formPeriodo');
  if (editando(formulario)) return;

  const projeto = estado.base.projeto;
  formulario.data.value = projeto.data || '';
  formulario.fuso.value = projeto.fuso;
  formulario.meta_utc.value = String(projeto.meta_utc);
  formulario.bloco_min.value = String(projeto.bloco_min);
  formulario.faixa_base.value = projeto.faixa_base || 'periodo';
  preencherPeriodo(formulario, projeto);
  previaPeriodo();
}

function previaPeriodo() {
  const { base } = estado;
  const formulario = $form('#formPeriodo');
  ajustarPeriodoCampos(formulario);

  const videos = base.videos.filter(v => v.inicio != null);
  $('#dataAuto').textContent =
    !formulario.data.value && videos.length
      ? 'do vídeo: ' + fmtData(Math.min(...videos.map(v => v.inicio))).slice(0, 10)
      : '';
  $('#periodoPrevia').innerHTML = htmlPreviaPeriodo(
    { ...base.projeto, ...lerPeriodo(formulario, formulario.data.value) },
    base.videos,
    Number(formulario.bloco_min.value),
    'Leia os vídeos para ver o período.',
  );
}

export function iniciarPeriodo({ recarregarBase, recarregarPainel }) {
  montarPeriodoCampos($('#periodoCampos'));

  const formulario = $form('#formPeriodo');
  formulario.addEventListener('input', previaPeriodo);
  formulario.addEventListener('change', previaPeriodo);
  formulario.addEventListener('submit', async e => {
    e.preventDefault();
    await tentar(
      () =>
        api('PUT', '/api/projetos/' + projetoId, {
          fuso: Number(formulario.fuso.value),
          meta_utc: formulario.meta_utc.value === '1',
          bloco_min: Number(formulario.bloco_min.value),
          faixa_base: formulario.faixa_base.value,
          ...lerPeriodo(formulario, formulario.data.value),
        }),
      'Período salvo',
    );
    /** @type {HTMLElement} */ (document.activeElement).blur();
    await recarregarBase();
    recarregarPainel();
  });
}
