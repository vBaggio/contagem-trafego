// Origens (número) e movimentos (origem → destino) de um projeto.
import { TIPOS } from '../../../public/js/categorias.js';
import { rotuloMov, rotuloOrigem, normalizarCodigo } from '../../../public/js/rotulos.js';
import { Conflito, EntradaInvalida, NaoEncontrado } from '../../shared/http/erros.js';
import { texto } from '../../shared/http/validar.js';
import { violouUnicidade } from '../../shared/db/conexao.js';

export function criarCadastroService({ repos, projetos, eventos, tx, agora }) {
  function obterOrigem(id) {
    const o = repos.origens.porId(id);
    if (!o) throw new NaoEncontrado('Origem não encontrada');
    return o;
  }

  function obterMovimento(id) {
    const m = repos.movimentos.porId(id);
    if (!m) throw new NaoEncontrado('Movimento não encontrado');
    return m;
  }

  // Origem: número (ex.: 1); descrição opcional
  function criarOrigem(pessoa, projetoId, b) {
    const p = projetos.obter(projetoId);
    const codigo = normalizarCodigo(texto(b.codigo, 12)),
      nome = texto(b.nome, 120) || '',
      tipo = b.tipo;
    if (!codigo) throw new EntradaInvalida('Informe o número da origem (ex.: 1)');
    if (!TIPOS[tipo]) throw new EntradaInvalida('Tipo inválido');
    const ordem = repos.origens.proximaOrdem(p.id);
    try {
      const id = repos.origens.inserir(p.id, codigo, nome, tipo, ordem, agora());
      eventos.registrar(p.id, pessoa.id, 'cadastrou a origem ' + rotuloOrigem({ codigo, nome }));
      return { id, codigo };
    } catch (e) {
      if (violouUnicidade(e)) throw new Conflito('Já existe a origem ' + codigo);
      throw e;
    }
  }

  function atualizarOrigem(pessoa, id, b) {
    const o = obterOrigem(id);
    const novo = { ...o };
    if ('codigo' in b) {
      novo.codigo = normalizarCodigo(texto(b.codigo, 12));
      if (!novo.codigo) throw new EntradaInvalida('O número da origem não pode ficar vazio');
    }
    if ('nome' in b) novo.nome = texto(b.nome, 120) || '';
    if ('tipo' in b && b.tipo !== o.tipo) {
      if (!TIPOS[b.tipo]) throw new EntradaInvalida('Tipo inválido');
      if (repos.contagens.contarDaOrigem(o.id))
        throw new Conflito('Esta origem já tem contagens; o tipo não pode mudar');
      novo.tipo = b.tipo;
    }
    try {
      tx(() => {
        repos.origens.atualizar(novo, o.id);
        repos.movimentos.acompanharOrigem(novo.tipo, novo.codigo, o.id);
      });
    } catch (e) {
      if (violouUnicidade(e))
        throw new Conflito('Já existe a origem ' + novo.codigo + ' (ou um movimento com o mesmo código)');
      throw e;
    }
    if (novo.codigo !== o.codigo || novo.nome !== o.nome || novo.tipo !== o.tipo)
      eventos.registrar(o.projeto_id, pessoa.id, 'editou a origem ' + rotuloOrigem(novo));
    return { ok: true };
  }

  function excluirOrigem(pessoa, id, forcar) {
    const o = obterOrigem(id);
    const n = repos.contagens.contarDaOrigem(o.id);
    if (n && !forcar)
      throw new Conflito('A origem ' + o.codigo + ' tem ' + n + ' contagens nos seus destinos', { contagens: n });
    tx(() => {
      repos.sessoes.apagarDaOrigem(o.id);
      repos.movimentos.excluirDaOrigem(o.id);
      repos.origens.excluir(o.id);
    });
    eventos.registrar(o.projeto_id, pessoa.id, 'excluiu a origem ' + o.codigo + (n ? ' e ' + n + ' contagens' : ''));
    return { ok: true };
  }

  // Destino: letra (ex.: A); o movimento fica com o código origem+destino (ex.: 1A)
  function criarMovimento(pessoa, origemId, b) {
    const o = obterOrigem(origemId);
    const destino = normalizarCodigo(texto(b.destino, 6));
    if (!destino) throw new EntradaInvalida('Informe a letra do destino (ex.: A)');
    if (repos.movimentos.existeDestino(o.id, destino))
      throw new Conflito('A origem ' + o.codigo + ' já tem o destino ' + destino);
    const nome = texto(b.nome, 120) || '';
    const codigo = o.codigo + destino;
    const ordem = repos.movimentos.proximaOrdem(o.id);
    try {
      const id = repos.movimentos.inserir(
        { projeto_id: o.projeto_id, origem_id: o.id, codigo, destino, nome, tipo: o.tipo, ordem },
        agora(),
      );
      eventos.registrar(
        o.projeto_id,
        pessoa.id,
        'cadastrou o movimento ' + rotuloMov({ codigo, destino, nome, origem_codigo: o.codigo, origem_nome: o.nome }),
      );
      return { id, codigo };
    } catch (e) {
      if (violouUnicidade(e)) throw new Conflito('Já existe um movimento com o código ' + codigo);
      throw e;
    }
  }

  function atualizarMovimento(pessoa, id, b) {
    const m = obterMovimento(id);
    const novo = { ...m };
    if ('destino' in b) {
      novo.destino = normalizarCodigo(texto(b.destino, 6));
      if (!novo.destino) throw new EntradaInvalida('A letra do destino não pode ficar vazia');
      if (repos.movimentos.existeDestinoDeOutro(m.origem_id, novo.destino, m.id))
        throw new Conflito('A origem ' + m.origem_codigo + ' já tem o destino ' + novo.destino);
      novo.codigo = m.origem_codigo + novo.destino;
    }
    if ('nome' in b) novo.nome = texto(b.nome, 120) || '';
    try {
      repos.movimentos.atualizar(novo, m.id);
    } catch (e) {
      if (violouUnicidade(e)) throw new Conflito('Já existe um movimento com o código ' + novo.codigo);
      throw e;
    }
    if (novo.codigo !== m.codigo || novo.nome !== m.nome)
      eventos.registrar(m.projeto_id, pessoa.id, 'editou o movimento ' + rotuloMov(novo));
    return { ok: true };
  }

  function excluirMovimento(pessoa, id, forcar) {
    const m = obterMovimento(id);
    const n = repos.contagens.contarDoMovimento(m.id);
    if (n && !forcar) throw new Conflito('O movimento ' + m.codigo + ' tem ' + n + ' contagens', { contagens: n });
    tx(() => {
      repos.sessoes.apagarDoMovimento(m.id);
      repos.movimentos.excluir(m.id);
    });
    eventos.registrar(
      m.projeto_id,
      pessoa.id,
      'excluiu o movimento ' + rotuloMov(m) + (n ? ' e suas ' + n + ' contagens' : ''),
    );
    return { ok: true };
  }

  return {
    obterMovimento,
    criarOrigem,
    atualizarOrigem,
    excluirOrigem,
    criarMovimento,
    atualizarMovimento,
    excluirMovimento,
  };
}
