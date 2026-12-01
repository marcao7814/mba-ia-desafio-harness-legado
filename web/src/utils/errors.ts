// Mensagem para exibir de um erro capturado (ApiError, falha de rede, upload...).
export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}
