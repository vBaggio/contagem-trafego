// Aba Configurações: dados do projeto, período da contagem, encerrar e excluir.
import { $, $form, editando } from '../../lib/dom.js';
import { plural, horaDoDia, segundosDoDia } from '../../lib/format.js';
import { ic } from '../../lib/icons.js';
import { api } from '../../lib/api.js';
import { aviso, avisarErro } from '../../components/toast.js';
import { fmtHMS, fmtData, fmtDur, periodoContagem } from '/domain/faixas.js';
import { estado, projetoId } from './state.js';
import { tentar } from '../../components/tentar.js';

export function renderConfig() {
  const formulario = $form('#formConfig');
  if (editando(formulario)) return;
  const projeto = estado.base.projeto;
  formulario.nome.value = projeto.nome;
  formulario.local.value = projeto.local || '';
  formulario.obs.value = projeto.obs || '';
  formulario.fuso.value = projeto.fuso;
  formulario.meta_utc.value = String(projeto.meta_utc);
  formulario.bloco_min.value = String(projeto.bloco_min);
  formulario.data.value = projeto.data || '';
  formulario.ini_modo.value = projeto.hora_ini != null ? 'hora' : 'video';
  formulario.hora_ini.value = horaDoDia(projeto.hora_ini);
  formulario.fim_modo.value = projeto.duracao_min
    ? 'duracao'
    : projeto.hora_fim != null
      ? 'hora'
      : 'video';
  formulario.duracao_min.value = projeto.duracao_min || 60;
  formulario.hora_fim.value = horaDoDia(projeto.hora_fim);
  formulario.faixa_base.value = projeto.faixa_base || 'periodo';
  previaPeriodo();
}

// Lê o período do formulário (no formato do projeto)
function periodoDoForm() {
  const formulario = $form('#formConfig');
  return {
    data: formulario.data.value || null,
    hora_ini:
      formulario.ini_modo.value === 'hora' ? segundosDoDia(formulario.hora_ini.value) : null,
    hora_fim:
      formulario.fim_modo.value === 'hora' ? segundosDoDia(formulario.hora_fim.value) : null,
    duracao_min:
      formulario.fim_modo.value === 'duracao' ? Number(formulario.duracao_min.value) || null : null,
  };
}

function previaPeriodo() {
  const { base } = estado;
  const formulario = $form('#formConfig');
  formulario.hora_ini.hidden = formulario.ini_modo.value !== 'hora';
  formulario.hora_fim.hidden = formulario.fim_modo.value !== 'hora';
  $('.duracao-campo', formulario).hidden = formulario.fim_modo.value !== 'duracao';
  const videos = base.videos.filter(v => v.inicio != null);
  $('#dataAuto').textContent =
    !formulario.data.value && videos.length
      ? 'do vídeo: ' + fmtData(Math.min(...videos.map(v => v.inicio))).slice(0, 10)
      : '';
  const periodo = periodoContagem({ ...base.projeto, ...periodoDoForm() }, base.videos);
  const blocoMin = Number(formulario.bloco_min.value);
  $('#periodoPrevia').innerHTML = periodo
    ? `${ic('relogio', 15)}Contagem de <b>${fmtHMS(periodo.i)}</b> a <b>${fmtHMS(periodo.f)}</b> · ${fmtDur((periodo.f - periodo.i) / 1000)}${blocoMin ? ` · ${plural(Math.ceil((periodo.f - periodo.i) / (blocoMin * 60000) - 1e-9), 'faixa', 'faixas')} de ${blocoMin} min` : ''}`
    : 'Leia os vídeos para ver o período.';
}

export function iniciarConfig({ recarregarBase, recarregarPainel }) {
  $('#formConfig').addEventListener('input', previaPeriodo);
  $('#formConfig').addEventListener('change', previaPeriodo);
  $('#formConfig').addEventListener('submit', async e => {
    e.preventDefault();
    const formulario = $form('#formConfig');
    await tentar(
      () =>
        api('PUT', '/api/projetos/' + projetoId, {
          nome: formulario.nome.value,
          local: formulario.local.value,
          obs: formulario.obs.value,
          fuso: Number(formulario.fuso.value),
          meta_utc: formulario.meta_utc.value === '1',
          bloco_min: Number(formulario.bloco_min.value),
          faixa_base: formulario.faixa_base.value,
          ...periodoDoForm(),
        }),
      'Projeto atualizado',
    );
    /** @type {HTMLElement} */ (document.activeElement).blur();
    await recarregarBase();
    recarregarPainel();
  });

  $('#btnEncerrar').addEventListener('click', async () => {
    const encerrar = !estado.base.projeto.encerrado;
    if (
      encerrar &&
      !confirm('Encerrar a contagem deste projeto? Ninguém mais conseguirá contar até reabrir.')
    )
      return;
    try {
      await api('PUT', '/api/projetos/' + projetoId, { encerrado: encerrar });
    } catch (err) {
      if (
        err.status === 409 &&
        err.dados.andamento &&
        confirm(
          err.message +
            '\n\nEncerrar mesmo assim? (as contagens em andamento ficam como estão e não entram nos totais)',
        )
      ) {
        await tentar(() =>
          api('PUT', '/api/projetos/' + projetoId, { encerrado: true, forcar: true }),
        );
      } else {
        avisarErro(err);
        return;
      }
    }
    aviso(encerrar ? 'Projeto encerrado' : 'Projeto reaberto', 'ok');
    await recarregarBase();
    recarregarPainel();
  });

  $('#btnExcluir').addEventListener('click', async () => {
    const nome = prompt('Para excluir, digite o nome do projeto:\n' + estado.base.projeto.nome);
    if (nome == null) return;
    await tentar(() => api('DELETE', '/api/projetos/' + projetoId, { confirmar: nome }));
    location.href = '/';
  });
}
