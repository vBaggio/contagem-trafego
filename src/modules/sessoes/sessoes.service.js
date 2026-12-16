// Ciclo de vida de uma sessão de contagem: começar (rascunho), mudar o trecho, salvar ou descartar,
// mais as consultas que as telas usam (lista do projeto, estado da página de contagem, ocupação do movimento).
import { Conflito, EntradaInvalida, NaoEncontrado } from '../../shared/http/erros.js';
import { texto } from '../../shared/http/validar.js';
import { FORA_DO_PERIODO_TOLERANCIA_S, PRESENCA_VALIDADE, TRECHO_MIN_S } from '../../shared/config.js';
import { paraVideo } from '../relatorio/ocupacao.js';
import { videosComHorario } from '../relatorio/relatorio.js';
import { fmtHMS, periodoContagem, subtrair } from '../../../public/js/faixas.js';
import { descricaoMov } from '../../../public/js/rotulos.js';

export const rotuloSessao = (s, m, vi) => 'a contagem #' + s.id + ' de ' + m.codigo + ' em ' + vi.nome;

export function criarSessoesService({ repos, projetos, cadastro, videos, ocupacao, eventos, tx, agora }) {
  function obter(id) {
    const s = repos.sessoes.porId(id);
    if (!s) throw new NaoEncontrado('Contagem não encontrada');
    return s;
  }

  function listar(p) {
    const vids = ocupacao.iniciosDoProjeto(p);
    return repos.sessoes.doProjeto(p.id).map(s => {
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

  const listarDoProjeto = projetoId => listar(projetos.obter(projetoId));

  // Dados do projeto que as telas de contagem usam (inclui o período da contagem e a origem das faixas;
  // `origem_faixas` é lido por montarFaixas, em public/js/faixas.js)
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
      throw new Conflito('O vídeo ' + vi.nome + ' está sem horário de início. Ajuste o início na página do projeto.');
    let a0 = 0,
      dur = vi.duracao || 0;
    const per = periodoContagem(projetos.obter(m.projeto_id), [...vids.values()]);
    if (per) {
      a0 = Math.max(0, (per.i - vv.inicio) / 1000);
      dur = Math.min(dur, (per.f - vv.inicio) / 1000);
      if (dur - a0 < TRECHO_MIN_S)
        throw new EntradaInvalida(
          'Este vídeo está fora do período da contagem (' + fmtHMS(per.i) + ' a ' + fmtHMS(per.f) + ')',
        );
      const pi = Number(ini) || 0,
        pf = isFinite(Number(fim)) && fim != null ? Number(fim) : vi.duracao || 0;
      if (pi >= dur - FORA_DO_PERIODO_TOLERANCIA_S || pf <= a0 + FORA_DO_PERIODO_TOLERANCIA_S)
        throw new EntradaInvalida(
          'Esse trecho fica fora do período da contagem (' +
            fmtHMS(per.i) +
            ' a ' +
            fmtHMS(per.f) +
            '). Ajuste o período nas Configurações do projeto, se precisar.',
        );
    }
    ini = Math.max(a0, Math.min(Number(ini) || 0, dur));
    fim = Math.max(a0, Math.min(isFinite(Number(fim)) && fim != null ? Number(fim) : dur, dur));
    if (fim - ini < TRECHO_MIN_S) throw new EntradaInvalida('Escolha um trecho de pelo menos 1 segundo');
    const w1 = vv.inicio + ini * 1000,
      w2 = vv.inicio + fim * 1000;
    const choque = ocupacao.rascunhos(m.id, vids, excetoSessao).find(r => r.i < w2 && r.f > w1);
    if (choque) {
      throw new Conflito(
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

  // Começa uma contagem (rascunho). A conferência e a gravação ficam na mesma transação:
  // é ela que reserva o trecho contra outra pessoa pedindo ao mesmo tempo.
  function criar(pessoa, b) {
    const m = cadastro.obterMovimento(b.movimento_id);
    const vi = videos.obter(b.video_id);
    if (vi.projeto_id !== m.projeto_id) throw new EntradaInvalida('Vídeo de outro projeto');
    const p = projetos.obter(m.projeto_id);
    projetos.exigirAberto(p);
    const id = tx(() => {
      const vids = ocupacao.iniciosDoProjeto(p);
      const { ini, fim } = conferirIntervalo(m, vids, vi, b.ini, b.fim, null);
      return repos.sessoes.inserir(
        {
          projeto_id: p.id,
          movimento_id: m.id,
          video_id: vi.id,
          pessoa_id: pessoa.id,
          ini,
          fim,
          substitui: b.substitui ? 1 : 0,
        },
        agora(),
      );
    });
    const s = obter(id);
    const vv = ocupacao.iniciosDoProjeto(p).get(vi.id);
    eventos.registrar(
      p.id,
      pessoa.id,
      'começou ' +
        rotuloSessao(s, m, vi) +
        ' (' +
        fmtHMS(vv.inicio + s.ini * 1000) +
        '–' +
        fmtHMS(vv.inicio + s.fim * 1000) +
        (s.substitui ? ', recontando o que já existia' : '') +
        ')',
    );
    return { id };
  }

  // Tudo o que a página de contagem precisa (consultado a cada poucos segundos)
  function estado(sessaoId, { identificada, janela: janelaInformada }) {
    const s = obter(sessaoId);
    const m = cadastro.obterMovimento(s.movimento_id);
    const p = projetos.obter(s.projeto_id);
    const vids = ocupacao.iniciosDoProjeto(p);
    const vi = vids.get(s.video_id);
    const janela = texto(janelaInformada, 64);
    const presenca = repos.presencas.ativaDaSessao(s.id, agora() - PRESENCA_VALIDADE);
    return {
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
      contagens: repos.contagens.ativasDaSessao(s.id),
      coberturas: repos.coberturas.doSessaoOrdenadas(s.id).map(c => [c.ini, c.fim]),
      salvas: ocupacao.trechosContados(m.id, vids, { exceto: s.id }),
      rascunhos: ocupacao.rascunhos(m.id, vids, s.id),
      presenca: presenca
        ? { pessoa: presenca.pessoa, pessoa_id: presenca.pessoa_id, minha: presenca.janela === janela }
        : null,
      pode_editar: identificada && s.status !== 'descartada' && !p.encerrado,
    };
  }

  // Muda o trecho ou o modo (só rascunho)
  function atualizarTrecho(sessaoId, b) {
    const s = obter(sessaoId);
    if (s.status !== 'andamento') throw new Conflito('Só dá para mudar o trecho de uma contagem em andamento');
    const m = cadastro.obterMovimento(s.movimento_id);
    const p = projetos.obter(s.projeto_id);
    projetos.exigirAberto(p);
    const vi = videos.obter(s.video_id);
    tx(() => {
      const vids = ocupacao.iniciosDoProjeto(p);
      const { ini, fim } = conferirIntervalo(m, vids, vi, 'ini' in b ? b.ini : s.ini, 'fim' in b ? b.fim : s.fim, s.id);
      const subst = 'substitui' in b ? (b.substitui ? 1 : 0) : s.substitui;
      repos.sessoes.atualizarTrecho(ini, fim, subst, agora(), s.id);
    });
    return { ok: true };
  }

  // O que está ocupado/reservado neste movimento (para escolher vídeo e trecho)
  function ocupacaoDoMovimento(movimentoId) {
    const m = cadastro.obterMovimento(movimentoId);
    const p = projetos.obter(m.projeto_id);
    const vids = ocupacao.iniciosDoProjeto(p);
    return {
      movimento: m,
      projeto: dadosProjetoTela(p, vids),
      videos: videosComHorario([...vids.values()], p),
      salvas: ocupacao.trechosContados(m.id, vids),
      rascunhos: ocupacao.rascunhos(m.id, vids),
      // horário de cada contagem salva (para dizer quantas seriam substituídas num trecho)
      contagens_salvas: repos.contagens
        .temposSalvosDoMovimento(m.id)
        .map(c => {
          const vi = vids.get(c.video_id);
          return vi && vi.inicio != null ? vi.inicio + c.t * 1000 : null;
        })
        .filter(x => x != null),
    };
  }

  // Salvar: a contagem passa a valer. Se ela substitui, o que outras contagens salvas tinham
  // neste mesmo horário (deste movimento, em qualquer vídeo) é descartado agora.
  function salvar(pessoa, sessaoId) {
    const s = obter(sessaoId);
    if (s.status === 'descartada') throw new Conflito('Esta contagem foi descartada');
    const p = projetos.obter(s.projeto_id);
    projetos.exigirAberto(p);
    const m = cadastro.obterMovimento(s.movimento_id);
    const vi = videos.obter(s.video_id);
    const resultado = tx(() => {
      let substituidas = 0;
      if (s.substitui) {
        const vids = ocupacao.iniciosDoProjeto(p);
        const base = vids.get(s.video_id).inicio;
        const minhas = repos.coberturas.doSessao(s.id).map(c => ({ i: base + c.ini * 1000, f: base + c.fim * 1000 }));
        const outras = repos.sessoes.outrasSalvasDoMovimento(s.movimento_id, s.id);
        const motivo = 'substituída pela contagem #' + s.id + ' de ' + pessoa.nome + ' (' + vi.nome + ')';
        for (const o of outras) {
          const ov = vids.get(o.video_id);
          if (!ov || ov.inicio == null) continue;
          const tirar = paraVideo(minhas, ov.inicio);
          for (const [a, f] of tirar) {
            substituidas += repos.contagens.apagarNoTrecho({
              agora: agora(),
              por: pessoa.id,
              motivo,
              sessaoId: o.id,
              de: a,
              ate: f,
              categoria: null,
            });
          }
          const cob = repos.coberturas.doSessao(o.id).map(c => [c.ini, c.fim]);
          const resta = subtrair(cob, tirar);
          repos.coberturas.apagarDaSessao(o.id);
          for (const [a, f] of resta) repos.coberturas.inserir(o.id, a, f);
        }
      }
      repos.sessoes.marcarSalva(agora(), s.id);
      return { substituidas };
    });
    const n = repos.contagens.contarAtivasDaSessao(s.id);
    eventos.registrar(
      p.id,
      pessoa.id,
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
    return { ok: true, ...resultado };
  }

  // Descartar: a contagem deixa de valer (fica guardada para conferência)
  function descartar(pessoa, sessaoId, confirmarDeOutraPessoa) {
    const s = obter(sessaoId);
    if (s.status === 'descartada') return { ok: true };
    const p = projetos.obter(s.projeto_id);
    projetos.exigirAberto(p);
    if (s.pessoa_id !== pessoa.id) {
      if (repos.presencas.abertaPorAlguem(s.id, agora() - PRESENCA_VALIDADE))
        throw new Conflito(s.pessoa + ' está com esta contagem aberta agora');
      if (!confirmarDeOutraPessoa)
        throw new Conflito('Esta contagem é de ' + s.pessoa + '. Confirme para descartar mesmo assim.', {
          de_outra_pessoa: true,
        });
    }
    const m = cadastro.obterMovimento(s.movimento_id);
    const vi = videos.obter(s.video_id);
    tx(() => {
      repos.contagens.apagarDaSessao(agora(), pessoa.id, 'contagem descartada', s.id);
      repos.coberturas.apagarDaSessao(s.id);
      repos.presencas.apagarDaSessao(s.id);
      repos.sessoes.marcarDescartada(agora(), pessoa.id, s.id);
    });
    eventos.registrar(
      p.id,
      pessoa.id,
      'descartou ' + rotuloSessao(s, m, vi) + (s.pessoa_id !== pessoa.id ? ' (era de ' + s.pessoa + ')' : ''),
    );
    return { ok: true };
  }

  return { obter, listar, listarDoProjeto, criar, estado, atualizarTrecho, ocupacaoDoMovimento, salvar, descartar };
}
