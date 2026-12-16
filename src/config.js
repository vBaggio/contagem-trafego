// Constantes de regra e tolerâncias que antes estavam soltas pelo código. Só nomes: os valores não mudaram.

// Presença: janela sem sinal por este tempo deixa de "estar com" a sessão
export const PRESENCA_VALIDADE = 30000;
// Pessoa vista há menos que isto aparece como "online" na visão geral
export const ONLINE_MS = 45000;
// Pedidos repetidos que deram certo (ex.: atualização a cada 5 s) entram no log no máximo neste intervalo
export const LOG_REPETIDO_MS = 30000;
// Limpeza periódica das presenças vencidas (server.js)
export const LIMPEZA_PRESENCAS_MS = 30000;

// Limites de corpo de requisição
export const LIMITE_JSON = '2mb';
export const LIMITE_TEXTO_LOG = '20kb';

// Atividade recente (?eventos=N): padrão de cada tela e limites aceitos
export const EVENTOS_MIN = 5;
export const EVENTOS_MAX = 300;
export const EVENTOS_VISAO_GERAL = 25;
export const EVENTOS_PAINEL = 20;

// Cobertura de um movimento (0 a 1): acima de COBERTURA_COMPLETA conta como "todo contado"; abaixo de COBERTURA_NENHUMA, "sem contagem"
export const COBERTURA_COMPLETA = 0.995;
export const COBERTURA_NENHUMA = 0.005;

// Trecho de uma sessão (segundos no vídeo)
export const TRECHO_MIN_S = 1; // menor trecho que vale a pena contar
export const FORA_DO_PERIODO_TOLERANCIA_S = 0.5; // quanto do trecho pode encostar fora do período sem ser recusado
export const FORA_DO_TRECHO_TOLERANCIA_S = 0.5; // item contado até este tanto fora do trecho da sessão ainda vale
export const APAGAR_TRECHO_FOLGA_S = 0.05; // folga nas pontas ao apagar os itens de um trecho
export const COBERTURAS_MAX_POR_PEDIDO = 2000;

// Horário de relógio (ms)
export const JA_CONTADO_FOLGA_MS = 300; // item colado na borda de um trecho já salvo não conta como "já contado"
export const PERIODO_FOLGA_MS = 50; // folga nas pontas do período da contagem no relatório
export const JUNTAR_TRECHOS_MS = 1000; // trechos separados por até 1 s viram um só
