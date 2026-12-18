// Composition root: liga repositórios → serviços → rotas e monta o Express. Não abre porta nem banco:
// recebe tudo pronto, para que o servidor real (server.js) e os testes usem exatamente o mesmo app.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import express from 'express';

import { transaction as runInTransaction } from './database/connection.js';
import { LIMITE_JSON } from './config.js';
import { createThrottledLog } from './lib/network.js';
import {
  identifyPerson,
  logRequests,
  protectLocalServer,
  apiNotFound,
  errorHandler,
} from './http/middlewares.js';

import { EventosRepository } from './modules/eventos/eventos.repository.js';
import { EventosService } from './modules/eventos/eventos.service.js';
import { PessoasRepository } from './modules/pessoas/pessoas.repository.js';
import { PessoasService } from './modules/pessoas/pessoas.service.js';
import { createPessoasRouter } from './modules/pessoas/pessoas.routes.js';
import { ProjetosRepository } from './modules/projetos/projetos.repository.js';
import { ProjetosService } from './modules/projetos/projetos.service.js';
import { createProjetosRouter } from './modules/projetos/projetos.routes.js';
import { OrigensRepository } from './modules/cadastro/origens.repository.js';
import { MovimentosRepository } from './modules/cadastro/movimentos.repository.js';
import { CadastroService } from './modules/cadastro/cadastro.service.js';
import { createCadastroRouter } from './modules/cadastro/cadastro.routes.js';
import { VideosRepository } from './modules/videos/videos.repository.js';
import { VideosService } from './modules/videos/videos.service.js';
import { createVideosRouter } from './modules/videos/videos.routes.js';
import { SessoesRepository } from './modules/sessoes/sessoes.repository.js';
import { ContagensRepository } from './modules/sessoes/contagens.repository.js';
import { CoberturasRepository } from './modules/sessoes/coberturas.repository.js';
import { PresencasRepository } from './modules/sessoes/presencas.repository.js';
import { SessoesService } from './modules/sessoes/sessoes.service.js';
import { ContagemService } from './modules/sessoes/contagem.service.js';
import { PresencaService } from './modules/sessoes/presenca.service.js';
import { createSessoesRouter } from './modules/sessoes/sessoes.routes.js';
import { OcupacaoService } from './modules/relatorio/ocupacao.service.js';
import { RelatorioService } from './modules/relatorio/relatorio.service.js';
import { createRelatorioRouter } from './modules/relatorio/relatorio.routes.js';
import { BackupRepository } from './modules/system/backup.repository.js';
import { BackupService } from './modules/system/backup.service.js';
import { createClientErrorLogRouter, createSystemRouter } from './modules/system/system.routes.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEM_CACHE = { setHeaders: res => res.setHeader('Cache-Control', 'no-cache') };

/**
 * @param {object} deps
 * @param {import('node:sqlite').DatabaseSync} deps.db  banco já aberto e migrado
 * @param {() => number} [deps.now]  relógio (ms); os testes passam um falso
 * @param {number} deps.port  porta em que o servidor vai ouvir (só para mostrar os endereços)
 * @param {string} deps.pastaCopias  pasta das cópias de segurança do banco
 * @returns {import('express').Express}
 */
