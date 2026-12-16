// Composition root: liga repositórios → serviços → rotas e monta o Express. Não abre porta nem banco:
// recebe tudo pronto, para que o servidor real (server.js) e os testes usem exatamente o mesmo app.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import express from 'express';

import { transacao as executarEmTransacao } from './shared/db/conexao.js';
import { LIMITE_JSON } from './shared/config.js';
import { criarLogUmaVez } from './shared/rede.js';
import {
  identificarPessoa,
  registrarAcessos,
  rotaNaoEncontrada,
  tratarErros,
} from './shared/http/middlewares.js';

import { EventosRepository } from './modules/eventos/eventos.repository.js';
import { EventosService } from './modules/eventos/eventos.service.js';
import { PessoasRepository } from './modules/pessoas/pessoas.repository.js';
import { PessoasService } from './modules/pessoas/pessoas.service.js';
import { criarPessoasRouter } from './modules/pessoas/pessoas.routes.js';
import { ProjetosRepository } from './modules/projetos/projetos.repository.js';
import { ProjetosService } from './modules/projetos/projetos.service.js';
import { criarProjetosRouter } from './modules/projetos/projetos.routes.js';
import { OrigensRepository } from './modules/cadastro/origens.repository.js';
import { MovimentosRepository } from './modules/cadastro/movimentos.repository.js';
import { CadastroService } from './modules/cadastro/cadastro.service.js';
import { criarCadastroRouter } from './modules/cadastro/cadastro.routes.js';
import { VideosRepository } from './modules/videos/videos.repository.js';
import { VideosService } from './modules/videos/videos.service.js';
import { criarVideosRouter } from './modules/videos/videos.routes.js';
import { SessoesRepository } from './modules/sessoes/sessoes.repository.js';
import { ContagensRepository } from './modules/sessoes/contagens.repository.js';
import { CoberturasRepository } from './modules/sessoes/coberturas.repository.js';
import { PresencasRepository } from './modules/sessoes/presencas.repository.js';
import { SessoesService } from './modules/sessoes/sessoes.service.js';
import { ContagemService } from './modules/sessoes/contagem.service.js';
import { PresencaService } from './modules/sessoes/presenca.service.js';
import { criarSessoesRouter } from './modules/sessoes/sessoes.routes.js';
import { OcupacaoService } from './modules/relatorio/ocupacao.service.js';
import { RelatorioService } from './modules/relatorio/relatorio.service.js';
import { criarRelatorioRouter } from './modules/relatorio/relatorio.routes.js';
import { criarLogErroRouter, criarSistemaRouter } from './modules/sistema/sistema.routes.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function createApp({ db, agora = Date.now, porta }) {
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

  // Transações só nos serviços (a de BEGIN IMMEDIATE não é reentrante: nunca aninhe uma na outra)
  const transacao = funcao => executarEmTransacao(db, funcao);

  // Serviços: as regras. Cada um só recebe o que usa, e a ordem abaixo não tem ciclos.
  const ocupacaoService = new OcupacaoService({
    videosRepository,
    coberturasRepository,
    sessoesRepository,
  });
  const eventosService = new EventosService({ eventosRepository, agora });
  const pessoasService = new PessoasService({ pessoasRepository, agora });

  const projetosService = new ProjetosService({
    projetosRepository,
    videosRepository,
    origensRepository,
    movimentosRepository,
    sessoesRepository,
    presencasRepository,
    eventosRepository,
    ocupacaoService,
    eventosService,
    transacao,
    agora,
  });

  const cadastroService = new CadastroService({
    origensRepository,
    movimentosRepository,
    contagensRepository,
    sessoesRepository,
    projetosService,
    eventosService,
    transacao,
    agora,
  });

  const videosService = new VideosService({
    videosRepository,
    projetosRepository,
    sessoesRepository,
    projetosService,
    eventosService,
    transacao,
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
    transacao,
    agora,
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
    transacao,
    agora,
  });

  const presencaService = new PresencaService({
    presencasRepository,
    sessoesService,
    projetosService,
    cadastroService,
    videosService,
    eventosService,
    transacao,
    agora,
  });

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
    agora,
  });

  // Express: middlewares e rotas, nesta ordem
  const app = express();
  app.disable('x-powered-by');

  app.use(registrarAcessos({ agora, logUmaVez: criarLogUmaVez(agora) }));
  app.use(express.json({ limit: LIMITE_JSON }));
  app.use(criarLogErroRouter());

  // Tudo da /api daqui para baixo passa pela identificação (cabeçalho X-Pessoa)
  app.use(
    '/api',
    identificarPessoa({ identificar: (id, ip) => pessoasService.identificar(id, ip) }),
  );
  app.use('/api', criarPessoasRouter({ pessoasService }));
  app.use('/api', criarRelatorioRouter({ relatorioService }));
  app.use('/api', criarProjetosRouter({ projetosService }));
  app.use('/api', criarCadastroRouter({ cadastroService }));
  app.use('/api', criarVideosRouter({ videosService }));
  app.use('/api', criarSessoesRouter({ sessoesService, contagemService, presencaService }));
  app.use('/api', criarSistemaRouter({ porta }));

  // Páginas. no-cache: o navegador sempre confere se há versão nova (evita tela velha depois de atualizar o programa)
  app.use(
    express.static(path.join(RAIZ, 'public'), {
      extensions: ['html'],
      setHeaders: res => res.setHeader('Cache-Control', 'no-cache'),
    }),
  );
  app.use('/api', rotaNaoEncontrada);
  app.use(tratarErros);

  return app;
}
