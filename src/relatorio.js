// Monta o resumo completo de um projeto a partir das contagens SALVAS: vídeos com horário,
// faixas e totais por movimento, matriz por faixa, matriz origem × destino e quem contou.
// Usado no painel do projeto, na visão geral e no Excel.
import { TIPOS, zeros, somar } from '../public/js/categorias.js';
import {
  inicioVideo,
  origemInicio,
  metaEmUtc,
  montarFaixas,
  trechosRelogio,
  faixaMaisPerto,
  juntar,
  periodoContagem,
} from '../public/js/faixas.js';
import { descricaoMov, ordenarOrigens, ordenarMovimentos } from '../public/js/rotulos.js';

export function videosComHorario(videos, p) {
  return videos
    .map(v => {
      const inicio = v.inicio !== undefined ? v.inicio : inicioVideo(v, p);
      const fim = inicio != null && v.duracao ? inicio + v.duracao * 1000 : null;
      return { ...v, inicio, fim, origem: origemInicio(v, p), meta_em_utc: metaEmUtc(v, p) };
    })
    .sort((a, b) => {
      if (a.inicio == null && b.inicio == null) return a.nome.localeCompare(b.nome);
      if (a.inicio == null) return 1;
      if (b.inicio == null) return -1;
      return a.inicio - b.inicio || a.nome.localeCompare(b.nome);
    });
}

