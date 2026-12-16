// Composition root: liga repositórios → serviços → rotas e monta o Express. Não abre porta nem banco:
// recebe tudo pronto, para que o servidor real (server.js) e os testes usem exatamente o mesmo app.
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transacao } from './shared/db/conexao.js';
import { LIMITE_JSON } from './shared/config.js';
import { criarLogUmaVez } from './shared/rede.js';
import { identificarPessoa, registrarAcessos, rotaNaoEncontrada, tratarErros } from './shared/http/middlewares.js';

import { criarEventosRepository } from './modules/eventos/eventos.repository.js';
import { criarEventosService } from './modules/eventos/eventos.service.js';
import { criarPessoasRepository } from './modules/pessoas/pessoas.repository.js';
import { criarPessoasService } from './modules/pessoas/pessoas.service.js';
import { criarPessoasRouter } from './modules/pessoas/pessoas.routes.js';
import { criarProjetosRepository } from './modules/projetos/projetos.repository.js';
import { criarProjetosService } from './modules/projetos/projetos.service.js';
import { criarProjetosRouter } from './modules/projetos/projetos.routes.js';
import { criarOrigensRepository } from './modules/cadastro/origens.repository.js';
import { criarMovimentosRepository } from './modules/cadastro/movimentos.repository.js';
import { criarCadastroService } from './modules/cadastro/cadastro.service.js';
import { criarCadastroRouter } from './modules/cadastro/cadastro.routes.js';
import { criarVideosRepository } from './modules/videos/videos.repository.js';
import { criarVideosService } from './modules/videos/videos.service.js';
import { criarVideosRouter } from './modules/videos/videos.routes.js';
import { criarSessoesRepository } from './modules/sessoes/sessoes.repository.js';
import { criarContagensRepository } from './modules/sessoes/contagens.repository.js';
import { criarCoberturasRepository } from './modules/sessoes/coberturas.repository.js';
import { criarPresencasRepository } from './modules/sessoes/presencas.repository.js';
import { criarSessoesService } from './modules/sessoes/sessoes.service.js';
import { criarContagemService } from './modules/sessoes/contagem.service.js';
import { criarPresencaService } from './modules/sessoes/presenca.service.js';
import { criarSessoesRouter } from './modules/sessoes/sessoes.routes.js';
import { criarOcupacao } from './modules/relatorio/ocupacao.js';
import { criarRelatorioService } from './modules/relatorio/relatorio.service.js';
import { criarRelatorioRouter } from './modules/relatorio/relatorio.routes.js';
import { criarLogErroRouter, criarSistemaRouter } from './modules/sistema/sistema.routes.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function createApp({ db, agora = Date.now, porta }) {
  // Repositórios (SQL) — as dependências sempre entram por argumento, sem container
  const repos = {
    eventos: criarEventosRepository(db),
    pessoas: criarPessoasRepository(db),
    projetos: criarProjetosRepository(db),
    origens: criarOrigensRepository(db),
    movimentos: criarMovimentosRepository(db),
    videos: criarVideosRepository(db),
    sessoes: criarSessoesRepository(db),
    contagens: criarContagensRepository(db),
    coberturas: criarCoberturasRepository(db),
    presencas: criarPresencasRepository(db),
  };
  // Transações só nos serviços (a de BEGIN IMMEDIATE não é reentrante)
  const tx = fn => transacao(db, fn);

  // Serviços (regras). Cada um só recebe os serviços de que depende, e a ordem abaixo não tem ciclos.
  const ocupacao = criarOcupacao(repos);
  const eventos = criarEventosService({ repo: repos.eventos, agora });
  const pessoas = criarPessoasService({ repo: repos.pessoas, agora });
  const projetos = criarProjetosService({ repos, ocupacao, eventos, tx, agora });
  const cadastro = criarCadastroService({ repos, projetos, eventos, tx, agora });
  const videos = criarVideosService({ repos, projetos, eventos, tx });
  const sessoes = criarSessoesService({ repos, projetos, cadastro, videos, ocupacao, eventos, tx, agora });
  const contagem = criarContagemService({ repos, sessoes, projetos, cadastro, videos, ocupacao, eventos, tx, agora });
  const presenca = criarPresencaService({ repos, sessoes, projetos, cadastro, videos, eventos, tx, agora });
  const relatorio = criarRelatorioService({ repos, projetos, pessoas, sessoes, presenca, eventos, agora });

  const app = express();
  app.disable('x-powered-by');

  app.use(registrarAcessos({ agora, logUmaVez: criarLogUmaVez(agora) }));
  app.use(express.json({ limit: LIMITE_JSON }));
  app.use(criarLogErroRouter());

  // Tudo da /api daqui para baixo passa pela identificação (cabeçalho X-Pessoa)
  app.use('/api', identificarPessoa({ identificar: pessoas.identificar }));
  app.use('/api', criarPessoasRouter({ pessoas }));
  app.use('/api', criarRelatorioRouter({ relatorio }));
  app.use('/api', criarProjetosRouter({ projetos }));
  app.use('/api', criarCadastroRouter({ cadastro }));
  app.use('/api', criarVideosRouter({ videos }));
  app.use('/api', criarSessoesRouter({ sessoes, contagem, presenca }));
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
