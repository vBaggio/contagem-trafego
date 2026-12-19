// Página do projeto: visão (linha do tempo, matrizes), contagens, cadastro de origens
// e destinos, vídeos e configurações. Cada aba tem seu módulo; aqui só se liga tudo.
import { $, $$ } from '../../lib/dom.js';
import { garantirPessoa } from '../../lib/login.js';
import { repetir } from '../../lib/polling.js';
import { montarTopo, marcarConexao } from '../../components/topbar.js';
import { iniciarPagina } from '../../components/falha-carregamento.js';
import { estado, projetoId, abaDoHash } from './state.js';
import { carregarBase, carregarPainel } from './carregar.js';
import { iniciarVisao } from './visao.js';
import { iniciarResultados, renderResultados } from './resultados.js';
import { iniciarLinhaTempo } from './linha-tempo.js';
import { iniciarSessoes } from './sessoes.js';
import { iniciarMovimentos } from './movimentos.js';
import { iniciarVideos } from './videos.js';
import { iniciarConfig } from './config.js';
import { iniciarPeriodo } from './periodo.js';

function mostrarAba() {
  const aba = abaDoHash();
  for (const link of $$('#abas a')) {
    const ativa = link.dataset.aba === aba;

    link.classList.toggle('ativa', ativa);
    link.toggleAttribute('aria-current', ativa);

    if (ativa) link.setAttribute('aria-current', 'page');
  }
  for (const painel of $$('[data-painel]')) painel.hidden = painel.dataset.painel !== aba;
  if (aba === 'resultados') renderResultados();
}
window.addEventListener('hashchange', mostrarAba);

async function iniciar() {
  estado.eu = await garantirPessoa();
  if (!projetoId) {
    location.href = '/';
    return;
  }

  const recarregar = { recarregarBase: carregarBase, recarregarPainel: carregarPainel };
  iniciarLinhaTempo();
  iniciarSessoes(recarregar);
  iniciarVisao(recarregar);
  iniciarResultados();
  iniciarMovimentos(recarregar);
  iniciarVideos(recarregar);
  iniciarPeriodo(recarregar);
  iniciarConfig(recarregar);

  montarTopo([{ texto: 'Visão geral', href: '/' }, { texto: '…' }]);
  mostrarAba();
  await carregarBase();
  $('.topo-app .trilha span:last-child').textContent = estado.base.projeto.nome;
  await carregarPainel();
  repetir(carregarPainel, 5000, marcarConexao);
  repetir(carregarBase, 15000);
}

await iniciarPagina(iniciar);
