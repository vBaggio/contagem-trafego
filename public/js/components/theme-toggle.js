// Botão do topo que alterna entre o tema claro e o escuro. A escolha fica guardada neste
// navegador; sem escolha, vale o tema do sistema. O CSS lê <html data-tema> (css/base.css).
import { ic } from '../lib/icons.js';
import { armazenamentoLocal } from '../lib/storage.js';

const CHAVE_TEMA = 'contagem.tema';

const temaDoSistema = window.matchMedia('(prefers-color-scheme: dark)');

/** @returns {'claro' | 'escuro'} */
function temaAtual() {
  const escolhido = document.documentElement.dataset.tema;
  if (escolhido === 'claro' || escolhido === 'escuro') return escolhido;

  return temaDoSistema.matches ? 'escuro' : 'claro';
}

/** @param {HTMLElement} lugar onde o botão entra (antes da pessoa, no topo) */
export function montarBotaoTema(lugar) {
  const botao = document.createElement('button');
  botao.type = 'button';
  botao.className = 'btn-topo';
  lugar.before(botao);

  function desenhar() {
    // O ícone mostra para onde o clique leva: sol no escuro, lua no claro
    const proximo = temaAtual() === 'escuro' ? 'claro' : 'escuro';
    const texto = proximo === 'claro' ? 'Usar o tema claro' : 'Usar o tema escuro';

    botao.innerHTML = ic(proximo === 'claro' ? 'sol' : 'lua', 18);
    botao.title = texto;
    botao.setAttribute('aria-label', texto);
  }

  botao.addEventListener('click', () => {
    const novo = temaAtual() === 'escuro' ? 'claro' : 'escuro';
    document.documentElement.dataset.tema = novo;
    armazenamentoLocal.guardar(CHAVE_TEMA, novo);
    desenhar();
  });

  // Sem escolha guardada, o ícone acompanha o sistema se ele trocar de tema com a página aberta
  temaDoSistema.addEventListener('change', desenhar);

  desenhar();
}
