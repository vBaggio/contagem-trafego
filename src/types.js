// Tipos compartilhados (só JSDoc @typedef, conferidos por `npm run typecheck`; este arquivo não roda).
// Linhas do banco usam os nomes das colunas; os campos extras de cada consulta (joins) vêm marcados.

/** @typedef {{ id: number, nome: string, criado_em: number, visto_em: number|null, ultimo_ip: string|null }} Pessoa */

/**
 * @typedef {object} Projeto
 * @property {number} id
 * @property {string} nome
 * @property {string|null} local
 * @property {string|null} obs
 * @property {string|null} pasta_videos
 * @property {number} fuso  horas em relação ao UTC (ex.: -3)
 * @property {number} meta_utc  1 = o horário gravado nos arquivos está em UTC
 * @property {number} bloco_min  tamanho das faixas (0 = sem corte)
 * @property {string|null} data  AAAA-MM-DD do período da contagem
 * @property {number|null} hora_ini  segundos do dia
 * @property {number|null} hora_fim  segundos do dia
 * @property {number|null} duracao_min
 * @property {'periodo'|'relogio'} faixa_base
 * @property {number} encerrado  0 ou 1
 * @property {number} criado_em
 * @property {number|null} criado_por
 */

/**
 * @typedef {object} Video
 * @property {number} id
 * @property {number} projeto_id
 * @property {string} nome
 * @property {string} caminho
 * @property {number|null} tamanho
 * @property {number|null} duracao  segundos
 * @property {string|null} codec
 * @property {number|null} largura
 * @property {number|null} altura
 * @property {number|null} inicio_meta  ms de relógio
 * @property {number|null} inicio_nome  ms de relógio
 * @property {number|null} inicio_manual  ms de relógio
 * @property {number|null} meta_utc  1, 0 ou null (padrão do projeto)
 * @property {string|null} problema
 */

/** @typedef {Video & { inicio: number|null }} VideoComInicio  vídeo com o início (ms de relógio) calculado */

/** @typedef {{ id: number, projeto_id: number, codigo: string, nome: string, tipo: 'veic'|'ped', ordem: number, criado_em: number }} Origem */

/**
 * @typedef {object} Movimento
 * @property {number} id
 * @property {number} projeto_id
 * @property {number} origem_id
 * @property {string} codigo
 * @property {string|null} destino
 * @property {string} nome
 * @property {'veic'|'ped'} tipo
 * @property {number} ordem
 * @property {number} criado_em
 * @property {string} [origem_codigo]  nas consultas que juntam a origem
 * @property {string} [origem_nome]
 */

/**
 * @typedef {object} Sessao
 * @property {number} id
 * @property {number} projeto_id
 * @property {number} movimento_id
 * @property {number} video_id
 * @property {number} pessoa_id
 * @property {number} ini  segundos do vídeo
 * @property {number} fim  segundos do vídeo
 * @property {number} substitui  0 ou 1
 * @property {'andamento'|'salva'|'descartada'} status
 * @property {number} criado_em
 * @property {number} atualizado_em
 * @property {number|null} salvo_em
 * @property {number|null} descartado_em
 * @property {number|null} descartado_por
 * @property {string} [pessoa]  nas consultas que juntam a pessoa
 */

/**
 * @typedef {object} Contagem
 * @property {string} id
 * @property {number} sessao_id
 * @property {number} t  segundo do vídeo
 * @property {string} categoria
 * @property {number} pessoa_id
 * @property {string|null} ip
 * @property {number} criado_em
 * @property {number} estimado  0 ou 1
 * @property {number|null} apagado_em
 * @property {number|null} apagado_por
 * @property {string|null} apagado_motivo
 */

/** @typedef {{ id: number, sessao_id: number, ini: number, fim: number }} Cobertura */

/** @typedef {{ janela: string, sessao_id: number, pessoa_id: number, desde: number, sinal_em: number, posicao: number|null }} Presenca */

/** @typedef {{ id: number, projeto_id: number|null, pessoa_id: number|null, texto: string, criado_em: number }} Evento */

// Linhas das consultas que juntam tabelas

/** @typedef {Movimento & { origem_codigo: string, origem_nome: string }} MovimentoComOrigem */
/** @typedef {MovimentoComOrigem & { sessoes: number }} MovimentoComSessoes */
/** @typedef {Sessao & { pessoa: string }} SessaoComPessoa */
/**
 * Sessão do projeto com o movimento, a origem e os totais (lista da tela do projeto).
 * @typedef {SessaoComPessoa & { codigo: string, destino: string|null, nome: string, tipo: 'veic'|'ped', origem_codigo: string, origem_nome: string, contagens: number, segundos: number, sinal_em: number|null }} SessaoDaLista
 */
/** @typedef {Pick<Contagem, 'id'|'t'|'categoria'|'pessoa_id'|'criado_em'|'estimado'> & { pessoa: string }} ContagemDaSessao */
/** @typedef {{ ini: number, fim: number, sessao_id: number, video_id: number, status: string, pessoa: string }} CoberturaDoMovimento */
/** @typedef {{ movimento_id: number, video_id: number, sessao_id: number, substitui: number, ini: number, fim: number, pessoa: string, pessoa_id: number }} CoberturaSalva */
/** @typedef {{ movimento_id: number, video_id: number, sessao_id: number, t: number, categoria: string, estimado: number, pessoa: string, pessoa_id: number }} ContagemSalva */
/** @typedef {{ sessao_id: number, ini: number, fim: number, video_id: number, pessoa: string, pessoa_id: number }} Rascunho */
/** @typedef {{ texto: string, criado_em: number, pessoa: string|null, projeto?: string|null, projeto_id?: number|null }} EventoComPessoa */
/**
 * Presença ativa com os dados da sessão, do movimento, do vídeo e do projeto.
 * @typedef {{ janela: string, sessao_id: number, pessoa_id: number, desde: number, posicao: number|null, pessoa: string, projeto_id: number, movimento_id: number, video_id: number, ini: number, fim: number, status: string, codigo: string, destino: string|null, nome: string, origem_codigo: string, origem_nome: string, video: string, projeto: string, inicio_manual: number|null, inicio_meta: number|null, inicio_nome: number|null, v_meta_utc: number|null, fuso: number, p_meta_utc: number }} PresencaAtiva
 */

/**
 * O que a leitura de um arquivo de vídeo devolve (lib/video-files.js).
 * @typedef {{ nome: string, tamanho: number, duracao: number|null, codec: string|null, largura: number|null, altura: number|null, inicio_meta: number|null, inicio_nome: number|null, erro?: string }} LeituraDeVideo
 */

// ---------- Domínio ----------

/** Período da contagem em horário de relógio (ms). */
/** @typedef {{ i: number, f: number }} Periodo */

/** Faixa de contagem: um período com os vídeos e as pessoas que a cobrem (preenchidos por montarFaixas). */
/** @typedef {Periodo & { videos?: string[], pessoas?: string[] }} Faixa */

/** Trecho de um vídeo, em segundos. */
/** @typedef {{ ini: number, fim: number }} Trecho */

/** Trecho em horário de relógio, com quem o ocupa (trechos contados e rascunhos). */
/** @typedef {{ i: number, f: number, sessao_id: number, pessoa: string, video: string }} TrechoOcupado */

/** O que uma regra do domínio devolve quando recusa: a mensagem e os campos extras do JSON do erro. */
/** @typedef {{ mensagem: string, extra?: Record<string, unknown> }} Conflito */

/** Pessoa identificada no pedido (req.pessoa). */
/** @typedef {Pick<Pessoa, 'id'|'nome'>} PessoaLogada */

export {};
