// Constantes de regra e tolerâncias que antes estavam soltas pelo código. Só nomes: os valores não mudaram.

// Presença: janela sem sinal por este tempo deixa de "estar com" a sessão
export const PRESENCA_VALIDADE = 30000;
// Pessoa vista há menos que isto aparece como "online" na visão geral
export const ONLINE_MS = 45000;
// Pedidos repetidos que deram certo (ex.: atualização a cada 5 s) entram no log no máximo neste intervalo
export const LOG_REPETIDO_MS = 30000;
// Limpeza periódica das presenças vencidas (server.js)
export const LIMPEZA_PRESENCAS_MS = 30000;

// Cópias de segurança do banco (pasta copias/ ao lado do banco): só as mais recentes ficam
export const COPIAS_MANTIDAS = 20;

// Limites de corpo de requisição
export const LIMITE_JSON = '2mb';
export const LIMITE_TEXTO_LOG = '20kb';

// Atividade recente (?eventos=N): padrão de cada tela e limites aceitos
export const EVENTOS_MIN = 5;
export const EVENTOS_MAX = 300;
export const EVENTOS_VISAO_GERAL = 25;
export const EVENTOS_PAINEL = 20;

// Tolerâncias e limites das regras de contagem (vivem em src/domain/regras.js; reexportados aqui)
export * from './domain/regras.js';

// Tamanho máximo dos textos aceitos nas rotas (caracteres, depois de enxugar os espaços)
export const LIMITES = {
  PESSOA_NOME: 40,
  PROJETO_NOME: 80,
  PROJETO_LOCAL: 120,
  PROJETO_OBS: 500,
  PASTA: 400,
  ORIGEM_CODIGO: 12,
  ORIGEM_NOME: 120,
  MOVIMENTO_DESTINO: 6,
  MOVIMENTO_NOME: 120,
  VIDEO_PROBLEMA: 200,
  DATA: 10,
  JANELA: 64,
  CONTAGEM_ID: 64,
};
