// Valores que a API devolve nos chamados. Espelham api/src/domain/ticket.ts, mas o front
// não importa nada de api/ (G8): o contrato é o JSON da API.
export type TicketStatus = 'open' | 'in_progress' | 'resolved'

export type TicketCategory = 'billing' | 'technical' | 'account' | 'other'

export type TicketPriority = 'low' | 'medium' | 'high' | 'urgent'

export type TriageStatus = 'pending' | 'done' | 'failed'
