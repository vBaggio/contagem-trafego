import fs from 'node:fs';
import { Conflito, EntradaInvalida, ErroInterno, NaoEncontrado, Proibido } from '../../shared/http/erros.js';
import { limparCaminho, texto } from '../../shared/http/validar.js';
import { v } from '../../shared/db/conexao.js';
import { lerVideo, listarPasta } from '../../shared/media/videos.js';
import { escolherPasta } from '../../shared/windows/seletor-pasta.js';
import { detectarMetaUtc, fmtHMS } from '../../../public/js/faixas.js';

export function criarVideosService({ repos, projetos, eventos, tx }) {
  function obter(id) {
    const vi = repos.videos.porId(id);
    if (!vi) throw new NaoEncontrado('Vídeo não encontrado');
    return vi;
  }

  // Abre a janela "Selecionar pasta" do Windows no computador do servidor
  async function escolherPastaNoServidor({ local, inicial }) {
    if (!local)
      throw new Proibido(
        'A janela de escolher pasta só abre no computador onde o programa está rodando. Digite o caminho da pasta.',
      );
    try {
      return { pasta: await escolherPasta({ inicial: texto(inicial, 400) || '' }) };
    } catch (e) {
      if (e.ocupado) throw new Conflito(e.message);
      throw new ErroInterno(e.message);
    }
  }

  // Prévia de uma pasta: quantos vídeos e quanto tempo, sem gravar nada
  async function previaPasta(pastaInformada) {
    const pasta = limparCaminho(texto(pastaInformada, 400));
    if (!pasta) throw new EntradaInvalida('Informe a pasta');
    let arquivos;
    try {
      arquivos = listarPasta(pasta);
    } catch {
      throw new EntradaInvalida('Não encontrei a pasta "' + pasta + '" neste computador');
    }
    const videos = [];
    for (const arq of arquivos) {
      const i = await lerVideo(arq);
      videos.push({ nome: i.nome, tamanho: i.tamanho, duracao: i.duracao, erro: i.erro || null });
    }
    return { pasta, videos };
  }

  // Cadastra (ou atualiza) os vídeos de uma pasta. Cada vídeo é gravado logo depois de lido, sem lote.
  async function lerPasta(pessoa, projetoId, pastaInformada) {
    const p = projetos.obter(projetoId);
    const pasta = limparCaminho(texto(pastaInformada, 400) || p.pasta_videos);
    if (!pasta) throw new EntradaInvalida('Informe a pasta onde estão os vídeos (neste computador servidor)');
    let arquivos;
    try {
      arquivos = listarPasta(pasta);
    } catch {
      throw new EntradaInvalida('Não encontrei a pasta "' + pasta + '" neste computador');
    }
    if (!arquivos.length) throw new EntradaInvalida('Nenhum vídeo (.mov, .mp4) na pasta "' + pasta + '"');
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
        repos.videos.porCaminho(p.id, arq) ||
        repos.videos.porNomeETamanho(p.id, info.nome, info.tamanho).find(x => !fs.existsSync(x.caminho));
      if (existe) {
        repos.videos.atualizarLeitura(info, arq, existe.meta_utc != null ? existe.meta_utc : v(detectado), existe.id);
        if (existe.caminho) resultado.movidos = (resultado.movidos || 0) + 1;
        resultado.atualizados++;
      } else {
        repos.videos.inserir(p.id, info, arq, v(detectado));
        resultado.novos++;
      }
    }
    repos.projetos.definirPasta(pasta, p.id);
    eventos.registrar(
      p.id,
      pessoa.id,
      'leu a pasta de vídeos (' + resultado.novos + ' novos, ' + resultado.atualizados + ' atualizados)',
    );
    return resultado;
  }

  function atualizar(pessoa, id, b) {
    const vi = obter(id);
    if ('inicio_manual' in b) {
      const ms = b.inicio_manual == null ? null : Number(b.inicio_manual);
      if (ms != null && !isFinite(ms)) throw new EntradaInvalida('Horário inválido');
      repos.videos.definirInicioManual(ms, vi.id);
      eventos.registrar(
        vi.projeto_id,
        pessoa.id,
        ms == null
          ? 'voltou o início de ' + vi.nome + ' para o horário do arquivo'
          : 'ajustou o início de ' + vi.nome + ' para ' + fmtHMS(ms),
      );
    }
    if ('meta_utc' in b) {
      const val = b.meta_utc == null ? null : b.meta_utc ? 1 : 0;
      repos.videos.definirMetaUtc(val, vi.id);
      eventos.registrar(
        vi.projeto_id,
        pessoa.id,
        'marcou o horário do arquivo de ' +
          vi.nome +
          ' como ' +
          (val == null ? 'padrão do projeto' : val ? 'UTC' : 'hora local'),
      );
    }
    if ('problema' in b) {
      const txt = b.problema == null ? null : texto(b.problema, 200) || 'não dá para assistir direito';
      repos.videos.definirProblema(txt, vi.id);
      eventos.registrar(
        vi.projeto_id,
        pessoa.id,
        txt
          ? 'marcou ' + vi.nome + ' como vídeo com problema (' + txt + ')'
          : 'tirou a marca de problema de ' + vi.nome,
      );
    }
    return { ok: true };
  }

  function excluir(pessoa, id) {
    const vi = obter(id);
    if (repos.sessoes.contarNaoDescartadasDoVideo(vi.id))
      throw new Conflito('Este vídeo já tem contagens e não pode sair da lista');
    tx(() => {
      repos.sessoes.apagarDoVideo(vi.id);
      repos.videos.excluir(vi.id);
    });
    eventos.registrar(vi.projeto_id, pessoa.id, 'tirou o vídeo ' + vi.nome + ' da lista');
    return { ok: true };
  }

  // Caminho do arquivo para transmitir (a rota cuida do Range)
  function caminhoDoArquivo(id) {
    const vi = obter(id);
    if (!fs.existsSync(vi.caminho)) throw new NaoEncontrado('O arquivo do vídeo não está mais em ' + vi.caminho);
    return vi.caminho;
  }

  return { obter, escolherPastaNoServidor, previaPasta, lerPasta, atualizar, excluir, caminhoDoArquivo };
}
