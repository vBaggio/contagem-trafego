// Tela de contagem, com o vídeo embutido: carrega o estado da contagem e liga os módulos.
import { $, alvo } from '../../lib/dom.js';
import { api } from '../../lib/api.js';
import { janelaId } from '../../lib/ids.js';
import { TIPOS } from '/domain/categorias.js';
import { estado, sessaoId } from './state.js';
import { divisorArrastavel } from './divisor.js';
import { montarQuadro, ajustarAltura, render, renderTopo } from './render.js';
import { iniciarPlayer } from './player.js';
import { iniciarZoom } from './zoom.js';
import { iniciarEdicao } from './edicao.js';
import { iniciarApagarTrecho } from './apagar-trecho.js';
import { iniciarNavegacao } from './navegacao.js';
import { iniciarSalvar } from './salvar.js';
import { iniciarTeclado } from './keyboard.js';
import { abrir, marcarSync, iniciarCicloDeEnvio } from './sync-queue.js';

export async function telaContagem() {
  $('#contagem').hidden = false;
  document.body.classList.add('modo-contar');
  divisorArrastavel();
  estado.janela = janelaId();
  estado.dados = await api(
    'GET',
    `/api/sessoes/${sessaoId}/estado?janela=${encodeURIComponent(estado.janela)}`,
  );
  estado.tipo = TIPOS[estado.dados.movimento.tipo];
  estado.categoriaPorTecla = Object.fromEntries(estado.tipo.categorias.map(c => [c.code, c]));
  estado.categoriaPorId = Object.fromEntries(estado.tipo.categorias.map(c => [c.id, c]));

  montarQuadro();
  window.addEventListener('resize', ajustarAltura);

  iniciarPlayer();
  iniciarEdicao();
  iniciarApagarTrecho();
  iniciarZoom();
  iniciarNavegacao();
  iniciarSalvar();
  // o botão "Contar nesta janela" é recriado a cada aviso, por isso o clique é tratado aqui
  $('#avisoSessao').addEventListener('click', e => {
    if (alvo(e, '#btnAssumir')) abrir(true);
  });
  iniciarTeclado();
  iniciarCicloDeEnvio();

  renderTopo();
  render();
  marcarSync();
  await abrir(false);
}
