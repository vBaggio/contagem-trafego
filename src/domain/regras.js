// Tolerâncias e limites das regras de contagem. Só nomes: os valores vêm de testes de campo.
// Fica no domínio porque as regras puras (src/domain/*.js) dependem deles; src/config.js os reexporta.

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

// Projeto: tamanhos de bloco das faixas aceitos (minutos; 0 = sem corte)
export const BLOCOS_VALIDOS_MIN = [0, 5, 10, 15, 30, 60];

// Conferência dos resultados (aba Resultados): quando suspeitar de erro de contagem
export const AVISO_FAIXA_RAZAO = 0.6; // faixa com menos que isto da média das vizinhas é suspeita
export const AVISO_FAIXA_MIN_VIZINHAS = 10; // média mínima (itens por faixa) das vizinhas: abaixo disso, ruído, não aviso
export const AVISO_ESTIMADOS_PCT = 0.03; // mais que isto de itens estimados num movimento merece revisão
export const AVISO_ESTIMADOS_MIN_ITENS = 20; // movimentos com menos itens que isto não geram aviso de estimados
