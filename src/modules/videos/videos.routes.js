import path from 'node:path';

import { Router } from 'express';

import { requirePerson } from '../../http/middlewares.js';
import { bodyOf } from '../../http/validation.js';
import { isLocalAddress, requestIp } from '../../lib/network.js';

export function criarVideosRouter({ videosService }) {
  const router = Router();

  router.post('/escolher-pasta', async (req, res) => {
    requirePerson(req);
    const local = isLocalAddress(requestIp(req));
    res.json(await videosService.escolherPastaNoServidor({ local, inicial: bodyOf(req).inicial }));
  });

  router.post('/pasta/previa', async (req, res) => {
    requirePerson(req);
    res.json(await videosService.previaPasta(bodyOf(req).pasta));
  });

  router.post('/projetos/:id/videos/ler-pasta', async (req, res) => {
    const pessoa = requirePerson(req);
    res.json(await videosService.lerPasta(pessoa, req.params.id, bodyOf(req).pasta));
  });

  router.put('/videos/:id', (req, res) => {
    const pessoa = requirePerson(req);
    res.json(videosService.atualizar(pessoa, req.params.id, bodyOf(req)));
  });

  router.delete('/videos/:id', (req, res) => {
    const pessoa = requirePerson(req);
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
