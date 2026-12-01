import { NextFunction, Request, Response } from 'express'
import { DomainError } from '../domain/errors'

// Erro levantado pela própria camada HTTP (validação de corpo, autenticação).
export class HttpError extends DomainError {}

export function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next)
  }
}

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: 'not_found', message: 'Rota não encontrada' })
}

function isBodyParseError(err: unknown) {
  return typeof err === 'object' && err !== null && 'type' in err && err.type === 'entity.parse.failed'
}

export function errorHandler(err: unknown, _req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) {
    return next(err)
  }
  if (err instanceof DomainError) {
    return res.status(err.status).json({ error: err.code, message: err.message })
  }
  if (err instanceof Error && err.name === 'MulterError') {
    return res.status(422).json({ error: 'validation_error', message: err.message })
  }
  if (isBodyParseError(err)) {
    return res.status(400).json({ error: 'bad_request', message: 'JSON inválido' })
  }
  console.log('erro inesperado', err)
  res.status(500).json({ error: 'internal_error', message: 'Erro interno' })
}
