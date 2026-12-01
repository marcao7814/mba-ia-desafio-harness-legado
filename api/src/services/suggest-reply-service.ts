import { DomainError } from '../domain/errors'
import type { CurrentUser } from '../domain/ticket'
import type { UserRepository } from '../repositories/user-repository'
import type { TicketService } from './ticket-service'

type SuggestReplyFn = (input: { customerName: string; title: string; description: string }) => Promise<string | null>

export class SuggestReplyService {
  constructor(
    private tickets: Pick<TicketService, 'getById'>,
    private users: Pick<UserRepository, 'findById'>,
    private generate: SuggestReplyFn,
  ) {}

  async suggest(user: CurrentUser, ticketId: string) {
    if (user.role === 'customer') {
      throw new DomainError(403, 'forbidden', 'Só atendentes e admins podem pedir sugestão')
    }
    const ticket = await this.tickets.getById(user, ticketId)
    const customer = await this.users.findById(ticket.customerId)
    const customerName = customer ? customer.name : 'cliente'
    return this.generate({ customerName, title: ticket.title, description: ticket.description })
  }
}
