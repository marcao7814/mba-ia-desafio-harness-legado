import type { DatabaseHealth } from '../repositories/health-repository'

export class HealthService {
  constructor(private db: DatabaseHealth) {}

  async isDatabaseUp() {
    try {
      await this.db.ping()
      return true
    } catch (err) {
      console.log('health: banco fora', err)
      return false
    }
  }
}
