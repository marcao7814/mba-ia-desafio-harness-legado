import os from 'os'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { AttachmentService } from './attachment-service'
import { DomainError } from '../domain/errors'
import type { Attachment, CurrentUser, Ticket, UploadedFile } from '../domain/ticket'
import type { AttachmentRepository } from '../repositories/attachment-repository'

const ticket = { id: 't1', customerId: 'c1' } as Ticket

const fakeTicketService = {
  getById: async (user: CurrentUser, id: string) => {
    if (id !== ticket.id || (user.role === 'customer' && user.id !== ticket.customerId)) {
      throw new DomainError(404, 'not_found', 'Chamado não encontrado')
    }
    return ticket
  },
}

const fakeAttachments: AttachmentRepository = {
  create: async (data) => ({ id: 'att1', createdAt: new Date(), ...data }) as Attachment,
  findById: async () => null,
}

const customer: CurrentUser = { id: 'c1', role: 'customer' }
const file = (size: number, mimeType: string, originalName: string): UploadedFile => ({
  size,
  mimeType,
  originalName,
  buffer: Buffer.from(''),
})

describe('AttachmentService', () => {
  const service = new AttachmentService(fakeAttachments, fakeTicketService, path.join(os.tmpdir(), 'balcao-testes'))

  it('exige arquivo', async () => {
    await expect(service.upload(customer, 't1', undefined)).rejects.toMatchObject({ status: 422 })
  })

  it('recusa arquivo maior que 5 MB', async () => {
    await expect(service.upload(customer, 't1', file(5 * 1024 * 1024 + 1, 'text/plain', 'a.txt'))).rejects.toMatchObject({
      status: 413,
      code: 'file_too_large',
    })
  })

  it('recusa tipo não suportado', async () => {
    await expect(service.upload(customer, 't1', file(10, 'image/gif', 'a.gif'))).rejects.toMatchObject({
      status: 415,
      code: 'unsupported_type',
    })
  })

  it('não deixa outro cliente enviar', async () => {
    await expect(service.upload({ id: 'c2', role: 'customer' }, 't1', undefined)).rejects.toMatchObject({ status: 404 })
  })
})
