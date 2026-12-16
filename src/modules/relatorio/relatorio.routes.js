import { Router } from 'express';
import { limiteEventos } from '../../shared/http/validar.js';
import { EVENTOS_PAINEL, EVENTOS_VISAO_GERAL } from '../../shared/config.js';

export function criarRelatorioRouter({ relatorio }) {
  const r = Router();

  r.get('/visao-geral', (req, res) =>
    res.json(relatorio.visaoGeral(limiteEventos(req.query.eventos, EVENTOS_VISAO_GERAL))),
  );
  r.get('/projetos/:id/painel', (req, res) =>
    res.json(relatorio.painel(req.params.id, limiteEventos(req.query.eventos, EVENTOS_PAINEL))),
  );

  r.get('/projetos/:id/exportar', async (req, res) => {
    const { nome, buffer } = await relatorio.exportar(req.params.id, req.pessoa);
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="' + nome + "\"; filename*=UTF-8''" + encodeURIComponent(nome),
    );
    res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buffer);
  });

  return r;
}
