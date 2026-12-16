// O que acontece dentro de uma sessão aberta: itens contados, trechos assistidos, desfazer, reiniciar, apagar trecho.
// Para mexer na contagem, a sessão precisa estar aberta na janela que está pedindo (ver presenca.service.js).
import { Conflito, EntradaInvalida, Proibido } from '../../shared/http/erros.js';
import { texto } from '../../shared/http/validar.js';
import { v } from '../../shared/db/conexao.js';
import {
  APAGAR_TRECHO_FOLGA_S,
  COBERTURAS_MAX_POR_PEDIDO,
  FORA_DO_TRECHO_TOLERANCIA_S,
  JA_CONTADO_FOLGA_MS,
  PRESENCA_VALIDADE,
} from '../../shared/config.js';
import { paraVideo } from '../relatorio/ocupacao.js';
import { rotuloSessao } from './sessoes.service.js';
import { categoriaValida } from '../../../public/js/categorias.js';
import { fmtHMS, preencherPulos, subtrair } from '../../../public/js/faixas.js';

export function criarContagemService({ repos, sessoes, projetos, cadastro, videos, ocupacao, eventos, tx, agora }) {
  // Para contar ou registrar trechos: a sessão precisa estar aberta nesta janela
  function exigirEdicao(sessaoId, janelaInformada) {
    const s = sessoes.obter(sessaoId);
    if (s.status === 'descartada') throw new Conflito('Esta contagem foi descartada');
    const p = projetos.obter(s.projeto_id);
    projetos.exigirAberto(p);
    const janela = texto(janelaInformada, 64);
    if (!repos.presencas.janelaValida(v(janela), s.id, agora() - PRESENCA_VALIDADE))
      throw new Conflito('A contagem não está mais aberta nesta janela. Recarregue a página.', { sem_presenca: true });
    return { s, p };
  }

  // Registra um item contado. Repetir o mesmo id (reenvio) é aceito e não duplica.
  function registrar(pessoa, ip, sessaoId, b) {
    const { s, p } = exigirEdicao(sessaoId, b.janela);
    const id = texto(b.id, 64);
    if (!id) throw new EntradaInvalida('Contagem sem identificador');
    const m = cadastro.obterMovimento(s.movimento_id);
    if (!categoriaValida(m.tipo, b.categoria)) throw new EntradaInvalida('Categoria inválida para este movimento');
    const t = Number(b.t);
    if (!isFinite(t)) throw new EntradaInvalida('Tempo do vídeo inválido');
    if (repos.contagens.existe(id)) return { ok: true, repetida: true };
    if (t < s.ini - FORA_DO_TRECHO_TOLERANCIA_S || t > s.fim + FORA_DO_TRECHO_TOLERANCIA_S)
      throw new Conflito('Fora do trecho escolhido para esta contagem');
    if (!s.substitui) {
      const vids = ocupacao.iniciosDoProjeto(p);
      const w = vids.get(s.video_id).inicio + t * 1000;
      const ja = ocupacao
        .trechosContados(m.id, vids, { exceto: s.id })
        .find(c => w > c.i + JA_CONTADO_FOLGA_MS && w < c.f - JA_CONTADO_FOLGA_MS);
      if (ja)
        throw new Conflito(
          'O horário ' + fmtHMS(w) + ' de ' + m.codigo + ' já foi contado por ' + ja.pessoa + ' (' + ja.video + ')',
          { trecho_de: ja.pessoa },
        );
    }
    repos.contagens.inserir(
      { id, sessao_id: s.id, t, categoria: b.categoria, pessoa_id: pessoa.id, ip, estimado: b.estimado ? 1 : 0 },
      agora(),
    );
    repos.sessoes.tocar(agora(), s.id);
    return { ok: true };
  }

  // Desfaz um item: de quem contou, ou de quem está com a contagem aberta (revisão)
  function desfazer(pessoa, contagemId, { ajuste }) {
    const c = repos.contagens.porId(contagemId);
    if (!c) return { ok: true };
    const s = sessoes.obter(c.sessao_id);
    const revisando = repos.presencas.abertaPorPessoa(s.id, pessoa.id, agora() - PRESENCA_VALIDADE);
    if (c.pessoa_id !== pessoa.id && !revisando) throw new Proibido('Abra a contagem para desfazer itens dela');
    if (s.status === 'descartada') throw new Conflito('Esta contagem foi descartada');
    projetos.exigirAberto(projetos.obter(s.projeto_id));
    const motivo = ajuste ? 'ajuste manual do valor da faixa' : 'desfeita';
    repos.contagens.apagarUma(agora(), pessoa.id, motivo, c.id);
    repos.sessoes.tocar(agora(), s.id);
    return { ok: true };
  }

  // Trechos assistidos: só dentro do trecho da sessão e, se ela não substitui, fora do que já foi salvo
  function cobrir(pessoa, sessaoId, b) {
    const { s, p } = exigirEdicao(sessaoId, b.janela);
    let trechos = (Array.isArray(b.trechos) ? b.trechos : [])
      .slice(0, COBERTURAS_MAX_POR_PEDIDO)
      .map(x => [Math.max(s.ini, Number(x && x[0])), Math.min(s.fim, Number(x && x[1]))])
      .filter(([a, f]) => isFinite(a) && isFinite(f) && f >= a);
    if (!trechos.length) return { ok: true };
    tx(() => {
      let bloqueados = [];
      if (!s.substitui) {
        const vids = ocupacao.iniciosDoProjeto(p);
        bloqueados = paraVideo(
          ocupacao.trechosContados(s.movimento_id, vids, { exceto: s.id }),
          vids.get(s.video_id).inicio,
        );
        trechos = subtrair(trechos, bloqueados);
      }
      const meus = repos.coberturas.doSessao(s.id).map(c => [c.ini, c.fim]);
      // avanços dentro do trecho (ex.: semáforo parado) contam como assistidos
      const todos = preencherPulos([...meus, ...trechos], bloqueados);
      repos.coberturas.apagarDaSessao(s.id);
      for (const [a, f] of todos) repos.coberturas.inserir(s.id, a, f);
      repos.sessoes.tocar(agora(), s.id);
    });
    return { ok: true };
  }

  // Reiniciar: zera os itens e o trecho assistido desta contagem para começar de novo
  // (os itens ficam guardados como "reiniciada" para conferência)
  function reiniciar(pessoa, sessaoId, b) {
    const { s, p } = exigirEdicao(sessaoId, b.janela);
    const m = cadastro.obterMovimento(s.movimento_id);
    const vi = videos.obter(s.video_id);
    const n = tx(() => {
      const zerados = repos.contagens.apagarDaSessao(agora(), pessoa.id, 'contagem reiniciada', s.id);
      repos.coberturas.apagarDaSessao(s.id);
      repos.sessoes.tocar(agora(), s.id);
      return zerados;
    });
    eventos.registrar(p.id, pessoa.id, 'reiniciou ' + rotuloSessao(s, m, vi) + ' (' + n + ' itens zerados)');
    return { ok: true, zerados: n };
  }

  // Apagar os itens de um trecho do vídeo (de qualquer pessoa; opcionalmente só uma categoria).
  // Os itens ficam guardados como apagados, com quem apagou.
  function apagarTrecho(pessoa, sessaoId, b) {
    const { s, p } = exigirEdicao(sessaoId, b.janela);
    let ini = Number(b.ini),
      fim = Number(b.fim);
    if (!isFinite(ini) || !isFinite(fim)) throw new EntradaInvalida('Trecho inválido');
    if (fim < ini) [ini, fim] = [fim, ini];
    const m = cadastro.obterMovimento(s.movimento_id);
    const cat = b.categoria ? String(b.categoria) : null;
    if (cat && !categoriaValida(m.tipo, cat)) throw new EntradaInvalida('Categoria inválida');
    const vi = videos.obter(s.video_id);
    const base = ocupacao.iniciosDoProjeto(p).get(s.video_id).inicio;
    const faixa =
      base != null
        ? fmtHMS(base + ini * 1000) + '–' + fmtHMS(base + fim * 1000)
        : ini.toFixed(1) + '–' + fim.toFixed(1) + ' s';
    const apagados = repos.contagens.apagarNoTrecho({
      agora: agora(),
      por: pessoa.id,
      motivo: 'apagado no trecho ' + faixa,
      sessaoId: s.id,
      de: ini - APAGAR_TRECHO_FOLGA_S,
      ate: fim + APAGAR_TRECHO_FOLGA_S,
      categoria: cat,
    });
    repos.sessoes.tocar(agora(), s.id);
    if (apagados)
      eventos.registrar(
        p.id,
        pessoa.id,
        'apagou ' +
          apagados +
          ' itens de ' +
          faixa +
          ' em ' +
          rotuloSessao(s, m, vi) +
          (cat ? ' (só ' + cat + ')' : ''),
      );
    return { ok: true, apagados };
  }

  return { registrar, desfazer, cobrir, reiniciar, apagarTrecho };
}
