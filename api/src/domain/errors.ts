// Erro de regra de negócio, sem depender de transporte. A camada HTTP responde
// { error: code, message } com este status (api/src/http/errors.ts).
export class DomainError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message)
  }
}
