// Botão discreto no topo com o endereço para outros computadores da rede abrirem o programa.
import { esc } from '../lib/dom.js';
import { ic } from '../lib/icons.js';
import { dadosServidor } from './folder-field.js';
import { aviso } from './toast.js';

/** @param {HTMLElement} lugar onde o botão entra (antes da pessoa, no topo) */
export function montarConviteRede(lugar) {
  const caixa = document.createElement('div');
  caixa.className = 'convite-rede';
  caixa.innerHTML = `
    <button type="button" class="btn-topo btn-rede" aria-haspopup="true" aria-expanded="false"
      title="Endereço para conectar pela rede">${ic('rede', 18)}</button>
    <div class="painel-rede" role="dialog" aria-label="Conectar pela rede" hidden></div>`;

  lugar.before(caixa);

  const botao = /** @type {HTMLButtonElement} */ (caixa.querySelector('.btn-rede'));
  const painel = /** @type {HTMLElement} */ (caixa.querySelector('.painel-rede'));

  botao.addEventListener('click', () => (painel.hidden ? abrir() : fechar()));

  painel.addEventListener('click', evento => {
    const copiar = /** @type {HTMLElement} */ (evento.target).closest('[data-copiar]');
    if (copiar) copiarEndereco(/** @type {HTMLElement} */ (copiar).dataset.copiar);
  });

  // Fecha ao clicar fora ou com Esc
  document.addEventListener('click', evento => {
    if (!painel.hidden && !caixa.contains(/** @type {Node} */ (evento.target))) fechar();
  });

  document.addEventListener('keydown', evento => {
    if (evento.key === 'Escape' && !painel.hidden) fechar();
  });

  async function abrir() {
    painel.innerHTML = '<div class="muted pequeno">Carregando…</div>';
    painel.hidden = false;
    botao.setAttribute('aria-expanded', 'true');

    try {
      const servidor = await dadosServidor();
      painel.innerHTML = conteudo(servidor.enderecos || []);
    } catch {
      painel.innerHTML = '<div class="muted pequeno">Não consegui consultar o servidor.</div>';
    }
  }

  function fechar() {
    painel.hidden = true;
    botao.setAttribute('aria-expanded', 'false');
  }
}

/** @param {string[]} enderecos */
function conteudo(enderecos) {
  if (!enderecos.length) {
    return `
      <div class="tit-rede">Conectar pela rede</div>
      <div class="muted pequeno">Nenhuma rede local encontrada neste computador: por enquanto só ele acessa o programa.</div>`;
  }

  const linhas = enderecos
    .map(
      endereco => `
        <div class="linha-rede">
          <code>${esc(endereco)}</code>
          <button type="button" class="mini" data-copiar="${esc(endereco)}">Copiar</button>
        </div>`,
    )
    .join('');

  return `
    <div class="tit-rede">Conectar pela rede</div>
    <div class="muted pequeno">Nos outros computadores da mesma rede (Wi-Fi ou cabo), abra no navegador:</div>
    ${linhas}
    <div class="muted pequeno dica-rede">Se não abrir, o firewall do Windows deste computador precisa permitir o programa em redes privadas.</div>`;
}

/** @param {string} endereco */
async function copiarEndereco(endereco) {
  // A área de transferência moderna só existe em contexto seguro (localhost); pela rede, usa o modo antigo
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(endereco);
    } else {
      copiarComTextoSelecionado(endereco);
    }

    aviso('Endereço copiado');
  } catch {
    aviso('Não consegui copiar: selecione o endereço e copie à mão', 'erro');
  }
}

/** @param {string} texto */
function copiarComTextoSelecionado(texto) {
  const campo = document.createElement('textarea');
  campo.value = texto;
  campo.setAttribute('readonly', '');
  campo.style.position = 'fixed';
  campo.style.opacity = '0';
  document.body.appendChild(campo);
  campo.select();

  const copiou = document.execCommand('copy');
  campo.remove();

  if (!copiou) throw new Error('cópia recusada');
}
