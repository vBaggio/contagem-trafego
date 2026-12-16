// Erros de domínio: os serviços lançam estas classes e o handler de erros (middlewares.js) decide o status HTTP.
// `extra` vira campos adicionais no JSON do erro (o front lê, ex.: outra_janela, sem_presenca).
export class AppError extends Error {
  constructor(mensagem, extra) {
    super(mensagem);
    this.extra = extra;
  }
}
export class BadRequestError extends AppError {}
export class UnauthorizedError extends AppError {}
export class ForbiddenError extends AppError {}
export class NotFoundError extends AppError {}
export class ConflictError extends AppError {}
// Falha inesperada que o serviço quer reportar com mensagem própria (sai como 500)
export class InternalError extends AppError {}

// Classe → status HTTP
export const STATUS_BY_CLASS = new Map([
  [BadRequestError, 400],
  [UnauthorizedError, 401],
  [ForbiddenError, 403],
  [NotFoundError, 404],
  [ConflictError, 409],
  [InternalError, 500],
]);
