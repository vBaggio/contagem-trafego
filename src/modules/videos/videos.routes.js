import path from 'node:path';

import { Router } from 'express';

import { exigePessoa } from '../../shared/http/middlewares.js';
import { corpoDe } from '../../shared/http/validar.js';
import { doProprioPc, ipDe } from '../../shared/rede.js';

export function criarVideosRouter({ videosService }) {
  const router = Router();

  router.post('/escolher-pasta', async (req, res) => {
    exigePessoa(req);
    const local = doProprioPc(ipDe(req));
    res.json(await videosService.escolherPastaNoServidor({ local, inicial: corpoDe(req).inicial }));
  });

  router.post('/pasta/previa', async (req, res) => {
    exigePessoa(req);
    res.json(await videosService.previaPasta(corpoDe(req).pasta));
  });

  router.post('/projetos/:id/videos/ler-pasta', async (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(await videosService.lerPasta(pessoa, req.params.id, corpoDe(req).pasta));
  });

  router.put('/videos/:id', (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(videosService.atualizar(pessoa, req.params.id, corpoDe(req)));
  });

  router.delete('/videos/:id', (req, res) => {
    const pessoa = exigePessoa(req);
    res.json(videosService.excluir(pessoa, req.params.id));
  });

  // Transmite o vídeo (com suporte a pular para qualquer ponto)
  router.get('/videos/:id/arquivo', (req, res) => {
    const caminho = videosService.caminhoDoArquivo(req.params.id);

    res.type('video/mp4');
    res.sendFile(path.resolve(caminho), { acceptRanges: true, dotfiles: 'allow' }, erro => {
      if (erro && !res.headersSent) res.status(erro.status || 500).end();
    });
  });

  return router;
}
