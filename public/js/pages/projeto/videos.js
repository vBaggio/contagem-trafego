// Aba Vídeos: pasta, leitura dos vídeos, tabela de vídeos e ajustes de horário.
import { $, $form, esc, editando, alvo } from '../../lib/dom.js';
import { plural } from '../../lib/format.js';
import { ic } from '../../lib/icons.js';
import { armazenamentoDaAba } from '../../lib/storage.js';
import { api, TIMEOUT_LEITURA_PASTA_MS } from '../../lib/api.js';
import { aviso, avisarErro } from '../../components/toast.js';
import { prepararCampoPasta } from '../../components/folder-field.js';
import { fmtHMS, fmtData, fmtDur } from '/domain/faixas.js';
import { estado, projetoId } from './state.js';
import { tentar } from '../../components/tentar.js';
import { camera, CAMERAS } from './cameras.js';
import { renderLinhaVideos } from './linha-cameras.js';
import { assistir, iniciarPlayerDialogo } from './player-dialogo.js';

// Seletor do fuso do horário gravado no arquivo; só quando o horário veio do arquivo
function htmlSeletorMetaUtc(video, projeto) {
  if (video.inicio_meta == null || video.inicio_nome != null) return '';

  return `<select class="mini" data-campo="meta_utc" title="O horário gravado no arquivo está em…">
          <option value="" ${video.meta_utc == null ? 'selected' : ''}>padrão (${projeto.meta_utc ? 'UTC' : 'hora local'})</option>
          <option value="1" ${video.meta_utc === 1 ? 'selected' : ''}>UTC</option>
          <option value="0" ${video.meta_utc === 0 ? 'selected' : ''}>hora local</option></select>`;
}

// Codec e resolução, com o selo de H.265 (que nem todo navegador toca)
function htmlImagemDoVideo(video) {
  const hevc = /hevc|h265/i.test(video.codec || '');
  const codec = video.codec
    ? esc(video.codec) + (video.largura ? ' · ' + video.largura + '×' + video.altura : '')
    : '—';

  return `${codec}${hevc ? ' <span class="selo andamento" title="H.265 pode não tocar em todos os navegadores">H.265</span>' : ''}`;
}

function htmlAcoesDoVideo(video) {
  const textoProblema = video.problema
    ? 'Marcado com problema — clique para tirar a marca'
    : 'Marcar como vídeo com problema (não dá para assistir direito)';

  return `<div class="acoes-linha">
        <button class="btn-ic" data-acao="assistir" title="Assistir o vídeo" aria-label="Assistir o vídeo">${ic('play')}</button>
        <button class="btn-ic${video.problema ? ' ativo-prob' : ''}" data-acao="problema" title="${textoProblema}" aria-label="${textoProblema}" aria-pressed="${video.problema ? 'true' : 'false'}">${ic('bandeira')}</button>
        <button class="btn-ic perigo-suave" data-acao="remover" title="Tirar da lista (o arquivo não é apagado)" aria-label="Tirar da lista (o arquivo não é apagado)">${ic('lixeira')}</button>
      </div>`;
}

function htmlLinhaVideo(video) {
  const projeto = estado.base.projeto;
  const tipoCamera = CAMERAS[camera(video)];
  return `<tr data-video="${video.id}"${video.problema ? ' class="video-problema"' : ''}>
      <td><div class="vid-nome"><span class="cam-ic cam-${camera(video)}" title="${tipoCamera.nome}">${ic(tipoCamera.ic, 15)}</span><div><button type="button" class="link-video" data-acao="assistir" title="Assistir">${esc(video.nome)}</button>${video.problema ? `<div class="selo-prob">${ic('alerta', 12)} ${esc(video.problema)}</div>` : ''}</div></div></td>
      <td><input type="time" step="1" data-campo="inicio" value="${video.inicio != null ? fmtHMS(video.inicio) : ''}" title="${video.inicio != null ? fmtData(video.inicio) : 'sem horário'}"></td>
      <td class="num">${video.fim != null ? fmtHMS(video.fim) : '—'}</td>
      <td class="n">${video.duracao ? fmtDur(video.duracao) : '—'}</td>
      <td><div class="origem-hora"><span>${esc(video.origem)}</span>
        ${video.inicio_manual != null ? `<button class="btn-ic" data-acao="voltar" title="Voltar ao horário automático" aria-label="Voltar ao horário automático">${ic('recarregar', 14)}</button>` : ''}
        ${htmlSeletorMetaUtc(video, projeto)}</div></td>
      <td class="muted">${htmlImagemDoVideo(video)}</td>
      <td>${htmlAcoesDoVideo(video)}</td></tr>`;
}

export function renderVideos() {
  const { base } = estado;
  const formulario = $form('#formPasta');
  if (!editando(formulario)) formulario.pasta.value = base.projeto.pasta_videos || '';
  renderLinhaVideos();
  const caixa = $('#tabelaVideos');
  if (editando(caixa)) return;
  if (!base.videos.length) {
    caixa.innerHTML = `<div class="vazio">${ic('pasta', 28)}<p>Nenhum vídeo ainda. Informe a pasta acima e clique em <b>Ler vídeos da pasta</b>.</p></div>`;
    return;
  }
  caixa.innerHTML =
    '<table class="tab-videos"><thead><tr><th>Vídeo</th><th>Início</th><th>Fim</th><th class="n">Duração</th><th title="O início de cada vídeo vale, nesta ordem: o ajuste feito à mão, a data e hora no nome do arquivo (celulares: 20261016_163831.mp4) e o horário gravado no arquivo (drones DJI gravam a hora local)">Horário veio de</th><th>Imagem</th><th class="n">Ações</th></tr></thead><tbody>' +
    base.videos.map(htmlLinhaVideo).join('') +
    '</tbody></table>';
}

