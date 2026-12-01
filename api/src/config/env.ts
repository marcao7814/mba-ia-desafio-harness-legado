import { z } from 'zod'

// Única leitura de process.env da API (G5). Os padrões são os mesmos de antes da
// centralização; valor vazio no .env conta como ausente, como no `||` antigo.
const text = (fallback: string) => z.preprocess((v) => (v === '' ? undefined : v), z.string().default(fallback))
const int = (fallback: number) =>
  z.preprocess((v) => (v === '' || v === undefined ? undefined : Number(v)), z.number().default(fallback))

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // Validada ao abrir a conexão (repositories/prisma.ts): os testes unitários não usam banco.
  DATABASE_URL: z.string().default(''),
  PORT: int(4000),
  JWT_SECRET: text('dev-secret'),
  AI_MODE: text('fake'),
  OPENAI_API_KEY: z.string().default(''),
  UPLOAD_DIR: text('/tmp/balcao/uploads'),
  TRIAGE_INTERVAL_MS: int(2000),
  WEB_ORIGIN: text('http://localhost:5173'),
})

export const env = schema.parse(process.env)
