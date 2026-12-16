import { Router } from 'express';

import { eventsLimit } from '../../http/validation.js';
import { EVENTOS_PAINEL, EVENTOS_VISAO_GERAL } from '../../config.js';

export function criarRelatorioRouter({ relatorioService }) {
  const router = Router();

  router.get('/visao-geral', (req, res) => {
    res.json(relatorioService.visaoGeral(eventsLimit(req.query.eventos, EVENTOS_VISAO_GERAL)));
  });

  router.get('/projetos/:id/painel', (req, res) => {
    res.json(
      relatorioService.painel(req.params.id, eventsLimit(req.query.eventos, EVENTOS_PAINEL)),
    );
  });

  router.get('/projetos/:id/exportar', async (req, res) => {
    const { nome, buffer } = await relatorioService.exportar(req.params.id, req.pessoa);

    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nome}"; filename*=UTF-8''${encodeURIComponent(nome)}`,
    );
    res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buffer);
  });

  return router;
}
