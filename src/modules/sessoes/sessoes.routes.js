import { Router } from 'express';

import { needsPerson } from '../../http/middlewares.js';
import { validate } from '../../http/validate.js';
import { requestIp } from '../../lib/network.js';
import { sessoesSchemas } from './sessoes.schemas.js';

// Sessões de contagem, o que se conta nelas (itens, trechos assistidos) e a presença das janelas abertas
export function createSessoesRouter({ sessoesService, contagemService, presencaService }) {
  const router = Router();

  router.get('/projetos/:id/sessoes', validate(sessoesSchemas.doProjeto), (req, res) => {
    res.json(sessoesService.listarDoProjeto(req.validated.params.id));
  });

  router.get(
    '/movimentos/:id/ocupacao',
    validate(sessoesSchemas.ocupacaoDoMovimento),
    (req, res) => {
      res.json(sessoesService.ocupacaoDoMovimento(req.validated.params.id));
    },
  );

  router.post('/sessoes', needsPerson, validate(sessoesSchemas.criar), (req, res) => {
    res.json(sessoesService.criar(req.pessoa, req.validated.body));
  });

  router.get('/sessoes/:id/estado', validate(sessoesSchemas.estado), (req, res) => {
    const { params, query } = req.validated;
    res.json(
      sessoesService.estado(params.id, { identificada: !!req.pessoa, janela: query.janela }),
    );
  });

  router.put('/sessoes/:id', needsPerson, validate(sessoesSchemas.atualizarTrecho), (req, res) => {
    const { params, body } = req.validated;
    res.json(sessoesService.atualizarTrecho(params.id, body));
  });

  router.post('/sessoes/:id/salvar', needsPerson, validate(sessoesSchemas.salvar), (req, res) => {
    const { params, body } = req.validated;
    res.json(sessoesService.salvar(req.pessoa, params.id, body.confirmar_de_outra_pessoa));
  });

  router.post(
    '/sessoes/:id/descartar',
    needsPerson,
    validate(sessoesSchemas.descartar),
    (req, res) => {
      const { params, body } = req.validated;
      res.json(sessoesService.descartar(req.pessoa, params.id, body.confirmar_de_outra_pessoa));
    },
  );

  // Presença: uma janela por contagem
  router.post('/sessoes/:id/abrir', needsPerson, validate(sessoesSchemas.abrir), (req, res) => {
    const { params, body } = req.validated;
    res.json(presencaService.abrir(req.pessoa, params.id, body));
  });

  router.post('/presencas/sinal', validate(sessoesSchemas.sinal), (req, res) => {
    res.json(presencaService.sinal(req.validated.body));
  });

  router.post('/presencas/liberar', validate(sessoesSchemas.liberar), (req, res) => {
    res.json(presencaService.liberar(req.validated.body.janela));
  });

  // Itens e trechos assistidos (a sessão precisa estar aberta nesta janela)
  router.post(
    '/sessoes/:id/contagens',
    needsPerson,
    validate(sessoesSchemas.registrarContagem),
    (req, res) => {
      const { params, body } = req.validated;
      res.json(contagemService.registrar(req.pessoa, requestIp(req), params.id, body));
    },
  );

  router.delete(
    '/contagens/:id',
    needsPerson,
    validate(sessoesSchemas.desfazerContagem),
    (req, res) => {
      const { params, query } = req.validated;
      res.json(contagemService.desfazer(req.pessoa, params.id, query));
    },
  );

  router.post(
    '/sessoes/:id/coberturas',
    needsPerson,
    validate(sessoesSchemas.cobrir),
    (req, res) => {
      const { params, body } = req.validated;
      res.json(contagemService.cobrir(req.pessoa, params.id, body));
    },
  );

  router.post(
    '/sessoes/:id/reiniciar',
    needsPerson,
    validate(sessoesSchemas.reiniciar),
    (req, res) => {
      const { params, body } = req.validated;
      res.json(contagemService.reiniciar(req.pessoa, params.id, body));
    },
  );

  router.post(
    '/sessoes/:id/apagar-trecho',
    needsPerson,
    validate(sessoesSchemas.apagarTrecho),
    (req, res) => {
      const { params, body } = req.validated;
      res.json(contagemService.apagarTrecho(req.pessoa, params.id, body));
    },
  );

  return router;
}
