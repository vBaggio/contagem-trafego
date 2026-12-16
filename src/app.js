// Montagem do app Express (rotas e middlewares). Não abre porta nem banco: recebe tudo pronto,
// para que o servidor real (server.js) e os testes usem exatamente o mesmo app.
import express from 'express';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { transacao, v } from './db.js';
import { lerVideo, listarPasta } from './videos.js';
import { escolherPasta, podeEscolherPasta } from './pasta.js';
import { montarRelatorio, videosComHorario } from './relatorio.js';
import { gerarExcel } from './exportar.js';
import { iniciosDoProjeto, trechosContados, rascunhos, paraVideo } from './ocupacao.js';
import { TIPOS, categoriaValida } from '../public/js/categorias.js';
import {
  subtrair,
  preencherPulos,
  inicioVideo,
  detectarMetaUtc,
  fmtHMS,
  fmtDur,
  periodoContagem,
} from '../public/js/faixas.js';
import {
  rotuloMov,
  rotuloOrigem,
  descricaoMov,
  normalizarCodigo,
  ordenarOrigens,
  ordenarMovimentos,
} from '../public/js/rotulos.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const PRESENCA_VALIDADE = 30000; // janela sem sinal por 30 s deixa de "estar com" a sessão
export const ONLINE_MS = 45000;

// ---------------------------------------------------------------------------
// Registro de acessos vindos da rede (aparece na janela do servidor).
// Acessos do próprio computador não aparecem. Pedidos repetidos que deram certo
// (ex.: atualização automática a cada 5 s) aparecem no máximo a cada 30 s.
// ---------------------------------------------------------------------------
export const doProprioPc = ip => ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
// Endereços IPv4 deste computador na rede local
export const enderecosRede = () =>
  Object.values(os.networkInterfaces())
    .flat()
    .filter(i => i && i.family === 'IPv4' && !i.internal)
    .map(i => i.address);
