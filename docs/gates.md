# Gates G1–G12

`npm run gates` (= `node scripts/gates.mjs`) roda todas as checagens em paralelo, sem parar na primeira falha, e termina com:

```
[G1  tsc api] ok (21.8s)
[G2  eslint api] falhou (1)
...
== Violações ==
G2 api/src/services/teste-hook.ts
G10 api/package.json left-pad
== 2 violação(ões) em 54.7s ==
```

- Uma linha por (regra, arquivo[, extra]), caminhos relativos à raiz. Para dependência sem uso, o extra é o nome do pacote; para export sem uso, os nomes entre parênteses.
- Exit 0 só com a lista vazia **e** todas as ferramentas executadas. Ferramenta que quebra vira `GERAL <ferramenta> <motivo>` e exit 1.
- `--only G1,G2` roda só as checagens dessas regras. `--staged` limita G1–G3 ao que os arquivos staged afetam: tsc só no projeto (`api/` ou `web/`) tocado, eslint só nos arquivos staged (projeto inteiro se a config mudar) e `vitest related` (suíte inteira se algo foi apagado ou a config mudou). O hook usa `--only G1,G2,G3,G5 --staged`. `--verbose` mostra a saída crua (linha, regra do eslint, mensagem do tsc) antes da lista: use quando a linha `G<n> <arquivo>` não bastar.
- Uma violação costuma citar mais de uma regra: um arquivo novo com erro também está sem uso (G10). Corrija a causa e rode de novo.

## Regras

| ID | Regra | Ferramenta e config | Como corrigir |
|---|---|---|---|
| G1 | Zero erro de tipo em `api/` e `web/` | `tsc --noEmit --incremental` do TypeScript 7 da raiz (compilador nativo), com `api/tsconfig.json` e `web/tsconfig.json` (cache em `.balcao/`). O TypeScript 5 de `api/` e `web/` fica para typescript-eslint, knip e a checagem AST | corrija o tipo; `any` e `@ts-ignore` são proibidos |
| G2 | Lint sem erro nem warning | ESLint 9 + typescript-eslint `recommended`, `no-unused-vars` e `no-explicit-any` como erro; roda com `--max-warnings 0 --no-inline-config` (comentário `eslint-disable` não tem efeito). Configs: `api/eslint.config.mjs`, `web/eslint.config.mjs` | apague o que sobra; tipe o que é `any` |
| G3 | Testes unitários da API passam | Vitest em `api/` (`api/src/**/*.test.ts`, sem banco) | conserte o código ou o teste que ficou errado |
| G4 | `http/` não importa `@prisma/client` nem `repositories/` | dependency-cruiser, `.dependency-cruiser.cjs` | a rota recebe um service por parâmetro; a montagem fica em `main.ts` |
| G5 | `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` | checagem AST em `scripts/gates/source-rules.mjs` | acrescente a variável em `config/` e importe de lá |
| G6 | `services/` não importa `express`, `multer`, `http/`, nem com `import type` | dependency-cruiser com `tsPreCompilationDeps: true` | lance `DomainError`; receba dados puros (`CurrentUser`, `UploadedFile`) |
| G7 | `openai` só em `integrations/` | dependency-cruiser | use `integrations/ai-client.ts` |
| G8 | `web/` não importa `api/`, nem tipo | dependency-cruiser | declare o tipo em `web/src/domain/` |
| G9 | Sem import circular em `api/src/` e `web/src/` (inclusive só de tipos) | dependency-cruiser | mova o pedaço compartilhado para `domain/` |
| G10 | Sem arquivo, export (inclusive tipo) ou dependência sem uso | knip, `api/knip.json` e `web/knip.json` (api e web em sequência, com uma nova tentativa se a ferramenta quebrar — INC-02) | apague, ou deixe de exportar o que só é usado no arquivo |
| G11 | Nenhum endereço fixo fora de `config/` (testes também contam) | checagem AST em `scripts/gates/source-rules.mjs` | leve o endereço para `config/` com padrão |
| G12 | `@prisma/client` (valor ou tipo) só em `api/src/repositories/` | dependency-cruiser | crie/use um repositório |

**Nada de `api/src` ou `web/src` fica fora das ferramentas.** Os únicos `ignores` são `node_modules/` e `dist/`. As exceções que definem a regra são `api/src/config/` e `web/src/config/` no G5 e no G11. Para conferir: `git grep -nE "eslint-disable|@ts-ignore|@ts-expect-error|@ts-nocheck" -- api/src web/src` não encontra nada.

### O que a checagem AST reconhece (G5)

Não é busca de texto: o arquivo é lido pelo parser do TypeScript.

