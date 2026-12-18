import path from 'node:path';

import { Router } from 'express';

import { needsPerson } from '../../http/middlewares.js';
import { validate } from '../../http/validate.js';
import { isLocalAddress, requestIp } from '../../lib/network.js';
import { videosSchemas } from './videos.schemas.js';

export function createVideosRouter({ videosService }) {
  const router = Router();

  router.post(
    '/escolher-pasta',
    needsPerson,
    validate(videosSchemas.escolherPasta),
    async (req, res) => {
      const local = isLocalAddress(requestIp(req));
      res.json(
        await videosService.escolherPastaNoServidor({ local, inicial: req.validated.body.inicial }),
      );
    },
  );

  router.post(
    '/pasta/previa',
    needsPerson,
    validate(videosSchemas.previaPasta),
    async (req, res) => {
      res.json(await videosService.previaPasta(req.validated.body.pasta));
    },
  );

  router.post(
    '/projetos/:id/videos/ler-pasta',
    needsPerson,
    validate(videosSchemas.lerPasta),
    async (req, res) => {
      const { params, body } = req.validated;
      res.json(await videosService.lerPasta(req.pessoa, params.id, body.pasta));
    },
  );

  router.put('/videos/:id', needsPerson, validate(videosSchemas.atualizar), (req, res) => {
    const { params, body } = req.validated;
    res.json(videosService.atualizar(req.pessoa, params.id, body));
  });

  router.delete('/videos/:id', needsPerson, validate(videosSchemas.porId), (req, res) => {
    res.json(videosService.excluir(req.pessoa, req.validated.params.id));
  });

  // Transmite o vídeo (com suporte a pular para qualquer ponto)
  router.get('/videos/:id/arquivo', validate(videosSchemas.porId), (req, res) => {
    const caminho = videosService.caminhoDoArquivo(req.validated.params.id);

    res.type('video/mp4');
    res.sendFile(path.resolve(caminho), { acceptRanges: true, dotfiles: 'allow' }, erro => {
      if (erro && !res.headersSent) res.status(erro.status || 500).end();
    });
  });

  return router;
}
