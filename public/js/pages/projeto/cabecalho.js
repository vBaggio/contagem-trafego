import { $, esc } from '../../lib/dom.js';
import { ic } from '../../lib/icons.js';
import { estado, projetoId } from './state.js';

export function renderCabecalho() {
  const { base } = estado;
  const projeto = base.projeto;
  document.title = projeto.nome + ' · Contagem de Tráfego';
  $('#nomeProjeto').textContent = projeto.nome;
  $('#subProjeto').innerHTML = [
    projeto.local && esc(projeto.local),
    projeto.encerrado
      ? '<span class="selo encerrado">Encerrado</span>'
      : '<span class="selo ativo">Em contagem</span>',
  ]
    .filter(Boolean)
    .join(' · ');
  $('#btnContar').setAttribute('href', '/contar?projeto=' + projetoId);
  $('#btnContar').hidden = !!projeto.encerrado;
  $('#btnExportar').setAttribute('href', `/api/projetos/${projetoId}/exportar`);
  $('#btnEncerrar').innerHTML = projeto.encerrado
    ? ic('aberto') + 'Reabrir para contagem'
    : ic('cadeado') + 'Encerrar contagem';
  $('#avisoEncerrado').hidden = !projeto.encerrado;
  $('#contMov').textContent = base.movimentos.length;
  $('#contVid').textContent = base.videos.length;
}
