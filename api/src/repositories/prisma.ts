import { PrismaClient } from '@prisma/client'
import { env } from '../config/env'

if (!env.DATABASE_URL) {
  throw new Error('DATABASE_URL não definida. Rode `npm run up` na raiz: ele gera api/.env para esta cópia.')
}

// Único PrismaClient da API e do worker (G12).
export const prisma = new PrismaClient({
  datasources: { db: { url: env.DATABASE_URL } },
  log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
})
