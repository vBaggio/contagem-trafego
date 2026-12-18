// Botão "Escolher pasta…" ao lado do campo de pasta dos vídeos.
import { api } from '../lib/api.js';
import { ic } from '../lib/icons.js';
import { aviso } from './toast.js';

// Dados do servidor: se este navegador está no próprio computador do servidor e os endereços na rede
let infoServidor = null;
export async function dadosServidor() {
  if (!infoServidor) infoServidor = await api('GET', '/api/servidor');
  return infoServidor;
}

// A janela "Selecionar pasta" do Windows abre no computador do servidor, então o botão só aparece
// para quem está nele; quem acessa pela rede continua digitando (ou colando) o caminho.
export async function prepararCampoPasta(campo, aoEscolher) {
  let servidor = {};
  try {
    servidor = await dadosServidor();
  } catch {
    /* sem o botão */
  }
  if (!servidor.escolher_pasta) return;
  const botao = document.createElement('button');
  botao.type = 'button';
  botao.className = 'btn-pasta';
  botao.innerHTML = ic('pasta') + 'Escolher pasta…';
  campo.insertAdjacentElement('afterend', botao);
  botao.addEventListener('click', async () => {
    const textoAntes = botao.innerHTML;
    botao.disabled = true;
    botao.textContent = 'Escolha na janela que abriu…';
    try {
      const resposta = await api(
        'POST',
        '/api/escolher-pasta',
        { inicial: campo.value },
        {
          timeoutMs: null, // espera a pessoa escolher na janela do Windows
        },
      );
      if (resposta.pasta) {
        campo.value = resposta.pasta;
        if (aoEscolher) await aoEscolher(resposta.pasta);
      }
    } catch (e) {
      aviso(e.message, 'erro');
    } finally {
      botao.disabled = false;
      botao.innerHTML = textoAntes;
    }
  });
}
