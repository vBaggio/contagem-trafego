// Lista "contando agora": quem está com uma contagem aberta, com link para entrar nela.
import { avatar } from './avatar.js';

/**
 * @param {any[]} contando Itens de `contando` da API (visão geral ou painel do projeto).
 * @param {(c: any) => { href: string, titulo: string, detalhe: string }} descrever
 *   Link, título (HTML já escapado) e linha de detalhe (HTML já escapado) de cada item.
 * @returns {string}
 */
export function htmlContandoAgora(contando, descrever) {
  if (!contando.length) return '<div class="vazio-mini">Ninguém contando neste momento.</div>';

  return contando
    .map(c => {
      const { href, titulo, detalhe } = descrever(c);

      return `
    <a class="item" href="${href}">
      ${avatar(c.pessoa, false)}
      <div class="det">${titulo}
        <small>${detalhe}</small></div>
      <span class="selo vivo">ao vivo</span>
    </a>`;
    })
    .join('');
}
