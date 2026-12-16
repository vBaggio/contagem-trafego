// Presença: qual janela do navegador está com qual contagem aberta (uma janela por vez) e quem está contando agora.
import { Conflito, EntradaInvalida } from '../../shared/http/erros.js';
import { texto } from '../../shared/http/validar.js';
import { v } from '../../shared/db/conexao.js';
import { PRESENCA_VALIDADE } from '../../shared/config.js';
import { rotuloSessao } from './sessoes.service.js';
import { inicioVideo } from '../../../public/js/faixas.js';
import { descricaoMov } from '../../../public/js/rotulos.js';

export function criarPresencaService({ repos, sessoes, projetos, cadastro, videos, eventos, tx, agora }) {
  // Abre a sessão nesta janela para contar ou revisar. Qualquer pessoa pode revisar a
  // contagem de outra; cada item fica registrado em nome de quem o fez. Uma janela por vez.
  function abrir(pessoa, sessaoId, b) {
    const s = sessoes.obter(sessaoId);
    const janela = texto(b.janela, 64);
    if (!janela) throw new EntradaInvalida('Janela inválida');
    if (s.status === 'descartada') throw new Conflito('Esta contagem foi descartada');
    projetos.exigirAberto(projetos.obter(s.projeto_id));
    const nova = tx(() => {
      repos.presencas.apagarVencidas(agora() - PRESENCA_VALIDADE);
      const outra = repos.presencas.outraJanela(s.id, janela);
      if (outra) {
        const mesma = outra.pessoa_id === pessoa.id;
        if (!mesma)
          throw new Conflito(outra.nome + ' está com esta contagem aberta agora', {
            outra_janela: true,
            aberta_por: outra.nome,
            mesma_pessoa: false,
          });
        if (!b.forcar)
          throw new Conflito('Esta contagem já está aberta em outra janela sua', {
            outra_janela: true,
            mesma_pessoa: true,
          });
      }
      const ja = repos.presencas.daJanela(janela, s.id);
      repos.presencas.apagarOutrasJanelas(s.id, janela);
      repos.presencas.registrar(janela, s.id, pessoa.id, agora());
      return !ja;
    });
    if (nova && s.pessoa_id !== pessoa.id) {
      const m = cadastro.obterMovimento(s.movimento_id),
        vi = videos.obter(s.video_id);
      eventos.registrar(
        s.projeto_id,
        pessoa.id,
        'abriu para revisar ' + rotuloSessao(s, m, vi) + ' (de ' + s.pessoa + ')',
      );
    }
    return { ok: true };
  }

  // A janela avisa a cada poucos segundos que continua aberta (e em que ponto do vídeo está)
  function sinal(b) {
    const pos = Number(b.posicao);
    const renovadas = repos.presencas.renovar(
      agora(),
      isFinite(pos) ? pos : null,
      v(texto(b.janela, 64)),
      agora() - PRESENCA_VALIDADE,
    );
    return { ok: renovadas > 0 };
  }

  function liberar(janelaInformada) {
    const janela = texto(janelaInformada, 64);
    if (janela) repos.presencas.liberar(janela);
    return { ok: true };
  }

  // Janelas abertas agora (quem está contando o quê), de todos os projetos ou de um só.
  // Nunca devolve o código de janela de outra pessoa; `minha` é sempre falso nesta lista.
  function contandoAgora(projetoId = null) {
    return repos.presencas.ativas(agora() - PRESENCA_VALIDADE, projetoId).map(l => {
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
        minha: false,
      };
    });
  }

  return { abrir, sinal, liberar, contandoAgora };
}
