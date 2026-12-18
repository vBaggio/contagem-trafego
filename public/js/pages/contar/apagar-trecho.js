// Diálogo "Apagar trecho": apaga os itens de um trecho do vídeo (de qualquer pessoa).
import { $, $campo, esc } from '../../lib/dom.js';
import { api } from '../../lib/api.js';
import { plural } from '../../lib/format.js';
import { aviso, avisarErro } from '../../components/toast.js';
import { nomeCategoria } from '/domain/categorias.js';
import { fmtHMS, fmtDur } from '/domain/faixas.js';
import {
  estado,
  video,
  sessao,
  inicioDoVideo,
  podeContar,
  contagensAgora,
  sessaoId,
} from './state.js';
import { itensNoIntervalo } from './calculos.js';
import { lerHora } from './trechos.js';
import { renderBarra } from './render.js';
import { salvarTudo, atualizarEstado } from './sync-queue.js';

const segundosDe = texto => (lerHora(texto, inicioDoVideo()) - inicioDoVideo()) / 1000;

function itensNoTrecho() {
  if (!estado.selecaoApagar) return [];
  return itensNoIntervalo(contagensAgora(), estado.selecaoApagar, $campo('#apCategoria').value);
}

function atualizarApagar() {
  let de = segundosDe($campo('#apIni').value),
    ate = segundosDe($campo('#apFim').value);
  if (!isFinite(de) || !isFinite(ate)) return;
  if (ate < de) [de, ate] = [ate, de];
  estado.selecaoApagar = [de, ate];
  const quantidade = itensNoTrecho().length;
  $('#apResumo').textContent =
    `${fmtHMS(inicioDoVideo() + de * 1000)} a ${fmtHMS(inicioDoVideo() + ate * 1000)} (${fmtDur(ate - de)}): ${plural(quantidade, 'item será apagado', 'itens serão apagados')}.`;
  /** @type {HTMLButtonElement} */ ($('#apConfirmar')).disabled = !quantidade;
  $('#apConfirmar').textContent = quantidade
    ? `Apagar ${plural(quantidade, 'item', 'itens')}`
    : 'Nada para apagar';
  renderBarra();
}

export function iniciarApagarTrecho() {
  const dialogo = /** @type {HTMLDialogElement} */ ($('#dlgApagar'));
  // Enter num campo não envia o formulário (nem fecha o diálogo): só os botões agem
  $('#formApagar').addEventListener('submit', e => e.preventDefault());
  $('#btnApagarTrecho').addEventListener('click', () => {
    if (!podeContar()) {
      aviso('Abra a contagem nesta janela para editar', 'erro');
      return;
    }
    video.pause();
    const t = video.currentTime;
    $campo('#apIni').value = fmtHMS(inicioDoVideo() + Math.max(sessao().ini, t - 30) * 1000);
    $campo('#apFim').value = fmtHMS(inicioDoVideo() + t * 1000);
    $('#apCategoria').innerHTML =
      '<option value="">todas as categorias</option>' +
      estado.tipo.categorias
        .map(c => `<option value="${c.id}">só ${esc(nomeCategoria(estado.tipo.id, c))}</option>`)
        .join('');
    atualizarApagar();
    dialogo.show(); // não trava o vídeo: dá para navegar até o início e o fim do trecho
    $('#apIni').focus();
  });
  $('#apIni').addEventListener('change', atualizarApagar);
  $('#apFim').addEventListener('change', atualizarApagar);
  $('#apCategoria').addEventListener('change', atualizarApagar);
  $('#apIniAqui').addEventListener('click', () => {
    $campo('#apIni').value = fmtHMS(inicioDoVideo() + video.currentTime * 1000);
    atualizarApagar();
  });
  $('#apFimAqui').addEventListener('click', () => {
    $campo('#apFim').value = fmtHMS(inicioDoVideo() + video.currentTime * 1000);
    atualizarApagar();
  });
  $('#apCancelar').addEventListener('click', () => dialogo.close());
  // diálogo não modal (o vídeo continua acessível): o navegador não fecha com Esc sozinho
  dialogo.addEventListener('keydown', e => {
    if (e.key === 'Escape') dialogo.close();
  });
  dialogo.addEventListener('close', () => {
    estado.selecaoApagar = null;
    renderBarra();
  });
  $('#apConfirmar').addEventListener('click', async () => {
    const [de, ate] = estado.selecaoApagar;
    const categoria = $campo('#apCategoria').value;
    await salvarTudo();
    try {
      const resposta = await api('POST', `/api/sessoes/${sessaoId}/apagar-trecho`, {
        janela: estado.janela,
        ini: de,
        fim: ate,
        categoria: categoria || null,
      });
      dialogo.close();
      await atualizarEstado();
      aviso(
        `${plural(resposta.apagados, 'item apagado', 'itens apagados')} de ${fmtHMS(inicioDoVideo() + de * 1000)} a ${fmtHMS(inicioDoVideo() + ate * 1000)}`,
        'ok',
      );
    } catch (err) {
      avisarErro(err);
    }
  });
}
