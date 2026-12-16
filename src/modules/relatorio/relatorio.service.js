// Consultas que juntam várias partes do projeto: relatório (totais por faixa e movimento), painel,
// visão geral e planilha Excel. Só contagens salvas valem aqui.
import { COBERTURA_COMPLETA, COBERTURA_NENHUMA } from '../../shared/config.js';
import { montarRelatorio } from './relatorio.js';
import { gerarExcel } from './excel.js';

export function criarRelatorioService({ repos, projetos, pessoas, sessoes, presenca, eventos, agora }) {
  // null se o projeto não existe
  function montar(projetoId) {
    const projeto = repos.projetos.porId(projetoId);
    if (!projeto) return null;
    return montarRelatorio({
      projeto,
      videos: repos.videos.doProjeto(projetoId),
      origens: repos.origens.doProjeto(projetoId),
      movimentos: repos.movimentos.doProjeto(projetoId),
      contagens: repos.contagens.salvasDoProjeto(projetoId),
      coberturas: repos.coberturas.salvasDoProjeto(projetoId),
    });
  }

  function resumoDoProjeto(id) {
    const rel = montar(id);
    const p = rel.projeto;
    const sess = repos.sessoes.contarPorStatus(id);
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
      ultima_contagem: repos.contagens.ultimaDoProjeto(id),
      // movimentos por situação: todo contado / em parte / sem contagem
      mov_feitos: rel.movimentos.filter(m => m.cobertura >= COBERTURA_COMPLETA).length,
      mov_parciais: rel.movimentos.filter(m => m.cobertura > COBERTURA_NENHUMA && m.cobertura < COBERTURA_COMPLETA)
        .length,
    };
  }

  // Todos os projetos, quem está online e contando, e a atividade recente
  function visaoGeral(limiteEventos) {
    const projetosResumo = repos.projetos.ids().map(resumoDoProjeto);
    const online = pessoas.online();
    const { eventos: recentes, mais_eventos } = eventos.recentes(limiteEventos);
    return { projetos: projetosResumo, online, contando: presenca.contandoAgora(), eventos: recentes, mais_eventos };
  }

  // Painel do projeto: totais, faixas, matriz, linha do tempo, sessões e quem está contando
  function painel(projetoId, limiteEventos) {
    const p = projetos.obter(projetoId);
    const rel = montar(p.id);
    const { eventos: recentes, mais_eventos } = eventos.doProjeto(p.id, limiteEventos);
    return {
      ...rel,
      sessoes: sessoes.listar(p),
      contando: presenca.contandoAgora(p.id),
      eventos: recentes,
      mais_eventos,
    };
  }

  // Planilha Excel do projeto, com o nome do arquivo sugerido (sem acentos, com a data de hoje)
  async function exportar(projetoId, pessoa) {
    const p = projetos.obter(projetoId);
    const buffer = await gerarExcel(montar(p.id));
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
    if (pessoa) eventos.registrar(p.id, pessoa.id, 'exportou a planilha Excel');
    return { nome, buffer: Buffer.from(buffer) };
  }

  return { montar, visaoGeral, painel, exportar };
}
