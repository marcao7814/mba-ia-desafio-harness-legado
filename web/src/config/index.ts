// Única leitura de import.meta.env do front (G5). O `npm run up` injeta VITE_API_URL com a
// API da própria cópia; o padrão só vale quando o Vite roda sozinho.
export const config = {
  apiUrl: import.meta.env.VITE_API_URL || 'http://localhost:4000',
}