export function montarRelatorio(db, projetoId) {
  const p = db.prepare('SELECT * FROM projetos WHERE id = ?').get(projetoId);
  if (!p) return null;
  const videos = videosComHorario(db.prepare('SELECT * FROM videos WHERE projeto_id = ?').all(projetoId), p);
  const vidPorId = new Map(videos.map(v => [v.id, v]));
  const origens = ordenarOrigens(db.prepare('SELECT * FROM origens WHERE projeto_id = ?').all(projetoId));
  const movimentos = db
    .prepare(
      `
    SELECT m.*, o.codigo AS origem_codigo, o.nome AS origem_nome
      FROM movimentos m JOIN origens o ON o.id = m.origem_id
     WHERE m.projeto_id = ?`,
    )
    .all(projetoId);
  ordenarMovimentos(movimentos);
  // Só o que foi salvo vale
  const contagensTodas = db
    .prepare(
      `
    SELECT s.movimento_id, s.video_id, s.id AS sessao_id, c.t, c.categoria, pe.nome AS pessoa
      FROM contagens c
      JOIN sessoes s ON s.id = c.sessao_id
      JOIN pessoas pe ON pe.id = c.pessoa_id
     WHERE s.projeto_id = ? AND s.status = 'salva' AND c.apagado_em IS NULL`,
    )
    .all(projetoId);
  const coberturasTodas = db
    .prepare(
      `
    SELECT s.movimento_id, s.video_id, s.id AS sessao_id, s.substitui, co.ini, co.fim, pe.nome AS pessoa
      FROM coberturas co
      JOIN sessoes s ON s.id = co.sessao_id
      JOIN pessoas pe ON pe.id = s.pessoa_id
     WHERE s.projeto_id = ? AND s.status = 'salva'`,
    )
    .all(projetoId);

  const horaDe = c => {
    const v = vidPorId.get(c.video_id);
    return v && v.inicio != null ? v.inicio + c.t * 1000 : null;
  };

  // Período da contagem (configurado no projeto; sem configuração, o dos vídeos). Só ele vale:
  // o que foi contado fora fica guardado, mas não entra nos totais, nas faixas nem no Excel.
  const per = periodoContagem(p, videos);
  p.origem_faixas = p.faixa_base === 'relogio' || !per ? 0 : per.i;
  const contagens = per
    ? contagensTodas.filter(c => {
        const t = horaDe(c);
        return t == null || (t >= per.i - 50 && t <= per.f + 50);
      })
    : contagensTodas;
  const coberturas = [];
  for (const c of coberturasTodas) {
    const v = vidPorId.get(c.video_id);
    if (!per || !v || v.inicio == null) {
      coberturas.push(c);
      continue;
    }
    const ini = Math.max(c.ini, (per.i - v.inicio) / 1000),
      fim = Math.min(c.fim, (per.f - v.inicio) / 1000);
    if (fim >= ini) coberturas.push({ ...c, ini, fim });
  }

  // Período com vídeo dentro do período da contagem (em horário de relógio): base do progresso
  const periodo = juntar(
    videos
      .filter(v => v.inicio != null && v.fim != null)
      .map(v => [per ? Math.max(per.i, v.inicio) : v.inicio, per ? Math.min(per.f, v.fim) : v.fim])
      .filter(([i, f]) => f > i),
    1000,
  ).map(([i, f]) => ({ i, f }));
  const periodoSeg = periodo.reduce((s, t) => s + (t.f - t.i) / 1000, 0);

  const pessoasGeral = new Map();
  const pessoaGeral = nome => {
    if (!pessoasGeral.has(nome)) pessoasGeral.set(nome, { nome, contagens: 0, segundos: 0, movimentos: new Set() });
    return pessoasGeral.get(nome);
  };

  const movs = movimentos.map(m => {
    const cobs = coberturas.filter(c => c.movimento_id === m.id);
    const conts = contagens.filter(c => c.movimento_id === m.id);
    const fx = montarFaixas(cobs, vidPorId, p);
    const porFaixa = fx.map(() => zeros(m.tipo));
    const total = zeros(m.tipo);
    const porPessoa = new Map();
    const pp = nome => {
      if (!porPessoa.has(nome)) porPessoa.set(nome, { nome, contagens: 0, segundos: 0 });
      return porPessoa.get(nome);
    };
    for (const c of conts) {
      const t = horaDe(c);
      if (t != null) {
        const k = faixaMaisPerto(fx, t);
        if (k >= 0) porFaixa[k][c.categoria] = (porFaixa[k][c.categoria] || 0) + 1;
      }
      total[c.categoria] = (total[c.categoria] || 0) + 1;
      pp(c.pessoa).contagens++;
      const g = pessoaGeral(c.pessoa);
      g.contagens++;
      g.movimentos.add(m.codigo);
    }
    for (const c of cobs) {
      pp(c.pessoa).segundos += c.fim - c.ini;
      const g = pessoaGeral(c.pessoa);
      g.segundos += c.fim - c.ini;
      g.movimentos.add(m.codigo);
    }
    const relogio = trechosRelogio(cobs, vidPorId, p);
    const segundos = relogio.reduce((s, t) => s + (t.f - t.i) / 1000, 0);

    // Trechos por contagem (sessão), em horário de relógio, para a linha do tempo clicável
    const linha = [];
    for (const sid of new Set(cobs.map(c => c.sessao_id))) {
      const dela = cobs.filter(c => c.sessao_id === sid);
      const v = vidPorId.get(dela[0].video_id);
      if (!v || v.inicio == null) continue;
      const itens = conts.filter(c => c.sessao_id === sid).length;
      for (const [i, f] of juntar(
        dela.map(c => [v.inicio + c.ini * 1000, v.inicio + c.fim * 1000]),
        1000,
      )) {
        linha.push({
          i,
          f,
          pessoa: dela[0].pessoa,
          sessao_id: sid,
          video: v.nome,
          itens,
          substitui: !!dela[0].substitui,
        });
      }
    }
    linha.sort((a, b) => a.i - b.i);

    return {
      id: m.id,
      codigo: m.codigo,
      destino: m.destino,
      nome: m.nome,
      tipo: m.tipo,
      ordem: m.ordem,
      origem_id: m.origem_id,
      origem_codigo: m.origem_codigo,
      origem_nome: m.origem_nome,
      descricao: descricaoMov(m),
      rotulo: descricaoMov(m) || 'origem ' + m.origem_codigo + ' → destino ' + m.destino,
      faixas: fx.map((f, k) => ({ ...f, cont: porFaixa[k], somas: somar(m.tipo, porFaixa[k]) })),
      total,
      somas: somar(m.tipo, total),
      contagens: conts.length,
      segundos,
      cobertura: periodoSeg ? Math.min(1, segundos / periodoSeg) : 0,
      pessoas: [...porPessoa.values()],
      relogio,
      linha,
    };
  });

  // Matriz: faixas de todos os movimentos juntos × total de cada movimento
  const uniao = montarFaixas(coberturas, vidPorId, p);
  const matriz = uniao.map(u => ({ i: u.i, f: u.f, videos: u.videos, valores: {} }));
  for (const m of movs) {
    const cont = uniao.map(() => zeros(m.tipo));
    for (const c of contagens) {
      if (c.movimento_id !== m.id) continue;
      const t = horaDe(c);
      if (t == null) continue;
      const k = faixaMaisPerto(uniao, t);
      if (k >= 0) cont[k][c.categoria] = (cont[k][c.categoria] || 0) + 1;
    }
    uniao.forEach((u, k) => {
      const cobre = m.relogio.some(t => (t.f > t.i ? t.i < u.f && t.f > u.i : t.i >= u.i && t.i <= u.f));
      matriz[k].valores[m.id] = cobre ? somar(m.tipo, cont[k]).geral : null;
    });
  }

  // Matriz origem × destino (total de cada movimento no período contado).
  // As letras de destino são as mesmas para todas as origens (o "A" é a mesma saída).
  const destinos = [...new Set(movs.map(m => m.destino))].sort((a, b) =>
    a.localeCompare(b, 'pt-BR', { numeric: true }),
  );
  const nomesDestino = {};
  for (const m of movs) if (m.nome && !nomesDestino[m.destino]) nomesDestino[m.destino] = m.nome;
  const od = origens.map(o => {
    const valores = {};
    let total = 0;
    for (const m of movs) {
      if (m.origem_id !== o.id) continue;
      valores[m.destino] = (valores[m.destino] || 0) + m.somas.geral;
      total += m.somas.geral;
    }
    return { id: o.id, codigo: o.codigo, nome: o.nome, tipo: o.tipo, valores, total };
  });

  const progresso =
    movs.length && periodoSeg ? movs.reduce((s, m) => s + m.segundos, 0) / (movs.length * periodoSeg) : 0;

  return {
    projeto: p,
    videos,
    periodo,
    periodoSeg,
    periodoContagem: per,
    origemFaixas: p.origem_faixas,
    origens: origens.map(o => ({ ...o, movimentos: movs.filter(m => m.origem_id === o.id).map(m => m.id) })),
    movimentos: movs,
    od: { destinos, nomesDestino, linhas: od },
    matriz,
    progresso: Math.min(1, progresso),
    contagensTotal: contagens.length,
    pessoas: [...pessoasGeral.values()].map(g => ({ ...g, movimentos: [...g.movimentos] })),
    tipos: Object.fromEntries(Object.entries(TIPOS).map(([k, T]) => [k, T.nome])),
  };
}
