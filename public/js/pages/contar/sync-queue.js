// Fila de envio ao servidor: contagens e trechos assistidos pendentes, reenvio, presença
// (quem está com a contagem aberta) e liberação ao sair da página.
import { $ } from '../../lib/dom.js';
import { api, enviarAoSair } from '../../lib/api.js';
import { repetir } from '../../lib/polling.js';
import { aviso, avisarErro } from '../../components/toast.js';
import { juntar } from '/domain/faixas.js';
import { estado, video, sessaoId } from './state.js';
import { render, renderTopo, atualizarRelogio, piscar } from './render.js';

const INTERVALO_COBERTURA_MS = 2000;
const INTERVALO_REENVIO_MS = 4000;
const INTERVALO_SINAL_MS = 10000;
const INTERVALO_ESTADO_MS = 6000;

// Conta as mudanças que esta tela fez em estado.dados (item confirmado, desfeito, cobertura).
// Uma resposta de /estado pedida antes de uma mudança dessas está velha: se fosse aplicada,
// apagaria da tela o que acabou de ser confirmado (ou traria de volta o que foi desfeito).
let mudancasLocais = 0;

export function marcarMudancaLocal() {
  mudancasLocais++;
}

// Mostra se está tudo salvo, enviando ou sem conexão
export function marcarSync() {
  const quantidade = estado.pendentes.length + (estado.coberturaPendente.length ? 1 : 0);
  const aviso = $('#sync');
  if (estado.falhas > 0) {
    aviso.className = 'sync erro';
    aviso.textContent = '✖ sem conexão com o servidor — guardando aqui e tentando de novo';
  } else if (quantidade) {
    aviso.className = 'sync';
    aviso.textContent = '⏳ enviando…';
  } else {
    aviso.className = 'sync';
    aviso.textContent = '✔ tudo salvo no servidor';
  }
}

// Pede ao servidor para esta janela ser a que conta (forcar = tomar de outra janela sua)
export async function abrir(forcar = false) {
  if (!estado.dados.pode_editar) {
    estado.presencaOk = false;
    renderTopo();
    return;
  }
  try {
    await api('POST', `/api/sessoes/${sessaoId}/abrir`, { janela: estado.janela, forcar });
    estado.presencaOk = true;
    estado.abertaPor = null;
  } catch (err) {
    estado.presencaOk = false;
    estado.abertaPor = (err.dados && err.dados.aberta_por) || null;
    if (!(err.status === 409 && err.dados.outra_janela)) avisarErro(err);
  }
  renderTopo();
  atualizarRelogio();
}

export async function enviarContagem(item) {
  const { eu } = estado;
  item.enviando = true;
  try {
    await api('POST', `/api/sessoes/${sessaoId}/contagens`, {
      janela: estado.janela,
      id: item.id,
      t: item.t,
      categoria: item.categoria,
      estimado: item.estimado ? 1 : 0,
    });
    estado.falhas = 0;
    marcarMudancaLocal();
    estado.pendentes = estado.pendentes.filter(p => p.id !== item.id);
    estado.dados.contagens.push({
      id: item.id,
      t: item.t,
      categoria: item.categoria,
      pessoa_id: eu.id,
      pessoa: eu.nome,
      criado_em: item.criado_em,
      estimado: item.estimado ? 1 : 0,
    });
    if (estado.desfazerDepois.has(item.id)) {
      estado.desfazerDepois.delete(item.id);
      estado.dados.contagens = estado.dados.contagens.filter(c => c.id !== item.id);
      api('DELETE', '/api/contagens/' + item.id).catch(() =>
        aviso('Não consegui desfazer no servidor', 'erro'),
      );
    }
  } catch (err) {
    item.enviando = false;
    if (err.status && err.status < 500) {
      // recusada pelo servidor (trecho já contado, fora do trecho, janela trocada…)
      estado.pendentes = estado.pendentes.filter(p => p.id !== item.id);
      piscar(item.categoria, 'recusa');
      avisarErro(err);
      if (err.dados.sem_presenca) {
        estado.presencaOk = false;
        renderTopo();
      }
    } else {
      estado.falhas++;
    }
  }
  marcarSync();
  render();
}