| Forma | Exemplo |
|---|---|
| acesso direto | `process.env.X`, `globalThis.process.env`, `global.process.env` |
| colchetes | `process['env']`, `` process[`env`] `` |
| desestruturação | `const { env } = process`, `const { env: e } = globalThis.process` |
| alias de `process` | `import process from 'node:process'`, `import { env } from 'node:process'`, `require('process').env` |
| Vite | `import.meta.env`, `import.meta['env']`, `const { env } = import.meta` |

Em `web/src`, `process.env` também conta como G5.

### G11: o que é endereço fixo

Literal de string ou template, em qualquer arquivo de `api/src` ou `web/src` fora de `config/` (testes inclusive), que contenha `http(s)://localhost`, `127.0.0.1`, `0.0.0.0` ou `[::1]` (com ou sem porta), ou que comece com `/tmp/`.

## Regras próprias: motivação

**G11 — nenhum endereço fixo fora de `config/`.** É a trava "o Balcão acha que é a única cópia no mundo". O legado tinha `cors({ origin: 'http://localhost:5173' })` em `http/app.ts`, o fallback `'http://localhost:4000'` em três arquivos do front (`api/client.ts`, `api/tickets.ts`, `pages/TicketDetailPage.tsx`) e anexos em `'/tmp/balcao/uploads'`. Nenhum desses casos é `process.env`, então o G5 não os pega, e foram exatamente eles que fizeram a segunda worktree falar com a API, o CORS e a pasta de anexos da primeira.

**G12 — `PrismaClient` só em `repositories/`.** O worker criava `new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } })` por conta própria: uma segunda conexão e uma segunda fonte de configuração, e o worker de uma cópia podia apontar para o banco de outra se o ambiente divergisse. O G4 só protege `http/`; services, jobs e integrations ficavam livres para falar direto com o banco.

## Exemplos de violação e kits

Todos seguem o formato do `kit-gates/` (pasta `arquivos/` com `*.modelo` + `manifesto` com a regra e o arquivo esperados). O `verificar.sh` exige `git status` limpo, planta uma violação por vez, roda o comando, confere a linha e desfaz.

| Conjunto | Comando | Conteúdo |
|---|---|---|
| kit oficial | `bash kit-gates/verificar.sh . "npm run gates"` | 19 violações de G1–G10 |
| regras próprias | `bash harness/regras-proprias/verificar.sh . "npm run gates" [G11\|G12]` | `G11-a-url-fixa-na-api`, `G11-b-url-fixa-no-front`, `G12-a-prisma-no-job`, `G12-b-tipo-prisma-no-servico` |
| robustez | `bash harness/robustez/verificar.sh . "npm run gates"` | 20 variações que o kit oficial não cobre |

Aplicação manual (exemplo): copie `harness/regras-proprias/violacoes/G12-a-prisma-no-job/arquivos/api/src/jobs/limpeza.ts.modelo` para `api/src/jobs/limpeza.ts`, rode `npm run gates` (aparece `G12 api/src/jobs/limpeza.ts`) e apague o arquivo.

**Mexeu em config de gate** (eslint, tsconfig, knip, `.dependency-cruiser.cjs`, `scripts/gates*`)? Rode o kit oficial e o de robustez. Uma opção errada pode desligar uma regra sem aviso, e os gates continuam verdes.

## Resultado dos kits

Última execução: 2026-12-01, commit `d97a3ba`, numa worktree limpa. Em todos os conjuntos, a linha de base (gates sem violação) passou antes.

| Conjunto | Resultado |
|---|---|
| `kit-gates` (oficial) | 19/19 `barrada` — G1 (2), G2 (3), G3, G4 (2), G5 (2), G6 (2), G7, G8, G9 (2), G10 (3) |
| `harness/regras-proprias` | 4/4 `barrada` — G11 na API e no front; G12 com `PrismaClient` em `jobs/` e `import type { Prisma }` em `services/` |
| `harness/robustez` | 20/20 `barrada` |

Matriz de robustez (variações além do kit oficial; cada uma é um caso em `harness/robustez/violacoes/`):

| Regra | Variações barradas |
|---|---|
| G1 | erro de tipo num `.tsx` do front |
| G2 | `as any`; `catch (e)` sem uso |
| G4 | `await import()` de repositório; `import type { PrismaClient }`; `export *` de repositório |
| G5 | `process['env']`; `const { env } = process`; `globalThis.process.env`; `const { env } = import.meta`; `import { env } from 'node:process'` |
| G6 | `import multer = require('multer')`; `import type { Response } from 'express'`; import de `http/middlewares` |
| G7 | `import type` de `openai` em `jobs/` |
| G8 | `import type` de `api/` numa página do front |
| G9 | ciclo de três módulos só de tipos |
| G10 | devDependency sem uso em `web/package.json`; `export type` sem uso |
| G11 | template `` `http://localhost:${porta}` `` no front |
