// "Quem está contando?": diálogo de nome, entrada da pessoa e troca de pessoa.
import { esc } from './dom.js';
import { api } from './api.js';
import { pessoa, guardarPessoa, definirOrdemCores } from './person.js';

function pedirNome(atual) {
  return new Promise(resolve => {
    const dialogo = document.createElement('dialog');
    dialogo.className = 'dlg-nome';
    dialogo.innerHTML = `
      <form method="dialog">
        <h2>Quem está contando?</h2>
        <p class="muted">Seu nome fica registrado em cada contagem que você fizer.</p>
        <input name="nome" required minlength="2" maxlength="40" placeholder="Seu nome" aria-label="Seu nome" autocomplete="name" value="${esc(atual || '')}">
        <p class="erro-form" hidden></p>
        <div class="dlg-acoes"><button class="primario" type="submit">Entrar</button></div>
      </form>`;
    document.body.appendChild(dialogo);
    dialogo.addEventListener('cancel', e => {
      if (!pessoa()) e.preventDefault();
    });
    dialogo.querySelector('form').addEventListener('submit', async e => {
      e.preventDefault();
      const nome = dialogo.querySelector('input').value.trim();
      try {
        const nova = await api('POST', '/api/pessoas', { nome });
        guardarPessoa(nova);
        dialogo.close();
        dialogo.remove();
        resolve(nova);
      } catch (err) {
        const mensagem = /** @type {HTMLElement} */ (dialogo.querySelector('.erro-form'));
        mensagem.textContent = err.message;
        mensagem.hidden = false;
      }
    });
    dialogo.showModal();
  });
}

async function carregarCores() {
  try {
    definirOrdemCores(await api('GET', '/api/pessoas/cores'));
  } catch {
    /* fica com a cor pelo nome */
  }
}

export async function garantirPessoa() {
  const guardada = pessoa();
  if (guardada) {
    try {
      // o nome pode ter mudado no servidor (ex.: correção de acento): atualiza o guardado aqui
      const doServidor = await api('GET', '/api/pessoas/eu');
      if (doServidor && doServidor.nome && doServidor.nome !== guardada.nome) {
        guardada.nome = doServidor.nome;
        try {
          guardarPessoa(guardada);
        } catch {
          // ignorado de propósito
        }
      }
      await carregarCores();
      return guardada;
    } catch (e) {
      if (e.status !== 401) return guardada;
    }
  }
  const nova = await pedirNome(guardada && guardada.nome);
  await carregarCores();
  return nova;
}

export async function trocarPessoa() {
  const atual = pessoa();
  await pedirNome(atual && atual.nome);
  location.reload();
}
