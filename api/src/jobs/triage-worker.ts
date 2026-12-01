// Entrada do worker de triagem: processo separado da API.
import { env } from '../config/env'
import { classifyTicket } from '../integrations/ai-client'
import { triageRepository } from '../repositories/triage-repository'
import { TriageService } from '../services/triage-service'

const triage = new TriageService(triageRepository, classifyTicket)
const interval = env.TRIAGE_INTERVAL_MS

async function loop() {
  try {
    await triage.runOnce()
  } catch (err) {
    console.log('erro no worker', err)
  }
  setTimeout(loop, interval)
}

console.log(`worker de triagem rodando a cada ${interval}ms`)
loop()
