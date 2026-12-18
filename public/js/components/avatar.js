import { esc } from '../lib/dom.js';
import { corPessoa, iniciais } from '../lib/person.js';

export function avatar(nome, pequeno = true) {
  return `<span class="avatar${pequeno ? ' p' : ''}" style="--cor:${corPessoa(nome)}" title="${esc(nome)}">${esc(iniciais(nome))}</span>`;
}
