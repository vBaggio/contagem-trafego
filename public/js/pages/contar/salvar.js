// Salvar, reiniciar e descartar a contagem; seguir para o próximo buraco ou vídeo.
import { $, alvo } from '../../lib/dom.js';
import { api } from '../../lib/api.js';
import { plural } from '../../lib/format.js';
import { aviso } from '../../components/toast.js';
import { fmtHMS, fmtDur } from '/domain/faixas.js';
import {
  estado,
  video,
  sessao,
  inicioDoVideo,
  contagensAgora,
  projetoId,
  sessaoId,
} from './state.js';
import { faltando, proximos } from './calculos.js';
import { salvarTudo, atualizarEstado, permitirSaidaSemAviso } from './sync-queue.js';

async function salvar() {
  await salvarTudo();
  if (estado.pendentes.length || estado.coberturaPendente.length) {
    aviso('Ainda há itens sem enviar ao servidor. Verifique a conexão e tente de novo.', 'erro');
    return false;
  }
  const falta = faltando(estado.dados, estado.coberturaPendente);
  const segundos = falta.reduce((total, [a, b]) => total + b - a, 0);
  if (segundos >= 10) {
    const lista =
      falta
        .slice(0, 4)
        .map(
          ([a, b]) => fmtHMS(inicioDoVideo() + a * 1000) + '–' + fmtHMS(inicioDoVideo() + b * 1000),
        )
        .join(', ') + (falta.length > 4 ? '…' : '');
    if (
      !confirm(
        `Faltou assistir ${fmtDur(segundos)} deste trecho (${lista}).\n\nParece que a contagem foi feita pela metade. Salvar mesmo assim?\n\n(O que não foi assistido continua livre para ser contado depois.)`,
      )
    )
      return false;
  }
  // Salvar a contagem de outra pessoa pede confirmação (mesma regra do descarte; ADR 0008)
  const deOutraPessoa = sessao().pessoa_id !== estado.eu.id;
  if (deOutraPessoa && !confirm(`Esta contagem é de ${sessao().pessoa}. Salvar mesmo assim?`)) {
    return false;
  }

  try {
    const resposta = await api('POST', `/api/sessoes/${sessaoId}/salvar`, {
      confirmar_de_outra_pessoa: deOutraPessoa,
    });
    aviso(
      'Contagem salva' +
        (resposta.substituidas
          ? ` (${resposta.substituidas} itens antigos do mesmo horário foram substituídos)`
          : ''),
      'ok',
    );
    estado.mostrarFim = false;
    await atualizarEstado();
    return true;
  } catch (err) {
    aviso(err.message, 'erro');
    return false;
  }
}

async function iniciarNova(videoId, ini, fim, substitui) {
  try {
    const resposta = await api('POST', '/api/sessoes', {
      movimento_id: estado.dados.movimento.id,
      video_id: videoId,
      ini,
      fim,
      substitui,
    });
    location.href = `/contar?projeto=${projetoId}&sessao=${resposta.id}`;
  } catch (err) {
    aviso(err.message, 'erro');
  }
}

async function reiniciar() {
  const quantidade = contagensAgora().length;
  if (
    !confirm(
      `Reiniciar esta contagem?\n\nOs ${quantidade} itens contados e o trecho já assistido serão zerados, e o vídeo volta para o começo do trecho (${fmtHMS(inicioDoVideo() + sessao().ini * 1000)}).` +
        (sessao().status === 'salva'
          ? '\n\nATENÇÃO: esta contagem já está salva — os totais dela também serão zerados.'
          : '') +
        '\n\nOs itens ficam guardados no banco para conferência.',
    )
  )
    return;
  video.pause();
  await salvarTudo();
  try {
    const resposta = await api('POST', `/api/sessoes/${sessaoId}/reiniciar`, {
      janela: estado.janela,
    });
    estado.pendentes = [];
    estado.coberturaPendente = [];
    estado.desfazerDepois.clear();
    estado.mostrarFim = false;
    await atualizarEstado();
    video.currentTime = sessao().ini;
    aviso(
      `Contagem reiniciada (${plural(resposta.zerados, 'item zerado', 'itens zerados')})`,
      'ok',
    );
  } catch (err) {
    aviso(err.message, 'erro');
  }
}

async function descartar() {
  const deOutraPessoa = sessao().pessoa_id !== estado.eu.id;
  if (
    !confirm(
      `Descartar a contagem #${sessaoId} (${contagensAgora().length} itens)?` +
        (deOutraPessoa ? `\n\nATENÇÃO: ela é de ${sessao().pessoa}.` : '') +
        '\n\nEla deixa de valer nos totais (fica guardada para conferência).',
    )
  )
    return;
  try {
    await api('POST', `/api/sessoes/${sessaoId}/descartar`, {
      confirmar_de_outra_pessoa: deOutraPessoa,
    });
    permitirSaidaSemAviso();
    location.href = `/projeto?id=${projetoId}#contagens`;
  } catch (err) {
    aviso(err.message, 'erro');
  }
}

export function iniciarSalvar() {
  // botões do aviso: salvar, contar o próximo buraco ou continuar no vídeo seguinte
  $('#avisoSessao').addEventListener('click', async e => {
    const botao = alvo(e, '[data-prox]');
    if (!botao) return;
    const { buraco, prox } = proximos(estado.dados);
    if (botao.dataset.prox === 'salvar') {
      await salvar();
      return;
    }
    if (botao.dataset.salvar && !(await salvar())) return;
    if (botao.dataset.prox === 'buraco' && buraco)
      await iniciarNova(estado.dados.video.id, buraco[0], buraco[1], false);
    if (botao.dataset.prox === 'video' && prox)
      await iniciarNova(prox.id, prox.ini, prox.fim, sessao().substitui);
  });
  $('#btnSalvar').addEventListener('click', salvar);
  $('#btnReiniciar').addEventListener('click', reiniciar);
  $('#btnDescartar').addEventListener('click', descartar);
}
