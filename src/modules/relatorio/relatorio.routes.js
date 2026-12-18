import { Router } from 'express';

import { validate } from '../../http/validate.js';
import { relatorioSchemas } from './relatorio.schemas.js';

export function createRelatorioRouter({ relatorioService }) {
  const router = Router();

  router.get('/visao-geral', validate(relatorioSchemas.visaoGeral), (req, res) => {
    res.json(relatorioService.visaoGeral(req.validated.query.eventos));
  });

  router.get('/projetos/:id/painel', validate(relatorioSchemas.painel), (req, res) => {
    const { params, query } = req.validated;
    res.json(relatorioService.painel(params.id, query.eventos));
  });

  router.get('/projetos/:id/exportar', validate(relatorioSchemas.exportar), async (req, res) => {
    const { nome, buffer } = await relatorioService.exportar(req.validated.params.id, req.pessoa);

    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nome}"; filename*=UTF-8''${encodeURIComponent(nome)}`,
    );
    res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buffer);
  });

  return router;
}
