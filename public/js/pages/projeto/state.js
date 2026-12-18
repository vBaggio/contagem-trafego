// Estado compartilhado da página do projeto: o que veio do servidor e quanto da atividade mostrar.
import { params } from '../../lib/url.js';

export const projetoId = Number(params.get('id'));

export const estado = {
  eu: null, // pessoa que está usando
  base: null, // projeto, vídeos, origens, movimentos
  painel: null, // relatório + sessões + quem está contando
  eventosVisiveis: 6, // a atividade carrega aos poucos ("Ver mais")
};

// Aba aberta: a parte do hash antes do "?" (os filtros da aba Resultados vêm depois: #resultados?tipo=ped)
export const abaDoHash = () => (location.hash || '#visao').slice(1).split('?')[0];
