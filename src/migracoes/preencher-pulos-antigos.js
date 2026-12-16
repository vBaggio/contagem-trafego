import { transacao } from '../shared/db/conexao.js';
import { OcupacaoService, paraVideo } from '../modules/relatorio/ocupacao.service.js';
import { ProjetosRepository } from '../modules/projetos/projetos.repository.js';
import { VideosRepository } from '../modules/videos/videos.repository.js';
import { CoberturasRepository } from '../modules/sessoes/coberturas.repository.js';
import { SessoesRepository } from '../modules/sessoes/sessoes.repository.js';
import { fmtDur, preencherPulos } from '../../public/js/faixas.js';

const VERSAO = 2;

const somaDuracoes = trechos => trechos.reduce((total, [ini, fim]) => total + fim - ini, 0);

/**
 * Uma vez só: as contagens feitas antes da regra dos avanços ficaram com buracos de 5 s
 * (seta →). Preenche esses buracos do mesmo jeito que a regra nova faz.
 */
export function preencherPulosAntigos(db) {
  const { user_version: versaoAtual } = db.prepare('PRAGMA user_version').get();
  if (versaoAtual >= VERSAO) return;

  const projetosRepository = new ProjetosRepository(db);
  const sessoesRepository = new SessoesRepository(db);
  const coberturasRepository = new CoberturasRepository(db);
  // Reaproveita as mesmas contas de ocupação da API, montadas direto sobre este banco
  const ocupacaoService = new OcupacaoService({
    videosRepository: new VideosRepository(db),
    coberturasRepository,
    sessoesRepository,
  });

  let sessoesCorrigidas = 0;
  let segundosPreenchidos = 0;

  transacao(db, () => {
    for (const projeto of projetosRepository.todos()) {
      const videos = ocupacaoService.iniciosDoProjeto(projeto);

      for (const sessao of sessoesRepository.naoDescartadasDoProjeto(projeto.id)) {
        const coberturas = coberturasRepository.doSessao(sessao.id).map(c => [c.ini, c.fim]);
        if (coberturas.length < 2) continue;

        // Um avanço nunca pode cobrir o que outra pessoa já contou neste movimento
        const video = videos.get(sessao.video_id);
        const podeBloquear = !sessao.substitui && video && video.inicio != null;
        const jaContados = podeBloquear
          ? ocupacaoService.trechosContados(sessao.movimento_id, videos, { exceto: sessao.id })
          : [];
        const bloqueados = podeBloquear ? paraVideo(jaContados, video.inicio) : [];

        const preenchidas = preencherPulos(coberturas, bloqueados);
        const ganho = somaDuracoes(preenchidas) - somaDuracoes(coberturas);
        if (ganho < 0.01) continue;

        coberturasRepository.apagarDaSessao(sessao.id);
        for (const [ini, fim] of preenchidas) coberturasRepository.inserir(sessao.id, ini, fim);

        sessoesCorrigidas++;
        segundosPreenchidos += ganho;
      }
    }

    db.exec(`PRAGMA user_version = ${VERSAO}`);
  });

  if (sessoesCorrigidas) {
    console.log(
      `Avanços de vídeo das contagens antigas passaram a contar como assistidos: ${sessoesCorrigidas} contagens, ${fmtDur(segundosPreenchidos)} a mais.`,
    );
  }
}