export async function enviarCobertura() {
  if (!estado.coberturaPendente.length || !estado.presencaOk) return;
  const lote = estado.coberturaPendente;
  estado.coberturaPendente = [];
  try {
    await api('POST', `/api/sessoes/${sessaoId}/coberturas`, {
      janela: estado.janela,
      trechos: lote,
    });
    marcarMudancaLocal();
    estado.dados.coberturas = juntar([...estado.dados.coberturas, ...lote], 0.6);
    estado.falhas = 0;
  } catch (err) {
    if (err.status && err.status < 500) {
      if (err.dados.sem_presenca) {
        estado.presencaOk = false;
        renderTopo();
      }
    } else {
      estado.coberturaPendente = juntar([...lote, ...estado.coberturaPendente]);
      estado.falhas++;
    }
  }
  marcarSync();
}

// Busca o estado atual no servidor (o que os outros contaram) e redesenha
export async function atualizarEstado() {
  const mudancasAntes = mudancasLocais;
  const novo = await api(
    'GET',
    `/api/sessoes/${sessaoId}/estado?janela=${encodeURIComponent(estado.janela)}`,
  );
  // Chegou depois de algo que esta tela mudou: descarta, o próximo ciclo traz a versão certa
  if (mudancasLocais !== mudancasAntes) return;
  estado.dados = novo;
  if (estado.presencaOk && novo.presenca && !novo.presenca.minha) {
    estado.presencaOk = false;
  }
  renderTopo();
  render();
}

// Envia tudo o que está pendente (antes de salvar, apagar trecho, trocar de contagem…)
// Envia o que falta. Itens que o ciclo automático já está enviando não são reenviados: espera
// por eles (até ~5 s), para quem chama não confundir "a caminho" com "não enviado".
export async function salvarTudo() {
  for (const pendente of estado.pendentes.filter(x => !x.enviando)) await enviarContagem(pendente);
  await enviarCobertura();
  for (let i = 0; i < 25 && estado.pendentes.some(x => x.enviando); i++) {
    await new Promise(pronto => setTimeout(pronto, 200));
  }
}

let saidaDeliberada = false;

// A pessoa decidiu sair descartando o que está pendente (ex.: descartar a contagem inteira)
export function permitirSaidaSemAviso() {
  saidaDeliberada = true;
}

// Há algo contado/assistido que o servidor ainda não recebeu?
export function temPendenciasDeEnvio() {
  if (saidaDeliberada) return false;

  return estado.pendentes.length > 0 || (estado.coberturaPendente.length > 0 && estado.presencaOk);
}

// Intervalos de reenvio e sinal de presença, e a liberação ao fechar a página
export function iniciarCicloDeEnvio() {
  // Contagens pendentes só existem na memória desta aba: pede confirmação antes de perdê-las.
  // Depois de salvar (ou com tudo enviado) não há pendência e a saída segue sem aviso.
  window.addEventListener('beforeunload', evento => {
    if (!temPendenciasDeEnvio()) return;

    evento.preventDefault();
    evento.returnValue = '';
  });
  window.addEventListener('pagehide', () => {
    if (estado.coberturaPendente.length && estado.presencaOk)
      enviarAoSair(`/api/sessoes/${sessaoId}/coberturas`, {
        janela: estado.janela,
        trechos: estado.coberturaPendente,
      });
    enviarAoSair('/api/presencas/liberar', { janela: estado.janela });
  });
  setInterval(enviarCobertura, INTERVALO_COBERTURA_MS);
  setInterval(() => {
    for (const pendente of estado.pendentes.filter(x => !x.enviando)) enviarContagem(pendente);
  }, INTERVALO_REENVIO_MS);
  setInterval(async () => {
    if (!estado.dados.pode_editar) return;
    try {
      const resposta = await api('POST', '/api/presencas/sinal', {
        janela: estado.janela,
        posicao: video.currentTime,
      });
      estado.falhas = 0;
      if (!resposta.ok && estado.presencaOk) await abrir(false);
    } catch {
      estado.falhas++;
    }
    marcarSync();
  }, INTERVALO_SINAL_MS);
  repetir(atualizarEstado, INTERVALO_ESTADO_MS);
}
