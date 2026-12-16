// Origens (número) e movimentos (origem → destino) de um projeto.
import { TIPOS } from '../../../public/js/categorias.js';
import { rotuloMov, rotuloOrigem, normalizarCodigo } from '../../../public/js/rotulos.js';
import { Conflito, EntradaInvalida, NaoEncontrado } from '../../shared/http/erros.js';
import { texto } from '../../shared/http/validar.js';
import { violouUnicidade } from '../../shared/db/conexao.js';

export class CadastroService {
  #origensRepository;
  #movimentosRepository;
  #contagensRepository;
  #sessoesRepository;
  #projetosService;
  #eventosService;
  #transacao;
  #agora;

  constructor({
    origensRepository,
    movimentosRepository,
    contagensRepository,
    sessoesRepository,
    projetosService,
    eventosService,
    transacao,
    agora,
  }) {
    this.#origensRepository = origensRepository;
    this.#movimentosRepository = movimentosRepository;
    this.#contagensRepository = contagensRepository;
    this.#sessoesRepository = sessoesRepository;
    this.#projetosService = projetosService;
    this.#eventosService = eventosService;
    this.#transacao = transacao;
    this.#agora = agora;
  }

  /** Movimento (com os dados da origem) pelo id; lança NaoEncontrado se não existe. */
  obterMovimento(id) {
    const movimento = this.#movimentosRepository.porId(id);
    if (!movimento) throw new NaoEncontrado('Movimento não encontrado');

    return movimento;
  }

  /** Cadastra uma origem (número, ex.: 1; descrição opcional). Devolve { id, codigo }. */
  criarOrigem(pessoa, projetoId, dados) {
    const projeto = this.#projetosService.obter(projetoId);
    const codigo = normalizarCodigo(texto(dados.codigo, 12));
    const nome = texto(dados.nome, 120) || '';
    const tipo = dados.tipo;

    if (!codigo) throw new EntradaInvalida('Informe o número da origem (ex.: 1)');
    if (!TIPOS[tipo]) throw new EntradaInvalida('Tipo inválido');

    const ordem = this.#origensRepository.proximaOrdem(projeto.id);

    try {
      const id = this.#origensRepository.inserir(
        projeto.id,
        codigo,
        nome,
        tipo,
        ordem,
        this.#agora(),
      );
      this.#eventosService.registrar(
        projeto.id,
        pessoa.id,
        'cadastrou a origem ' + rotuloOrigem({ codigo, nome }),
      );

