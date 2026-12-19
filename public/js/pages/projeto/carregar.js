// Busca os dados do projeto e redesenha as áreas que dependem deles.
import { api } from '../../lib/api.js';
import { estado, projetoId } from './state.js';
import { renderCabecalho } from './cabecalho.js';
import { renderPassos } from './passos.js';
import { renderOrigens } from './movimentos.js';
import { renderVideos } from './videos.js';
import { renderConfig } from './config.js';
import { renderPeriodo } from './periodo.js';
import { renderVisao } from './visao.js';
import { renderSessoes } from './sessoes.js';

export async function carregarBase() {
  estado.base = await api('GET', '/api/projetos/' + projetoId);
  renderCabecalho();
  renderPassos();
  renderOrigens();
  renderVideos();
  renderPeriodo();
  renderConfig();
}

export async function carregarPainel() {
  estado.painel = await api(
    'GET',
    `/api/projetos/${projetoId}/painel?eventos=${estado.eventosVisiveis}`,
  );
  renderVisao();
  renderSessoes();
  renderPassos();
}
