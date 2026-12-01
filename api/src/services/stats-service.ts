import type { TicketCategory, TicketPriority, TicketStatus } from '../domain/ticket'
import type { StatsRepository } from '../repositories/stats-repository'

export class StatsService {
  constructor(private stats: StatsRepository) {}

  // Formato e ordem das chaves iguais aos da antiga rota /api/stats.
  async summary() {
    const [statusRows, categoryRows, priorityRows] = await Promise.all([
      this.stats.countByStatus(),
      this.stats.countByCategory(),
      this.stats.countByPriority(),
    ])

    const byStatus: Record<TicketStatus, number> = { open: 0, in_progress: 0, resolved: 0 }
    statusRows.forEach((row) => {
      byStatus[row.status] = row.count
    })

    const byCategory: Record<TicketCategory | 'untriaged', number> = { billing: 0, technical: 0, account: 0, other: 0, untriaged: 0 }
    categoryRows.forEach((row) => {
      byCategory[row.category || 'untriaged'] = row.count
    })

    const byPriority: Record<TicketPriority | 'untriaged', number> = { low: 0, medium: 0, high: 0, urgent: 0, untriaged: 0 }
    priorityRows.forEach((row) => {
      byPriority[row.priority || 'untriaged'] = row.count
    })

    return { byStatus, byCategory, byPriority }
  }
}
