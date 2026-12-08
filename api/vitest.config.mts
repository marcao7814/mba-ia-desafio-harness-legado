import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    // O G3 roda em paralelo com as outras sete checagens. O auth-service.test.ts faz três operações
    // de bcrypt (bcryptjs, JavaScript puro, custo 10), que passam de 5 s (o padrão) em CPU lenta ou
    // ocupada, e o gate falhava sem nenhum teste quebrado (INC-05). 30 s ainda pega teste travado.
    testTimeout: 30_000,
  },
})
