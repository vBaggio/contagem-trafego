import { Router } from 'express';

import { limiteEventos } from '../../shared/http/validar.js';
import { EVENTOS_PAINEL, EVENTOS_VISAO_GERAL } from '../../shared/config.js';

export function criarRelatorioRouter({ relatorioService }) {
  const router = Router();

  router.get('/visao-geral', (req, res) => {
    res.json(relatorioService.visaoGeral(limiteEventos(req.query.eventos, EVENTOS_VISAO_GERAL)));
  });

  router.get('/projetos/:id/painel', (req, res) => {
    res.json(
      relatorioService.painel(req.params.id, limiteEventos(req.query.eventos, EVENTOS_PAINEL)),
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
