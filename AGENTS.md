# AGENTS.md — Balcão
Central de chamados: `api/` (Express + Prisma + worker de triagem), `web/` (React + Vite). Responda em português.
Não é para criar feature nem mudar resposta da API: rotas, corpos, status e mensagens de erro são contrato.

## Ambiente (cada cópia/worktree é isolada)
- Subir: `npm run up` na raiz. Instala (`npm ci`), sobe um Postgres só desta cópia, migra, roda a seed,
  inicia API, worker e front e imprime os endereços. Pode rodar de novo sem derrubar.
- Derrubar: `npm run down` (só esta cópia) · `npm run down -- --purge` apaga também o banco.
- Estado da cópia em `.balcao/`: `slot.json` (portas), `logs/` (api, worker, web), `uploads/` (anexos).
- Portas mudam por cópia: leia-as na saída do `up` ou em `.balcao/slot.json`. Nunca use 4000/5173 fixo.
- Nunca mate processo por porta (`kill -9`, `taskkill`): pode ser a cópia de outro agente. Use `npm run down`.
- Não rode `npm install` sem motivo (reescreve lockfile). Dependência nova: pergunte antes.
- IA em modo fake por padrão (sem chave). Título com `[falha-ia]` simula falha da triagem.

## Provar que não quebrou (antes de dizer que terminou)
1. `npm run gates` → termina em `== 0 violação(ões)`. Cada linha `G<n> <arquivo>` é uma tarefa.
2. `cd blackbox && API_URL=<API> npm test` — `<API>` é a linha "API:" impressa pelo `npm run up`.
3. Mudou config de gate (eslint, tsconfig, knip, `.dependency-cruiser.cjs`, `scripts/gates*`)?
   `bash kit-gates/verificar.sh . "npm run gates"` e `bash harness/robustez/verificar.sh . "npm run gates"`
   (exigem `git status` limpo).
- O hook `.githooks/pre-commit` roda G1, G2, G3 e G5 em cada commit. Não use `--no-verify`.
- Proibido: `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `any`,
  e excluir arquivo de `api/src` ou `web/src` de qualquer ferramenta. Corrija o código.

## Contas da seed
admin@balcao.dev / Admin@123 · agente@balcao.dev / Agente@123 · cliente@balcao.dev / Cliente@123

## Camadas (api/src)
- `main.ts` monta o grafo: repositories → services → `createApp(deps)` (composition root).
- `http/` (rotas, middlewares) → `services/`; nunca `repositories/` nem `@prisma/client` (G4).
- `services/` não conhecem `express`, `multer` nem `http/`, nem com `import type` (G6).
  Erro de regra de negócio: lance `DomainError` de `domain/errors.ts`.
- `repositories/` é o único lugar com `@prisma/client` (G12).
- `config/` é o único leitor de `process.env`; no front, `web/src/config/` com `import.meta.env` (G5).
- Endereço (`http://localhost…`, `/tmp/…`) só em `config/` (G11).
- `integrations/` é o único importador de `openai` (G7). `domain/` é neutro: todos podem importar.
- `web/` nunca importa `api/`, nem tipo (G8): tipos do front ficam em `web/src/domain/`.
- Sem import circular (G9); sem arquivo, export ou dependência sem uso (G10).
- Testes unitários ao lado do código: `api/src/**/*.test.ts`, sem banco (G3).

## Pastas e entradas fixas (não renomear nem mover)
`api/src/{main.ts,config,domain,http,services,repositories,integrations}`, `api/src/jobs/triage-worker.ts`,
`web/src/main.tsx`.

## Onde está o detalhe
- `docs/arquitetura.md` — camadas, onde pôr código novo, erros.
- `docs/gates.md` — G1–G12, ferramenta, como ler a saída, exemplos de violação.
- `docs/ambiente.md` — slot, portas, `.balcao/`, problemas comuns.
- `docs/incidentes.md` — erros de agentes e o que mudou no harness. Errou? Registre lá.
