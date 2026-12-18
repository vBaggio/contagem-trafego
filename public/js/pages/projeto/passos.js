// Primeiros passos de um projeto novo: some quando tudo estiver pronto.
import { $, esc } from '../../lib/dom.js';
import { plural } from '../../lib/format.js';
import { ic } from '../../lib/icons.js';
import { estado, projetoId } from './state.js';

export function renderPassos() {
  const { base, painel } = estado;
  const caixa = $('#passos');
  if (!base) return;
  const contou = painel ? painel.sessoes.length > 0 : null;
  const passos = [
    {
      feito: base.videos.length > 0,
      aba: 'videos',
      tit: 'Vídeos',
      txt: base.videos.length
        ? plural(base.videos.length, 'vídeo lido', 'vídeos lidos')
        : 'Escolha a pasta dos vídeos',
    },
    {
      feito: base.movimentos.length > 0,
      aba: 'movimentos',
      tit: 'Origens e destinos',
      txt: base.movimentos.length
        ? plural(base.movimentos.length, 'movimento', 'movimentos')
        : 'Cadastre de onde vêm e para onde vão',
    },
    { feito: null, aba: 'config', tit: 'Período', txt: 'Confira o horário da contagem (opcional)' },
    {
      feito: !!contou,
      href: '/contar?projeto=' + projetoId,
      tit: 'Contar',
      txt: contou ? 'Contagem começada' : 'Comece a primeira contagem',
    },
  ];
  const pronto = passos.every(passo => passo.feito !== false);
  caixa.hidden = pronto || contou === null || base.projeto.encerrado;
  if (caixa.hidden) return;
  const proximo = passos.find(passo => passo.feito === false);
  caixa.innerHTML = `<div class="cab"><h2>${ic('lista')}Primeiros passos</h2><span class="muted pequeno">Some quando o projeto estiver pronto para contar</span></div>
    <ol class="passos">${passos
      .map(
        (passo, k) => `<li class="${passo.feito ? 'feito' : passo === proximo ? 'proximo' : ''}">
      <a href="${passo.href || '#' + passo.aba}"><span class="passo-n">${passo.feito ? ic('check', 14) : k + 1}</span><span><b>${passo.tit}</b><small>${esc(passo.txt)}</small></span></a></li>`,
      )
      .join('')}</ol>`;
}