export function createApp({ db, now = Date.now, port, pastaCopias }) {
  // Repositórios: só SQL
  const eventosRepository = new EventosRepository(db);
  const pessoasRepository = new PessoasRepository(db);
  const projetosRepository = new ProjetosRepository(db);
  const origensRepository = new OrigensRepository(db);
  const movimentosRepository = new MovimentosRepository(db);
  const videosRepository = new VideosRepository(db);
  const sessoesRepository = new SessoesRepository(db);
  const contagensRepository = new ContagensRepository(db);
  const coberturasRepository = new CoberturasRepository(db);
  const presencasRepository = new PresencasRepository(db);
  const backupRepository = new BackupRepository(db);

  // Transações só nos serviços (a de BEGIN IMMEDIATE não é reentrante: nunca aninhe uma na outra)
  const transaction = funcao => runInTransaction(db, funcao);

  // Serviços: as regras. Cada um só recebe o que usa, e a ordem abaixo não tem ciclos.
  const ocupacaoService = new OcupacaoService({
    videosRepository,
    coberturasRepository,
    sessoesRepository,
  });
  const eventosService = new EventosService({ eventosRepository, now });
  const pessoasService = new PessoasService({ pessoasRepository, now });

  const projetosService = new ProjetosService({
    projetosRepository,
    videosRepository,
    origensRepository,
    movimentosRepository,
    sessoesRepository,
    contagensRepository,
    presencasRepository,
    ocupacaoService,
    eventosService,
    transaction,
    now,
  });

  const cadastroService = new CadastroService({
    origensRepository,
    movimentosRepository,
    contagensRepository,
    projetosService,
    eventosService,
    transaction,
    now,
  });

  const videosService = new VideosService({
    videosRepository,
    projetosRepository,
    sessoesRepository,
    projetosService,
    eventosService,
    transaction,
  });

  const sessoesService = new SessoesService({
    sessoesRepository,
    presencasRepository,
    contagensRepository,
    coberturasRepository,
    projetosService,
    cadastroService,
    videosService,
    eventosService,
    ocupacaoService,
    transaction,
    now,
  });

  const contagemService = new ContagemService({
    contagensRepository,
    coberturasRepository,
    sessoesRepository,
    presencasRepository,
    sessoesService,
    projetosService,
    cadastroService,
    videosService,
    eventosService,
    ocupacaoService,
    transaction,
    now,
  });

  const presencaService = new PresencaService({
    presencasRepository,
    sessoesService,
    projetosService,
    cadastroService,
    videosService,
    eventosService,
    transaction,
    now,
  });

  const backupService = new BackupService({ backupRepository, pasta: pastaCopias, now });

  const relatorioService = new RelatorioService({
    projetosRepository,
    videosRepository,
    origensRepository,
    movimentosRepository,
    contagensRepository,
    coberturasRepository,
    sessoesRepository,
    projetosService,
    pessoasService,
    sessoesService,
    presencaService,
    eventosService,
    now,
  });

  // Express: middlewares e rotas, nesta ordem
  const app = express();
  app.disable('x-powered-by');

  app.use(protectLocalServer);

  app.use(logRequests({ now, logOnce: createThrottledLog(now) }));
  app.use(express.json({ limit: LIMITE_JSON }));
  app.use(createClientErrorLogRouter());

  // Tudo da /api daqui para baixo passa pela identificação (cabeçalho X-Pessoa)
  app.use('/api', identifyPerson({ identify: (id, ip) => pessoasService.identificar(id, ip) }));
  app.use('/api', createPessoasRouter({ pessoasService }));
  app.use('/api', createRelatorioRouter({ relatorioService }));
  app.use('/api', createProjetosRouter({ projetosService }));
  app.use('/api', createCadastroRouter({ cadastroService }));
  app.use('/api', createVideosRouter({ videosService }));
  app.use('/api', createSessoesRouter({ sessoesService, contagemService, presencaService }));
  app.use('/api', createSystemRouter({ port, backupService }));

  // Regras de domínio que o navegador também usa (faixas, categorias, rótulos) e páginas.
  // no-cache: o navegador sempre confere se há versão nova (evita tela velha depois de atualizar o programa)
  app.use('/domain', express.static(path.join(RAIZ, 'src', 'domain'), SEM_CACHE));
  app.use(express.static(path.join(RAIZ, 'public'), { extensions: ['html'], ...SEM_CACHE }));
  app.use('/api', apiNotFound);
  app.use(errorHandler);

  // Tarefas de fundo que o server.js agenda (os testes não precisam delas)
  app.locals.limparPresencas = () => presencaService.limparVencidas();

  return app;
}
