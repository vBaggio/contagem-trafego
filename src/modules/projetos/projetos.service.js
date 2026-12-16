import { Conflito, EntradaInvalida, NaoEncontrado } from '../../shared/http/erros.js';
import { segDia, texto } from '../../shared/http/validar.js';
import { videosComHorario } from '../relatorio/relatorio.js';
import { fmtDur, fmtHMS, periodoContagem } from '../../../public/js/faixas.js';
import { ordenarMovimentos, ordenarOrigens } from '../../../public/js/rotulos.js';

export function criarProjetosService({ repos, ocupacao, eventos, tx, agora }) {
  function obter(id) {
    const p = repos.projetos.porId(id);
    if (!p) throw new NaoEncontrado('Projeto não encontrado');
    return p;
  }

  function exigirAberto(p) {
    if (p.encerrado) throw new Conflito('O projeto está encerrado. Reabra o projeto para voltar a contar.');
  }

  function criar(pessoa, dados) {
    const nome = texto(dados.nome, 80);
    if (!nome) throw new EntradaInvalida('Dê um nome ao projeto');
    const id = repos.projetos.inserir(
      {
        nome,
        local: texto(dados.local, 120),
        obs: texto(dados.obs, 500),
        pasta_videos: texto(dados.pasta_videos, 400),
      },
      agora(),
      pessoa.id,
    );
    eventos.registrar(id, pessoa.id, 'criou o projeto');
    return { id };
  }

  // Dados básicos do projeto (cadastros)
  function detalhe(id) {
    const p = obter(id);
    const videos = videosComHorario(repos.videos.doProjeto(p.id), p);
    const origens = ordenarOrigens(repos.origens.doProjeto(p.id));
    const movimentos = repos.movimentos.doProjetoComSessoes(p.id);
    ordenarMovimentos(movimentos);
    return { projeto: p, videos, origens, movimentos };
  }

  // Valida só os campos enviados (PUT parcial) e devolve o projeto como ficaria
  function aplicarMudancas(p, b) {
    const novo = { ...p };
    if ('nome' in b) {
      novo.nome = texto(b.nome, 80);
      if (!novo.nome) throw new EntradaInvalida('Dê um nome ao projeto');
    }
    if ('local' in b) novo.local = texto(b.local, 120);
    if ('obs' in b) novo.obs = texto(b.obs, 500);
    if ('pasta_videos' in b) novo.pasta_videos = texto(b.pasta_videos, 400);
    if ('fuso' in b) {
      const f = Number(b.fuso);
      if (!isFinite(f) || f < -12 || f > 14) throw new EntradaInvalida('Fuso inválido');
      novo.fuso = f;
    }
    if ('meta_utc' in b) novo.meta_utc = b.meta_utc ? 1 : 0;
    if ('bloco_min' in b) {
      const k = Number(b.bloco_min);
      if (![0, 5, 10, 15, 30, 60].includes(k)) throw new EntradaInvalida('Bloco inválido');
      novo.bloco_min = k;
    }
    if ('encerrado' in b) novo.encerrado = b.encerrado ? 1 : 0;
    // período da contagem
    if ('data' in b) {
      const d = texto(b.data, 10);
      if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new EntradaInvalida('Data inválida');
      novo.data = d || null;
    }
    if ('hora_ini' in b) novo.hora_ini = segDia(b.hora_ini);
    if ('hora_fim' in b) novo.hora_fim = segDia(b.hora_fim);
    if ('duracao_min' in b) {
      const n = b.duracao_min == null || b.duracao_min === '' ? null : Number(b.duracao_min);
      if (n != null && (!isFinite(n) || n < 1 || n > 1440)) throw new EntradaInvalida('Duração inválida');
      novo.duracao_min = n == null ? null : Math.round(n);
    }
    if ('faixa_base' in b) novo.faixa_base = b.faixa_base === 'relogio' ? 'relogio' : 'periodo';
    if (novo.hora_ini != null && novo.hora_fim != null && !novo.duracao_min && novo.hora_fim <= novo.hora_ini)
      throw new EntradaInvalida('O fim da contagem precisa ser depois do início');
    return novo;
  }

  function atualizar(pessoa, id, b) {
    const p = obter(id);
    const novo = aplicarMudancas(p, b);
    if (novo.encerrado && !p.encerrado) {
      const n = repos.sessoes.contarEmAndamento(p.id);
      if (n && !b.forcar)
        throw new Conflito('Ainda há ' + n + ' contagem(ns) em andamento. Salve ou descarte antes de encerrar.', {
          andamento: n,
        });
    }
    repos.projetos.atualizar(novo, p.id);
    if (['data', 'hora_ini', 'hora_fim', 'duracao_min'].some(k => novo[k] !== p[k])) {
      const per = periodoContagem(novo, [...ocupacao.iniciosDoProjeto(novo).values()]);
      eventos.registrar(
        p.id,
        pessoa.id,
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
      // encerrar libera as janelas que ainda estavam com alguma contagem
      if (novo.encerrado) repos.presencas.apagarDoProjeto(p.id);
      eventos.registrar(
        p.id,
        pessoa.id,
        novo.encerrado ? 'encerrou a contagem do projeto' : 'reabriu o projeto para contagem',
      );
    }
    if (novo.fuso !== p.fuso || novo.meta_utc !== p.meta_utc) {
      eventos.registrar(
        p.id,
        pessoa.id,
        'mudou o fuso para UTC ' + novo.fuso + ' (padrão dos arquivos: ' + (novo.meta_utc ? 'UTC' : 'hora local') + ')',
      );
    }
    if (novo.nome !== p.nome || novo.local !== p.local)
      eventos.registrar(p.id, pessoa.id, 'editou os dados do projeto');
    return { ok: true };
  }

  function excluir(id, confirmar) {
    const p = obter(id);
    if (texto(confirmar, 80) !== p.nome)
      throw new EntradaInvalida('Para excluir, digite o nome do projeto exatamente como está');
    // a ordem respeita as chaves estrangeiras (filhos antes dos pais)
    tx(() => {
      repos.sessoes.apagarDoProjeto(p.id);
      repos.eventos.apagarDoProjeto(p.id);
      repos.movimentos.apagarDoProjeto(p.id);
      repos.origens.apagarDoProjeto(p.id);
      repos.videos.apagarDoProjeto(p.id);
      repos.projetos.excluir(p.id);
    });
    return { ok: true };
  }

  return { obter, exigirAberto, criar, detalhe, atualizar, excluir };
}
