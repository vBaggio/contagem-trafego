// Lista de atividade do projeto, separada por dia.
import { esc } from '../lib/dom.js';
import { quando, diaRelativo } from '../lib/format.js';
import { ic } from '../lib/icons.js';
import { avatar } from './avatar.js';

// comProjeto = mostra o nome do projeto
export function htmlFeed(eventos, comProjeto = false) {
  if (!eventos.length) return '<li class="vazio-feed">Nada por aqui ainda.</li>';
  let diaAtual = null,
    html = '';
  for (const evento of eventos) {
    const dia = diaRelativo(evento.criado_em);
    if (dia !== diaAtual) {
      html += `<li class="dia">${dia}</li>`;
      diaAtual = dia;
    }
    const quem = evento.pessoa
      ? avatar(evento.pessoa)
      : `<span class="avatar p sistema" title="Sistema">${ic('sistema', 12)}</span>`;
    html += `<li>${quem}<span class="txt" title="${esc((evento.pessoa || 'Sistema') + ' ' + evento.texto)}"><b>${esc(evento.pessoa || 'Sistema')}</b> ${esc(evento.texto)}${comProjeto && evento.projeto ? ` <a href="/projeto?id=${evento.projeto_id}" class="muted">· ${esc(evento.projeto)}</a>` : ''}</span><span class="q" title="${new Date(evento.criado_em).toLocaleString('pt-BR')}">${quando(evento.criado_em)}</span></li>`;
  }
  return html;
}