      return { id, codigo };
    } catch (erro) {
      if (violouUnicidade(erro)) throw new Conflito('Já existe a origem ' + codigo);
      throw erro;
    }
  }

  /** Atualização parcial de uma origem; o código dos movimentos acompanha o número dela. */
  atualizarOrigem(pessoa, id, dados) {
    const origem = this.#obterOrigem(id);
    const nova = { ...origem };

    if ('codigo' in dados) {
      nova.codigo = normalizarCodigo(texto(dados.codigo, 12));
      if (!nova.codigo) throw new EntradaInvalida('O número da origem não pode ficar vazio');
    }
    if ('nome' in dados) nova.nome = texto(dados.nome, 120) || '';
    if ('tipo' in dados && dados.tipo !== origem.tipo) {
      if (!TIPOS[dados.tipo]) throw new EntradaInvalida('Tipo inválido');
      if (this.#contagensRepository.contarDaOrigem(origem.id)) {
        throw new Conflito('Esta origem já tem contagens; o tipo não pode mudar');
      }
      nova.tipo = dados.tipo;
    }

    try {
      this.#transacao(() => {
        this.#origensRepository.atualizar(nova, origem.id);
        this.#movimentosRepository.acompanharOrigem(nova.tipo, nova.codigo, origem.id);
      });
    } catch (erro) {
      if (violouUnicidade(erro)) {
        throw new Conflito(
          `Já existe a origem ${nova.codigo} (ou um movimento com o mesmo código)`,
        );
      }
      throw erro;
    }

    if (nova.codigo !== origem.codigo || nova.nome !== origem.nome || nova.tipo !== origem.tipo) {
      this.#eventosService.registrar(
        origem.projeto_id,
        pessoa.id,
        'editou a origem ' + rotuloOrigem(nova),
      );
    }

    return { ok: true };
  }

  /** Exclui a origem e seus movimentos; com contagens, só se `forcar`. */
  excluirOrigem(pessoa, id, forcar) {
    const origem = this.#obterOrigem(id);
    const contagens = this.#contagensRepository.contarDaOrigem(origem.id);

    if (contagens && !forcar) {
      throw new Conflito(`A origem ${origem.codigo} tem ${contagens} contagens nos seus destinos`, {
        contagens,
      });
    }

    this.#transacao(() => {
      this.#sessoesRepository.apagarDaOrigem(origem.id);
      this.#movimentosRepository.excluirDaOrigem(origem.id);
      this.#origensRepository.excluir(origem.id);
    });
    this.#eventosService.registrar(
      origem.projeto_id,
      pessoa.id,
      `excluiu a origem ${origem.codigo}${contagens ? ` e ${contagens} contagens` : ''}`,
    );

    return { ok: true };
  }

  /**
   * Cadastra um destino (letra, ex.: A); o movimento fica com o código origem+destino (ex.: 1A).
   */
  criarMovimento(pessoa, origemId, dados) {
    const origem = this.#obterOrigem(origemId);
    const destino = normalizarCodigo(texto(dados.destino, 6));
    if (!destino) throw new EntradaInvalida('Informe a letra do destino (ex.: A)');
    if (this.#movimentosRepository.existeDestino(origem.id, destino)) {
      throw new Conflito(`A origem ${origem.codigo} já tem o destino ${destino}`);
    }

    const nome = texto(dados.nome, 120) || '';
    const codigo = origem.codigo + destino;
    const ordem = this.#movimentosRepository.proximaOrdem(origem.id);

    try {
      const id = this.#movimentosRepository.inserir(
        {
          projeto_id: origem.projeto_id,
          origem_id: origem.id,
          codigo,
          destino,
          nome,
          tipo: origem.tipo,
          ordem,
        },
        this.#agora(),
      );
      const rotulo = rotuloMov({
        codigo,
        destino,
        nome,
        origem_codigo: origem.codigo,
        origem_nome: origem.nome,
      });
      this.#eventosService.registrar(
        origem.projeto_id,
        pessoa.id,
        'cadastrou o movimento ' + rotulo,
      );

      return { id, codigo };
    } catch (erro) {
      if (violouUnicidade(erro))
        throw new Conflito('Já existe um movimento com o código ' + codigo);
      throw erro;
    }
  }

  /** Atualização parcial de um movimento (destino e nome). */
  atualizarMovimento(pessoa, id, dados) {
    const movimento = this.obterMovimento(id);
    const novo = { ...movimento };

    if ('destino' in dados) {
      novo.destino = normalizarCodigo(texto(dados.destino, 6));
      if (!novo.destino) throw new EntradaInvalida('A letra do destino não pode ficar vazia');
      if (
        this.#movimentosRepository.existeDestinoDeOutro(
          movimento.origem_id,
          novo.destino,
          movimento.id,
        )
      ) {
        throw new Conflito(`A origem ${movimento.origem_codigo} já tem o destino ${novo.destino}`);
      }
      novo.codigo = movimento.origem_codigo + novo.destino;
    }
    if ('nome' in dados) novo.nome = texto(dados.nome, 120) || '';

    try {
      this.#movimentosRepository.atualizar(novo, movimento.id);
    } catch (erro) {
      if (violouUnicidade(erro))
        throw new Conflito('Já existe um movimento com o código ' + novo.codigo);
      throw erro;
    }

    if (novo.codigo !== movimento.codigo || novo.nome !== movimento.nome) {
      this.#eventosService.registrar(
        movimento.projeto_id,
        pessoa.id,
        'editou o movimento ' + rotuloMov(novo),
      );
    }

    return { ok: true };
  }

  /** Exclui o movimento e suas contagens; com contagens, só se `forcar`. */
  excluirMovimento(pessoa, id, forcar) {
    const movimento = this.obterMovimento(id);
    const contagens = this.#contagensRepository.contarDoMovimento(movimento.id);

    if (contagens && !forcar) {
      throw new Conflito(`O movimento ${movimento.codigo} tem ${contagens} contagens`, {
        contagens,
      });
    }

    this.#transacao(() => {
      this.#sessoesRepository.apagarDoMovimento(movimento.id);
      this.#movimentosRepository.excluir(movimento.id);
    });
    this.#eventosService.registrar(
      movimento.projeto_id,
      pessoa.id,
      `excluiu o movimento ${rotuloMov(movimento)}${contagens ? ` e suas ${contagens} contagens` : ''}`,
    );

    return { ok: true };
  }

  #obterOrigem(id) {
    const origem = this.#origensRepository.porId(id);
    if (!origem) throw new NaoEncontrado('Origem não encontrada');

    return origem;
  }
}