function mostrarLeitura(leitura) {
  const caixa = $('#resultadoPasta');
  if (leitura.erro) {
    caixa.innerHTML = `<div class="aviso-caixa vermelho" style="margin:12px 0 0">${esc(leitura.erro)}</div>`;
    return;
  }
  caixa.innerHTML =
    `<div class="aviso-caixa verde" style="margin:12px 0 0">${plural(leitura.novos, 'vídeo novo', 'vídeos novos')}, ${plural(leitura.atualizados, 'atualizado', 'atualizados')}${leitura.movidos ? ` (${plural(leitura.movidos, 'encontrado na pasta nova', 'encontrados na pasta nova')}, as contagens continuam ligadas a ${leitura.movidos > 1 ? 'eles' : 'ele'})` : ''}.</div>` +
    [...leitura.avisos, ...leitura.erros]
      .map(texto => `<div class="aviso-caixa amarelo" style="margin:8px 0 0">${esc(texto)}</div>`)
      .join('');
}

// Marcar ou tirar a marca de "vídeo com problema"
async function alternarProblema(id) {
  const video = estado.base.videos.find(x => x.id === Number(id));
  if (video.problema) {
    await tentar(
      () => api('PUT', '/api/videos/' + id, { problema: null }),
      video.nome + ' sem problema',
    );
    return true;
  }
  const texto = prompt(
    `O que há de errado com ${video.nome}?\n\nEle deixa de ser oferecido para contar, e o que já foi contado nele aparece em "O que falta contar" para recontar com outro vídeo.`,
    'não dá para assistir direito',
  );
  if (texto == null) return false;
  await tentar(
    () => api('PUT', '/api/videos/' + id, { problema: texto }),
    video.nome + ' marcado com problema',
  );
  return true;
}

// Novo horário de início digitado na tabela (hh:mm:ss), na data do próprio vídeo
async function ajustarInicio(video, texto) {
  const [horas, minutos, segundos] = texto.split(':').map(Number);
  const referencia = new Date(video.inicio ?? Date.now());
  await api('PUT', '/api/videos/' + video.id, {
    inicio_manual: Date.UTC(
      referencia.getUTCFullYear(),
      referencia.getUTCMonth(),
      referencia.getUTCDate(),
      horas,
      minutos,
      segundos || 0,
    ),
  });
  aviso('Início de ' + video.nome + ' ajustado', 'ok');
}

export function iniciarVideos({ recarregarBase, recarregarPainel }) {
  iniciarPlayerDialogo();

  $('#linhaVideos').addEventListener('click', e => {
    const botao = alvo(e, '[data-ir]');
    if (botao) assistir(botao.dataset.ir);
  });

  async function lerPasta(pasta) {
    const botao = /** @type {HTMLButtonElement} */ ($('#formPasta button[type=submit]'));
    botao.disabled = true;
    botao.textContent = 'Lendo…';
    try {
      mostrarLeitura(
        await api(
          'POST',
          `/api/projetos/${projetoId}/videos/ler-pasta`,
          { pasta },
          { timeoutMs: TIMEOUT_LEITURA_PASTA_MS },
        ),
      );
      await recarregarBase();
    } catch (err) {
      mostrarLeitura({ erro: err.message });
    } finally {
      botao.disabled = false;
      botao.textContent = 'Ler vídeos da pasta';
    }
  }

  $('#formPasta').addEventListener('submit', e => {
    e.preventDefault();
    lerPasta(/** @type {any} */ (e.target).pasta.value);
  });
  prepararCampoPasta($form('#formPasta').pasta, lerPasta);

  // Leitura feita na criação do projeto (a página inicial guarda o resultado para mostrar aqui)
  const chave = 'leitura-pasta-' + projetoId;
  const guardada = armazenamentoDaAba.ler(chave);

  if (guardada) {
    armazenamentoDaAba.remover(chave);
    mostrarLeitura(guardada);
  }

  $('#tabelaVideos').addEventListener('change', async e => {
    const linha = alvo(e, 'tr[data-video]');
    if (!linha) return;
    const video = estado.base.videos.find(x => x.id === Number(linha.dataset.video));
    const alterado = /** @type {HTMLInputElement} */ (e.target);
    try {
      if (alterado.dataset.campo === 'inicio' && alterado.value) {
        await ajustarInicio(video, alterado.value);
      } else if (alterado.dataset.campo === 'meta_utc') {
        await api('PUT', '/api/videos/' + video.id, {
          meta_utc: alterado.value === '' ? null : Number(alterado.value),
        });
        aviso('Horário de ' + video.nome + ' atualizado', 'ok');
      }
    } catch (err) {
      avisarErro(err);
    }
    alterado.blur();
    await recarregarBase();
    recarregarPainel();
  });

  $('#tabelaVideos').addEventListener('click', async e => {
    const botao = alvo(e, 'button[data-acao]');
    if (!botao) return;
    const id = botao.closest('tr').dataset.video;
    if (botao.dataset.acao === 'assistir') {
      assistir(id);
      return;
    }
    if (botao.dataset.acao === 'voltar')
      await tentar(
        () => api('PUT', '/api/videos/' + id, { inicio_manual: null }),
        'Voltou ao horário do arquivo',
      );
    if (botao.dataset.acao === 'problema') {
      if (!(await alternarProblema(id))) return;
    }
    if (botao.dataset.acao === 'remover') {
      if (!confirm('Tirar este vídeo da lista? (o arquivo não é apagado)')) return;
      await tentar(() => api('DELETE', '/api/videos/' + id), 'Vídeo tirado da lista');
    }
    await recarregarBase();
  });
}
