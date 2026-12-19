// Aba Configurações: dados do projeto, encerrar e excluir.
import { $, $form, editando } from '../../lib/dom.js';
import { api } from '../../lib/api.js';
import { aviso, avisarErro } from '../../components/toast.js';
import { estado, projetoId } from './state.js';
import { tentar } from '../../components/tentar.js';

export function renderConfig() {
  const formulario = $form('#formConfig');
  if (editando(formulario)) return;
  const projeto = estado.base.projeto;
  formulario.nome.value = projeto.nome;
  formulario.local.value = projeto.local || '';
  formulario.obs.value = projeto.obs || '';
}

export function iniciarConfig({ recarregarBase, recarregarPainel }) {
  $('#formConfig').addEventListener('submit', async e => {
    e.preventDefault();
    const formulario = $form('#formConfig');
    await tentar(
      () =>
        api('PUT', '/api/projetos/' + projetoId, {
          nome: formulario.nome.value,
          local: formulario.local.value,
          obs: formulario.obs.value,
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
