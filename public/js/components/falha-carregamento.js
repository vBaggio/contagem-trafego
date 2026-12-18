// Carregamento inicial de uma página, com mensagem amigável (e "Tentar de novo") se falhar.
import { esc } from '../lib/dom.js';

/**
 * Texto para a pessoa: o erro do servidor já vem em português; falha de rede
 * (`TypeError: Failed to fetch`) não, então vira uma explicação própria.
 * @param {Error & { status?: number }} erro
 */
function descreverFalha(erro) {
  if (erro.status === 404) {
    return {
      titulo: 'Não encontrei o que você pediu',
      detalhe: 'Este projeto ou esta contagem não existe mais (ou o endereço está incompleto).',
      podeTentarDeNovo: false,
    };
  }

  if (erro.status) {
    return { titulo: 'O servidor não conseguiu abrir esta página', detalhe: erro.message };
  }

  return {
    titulo: 'Não consegui falar com o servidor',
    detalhe:
      'Confira se o programa Contagem de Tráfego continua aberto no computador que o hospeda e se a rede está funcionando.',
  };
}

/**
 * Troca o conteúdo da página por um cartão de erro com "Tentar de novo".
 * @param {Error & { status?: number }} erro
 */
function mostrarFalha(erro) {
  const { titulo, detalhe, podeTentarDeNovo = true } = descreverFalha(erro);
  const principal = document.querySelector('main') || document.body;
  const cartao = document.createElement('section');

  cartao.className = 'cartao falha-carga';
  cartao.setAttribute('role', 'alert');
  cartao.innerHTML = `
    <h2>${esc(titulo)}</h2>
    <p class="muted">${esc(detalhe)}</p>
    <div class="falha-carga-acoes">
      ${podeTentarDeNovo ? '<button class="primario" type="button">Tentar de novo</button>' : ''}
      <a href="/">Ir para a visão geral</a>
    </div>`;

  cartao.querySelector('button')?.addEventListener('click', () => location.reload());
  principal.replaceChildren(cartao);
  /** @type {HTMLElement} */ (cartao.querySelector('button, a')).focus();
}

/**
 * Roda o carregamento inicial da página. Se falhar, mostra a mensagem e devolve `false`
 * (quem chamou não deve ligar mais nada); "Tentar de novo" recarrega a página inteira.
 * @param {() => Promise<void>} iniciar
 * @returns {Promise<boolean>}
 */
export async function iniciarPagina(iniciar) {
  try {
    await iniciar();

    return true;
  } catch (erro) {
    console.error(erro);
    mostrarFalha(erro);

    return false;
  }
}