// Aceita o caminho colado do Explorador ("Copiar como caminho" vem entre aspas)
const limparCaminho = c =>
  String(c || '')
    .replace(/^["']+|["']+$/g, '')
    .trim() || null;
export const horaLog = () => new Date().toLocaleTimeString('pt-BR');
export function criarLogUmaVez(agora) {
  const ultimoLog = new Map();
  return function logUmaVez(chave, intervalo, linha) {
    const t = agora();
    if (t - (ultimoLog.get(chave) || 0) < intervalo) return;
    ultimoLog.set(chave, t);
    console.log(linha);
  };
}

export function createApp({ db, agora = Date.now, porta }) {
  const logUmaVez = criarLogUmaVez(agora);
  const app = express();
  app.disable('x-powered-by');

  // Registro de acessos vindos da rede (ver criarLogUmaVez)
  app.use((req, res, next) => {
    const ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
    if (doProprioPc(ip)) return next();
    const inicio = agora();
    res.on('finish', () => {
      const linha = `${horaLog()}  ${ip.padEnd(15)} ${req.method.padEnd(6)} ${req.originalUrl.slice(0, 80)} → ${res.statusCode} (${agora() - inicio} ms)${req.pessoa ? '  ' + req.pessoa.nome : ''}`;
      if (res.statusCode >= 400 || req.method !== 'GET') console.log(linha);
      else logUmaVez(ip + ' ' + req.path, 30000, linha);
    });
    next();
  });

  app.use(express.json({ limit: '2mb' }));

  // Erros que acontecem no navegador de quem acessa (a página manda para cá)
  app.post('/api/log-erro', express.text({ type: '*/*', limit: '20kb' }), (req, res) => {
    const ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
    let d = req.body;
    if (typeof d === 'string') {
      try {
        d = JSON.parse(d);
      } catch (e) {
        d = { msg: d };
      }
    }
    d = d || {};
    console.log(
      `${horaLog()}  ${ip.padEnd(15)} ERRO NO NAVEGADOR: ${String(d.msg || '').slice(0, 300)}${d.arquivo ? ' [' + String(d.arquivo).slice(0, 120) + (d.linha ? ':' + d.linha : '') + ']' : ''}  página: ${String(d.pagina || '').slice(0, 120)}`,
    );
    res.status(204).end();
  });

  // ===========================================================================
  // Utilidades
  // ===========================================================================
  class Erro extends Error {
    constructor(status, mensagem, extra) {
      super(mensagem);
      this.status = status;
      this.extra = extra;
    }
  }
  const ipDe = req => String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  const texto = (x, max) => (x == null ? null : String(x).trim().replace(/\s+/g, ' ').slice(0, max) || null);
  const rota = fn => (req, res, next) => {
    try {
      const r = fn(req, res);
      if (r && typeof r.then === 'function') r.catch(next);
    } catch (e) {
      next(e);
    }
  };
  const unico = e => e && /UNIQUE constraint failed/i.test(e.message);

  function evento(projetoId, pessoaId, txt) {
    db.prepare('INSERT INTO eventos (projeto_id, pessoa_id, texto, criado_em) VALUES (?, ?, ?, ?)').run(
      v(projetoId),
      v(pessoaId),
      txt,
      agora(),
    );
  }
  function exigePessoa(req) {
    if (!req.pessoa) throw new Erro(401, 'Identifique-se com seu nome antes de continuar');
    return req.pessoa;
  }
  function projetoOu404(id) {
    const p = db.prepare('SELECT * FROM projetos WHERE id = ?').get(Number(id));
    if (!p) throw new Erro(404, 'Projeto não encontrado');
    return p;
  }
  function exigeAberto(p) {
    if (p.encerrado) throw new Erro(409, 'O projeto está encerrado. Reabra o projeto para voltar a contar.');
  }
  const SQL_MOV = `SELECT m.*, o.codigo AS origem_codigo, o.nome AS origem_nome
                     FROM movimentos m JOIN origens o ON o.id = m.origem_id`;
  function movimentoOu404(id) {
    const m = db.prepare(SQL_MOV + ' WHERE m.id = ?').get(Number(id));
    if (!m) throw new Erro(404, 'Movimento não encontrado');
    return m;
  }
  function origemOu404(id) {
    const o = db.prepare('SELECT * FROM origens WHERE id = ?').get(Number(id));
    if (!o) throw new Erro(404, 'Origem não encontrada');
    return o;
  }
  function videoOu404(id) {
    const vi = db.prepare('SELECT * FROM videos WHERE id = ?').get(Number(id));
    if (!vi) throw new Erro(404, 'Vídeo não encontrado');
    return vi;
  }
  function sessaoOu404(id) {
    const s = db
      .prepare('SELECT s.*, pe.nome AS pessoa FROM sessoes s JOIN pessoas pe ON pe.id = s.pessoa_id WHERE s.id = ?')
      .get(Number(id));
    if (!s) throw new Erro(404, 'Contagem não encontrada');
    return s;
  }
  const rotuloSessao = (s, m, vi) => 'a contagem #' + s.id + ' de ' + m.codigo + ' em ' + vi.nome;

  // Janelas abertas agora (quem está contando o quê)
  function presencasAtivas(filtro = '', params = []) {
    const linhas = db
      .prepare(
        `
      SELECT pr.janela, pr.sessao_id, pr.pessoa_id, pr.desde, pr.posicao, pe.nome AS pessoa,
             s.projeto_id, s.movimento_id, s.video_id, s.ini, s.fim, s.status,
             m.codigo, m.destino, m.nome, o.codigo AS origem_codigo, o.nome AS origem_nome, vi.nome AS video, pj.nome AS projeto,
             vi.inicio_manual, vi.inicio_meta, vi.inicio_nome, vi.meta_utc AS v_meta_utc, pj.fuso, pj.meta_utc AS p_meta_utc
        FROM presencas pr
        JOIN pessoas pe ON pe.id = pr.pessoa_id
        JOIN sessoes s ON s.id = pr.sessao_id
        JOIN movimentos m ON m.id = s.movimento_id
        JOIN origens o ON o.id = m.origem_id
        JOIN videos vi ON vi.id = s.video_id
        JOIN projetos pj ON pj.id = s.projeto_id
       WHERE pr.sinal_em >= ? ${filtro}
       ORDER BY pr.desde`,
      )
      .all(agora() - PRESENCA_VALIDADE, ...params);
    return linhas.map(l => {
      const ini = inicioVideo(
        {
          inicio_manual: l.inicio_manual,
          inicio_meta: l.inicio_meta,
          inicio_nome: l.inicio_nome,
          meta_utc: l.v_meta_utc,
        },
        { fuso: l.fuso, meta_utc: l.p_meta_utc },
      );
      return {
        sessao_id: l.sessao_id,
        pessoa_id: l.pessoa_id,
        pessoa: l.pessoa,
        projeto_id: l.projeto_id,
        projeto: l.projeto,
        movimento_id: l.movimento_id,
        codigo: l.codigo,
        descricao: descricaoMov(l),
        video_id: l.video_id,
        video: l.video,
        desde: l.desde,
        hora: ini != null && l.posicao != null ? ini + l.posicao * 1000 : null,
        relogio_ini: ini != null ? ini + l.ini * 1000 : null,
        relogio_fim: ini != null ? ini + l.fim * 1000 : null,
        janela: l.janela,
      };
    });
  }
  // Nunca devolve o código de janela de outra pessoa
  const semJanela = (lista, minha) =>
    lista.map(({ janela, ...resto }) => ({ ...resto, minha: !!minha && janela === minha }));

  // ===========================================================================
  // Identificação: cada navegador manda o id da pessoa no cabeçalho X-Pessoa
  // ===========================================================================
  app.use('/api', (req, res, next) => {
    const id = Number(req.get('X-Pessoa') || (req.body && req.body.pessoa_id));
    if (id) {
      const p = db.prepare('SELECT id, nome FROM pessoas WHERE id = ?').get(id);
      if (p) {
        req.pessoa = p;
        db.prepare('UPDATE pessoas SET visto_em = ?, ultimo_ip = ? WHERE id = ?').run(agora(), ipDe(req), id);
      }
    }
    next();
  });

  app.post(
    '/api/pessoas',
    rota((req, res) => {
      const nome = texto(req.body && req.body.nome, 40);
      if (!nome || nome.length < 2) throw new Erro(400, 'Digite seu nome');
      let p = db.prepare('SELECT id, nome FROM pessoas WHERE nome = ?').get(nome);
      if (!p) {
        const r = db
          .prepare('INSERT INTO pessoas (nome, criado_em, visto_em, ultimo_ip) VALUES (?, ?, ?, ?)')
          .run(nome, agora(), agora(), ipDe(req));
        p = { id: Number(r.lastInsertRowid), nome };
      }
      res.json(p);
    }),
  );

  app.get(
    '/api/pessoas/eu',
    rota((req, res) => res.json(exigePessoa(req))),
  );
  // Ordem de cadastro de cada pessoa: define a cor dela (as primeiras nunca repetem cor)
  app.get(
    '/api/pessoas/cores',
    rota((req, res) => {
      res.json(
        Object.fromEntries(
          db
            .prepare('SELECT nome FROM pessoas ORDER BY id')
            .all()
            .map((p, k) => [p.nome, k]),
        ),
      );
    }),
  );

  // ===========================================================================
  // Visão geral
  // ===========================================================================
  app.get(
    '/api/visao-geral',
    rota((req, res) => {
      const projetos = db
        .prepare('SELECT id FROM projetos ORDER BY encerrado, criado_em DESC')
        .all()
        .map(({ id }) => {
          const rel = montarRelatorio(db, id);
          const p = rel.projeto;
          const ult = db
            .prepare(
              `SELECT MAX(c.criado_em) u FROM contagens c JOIN sessoes s ON s.id = c.sessao_id WHERE s.projeto_id = ?`,
            )
            .get(id).u;
          const sess = db
            .prepare(`SELECT status, COUNT(*) n FROM sessoes WHERE projeto_id = ? GROUP BY status`)
            .all(id);
          const nSess = st => (sess.find(x => x.status === st) || { n: 0 }).n;
          return {
            id: p.id,
            nome: p.nome,
            local: p.local,
            encerrado: !!p.encerrado,
            criado_em: p.criado_em,
            origens: rel.origens.length,
            movimentos: rel.movimentos.length,
            videos: rel.videos.length,
            periodo: rel.periodo,
            contagens: rel.contagensTotal,
            progresso: rel.progresso,
            sessoes_andamento: nSess('andamento'),
            sessoes_salvas: nSess('salva'),
            pessoas: rel.pessoas.map(x => x.nome),
            ultima_contagem: ult,
            // movimentos por situação: todo contado / em parte / sem contagem
            mov_feitos: rel.movimentos.filter(m => m.cobertura >= 0.995).length,
            mov_parciais: rel.movimentos.filter(m => m.cobertura > 0.005 && m.cobertura < 0.995).length,
          };
        });
      // atividade: aos poucos (?eventos=N, até 300)
      const limEv = Math.min(300, Math.max(5, Number(req.query.eventos) || 25));
      const online = db
        .prepare('SELECT id, nome, visto_em, ultimo_ip FROM pessoas WHERE visto_em >= ? ORDER BY nome')
        .all(agora() - ONLINE_MS);
      const eventos = db
        .prepare(
          `
      SELECT e.texto, e.criado_em, pe.nome AS pessoa, pr.nome AS projeto, e.projeto_id
        FROM eventos e LEFT JOIN pessoas pe ON pe.id = e.pessoa_id LEFT JOIN projetos pr ON pr.id = e.projeto_id
       ORDER BY e.id DESC LIMIT ?`,
        )
        .all(limEv + 1);
      res.json({
        projetos,
        online,
        contando: semJanela(presencasAtivas()),
        eventos: eventos.slice(0, limEv),
        mais_eventos: eventos.length > limEv,
      });
    }),
  );

  // ===========================================================================
  // Projetos
  // ===========================================================================
  app.post(
    '/api/projetos',
    rota((req, res) => {
      const pe = exigePessoa(req);
      const b = req.body || {};
      const nome = texto(b.nome, 80);
      if (!nome) throw new Erro(400, 'Dê um nome ao projeto');
      const r = db
        .prepare(
          'INSERT INTO projetos (nome, local, obs, pasta_videos, criado_em, criado_por) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(nome, texto(b.local, 120), texto(b.obs, 500), texto(b.pasta_videos, 400), agora(), pe.id);
      const id = Number(r.lastInsertRowid);
      evento(id, pe.id, 'criou o projeto');
      res.json({ id });
    }),
  );

  // Dados básicos do projeto (cadastros)
  app.get(
    '/api/projetos/:id',
    rota((req, res) => {
      const p = projetoOu404(req.params.id);
      const videos = videosComHorario(db.prepare('SELECT * FROM videos WHERE projeto_id = ?').all(p.id), p);
      const origens = ordenarOrigens(db.prepare('SELECT * FROM origens WHERE projeto_id = ?').all(p.id));
      const movimentos = db
        .prepare(
          `
      SELECT m.*, o.codigo AS origem_codigo, o.nome AS origem_nome,
             (SELECT COUNT(*) FROM sessoes s WHERE s.movimento_id = m.id AND s.status <> 'descartada') AS sessoes
        FROM movimentos m JOIN origens o ON o.id = m.origem_id
       WHERE m.projeto_id = ?`,
        )
        .all(p.id);
      ordenarMovimentos(movimentos);
      res.json({ projeto: p, videos, origens, movimentos });
    }),
  );

  app.put(
    '/api/projetos/:id',
    rota((req, res) => {
      const pe = exigePessoa(req);
      const p = projetoOu404(req.params.id);
      const b = req.body || {};
      const novo = { ...p };
      if ('nome' in b) {
        novo.nome = texto(b.nome, 80);
        if (!novo.nome) throw new Erro(400, 'Dê um nome ao projeto');
      }
      if ('local' in b) novo.local = texto(b.local, 120);
      if ('obs' in b) novo.obs = texto(b.obs, 500);
      if ('pasta_videos' in b) novo.pasta_videos = texto(b.pasta_videos, 400);
      if ('fuso' in b) {
        const f = Number(b.fuso);
        if (!isFinite(f) || f < -12 || f > 14) throw new Erro(400, 'Fuso inválido');
        novo.fuso = f;
      }
      if ('meta_utc' in b) novo.meta_utc = b.meta_utc ? 1 : 0;
      if ('bloco_min' in b) {
        const k = Number(b.bloco_min);
        if (![0, 5, 10, 15, 30, 60].includes(k)) throw new Erro(400, 'Bloco inválido');
        novo.bloco_min = k;
      }
      if ('encerrado' in b) novo.encerrado = b.encerrado ? 1 : 0;
      // período da contagem
      const segDia = x => {
        if (x == null || x === '') return null;
        const n = Number(x);
        if (!isFinite(n) || n < 0 || n >= 86400) throw new Erro(400, 'Horário inválido');
        return Math.round(n);
      };
      if ('data' in b) {
        const d = texto(b.data, 10);
        if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Erro(400, 'Data inválida');
        novo.data = d || null;
      }
      if ('hora_ini' in b) novo.hora_ini = segDia(b.hora_ini);
      if ('hora_fim' in b) novo.hora_fim = segDia(b.hora_fim);
      if ('duracao_min' in b) {
        const n = b.duracao_min == null || b.duracao_min === '' ? null : Number(b.duracao_min);
        if (n != null && (!isFinite(n) || n < 1 || n > 1440)) throw new Erro(400, 'Duração inválida');
        novo.duracao_min = n == null ? null : Math.round(n);
      }
      if ('faixa_base' in b) novo.faixa_base = b.faixa_base === 'relogio' ? 'relogio' : 'periodo';
      if (novo.hora_ini != null && novo.hora_fim != null && !novo.duracao_min && novo.hora_fim <= novo.hora_ini)
        throw new Erro(400, 'O fim da contagem precisa ser depois do início');
      if (novo.encerrado && !p.encerrado) {
        const n = db
          .prepare("SELECT COUNT(*) n FROM sessoes WHERE projeto_id = ? AND status = 'andamento'")
          .get(p.id).n;
        if (n && !b.forcar)
          throw new Erro(409, 'Ainda há ' + n + ' contagem(ns) em andamento. Salve ou descarte antes de encerrar.', {
            andamento: n,
          });
      }
      db.prepare(
        'UPDATE projetos SET nome = ?, local = ?, obs = ?, pasta_videos = ?, fuso = ?, meta_utc = ?, bloco_min = ?, encerrado = ?, data = ?, hora_ini = ?, hora_fim = ?, duracao_min = ?, faixa_base = ? WHERE id = ?',
      ).run(
        novo.nome,
        v(novo.local),
        v(novo.obs),
        v(novo.pasta_videos),
        novo.fuso,
        novo.meta_utc,
        novo.bloco_min,
        novo.encerrado,
        v(novo.data),
        v(novo.hora_ini),
        v(novo.hora_fim),
        v(novo.duracao_min),
        novo.faixa_base,
        p.id,
      );
      if (['data', 'hora_ini', 'hora_fim', 'duracao_min'].some(k => novo[k] !== p[k])) {
        const per = periodoContagem(novo, [...iniciosDoProjeto(db, novo).values()]);
        evento(
          p.id,
          pe.id,
          per
            ? 'definiu o período da contagem: ' +
                fmtHMS(per.i) +
                ' a ' +
                fmtHMS(per.f) +
                ' (' +
                fmtDur((per.f - per.i) / 1000) +
                ')'
            : 'mudou o período da contagem',
        );
      }
      if (novo.encerrado !== p.encerrado) {
        if (novo.encerrado)
          db.prepare('DELETE FROM presencas WHERE sessao_id IN (SELECT id FROM sessoes WHERE projeto_id = ?)').run(
            p.id,
          );
        evento(p.id, pe.id, novo.encerrado ? 'encerrou a contagem do projeto' : 'reabriu o projeto para contagem');
      }
      if (novo.fuso !== p.fuso || novo.meta_utc !== p.meta_utc) {
        evento(
          p.id,
          pe.id,
          'mudou o fuso para UTC ' +
            novo.fuso +
            ' (padrão dos arquivos: ' +
            (novo.meta_utc ? 'UTC' : 'hora local') +
            ')',
        );
      }
      if (novo.nome !== p.nome || novo.local !== p.local) evento(p.id, pe.id, 'editou os dados do projeto');
      res.json({ ok: true });
    }),
  );

  app.delete(
    '/api/projetos/:id',
    rota((req, res) => {
      exigePessoa(req);
      const p = projetoOu404(req.params.id);
      if (texto(req.body && req.body.confirmar, 80) !== p.nome)
        throw new Erro(400, 'Para excluir, digite o nome do projeto exatamente como está');
      transacao(db, () => {
        const sess = 'SELECT id FROM sessoes WHERE projeto_id = ?';
        db.prepare(`DELETE FROM presencas WHERE sessao_id IN (${sess})`).run(p.id);
        db.prepare(`DELETE FROM contagens WHERE sessao_id IN (${sess})`).run(p.id);
        db.prepare(`DELETE FROM coberturas WHERE sessao_id IN (${sess})`).run(p.id);
        db.prepare('DELETE FROM sessoes WHERE projeto_id = ?').run(p.id);
        db.prepare('DELETE FROM eventos WHERE projeto_id = ?').run(p.id);
        db.prepare('DELETE FROM movimentos WHERE projeto_id = ?').run(p.id);
        db.prepare('DELETE FROM origens WHERE projeto_id = ?').run(p.id);
        db.prepare('DELETE FROM videos WHERE projeto_id = ?').run(p.id);
        db.prepare('DELETE FROM projetos WHERE id = ?').run(p.id);
      });
      res.json({ ok: true });
    }),
  );

  // Painel do projeto: totais, faixas, matriz, linha do tempo, sessões e quem está contando
  app.get(
    '/api/projetos/:id/painel',
    rota((req, res) => {
      const p = projetoOu404(req.params.id);
      const rel = montarRelatorio(db, p.id);
      const limEv = Math.min(300, Math.max(5, Number(req.query.eventos) || 20));
      const eventos = db
        .prepare(
          `
      SELECT e.texto, e.criado_em, pe.nome AS pessoa FROM eventos e LEFT JOIN pessoas pe ON pe.id = e.pessoa_id
       WHERE e.projeto_id = ? ORDER BY e.id DESC LIMIT ?`,
        )
        .all(p.id, limEv + 1);
      res.json({
        ...rel,
        sessoes: listarSessoes(p),
        contando: semJanela(presencasAtivas('AND s.projeto_id = ?', [p.id])),
        eventos: eventos.slice(0, limEv),
        mais_eventos: eventos.length > limEv,
      });
    }),
  );

  app.get(
    '/api/projetos/:id/exportar',
    rota(async (req, res) => {
      const p = projetoOu404(req.params.id);
      const buf = await gerarExcel(montarRelatorio(db, p.id));
      const d = new Date(agora());
      const dia =
        d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      const base =
        p.nome
          .normalize('NFD')
          .replace(/[̀-ͯ]/g, '')
          .replace(/[^\w-]+/g, '_')
          .replace(/^_+|_+$/g, '') || 'projeto';
      const nome = base + '_contagem_' + dia + '.xlsx';
      if (req.pessoa) evento(p.id, req.pessoa.id, 'exportou a planilha Excel');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="' + nome + "\"; filename*=UTF-8''" + encodeURIComponent(nome),
      );
      res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.send(Buffer.from(buf));
    }),
  );

  // ===========================================================================
  // Origens e movimentos (origem → destino)
  // ===========================================================================
  const contagensDaOrigem = id =>
    db
      .prepare(
        `
    SELECT COUNT(*) n FROM contagens c JOIN sessoes s ON s.id = c.sessao_id JOIN movimentos m ON m.id = s.movimento_id
     WHERE m.origem_id = ? AND c.apagado_em IS NULL AND s.status <> 'descartada'`,
      )
      .get(id).n;
  const contagensDoMov = id =>
    db
      .prepare(
        `
    SELECT COUNT(*) n FROM contagens c JOIN sessoes s ON s.id = c.sessao_id
     WHERE s.movimento_id = ? AND c.apagado_em IS NULL AND s.status <> 'descartada'`,
      )
      .get(id).n;

  function apagarSessoesDe(filtroSql, param) {
    const sess = `SELECT id FROM sessoes WHERE ${filtroSql}`;
    db.prepare(`DELETE FROM presencas WHERE sessao_id IN (${sess})`).run(param);
    db.prepare(`DELETE FROM contagens WHERE sessao_id IN (${sess})`).run(param);
    db.prepare(`DELETE FROM coberturas WHERE sessao_id IN (${sess})`).run(param);
    db.prepare(`DELETE FROM sessoes WHERE ${filtroSql}`).run(param);
  }

  // Origem: número (ex.: 1); descrição opcional
  app.post(
    '/api/projetos/:id/origens',
    rota((req, res) => {
      const pe = exigePessoa(req);
      const p = projetoOu404(req.params.id);
      const b = req.body || {};
      const codigo = normalizarCodigo(texto(b.codigo, 12)),
        nome = texto(b.nome, 120) || '',
        tipo = b.tipo;
      if (!codigo) throw new Erro(400, 'Informe o número da origem (ex.: 1)');
      if (!TIPOS[tipo]) throw new Erro(400, 'Tipo inválido');
      const ordem = db.prepare('SELECT COALESCE(MAX(ordem), 0) + 1 AS o FROM origens WHERE projeto_id = ?').get(p.id).o;
      try {
        const r = db
          .prepare('INSERT INTO origens (projeto_id, codigo, nome, tipo, ordem, criado_em) VALUES (?, ?, ?, ?, ?, ?)')
          .run(p.id, codigo, nome, tipo, ordem, agora());
        evento(p.id, pe.id, 'cadastrou a origem ' + rotuloOrigem({ codigo, nome }));
        res.json({ id: Number(r.lastInsertRowid), codigo });
      } catch (e) {
        if (unico(e)) throw new Erro(409, 'Já existe a origem ' + codigo);
        throw e;
      }
    }),
  );

  app.put(
    '/api/origens/:id',
    rota((req, res) => {
      const pe = exigePessoa(req);
      const o = origemOu404(req.params.id);
      const b = req.body || {};
      const novo = { ...o };
      if ('codigo' in b) {
        novo.codigo = normalizarCodigo(texto(b.codigo, 12));
        if (!novo.codigo) throw new Erro(400, 'O número da origem não pode ficar vazio');
      }
      if ('nome' in b) novo.nome = texto(b.nome, 120) || '';
      if ('tipo' in b && b.tipo !== o.tipo) {
        if (!TIPOS[b.tipo]) throw new Erro(400, 'Tipo inválido');
        if (contagensDaOrigem(o.id)) throw new Erro(409, 'Esta origem já tem contagens; o tipo não pode mudar');
        novo.tipo = b.tipo;
      }
      try {
        transacao(db, () => {
          db.prepare('UPDATE origens SET codigo = ?, nome = ?, tipo = ? WHERE id = ?').run(
            novo.codigo,
            novo.nome,
            novo.tipo,
            o.id,
          );
          // o código de cada movimento acompanha o número da origem (ex.: 1A → 3A)
          db.prepare('UPDATE movimentos SET tipo = ?, codigo = ? || destino WHERE origem_id = ?').run(
            novo.tipo,
            novo.codigo,
            o.id,
          );
        });
      } catch (e) {
        if (unico(e))
          throw new Erro(409, 'Já existe a origem ' + novo.codigo + ' (ou um movimento com o mesmo código)');
        throw e;
      }
      if (novo.codigo !== o.codigo || novo.nome !== o.nome || novo.tipo !== o.tipo)
        evento(o.projeto_id, pe.id, 'editou a origem ' + rotuloOrigem(novo));
      res.json({ ok: true });
    }),
  );

  app.delete(
    '/api/origens/:id',
    rota((req, res) => {
      const pe = exigePessoa(req);
      const o = origemOu404(req.params.id);
      const n = contagensDaOrigem(o.id);
      if (n && req.query.forcar !== '1')
        throw new Erro(409, 'A origem ' + o.codigo + ' tem ' + n + ' contagens nos seus destinos', { contagens: n });
      transacao(db, () => {
        apagarSessoesDe('movimento_id IN (SELECT id FROM movimentos WHERE origem_id = ?)', o.id);
        db.prepare('DELETE FROM movimentos WHERE origem_id = ?').run(o.id);
        db.prepare('DELETE FROM origens WHERE id = ?').run(o.id);
      });
      evento(o.projeto_id, pe.id, 'excluiu a origem ' + o.codigo + (n ? ' e ' + n + ' contagens' : ''));
      res.json({ ok: true });
    }),
  );

  // Destino: letra (ex.: A); o movimento fica com o código origem+destino (ex.: 1A)
  app.post(
    '/api/origens/:id/movimentos',
    rota((req, res) => {
      const pe = exigePessoa(req);
      const o = origemOu404(req.params.id);
      const b = req.body || {};
      const destino = normalizarCodigo(texto(b.destino, 6));
      if (!destino) throw new Erro(400, 'Informe a letra do destino (ex.: A)');
      if (db.prepare('SELECT 1 FROM movimentos WHERE origem_id = ? AND destino = ?').get(o.id, destino))
        throw new Erro(409, 'A origem ' + o.codigo + ' já tem o destino ' + destino);
      const nome = texto(b.nome, 120) || '';
      const codigo = o.codigo + destino;
      const ordem = db
        .prepare('SELECT COALESCE(MAX(ordem), 0) + 1 AS o FROM movimentos WHERE origem_id = ?')
        .get(o.id).o;
      try {
        const r = db
          .prepare(
            'INSERT INTO movimentos (projeto_id, origem_id, codigo, destino, nome, tipo, ordem, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          )
          .run(o.projeto_id, o.id, codigo, destino, nome, o.tipo, ordem, agora());
        evento(
          o.projeto_id,
          pe.id,
          'cadastrou o movimento ' + rotuloMov({ codigo, destino, nome, origem_codigo: o.codigo, origem_nome: o.nome }),
        );
        res.json({ id: Number(r.lastInsertRowid), codigo });
      } catch (e) {
        if (unico(e)) throw new Erro(409, 'Já existe um movimento com o código ' + codigo);
        throw e;
      }
    }),
  );

  app.put(
    '/api/movimentos/:id',
    rota((req, res) => {
      const pe = exigePessoa(req);
      const m = movimentoOu404(req.params.id);
      const b = req.body || {};
      const novo = { ...m };
      if ('destino' in b) {
        novo.destino = normalizarCodigo(texto(b.destino, 6));
        if (!novo.destino) throw new Erro(400, 'A letra do destino não pode ficar vazia');
        if (
          db
            .prepare('SELECT 1 FROM movimentos WHERE origem_id = ? AND destino = ? AND id <> ?')
            .get(m.origem_id, novo.destino, m.id)
        ) {
          throw new Erro(409, 'A origem ' + m.origem_codigo + ' já tem o destino ' + novo.destino);
        }
        novo.codigo = m.origem_codigo + novo.destino;
      }
      if ('nome' in b) novo.nome = texto(b.nome, 120) || '';
      try {
        db.prepare('UPDATE movimentos SET codigo = ?, destino = ?, nome = ? WHERE id = ?').run(
          novo.codigo,
          novo.destino,
          novo.nome,
          m.id,
        );
      } catch (e) {
        if (unico(e)) throw new Erro(409, 'Já existe um movimento com o código ' + novo.codigo);
        throw e;
      }
      if (novo.codigo !== m.codigo || novo.nome !== m.nome)
        evento(m.projeto_id, pe.id, 'editou o movimento ' + rotuloMov(novo));
      res.json({ ok: true });
    }),
  );

  app.delete(
    '/api/movimentos/:id',
    rota((req, res) => {
      const pe = exigePessoa(req);
      const m = movimentoOu404(req.params.id);
      const n = contagensDoMov(m.id);
      if (n && req.query.forcar !== '1')
        throw new Erro(409, 'O movimento ' + m.codigo + ' tem ' + n + ' contagens', { contagens: n });
      transacao(db, () => {
        apagarSessoesDe('movimento_id = ?', m.id);
        db.prepare('DELETE FROM movimentos WHERE id = ?').run(m.id);
      });
      evento(m.projeto_id, pe.id, 'excluiu o movimento ' + rotuloMov(m) + (n ? ' e suas ' + n + ' contagens' : ''));
      res.json({ ok: true });
    }),
  );

  // O que já está contado/reservado neste movimento (para escolher vídeo e trecho)
  app.get(
    '/api/movimentos/:id/ocupacao',
    rota((req, res) => {
      const m = movimentoOu404(req.params.id);
      const p = projetoOu404(m.projeto_id);
      const vids = iniciosDoProjeto(db, p);
      res.json({
        movimento: m,
        projeto: dadosProjetoTela(p, vids),
        videos: videosComHorario([...vids.values()], p),
        salvas: trechosContados(db, m.id, vids),
        rascunhos: rascunhos(db, m.id, vids),
        // horário de cada contagem salva (para dizer quantas seriam substituídas num trecho)
        contagens_salvas: db
          .prepare(
            `
        SELECT s.video_id, c.t FROM contagens c JOIN sessoes s ON s.id = c.sessao_id
         WHERE s.movimento_id = ? AND s.status = 'salva' AND c.apagado_em IS NULL`,
          )
          .all(m.id)
          .map(c => {
            const vi = vids.get(c.video_id);
            return vi && vi.inicio != null ? vi.inicio + c.t * 1000 : null;
          })
          .filter(x => x != null),
      });
    }),
  );

  // ===========================================================================
  // Vídeos
  // ===========================================================================
  // Sobre o servidor: se quem pede está no próprio computador (pode abrir a janela de pasta) e os endereços na rede
  app.get(
    '/api/servidor',
    rota((req, res) => {
      const local = doProprioPc(String(req.socket.remoteAddress || ''));
      res.json({
        local,
        escolher_pasta: local && podeEscolherPasta(),
        enderecos: enderecosRede().map(ip => 'http://' + ip + ':' + porta),
      });
    }),
  );

  // Abre a janela "Selecionar pasta" do Windows no computador do servidor
  app.post(
    '/api/escolher-pasta',
    rota(async (req, res) => {
      exigePessoa(req);
      if (!doProprioPc(String(req.socket.remoteAddress || '')))
        throw new Erro(
          403,
          'A janela de escolher pasta só abre no computador onde o programa está rodando. Digite o caminho da pasta.',
        );
      try {
        res.json({ pasta: await escolherPasta({ inicial: texto(req.body && req.body.inicial, 400) || '' }) });
      } catch (e) {
        throw new Erro(e.ocupado ? 409 : 500, e.message);
      }
    }),
  );

  // Prévia de uma pasta: quantos vídeos e quanto tempo, sem gravar nada
  app.post(
    '/api/pasta/previa',
    rota(async (req, res) => {
      exigePessoa(req);
      const pasta = limparCaminho(texto(req.body && req.body.pasta, 400));
      if (!pasta) throw new Erro(400, 'Informe a pasta');
      let arquivos;
      try {
        arquivos = listarPasta(pasta);
      } catch {
        throw new Erro(400, 'Não encontrei a pasta "' + pasta + '" neste computador');
      }
      const videos = [];
      for (const arq of arquivos) {
        const i = await lerVideo(arq);
        videos.push({ nome: i.nome, tamanho: i.tamanho, duracao: i.duracao, erro: i.erro || null });
      }
      res.json({ pasta, videos });
    }),
  );

  app.post(
    '/api/projetos/:id/videos/ler-pasta',
    rota(async (req, res) => {
      const pe = exigePessoa(req);
      const p = projetoOu404(req.params.id);
      const pasta = limparCaminho(texto(req.body && req.body.pasta, 400) || p.pasta_videos);
      if (!pasta) throw new Erro(400, 'Informe a pasta onde estão os vídeos (neste computador servidor)');
      let arquivos;
      try {
        arquivos = listarPasta(pasta);
      } catch (e) {
        throw new Erro(400, 'Não encontrei a pasta "' + pasta + '" neste computador');
      }
      if (!arquivos.length) throw new Erro(400, 'Nenhum vídeo (.mov, .mp4) na pasta "' + pasta + '"');
      const resultado = { novos: 0, atualizados: 0, erros: [], avisos: [] };
      for (const arq of arquivos) {
        const info = await lerVideo(arq);
        if (info.erro) resultado.erros.push(info.nome + ': ' + info.erro);
        const detectado = detectarMetaUtc(info.inicio_meta, info.inicio_nome, p.fuso, info.duracao);
        if (info.inicio_meta != null && info.inicio_nome != null && detectado == null) {
          resultado.avisos.push(
            info.nome + ': o horário gravado no arquivo e o do nome do arquivo não batem — confira o início',
          );
        }
        // mesmo caminho; ou o mesmo arquivo (nome + tamanho) que mudou de pasta ou de computador
        const existe =
          db.prepare('SELECT id, meta_utc FROM videos WHERE projeto_id = ? AND caminho = ?').get(p.id, arq) ||
          db
            .prepare('SELECT id, meta_utc, caminho FROM videos WHERE projeto_id = ? AND nome = ? AND tamanho = ?')
            .all(p.id, info.nome, info.tamanho)
            .find(x => !fs.existsSync(x.caminho));
        if (existe) {
          db.prepare(
            'UPDATE videos SET nome = ?, caminho = ?, tamanho = ?, duracao = ?, codec = ?, largura = ?, altura = ?, inicio_meta = ?, inicio_nome = ?, meta_utc = ? WHERE id = ?',
          ).run(
            info.nome,
            arq,
            info.tamanho,
            v(info.duracao),
            v(info.codec),
            v(info.largura),
            v(info.altura),
            v(info.inicio_meta),
            v(info.inicio_nome),
            existe.meta_utc != null ? existe.meta_utc : v(detectado),
            existe.id,
          );
          if (existe.caminho) resultado.movidos = (resultado.movidos || 0) + 1;
          resultado.atualizados++;
        } else {
          db.prepare(
            'INSERT INTO videos (projeto_id, nome, caminho, tamanho, duracao, codec, largura, altura, inicio_meta, inicio_nome, meta_utc) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          ).run(
            p.id,
            info.nome,
            arq,
            info.tamanho,
            v(info.duracao),
            v(info.codec),
            v(info.largura),
            v(info.altura),
            v(info.inicio_meta),
            v(info.inicio_nome),
            v(detectado),
          );
          resultado.novos++;
        }
      }
      db.prepare('UPDATE projetos SET pasta_videos = ? WHERE id = ?').run(pasta, p.id);
      evento(
        p.id,
        pe.id,
        'leu a pasta de vídeos (' + resultado.novos + ' novos, ' + resultado.atualizados + ' atualizados)',
      );
      res.json(resultado);
    }),
  );

  app.put(
    '/api/videos/:id',
    rota((req, res) => {
      const pe = exigePessoa(req);
      const vi = videoOu404(req.params.id);
      const b = req.body || {};
      if ('inicio_manual' in b) {
        const ms = b.inicio_manual == null ? null : Number(b.inicio_manual);
        if (ms != null && !isFinite(ms)) throw new Erro(400, 'Horário inválido');
        db.prepare('UPDATE videos SET inicio_manual = ? WHERE id = ?').run(ms, vi.id);
        evento(
          vi.projeto_id,
          pe.id,
          ms == null
            ? 'voltou o início de ' + vi.nome + ' para o horário do arquivo'
            : 'ajustou o início de ' + vi.nome + ' para ' + fmtHMS(ms),
        );
      }
      if ('meta_utc' in b) {
        const val = b.meta_utc == null ? null : b.meta_utc ? 1 : 0;
        db.prepare('UPDATE videos SET meta_utc = ? WHERE id = ?').run(val, vi.id);
        evento(
          vi.projeto_id,
          pe.id,
          'marcou o horário do arquivo de ' +
            vi.nome +
            ' como ' +
            (val == null ? 'padrão do projeto' : val ? 'UTC' : 'hora local'),
        );
      }
      if ('problema' in b) {
        const txt = b.problema == null ? null : texto(b.problema, 200) || 'não dá para assistir direito';
        db.prepare('UPDATE videos SET problema = ? WHERE id = ?').run(txt, vi.id);
        evento(
          vi.projeto_id,
          pe.id,
          txt
            ? 'marcou ' + vi.nome + ' como vídeo com problema (' + txt + ')'
            : 'tirou a marca de problema de ' + vi.nome,
        );
      }
      res.json({ ok: true });
    }),
  );

  app.delete(
    '/api/videos/:id',
    rota((req, res) => {
      const pe = exigePessoa(req);
      const vi = videoOu404(req.params.id);
      const n = db.prepare("SELECT COUNT(*) n FROM sessoes WHERE video_id = ? AND status <> 'descartada'").get(vi.id).n;
      if (n) throw new Erro(409, 'Este vídeo já tem contagens e não pode sair da lista');
      transacao(db, () => {
        apagarSessoesDe('video_id = ?', vi.id);
        db.prepare('DELETE FROM videos WHERE id = ?').run(vi.id);
      });
      evento(vi.projeto_id, pe.id, 'tirou o vídeo ' + vi.nome + ' da lista');
      res.json({ ok: true });
    }),
  );

  // Transmite o vídeo (com suporte a pular para qualquer ponto)
  app.get(
    '/api/videos/:id/arquivo',
    rota((req, res) => {
      const vi = videoOu404(req.params.id);
      if (!fs.existsSync(vi.caminho)) throw new Erro(404, 'O arquivo do vídeo não está mais em ' + vi.caminho);
      res.type('video/mp4');
      res.sendFile(path.resolve(vi.caminho), { acceptRanges: true, dotfiles: 'allow' }, err => {
        if (err && !res.headersSent) res.status(err.status || 500).end();
      });
    }),
  );

  // ===========================================================================
  // Sessões de contagem
  // ===========================================================================
  function listarSessoes(p) {
    const vids = iniciosDoProjeto(db, p);
    const linhas = db
      .prepare(
        `
      SELECT s.*, pe.nome AS pessoa, m.codigo, m.destino, m.nome, m.tipo, o.codigo AS origem_codigo, o.nome AS origem_nome,
             (SELECT COUNT(*) FROM contagens c WHERE c.sessao_id = s.id AND c.apagado_em IS NULL) AS contagens,
             (SELECT COALESCE(SUM(fim - ini), 0) FROM coberturas co WHERE co.sessao_id = s.id) AS segundos,
             (SELECT MAX(sinal_em) FROM presencas pr WHERE pr.sessao_id = s.id) AS sinal_em
        FROM sessoes s
        JOIN pessoas pe ON pe.id = s.pessoa_id
        JOIN movimentos m ON m.id = s.movimento_id
        JOIN origens o ON o.id = m.origem_id
       WHERE s.projeto_id = ?
       ORDER BY CASE s.status WHEN 'andamento' THEN 0 WHEN 'salva' THEN 1 ELSE 2 END, s.atualizado_em DESC`,
      )
      .all(p.id);
    return linhas.map(s => {
      const vi = vids.get(s.video_id);
      const ini = vi ? vi.inicio : null;
      return {
        id: s.id,
        status: s.status,
        substitui: !!s.substitui,
        pessoa_id: s.pessoa_id,
        pessoa: s.pessoa,
        movimento_id: s.movimento_id,
        codigo: s.codigo,
        descricao: descricaoMov(s),
        tipo: s.tipo,
        video_id: s.video_id,
        video: vi ? vi.nome : '?',
        relogio_ini: ini != null ? ini + s.ini * 1000 : null,
        relogio_fim: ini != null ? ini + s.fim * 1000 : null,
        contagens: s.contagens,
        segundos: s.segundos,
        criado_em: s.criado_em,
        atualizado_em: s.atualizado_em,
        salvo_em: s.salvo_em,
        aberta_agora: !!(s.sinal_em && s.sinal_em >= agora() - PRESENCA_VALIDADE),
      };
    });
  }

  // Dados do projeto que as telas de contagem usam (inclui o período da contagem e a origem das faixas)
  function dadosProjetoTela(p, vids) {
    const per = periodoContagem(p, [...vids.values()]);
    return {
      id: p.id,
      nome: p.nome,
      encerrado: !!p.encerrado,
      fuso: p.fuso,
      meta_utc: p.meta_utc,
      bloco_min: p.bloco_min,
      periodo: per,
      origem_faixas: p.faixa_base === 'relogio' || !per ? 0 : per.i,
    };
  }

  // Confere se o intervalo de uma sessão (rascunho) cabe no período da contagem e não invade outro rascunho do mesmo movimento
  function conferirIntervalo(m, vids, vi, ini, fim, excetoSessao) {
    const vv = vids.get(vi.id);
    if (vv.inicio == null)
      throw new Erro(409, 'O vídeo ' + vi.nome + ' está sem horário de início. Ajuste o início na página do projeto.');
    let a0 = 0,
      dur = vi.duracao || 0;
    const per = periodoContagem(projetoOu404(m.projeto_id), [...vids.values()]);
    if (per) {
      a0 = Math.max(0, (per.i - vv.inicio) / 1000);
      dur = Math.min(dur, (per.f - vv.inicio) / 1000);
      if (dur - a0 < 1)
        throw new Erro(
          400,
          'Este vídeo está fora do período da contagem (' + fmtHMS(per.i) + ' a ' + fmtHMS(per.f) + ')',
        );
      const pi = Number(ini) || 0,
        pf = isFinite(Number(fim)) && fim != null ? Number(fim) : vi.duracao || 0;
      if (pi >= dur - 0.5 || pf <= a0 + 0.5)
        throw new Erro(
          400,
          'Esse trecho fica fora do período da contagem (' +
            fmtHMS(per.i) +
            ' a ' +
            fmtHMS(per.f) +
            '). Ajuste o período nas Configurações do projeto, se precisar.',
        );
    }
    ini = Math.max(a0, Math.min(Number(ini) || 0, dur));
    fim = Math.max(a0, Math.min(isFinite(Number(fim)) && fim != null ? Number(fim) : dur, dur));
    if (fim - ini < 1) throw new Erro(400, 'Escolha um trecho de pelo menos 1 segundo');
    const w1 = vv.inicio + ini * 1000,
      w2 = vv.inicio + fim * 1000;
    const choque = rascunhos(db, m.id, vids, excetoSessao).find(r => r.i < w2 && r.f > w1);
    if (choque) {
      throw new Erro(
        409,
        choque.pessoa +
          ' já tem uma contagem em andamento de ' +
          m.codigo +
          ' entre ' +
          fmtHMS(choque.i) +
          ' e ' +
          fmtHMS(choque.f) +
          ' (' +
          choque.video +
          '). Ela precisa ser salva ou descartada antes.',
        { rascunho_de: choque.pessoa, sessao_id: choque.sessao_id },
      );
    }
    return { ini, fim, w1, w2 };
  }

  app.get(
    '/api/projetos/:id/sessoes',
    rota((req, res) => res.json(listarSessoes(projetoOu404(req.params.id)))),
  );

  // Começa uma contagem (rascunho)
  app.post(
    '/api/sessoes',
    rota((req, res) => {
      const pe = exigePessoa(req);
      const b = req.body || {};
      const m = movimentoOu404(b.movimento_id);
      const vi = videoOu404(b.video_id);
      if (vi.projeto_id !== m.projeto_id) throw new Erro(400, 'Vídeo de outro projeto');
      const p = projetoOu404(m.projeto_id);
      exigeAberto(p);
      const id = transacao(db, () => {
        const vids = iniciosDoProjeto(db, p);
        const { ini, fim } = conferirIntervalo(m, vids, vi, b.ini, b.fim, null);
        const r = db
          .prepare(
            `INSERT INTO sessoes (projeto_id, movimento_id, video_id, pessoa_id, ini, fim, substitui, status, criado_em, atualizado_em)
                            VALUES (?, ?, ?, ?, ?, ?, ?, 'andamento', ?, ?)`,
          )
          .run(p.id, m.id, vi.id, pe.id, ini, fim, b.substitui ? 1 : 0, agora(), agora());
        return Number(r.lastInsertRowid);
      });
      const s = sessaoOu404(id);
      const vv = iniciosDoProjeto(db, p).get(vi.id);
      evento(
        p.id,
        pe.id,
        'começou ' +
          rotuloSessao(s, m, vi) +
          ' (' +
          fmtHMS(vv.inicio + s.ini * 1000) +
          '–' +
          fmtHMS(vv.inicio + s.fim * 1000) +
          (s.substitui ? ', recontando o que já existia' : '') +
          ')',
      );
      res.json({ id });
    }),
  );

  // Tudo o que a página de contagem precisa (consultado a cada poucos segundos)
  app.get(
    '/api/sessoes/:id/estado',
    rota((req, res) => {
      const s = sessaoOu404(req.params.id);
      const m = movimentoOu404(s.movimento_id);
      const p = projetoOu404(s.projeto_id);
      const vids = iniciosDoProjeto(db, p);
      const vi = vids.get(s.video_id);
      const janela = texto(req.query.janela, 64);
      const presenca = db
        .prepare(
          'SELECT pr.janela, pr.pessoa_id, pe.nome AS pessoa FROM presencas pr JOIN pessoas pe ON pe.id = pr.pessoa_id WHERE pr.sessao_id = ? AND pr.sinal_em >= ?',
        )
        .get(s.id, agora() - PRESENCA_VALIDADE);
      res.json({
        sessao: { ...s, substitui: !!s.substitui },
        movimento: m,
        projeto: dadosProjetoTela(p, vids),
        video: {
          id: vi.id,
          nome: vi.nome,
          duracao: vi.duracao,
          codec: vi.codec,
          largura: vi.largura,
          altura: vi.altura,
          inicio: vi.inicio,
        },
        videos: videosComHorario([...vids.values()], p).map(x => ({
          id: x.id,
          nome: x.nome,
          inicio: x.inicio,
          fim: x.fim,
          duracao: x.duracao,
        })),
        contagens: db
          .prepare(
            'SELECT c.id, c.t, c.categoria, c.pessoa_id, pe.nome AS pessoa, c.criado_em, c.estimado FROM contagens c JOIN pessoas pe ON pe.id = c.pessoa_id WHERE c.sessao_id = ? AND c.apagado_em IS NULL ORDER BY c.criado_em',
          )
          .all(s.id),
        coberturas: db
          .prepare('SELECT ini, fim FROM coberturas WHERE sessao_id = ? ORDER BY ini')
          .all(s.id)
          .map(c => [c.ini, c.fim]),
        salvas: trechosContados(db, m.id, vids, { exceto: s.id }),
        rascunhos: rascunhos(db, m.id, vids, s.id),
        presenca: presenca
          ? { pessoa: presenca.pessoa, pessoa_id: presenca.pessoa_id, minha: presenca.janela === janela }
          : null,
        pode_editar: !!req.pessoa && s.status !== 'descartada' && !p.encerrado,
      });
    }),
  );

  // Muda o trecho ou o modo (só rascunho, só quem começou)
  app.put(
    '/api/sessoes/:id',
    rota((req, res) => {
      exigePessoa(req);
      const s = sessaoOu404(req.params.id);
      if (s.status !== 'andamento') throw new Erro(409, 'Só dá para mudar o trecho de uma contagem em andamento');
      const m = movimentoOu404(s.movimento_id);
      const p = projetoOu404(s.projeto_id);
      exigeAberto(p);
      const vi = videoOu404(s.video_id);
      const b = req.body || {};
      transacao(db, () => {
        const vids = iniciosDoProjeto(db, p);
        const { ini, fim } = conferirIntervalo(
          m,
          vids,
          vi,
          'ini' in b ? b.ini : s.ini,
          'fim' in b ? b.fim : s.fim,
          s.id,
        );
        const subst = 'substitui' in b ? (b.substitui ? 1 : 0) : s.substitui;
        db.prepare('UPDATE sessoes SET ini = ?, fim = ?, substitui = ?, atualizado_em = ? WHERE id = ?').run(
          ini,
          fim,
          subst,
          agora(),
          s.id,
        );
      });
      res.json({ ok: true });
    }),
  );

  // Abre a sessão nesta janela para contar ou revisar. Qualquer pessoa pode revisar a
  // contagem de outra; cada item fica registrado em nome de quem o fez. Uma janela por vez.
  app.post(
    '/api/sessoes/:id/abrir',
    rota((req, res) => {
      const pe = exigePessoa(req);
      const s = sessaoOu404(req.params.id);
      const b = req.body || {};
      const janela = texto(b.janela, 64);
      if (!janela) throw new Erro(400, 'Janela inválida');
      if (s.status === 'descartada') throw new Erro(409, 'Esta contagem foi descartada');
      exigeAberto(projetoOu404(s.projeto_id));
      const nova = transacao(db, () => {
        db.prepare('DELETE FROM presencas WHERE sinal_em < ?').run(agora() - PRESENCA_VALIDADE);
        const outra = db
          .prepare(
            'SELECT pr.janela, pr.pessoa_id, pe.nome FROM presencas pr JOIN pessoas pe ON pe.id = pr.pessoa_id WHERE pr.sessao_id = ? AND pr.janela <> ?',
          )
          .get(s.id, janela);
        if (outra) {
          const mesma = outra.pessoa_id === pe.id;
          if (!mesma)
            throw new Erro(409, outra.nome + ' está com esta contagem aberta agora', {
              outra_janela: true,
              aberta_por: outra.nome,
              mesma_pessoa: false,
            });
          if (!b.forcar)
            throw new Erro(409, 'Esta contagem já está aberta em outra janela sua', {
              outra_janela: true,
              mesma_pessoa: true,
            });
        }
        const ja = db.prepare('SELECT 1 FROM presencas WHERE janela = ? AND sessao_id = ?').get(janela, s.id);
        db.prepare('DELETE FROM presencas WHERE sessao_id = ? AND janela <> ?').run(s.id, janela);
        db.prepare(
          `INSERT INTO presencas (janela, sessao_id, pessoa_id, desde, sinal_em, posicao) VALUES (?, ?, ?, ?, ?, NULL)
                  ON CONFLICT (janela) DO UPDATE SET sessao_id = excluded.sessao_id, sinal_em = excluded.sinal_em,
                    desde = CASE WHEN presencas.sessao_id = excluded.sessao_id THEN presencas.desde ELSE excluded.desde END`,
        ).run(janela, s.id, pe.id, agora(), agora());
        return !ja;
      });
      if (nova && s.pessoa_id !== pe.id) {
        const m = movimentoOu404(s.movimento_id),
          vi = videoOu404(s.video_id);
        evento(s.projeto_id, pe.id, 'abriu para revisar ' + rotuloSessao(s, m, vi) + ' (de ' + s.pessoa + ')');
      }
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/presencas/sinal',
    rota((req, res) => {
      const b = req.body || {};
      const pos = Number(b.posicao);
      const r = db
        .prepare('UPDATE presencas SET sinal_em = ?, posicao = ? WHERE janela = ? AND sinal_em >= ?')
        .run(agora(), isFinite(pos) ? pos : null, v(texto(b.janela, 64)), agora() - PRESENCA_VALIDADE);
      res.json({ ok: r.changes > 0 });
    }),
  );

  app.post(
    '/api/presencas/liberar',
    rota((req, res) => {
      const janela = texto(req.body && req.body.janela, 64);
      if (janela) db.prepare('DELETE FROM presencas WHERE janela = ?').run(janela);
      res.json({ ok: true });
    }),
  );

  // Para contar ou registrar trechos: a sessão precisa estar aberta nesta janela
  function exigeEdicao(req, sessaoId) {
    const pe = exigePessoa(req);
    const s = sessaoOu404(sessaoId);
    if (s.status === 'descartada') throw new Erro(409, 'Esta contagem foi descartada');
    const p = projetoOu404(s.projeto_id);
    exigeAberto(p);
    const janela = texto(req.body && req.body.janela, 64);
    const pr = db
      .prepare('SELECT 1 FROM presencas WHERE janela = ? AND sessao_id = ? AND sinal_em >= ?')
      .get(v(janela), s.id, agora() - PRESENCA_VALIDADE);
    if (!pr)
      throw new Erro(409, 'A contagem não está mais aberta nesta janela. Recarregue a página.', { sem_presenca: true });
    return { pe, s, p };
  }

  app.post(
    '/api/sessoes/:id/contagens',
    rota((req, res) => {
      const { pe, s, p } = exigeEdicao(req, req.params.id);
      const b = req.body || {};
      const id = texto(b.id, 64);
      if (!id) throw new Erro(400, 'Contagem sem identificador');
      const m = movimentoOu404(s.movimento_id);
      if (!categoriaValida(m.tipo, b.categoria)) throw new Erro(400, 'Categoria inválida para este movimento');
      const t = Number(b.t);
      if (!isFinite(t)) throw new Erro(400, 'Tempo do vídeo inválido');
      if (db.prepare('SELECT 1 FROM contagens WHERE id = ?').get(id)) return res.json({ ok: true, repetida: true });
      if (t < s.ini - 0.5 || t > s.fim + 0.5) throw new Erro(409, 'Fora do trecho escolhido para esta contagem');
      if (!s.substitui) {
        const vids = iniciosDoProjeto(db, p);
        const w = vids.get(s.video_id).inicio + t * 1000;
        const ja = trechosContados(db, m.id, vids, { exceto: s.id }).find(c => w > c.i + 300 && w < c.f - 300);
        if (ja)
          throw new Erro(
            409,
            'O horário ' + fmtHMS(w) + ' de ' + m.codigo + ' já foi contado por ' + ja.pessoa + ' (' + ja.video + ')',
            { trecho_de: ja.pessoa },
          );
      }
      db.prepare(
        'INSERT INTO contagens (id, sessao_id, t, categoria, pessoa_id, ip, criado_em, estimado) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(id, s.id, t, b.categoria, pe.id, ipDe(req), agora(), b.estimado ? 1 : 0);
      db.prepare('UPDATE sessoes SET atualizado_em = ? WHERE id = ?').run(agora(), s.id);
      res.json({ ok: true });
    }),
  );

  app.delete(
    '/api/contagens/:id',
    rota((req, res) => {
      const pe = exigePessoa(req);
      const c = db.prepare('SELECT * FROM contagens WHERE id = ?').get(String(req.params.id));
      if (!c) return res.json({ ok: true });
      const s = sessaoOu404(c.sessao_id);
      const revisando = db
        .prepare('SELECT 1 FROM presencas WHERE sessao_id = ? AND pessoa_id = ? AND sinal_em >= ?')
        .get(s.id, pe.id, agora() - PRESENCA_VALIDADE);
      if (c.pessoa_id !== pe.id && !revisando) throw new Erro(403, 'Abra a contagem para desfazer itens dela');
      if (s.status === 'descartada') throw new Erro(409, 'Esta contagem foi descartada');
      exigeAberto(projetoOu404(s.projeto_id));
      const motivo = req.query.motivo === 'ajuste' ? 'ajuste manual do valor da faixa' : 'desfeita';
      db.prepare(
        'UPDATE contagens SET apagado_em = ?, apagado_por = ?, apagado_motivo = ? WHERE id = ? AND apagado_em IS NULL',
      ).run(agora(), pe.id, motivo, c.id);
      db.prepare('UPDATE sessoes SET atualizado_em = ? WHERE id = ?').run(agora(), s.id);
      res.json({ ok: true });
    }),
  );

  // Trechos assistidos: só dentro do trecho da sessão e, se ela não substitui, fora do que já foi salvo
  app.post(
    '/api/sessoes/:id/coberturas',
    rota((req, res) => {
      const { s, p } = exigeEdicao(req, req.params.id);
      const b = req.body || {};
      let trechos = (Array.isArray(b.trechos) ? b.trechos : [])
        .slice(0, 2000)
        .map(x => [Math.max(s.ini, Number(x && x[0])), Math.min(s.fim, Number(x && x[1]))])
        .filter(([a, f]) => isFinite(a) && isFinite(f) && f >= a);
      if (!trechos.length) return res.json({ ok: true });
      transacao(db, () => {
        let bloqueados = [];
        if (!s.substitui) {
          const vids = iniciosDoProjeto(db, p);
          bloqueados = paraVideo(
            trechosContados(db, s.movimento_id, vids, { exceto: s.id }),
            vids.get(s.video_id).inicio,
          );
          trechos = subtrair(trechos, bloqueados);
        }
        const meus = db
          .prepare('SELECT ini, fim FROM coberturas WHERE sessao_id = ?')
          .all(s.id)
          .map(c => [c.ini, c.fim]);
        // avanços dentro do trecho (ex.: semáforo parado) contam como assistidos
        const todos = preencherPulos([...meus, ...trechos], bloqueados);
        db.prepare('DELETE FROM coberturas WHERE sessao_id = ?').run(s.id);
        const ins = db.prepare('INSERT INTO coberturas (sessao_id, ini, fim) VALUES (?, ?, ?)');
        for (const [a, f] of todos) ins.run(s.id, a, f);
        db.prepare('UPDATE sessoes SET atualizado_em = ? WHERE id = ?').run(agora(), s.id);
      });
      res.json({ ok: true });
    }),
  );

  // Reiniciar: zera os itens e o trecho assistido desta contagem para começar de novo
  // (os itens ficam guardados como "reiniciada" para conferência)
  app.post(
    '/api/sessoes/:id/reiniciar',
    rota((req, res) => {
      const { pe, s, p } = exigeEdicao(req, req.params.id);
      const m = movimentoOu404(s.movimento_id);
      const vi = videoOu404(s.video_id);
      const n = transacao(db, () => {
        const r = db
          .prepare(
            "UPDATE contagens SET apagado_em = ?, apagado_por = ?, apagado_motivo = 'contagem reiniciada' WHERE sessao_id = ? AND apagado_em IS NULL",
          )
          .run(agora(), pe.id, s.id).changes;
        db.prepare('DELETE FROM coberturas WHERE sessao_id = ?').run(s.id);
        db.prepare('UPDATE sessoes SET atualizado_em = ? WHERE id = ?').run(agora(), s.id);
        return r;
      });
      evento(p.id, pe.id, 'reiniciou ' + rotuloSessao(s, m, vi) + ' (' + n + ' itens zerados)');
      res.json({ ok: true, zerados: n });
    }),
  );

  // Apagar os itens de um trecho do vídeo (de qualquer pessoa; opcionalmente só uma categoria).
  // Os itens ficam guardados como apagados, com quem apagou.
  app.post(
    '/api/sessoes/:id/apagar-trecho',
    rota((req, res) => {
      const { pe, s, p } = exigeEdicao(req, req.params.id);
      const b = req.body || {};
      let ini = Number(b.ini),
        fim = Number(b.fim);
      if (!isFinite(ini) || !isFinite(fim)) throw new Erro(400, 'Trecho inválido');
      if (fim < ini) [ini, fim] = [fim, ini];
      const m = movimentoOu404(s.movimento_id);
      const cat = b.categoria ? String(b.categoria) : null;
      if (cat && !categoriaValida(m.tipo, cat)) throw new Erro(400, 'Categoria inválida');
      const vi = videoOu404(s.video_id);
      const base = iniciosDoProjeto(db, p).get(s.video_id).inicio;
      const faixa =
        base != null
          ? fmtHMS(base + ini * 1000) + '–' + fmtHMS(base + fim * 1000)
          : ini.toFixed(1) + '–' + fim.toFixed(1) + ' s';
      const r = db
        .prepare(
          `UPDATE contagens SET apagado_em = ?, apagado_por = ?, apagado_motivo = ?
                           WHERE sessao_id = ? AND apagado_em IS NULL AND t >= ? AND t <= ?` +
            (cat ? ' AND categoria = ?' : ''),
        )
        .run(agora(), pe.id, 'apagado no trecho ' + faixa, s.id, ini - 0.05, fim + 0.05, ...(cat ? [cat] : []));
      db.prepare('UPDATE sessoes SET atualizado_em = ? WHERE id = ?').run(agora(), s.id);
      if (r.changes)
        evento(
          p.id,
          pe.id,
          'apagou ' +
            r.changes +
            ' itens de ' +
            faixa +
            ' em ' +
            rotuloSessao(s, m, vi) +
            (cat ? ' (só ' + cat + ')' : ''),
        );
      res.json({ ok: true, apagados: r.changes });
    }),
  );

  // Salvar: a contagem passa a valer. Se ela substitui, o que outras contagens salvas tinham
  // neste mesmo horário (deste movimento, em qualquer vídeo) é descartado agora.
  app.post(
    '/api/sessoes/:id/salvar',
    rota((req, res) => {
      const pe = exigePessoa(req);
      const s = sessaoOu404(req.params.id);
      if (s.status === 'descartada') throw new Erro(409, 'Esta contagem foi descartada');
      const p = projetoOu404(s.projeto_id);
      exigeAberto(p);
      const m = movimentoOu404(s.movimento_id);
      const vi = videoOu404(s.video_id);
      const resultado = transacao(db, () => {
        let substituidas = 0;
        if (s.substitui) {
          const vids = iniciosDoProjeto(db, p);
          const base = vids.get(s.video_id).inicio;
          const minhas = db
            .prepare('SELECT ini, fim FROM coberturas WHERE sessao_id = ?')
            .all(s.id)
            .map(c => ({ i: base + c.ini * 1000, f: base + c.fim * 1000 }));
          const outras = db
            .prepare("SELECT id, video_id FROM sessoes WHERE movimento_id = ? AND status = 'salva' AND id <> ?")
            .all(s.movimento_id, s.id);
          const motivo = 'substituída pela contagem #' + s.id + ' de ' + pe.nome + ' (' + vi.nome + ')';
          for (const o of outras) {
            const ov = vids.get(o.video_id);
            if (!ov || ov.inicio == null) continue;
            const tirar = paraVideo(minhas, ov.inicio);
            for (const [a, f] of tirar) {
              substituidas += db
                .prepare(
                  `UPDATE contagens SET apagado_em = ?, apagado_por = ?, apagado_motivo = ?
                                         WHERE sessao_id = ? AND apagado_em IS NULL AND t >= ? AND t <= ?`,
                )
                .run(agora(), pe.id, motivo, o.id, a, f).changes;
            }
            const cob = db
              .prepare('SELECT ini, fim FROM coberturas WHERE sessao_id = ?')
              .all(o.id)
              .map(c => [c.ini, c.fim]);
            const resta = subtrair(cob, tirar);
            db.prepare('DELETE FROM coberturas WHERE sessao_id = ?').run(o.id);
            for (const [a, f] of resta)
              db.prepare('INSERT INTO coberturas (sessao_id, ini, fim) VALUES (?, ?, ?)').run(o.id, a, f);
          }
        }
        db.prepare(
          "UPDATE sessoes SET status = 'salva', salvo_em = COALESCE(salvo_em, ?), atualizado_em = ? WHERE id = ?",
        ).run(agora(), agora(), s.id);
        return { substituidas };
      });
      const n = db.prepare('SELECT COUNT(*) n FROM contagens WHERE sessao_id = ? AND apagado_em IS NULL').get(s.id).n;
      evento(
        p.id,
        pe.id,
        'salvou ' +
          rotuloSessao(s, m, vi) +
          ' (' +
          n +
          ' contagens' +
          (resultado.substituidas
            ? '; ' + resultado.substituidas + ' contagens antigas do mesmo horário foram substituídas'
            : '') +
          ')',
      );
      res.json({ ok: true, ...resultado });
    }),
  );

  // Descartar: a contagem deixa de valer (fica guardada para conferência)
  app.post(
    '/api/sessoes/:id/descartar',
    rota((req, res) => {
      const pe = exigePessoa(req);
      const s = sessaoOu404(req.params.id);
      if (s.status === 'descartada') return res.json({ ok: true });
      const p = projetoOu404(s.projeto_id);
      exigeAberto(p);
      if (s.pessoa_id !== pe.id) {
        const aberta = db
          .prepare('SELECT 1 FROM presencas WHERE sessao_id = ? AND sinal_em >= ?')
          .get(s.id, agora() - PRESENCA_VALIDADE);
        if (aberta) throw new Erro(409, s.pessoa + ' está com esta contagem aberta agora');
        if (!(req.body && req.body.confirmar_de_outra_pessoa))
          throw new Erro(409, 'Esta contagem é de ' + s.pessoa + '. Confirme para descartar mesmo assim.', {
            de_outra_pessoa: true,
          });
      }
      const m = movimentoOu404(s.movimento_id);
      const vi = videoOu404(s.video_id);
      transacao(db, () => {
        db.prepare(
          "UPDATE contagens SET apagado_em = ?, apagado_por = ?, apagado_motivo = 'contagem descartada' WHERE sessao_id = ? AND apagado_em IS NULL",
        ).run(agora(), pe.id, s.id);
        db.prepare('DELETE FROM coberturas WHERE sessao_id = ?').run(s.id);
        db.prepare('DELETE FROM presencas WHERE sessao_id = ?').run(s.id);
        db.prepare(
          "UPDATE sessoes SET status = 'descartada', descartado_em = ?, descartado_por = ?, atualizado_em = ? WHERE id = ?",
        ).run(agora(), pe.id, agora(), s.id);
      });
      evento(
        p.id,
        pe.id,
        'descartou ' + rotuloSessao(s, m, vi) + (s.pessoa_id !== pe.id ? ' (era de ' + s.pessoa + ')' : ''),
      );
      res.json({ ok: true });
    }),
  );

  // ===========================================================================
  // Páginas e erros
  // ===========================================================================
  // no-cache: o navegador sempre confere se há versão nova (evita tela velha depois de atualizar o programa)
  app.use(
    express.static(path.join(RAIZ, 'public'), {
      extensions: ['html'],
      setHeaders: res => res.setHeader('Cache-Control', 'no-cache'),
    }),
  );
  app.use('/api', (req, res) => res.status(404).json({ erro: 'Rota não encontrada' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
    if (status >= 500) console.error(err);
    res
      .status(status)
      .json({ erro: status >= 500 ? 'Erro interno no servidor: ' + err.message : err.message, ...(err.extra || {}) });
  });

  return app;
}
