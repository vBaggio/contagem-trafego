// Erros de domínio: os serviços lançam estas classes e o handler de erros (middlewares.js) decide o status HTTP.
// `extra` vira campos adicionais no JSON do erro (o front lê, ex.: outra_janela, sem_presenca).
export class ErroDominio extends Error {
  constructor(mensagem, extra) {
    super(mensagem);
    this.extra = extra;
  }
}
export class EntradaInvalida extends ErroDominio {}
export class NaoIdentificado extends ErroDominio {}
export class Proibido extends ErroDominio {}
export class NaoEncontrado extends ErroDominio {}
export class Conflito extends ErroDominio {}
// Falha inesperada que o serviço quer reportar com mensagem própria (sai como 500)
export class ErroInterno extends ErroDominio {}

// Classe → status HTTP
export const STATUS_POR_CLASSE = new Map([
  [EntradaInvalida, 400],
  [NaoIdentificado, 401],
  [Proibido, 403],
  [NaoEncontrado, 404],
  [Conflito, 409],
  [ErroInterno, 500],
]);
