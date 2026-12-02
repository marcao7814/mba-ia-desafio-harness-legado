# Arquitetura do Balcão

Três processos por cópia: **API** (`api/src/main.ts`), **worker de triagem** (`api/src/jobs/triage-worker.ts`, processo separado) e **front** (`web/src/main.tsx`). Banco: Postgres via Prisma.

## Camadas da API

```
config/        único leitor de process.env (G5); todos os padrões ficam em config/env.ts
domain/        tipos e erros neutros (DomainError); qualquer camada pode importar
repositories/  único lugar com @prisma/client (G12); exporta objetos prontos (ticketRepository…)
integrations/  único importador de openai (G7); ai-client.ts tem os modos fake e openai
services/      regras de negócio; recebem dados puros, sem express/multer/http (G6)
http/          app Express, rotas, middlewares; falam só com services (G4)

main.ts               ──► repositories ──► services ──► createApp(deps)    (composition root da API)
jobs/triage-worker.ts ──► repositories ──► TriageService + integrations    (composition root do worker)
```

- `main.ts` e `jobs/triage-worker.ts` estão fora de `http/`, então podem importar repositórios: são os únicos lugares que montam o grafo.
- `http/app.ts` exporta `createApp(deps)`. Cada rota em `http/routes/` é uma fábrica que recebe os services de que precisa.
- `Request.user` é tipado por *declaration merging* em `http/middlewares/auth.ts` (sem `(req as any).user`). O service recebe um `CurrentUser` (`domain/ticket.ts`), não o `Request`.
- Upload: a rota converte o arquivo do `multer` em `UploadedFile` (`domain/ticket.ts`, dados puros) antes de chamar `AttachmentService`.

## Erros

- Service lança `DomainError(status, code, message)` de `domain/errors.ts`.
- `http/errors.ts` responde `{ "error": code, "message": message }` com o mesmo status. `HttpError` estende `DomainError` e serve para erros da própria camada HTTP (corpo inválido, autenticação).
- Status, `error` e `message` são contrato: a suíte `blackbox/` compara as respostas. Não mude o texto de uma mensagem ao mover código.

## Front

- Lê `VITE_API_URL` só em `web/src/config/` (G5). O `npm run up` passa a URL da API desta cópia.
- Não importa nada de `api/` (G8). Os tipos que espelham a API (`TicketStatus`, `TicketCategory`…) ficam em `web/src/domain/ticket.ts`. O contrato é o JSON HTTP, protegido pela blackbox, então a duplicação é pequena e deliberada.

## Onde colocar código novo

| Preciso de… | Vai em | Não pode |
|---|---|---|
| nova variável de ambiente | `api/src/config/env.ts` (com padrão) | ler `process.env` em outro lugar |
| nova consulta ao banco | `api/src/repositories/` | importar `@prisma/client` fora dali |
| nova regra de negócio | `api/src/services/` + `*.test.ts` ao lado | importar `express`, `multer`, `http/` |
| nova rota | `api/src/http/routes/` + ligar em `http/app.ts` e no `createApp` de `main.ts` | chamar repositório direto |
| chamada à OpenAI | `api/src/integrations/ai-client.ts` | importar `openai` em outro lugar |
| tipo compartilhado na API | `api/src/domain/` | — |
| tipo no front | `web/src/domain/` | importar de `api/` |

Arquivo ou export novo precisa ter uso, senão o G10 acusa. Se ele só vai ser usado na próxima etapa, termine a etapa antes de rodar `npm run gates`.
