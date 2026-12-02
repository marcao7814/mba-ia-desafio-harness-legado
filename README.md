# Balcão

Central de chamados: clientes abrem chamados, uma IA faz a triagem em segundo plano, atendentes respondem e o admin acompanha os números. Este repositório traz também o **harness** que permite a vários agentes trabalharem nele ao mesmo tempo, cada um na sua worktree.

- `api/`: API (Express + Prisma + Postgres) e worker de triagem
- `web/`: front (React + Vite)
- `blackbox/`: suíte caixa-preta da API (o contrato que não pode mudar)
- `scripts/`: subida, derrubada e gates · `.githooks/`: hook de pre-commit
- `kit-gates/` e `harness/`: violações plantadas que testam os gates
- `AGENTS.md`: porta de entrada para agentes · `docs/`: detalhes

## Como rodar

**Pré-requisitos:** Linux ou macOS, Docker (com `docker compose` v2) rodando, Git e Node.js LTS ≥ 22.

```bash
npm run up      # sobe tudo desta cópia: banco, migrations, seed, API, worker e front
npm run down    # derruba só o que a subida desta cópia iniciou
npm run gates   # roda as regras G1–G12 e lista as violações
```

Não há outro passo: o `up` instala as dependências (`npm ci` na raiz, em `api/` e em `web/`), gera o `api/.env`, sobe um Postgres só desta cópia, migra, roda a seed, inicia os três processos, espera cada um responder e ativa o hook do Git. Pode ser rodado de novo sem derrubar antes, e a seed não duplica. No fim, ele informa:

```
Balcão no ar (copia-a-3f9c1e)
  API:      http://localhost:4166
  Front:    http://localhost:5339
  Banco:    postgresql://balcao:balcao@127.0.0.1:5598/balcao (container balcao-copia-a-3f9c1e-db-1)
  Anexos:   /home/voce/copia-a/.balcao/uploads
  Logs:     /home/voce/copia-a/.balcao/logs
  IA:       fake
  Derrubar: npm run down
```

As portas variam de cópia para cópia. Use sempre as do resumo (também ficam em `.balcao/slot.json`).

**Segunda cópia ao mesmo tempo:**

```bash
git worktree add ../copia-b
cd ../copia-b
npm run up      # outras portas, outro banco, outra pasta de anexos, outro worker
```

Opções do `down`: `npm run down -- --purge` apaga também o banco; `npm run down -- --reset-ports` faz a próxima subida escolher portas novas. Problemas comuns e detalhes em [docs/ambiente.md](docs/ambiente.md).

A IA roda em modo fake por padrão (classifica por palavras-chave, sem chave). Para a OpenAI, coloque `AI_MODE=openai` e `OPENAI_API_KEY` no `api/.env`: o `up` preserva esses dois valores.

## Contas da seed

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## Gates

`npm run gates` roda todas as verificações, sem parar na primeira falha, e termina com uma linha por violação (`<ID> <arquivo> [dependência]`). Sai com código 1 se houver qualquer violação ou se uma ferramenta quebrar (linha `GERAL`). Com `--verbose`, mostra a saída crua das ferramentas.

| ID | Regra | Ferramenta |
|---|---|---|
| G1 | Zero erro de tipo em `api/` e `web/` | `tsc --noEmit` do TypeScript 7 (compilador nativo, instalado na raiz) |
| G2 | Lint sem erro nem warning (variável/import sem uso, `any` explícito) | ESLint + typescript-eslint, `--max-warnings 0 --no-inline-config` |
| G3 | Testes unitários da API (`api/src/**/*.test.ts`) passam | Vitest |
| G4 | `api/src/http/` não importa `@prisma/client` nem `api/src/repositories/` | dependency-cruiser |
| G5 | `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` | checagem AST própria (`scripts/gates/source-rules.mjs`) |
| G6 | `api/src/services/` não importa `express`, `multer` nem `api/src/http/`, nem só tipo | dependency-cruiser (`tsPreCompilationDeps`) |
| G7 | `openai` só em `api/src/integrations/` | dependency-cruiser |
| G8 | `web/` não importa `api/`, nem só tipo | dependency-cruiser |
| G9 | Sem import circular em `api/src/` e `web/src/` | dependency-cruiser |
| G10 | Sem arquivo, export (inclusive de tipo) ou dependência sem uso | knip |
| **G11** | Nenhum endereço fixo (`http://localhost…`, `127.0.0.1`, `/tmp/…`) fora de `config/` | checagem AST própria |
| **G12** | `@prisma/client` só em `api/src/repositories/` (inclusive tipo) | dependency-cruiser |

**Regras próprias.** G11: o Balcão "achava que era a única cópia no mundo". CORS fixo em `localhost:5173`, URL `localhost:4000` em três pontos do front e anexos em `/tmp/balcao/uploads` quebraram a segunda worktree, e o G5 não pega literais. G12: o worker criava o próprio `PrismaClient` com `process.env.DATABASE_URL`, uma segunda fonte de conexão que podia apontar para o banco de outra cópia. O G4 só protege `http/`. Motivação completa em [docs/gates.md](docs/gates.md).

**Aplicar os exemplos de violação das regras próprias** (no formato do `kit-gates/`; exigem `git status` limpo e desfazem tudo no fim):

```bash
bash harness/regras-proprias/verificar.sh . "npm run gates"       # os 4 exemplos de G11 e G12
bash harness/regras-proprias/verificar.sh . "npm run gates" G12   # só uma regra
```

Ou à mão, para ver a falha com os próprios olhos:

```bash
cp harness/regras-proprias/violacoes/G11-a-url-fixa-na-api/arquivos/api/src/services/link-chamado.ts.modelo api/src/services/link-chamado.ts
npm run gates   # lista "G11 api/src/services/link-chamado.ts"
rm api/src/services/link-chamado.ts
```

Os outros exemplos ficam em `harness/regras-proprias/violacoes/` (`G11-b-url-fixa-no-front`, `G12-a-prisma-no-job`, `G12-b-tipo-prisma-no-servico`). Cada `manifesto` diz a regra e o arquivo que deve aparecer.

**Kits de violação de G1–G10:**

```bash
bash kit-gates/verificar.sh . "npm run gates"      # kit oficial
bash harness/robustez/verificar.sh . "npm run gates"   # 20 variações além do kit (import type, require, process['env']…)
```

**Hook:** o `up` configura `core.hooksPath = .githooks`. O [.githooks/pre-commit](.githooks/pre-commit) roda `node scripts/gates.mjs --only G1,G2,G3,G5 --staged` (tipos, lint, testes unitários e env) e bloqueia o commit se algo falhar. O `--staged` faz cada ferramenta olhar só o que o commit afeta: tsc no projeto tocado (`api/` ou `web/`), eslint nos arquivos staged e os testes relacionados a eles. Assim o hook fica abaixo de 30 s. O gate completo continua obrigatório antes de entregar. G9 e G10 ficam fora do hook porque acusariam trabalho em andamento, como um arquivo novo ainda sem uso.

## Decisões

**Isolamento das cópias.** Cada cópia tem um slot (`.balcao/slot.json`): um slug (nome da pasta + hash do caminho) que nomeia o projeto compose `balcao-<slug>` e, portanto, o container e o volume do banco; e portas próprias para API, front e banco, escolhidas a partir de 4000/5173/5432 mais um deslocamento derivado do hash, pulando portas ocupadas e as reservadas por outras worktrees. Os endereços chegam ao código só por configuração: `api/.env` gerado pelo `up` (lido só em `api/src/config/`) e `VITE_API_URL` no ambiente do Vite (lido só em `web/src/config/`). Anexos ficam em `<cópia>/.balcao/uploads`, e cada cópia tem o seu worker. O `down` encerra só os PIDs que a subida daquela cópia gravou e derruba só o projeto compose dela: nunca mata processo por porta. A seed virou idempotente (upsert por e-mail). Os scripts são Node e rodam igual em Linux e macOS. A única dependência da raiz é o TypeScript 7, usado pelo G1 por ser cerca de 10 vezes mais rápido. O `typescript` 5 de `api/` e `web/` continua lá, porque o typescript-eslint, o knip e a checagem AST dependem da API JS dele, que o 7 não tem.

**Como as violações que já existiam foram corrigidas.** Primeiro vieram as regras (gates vermelhos na `main`, com 60 violações); depois o código foi corrigido guiado pela saída de `npm run gates`, com a blackbox rodando a cada etapa. Nada foi suprimido nem excluído.
- G4: as rotas viraram fábricas que recebem services. `main.ts` virou o composition root (repositórios → services → `createApp`). A lógica de estatísticas, health e sugestão de resposta saiu das rotas para services.
- G6: services lançam `DomainError` (`api/src/domain/errors.ts`) e recebem `CurrentUser`/`UploadedFile` em vez de `Request`. A camada HTTP traduz para o mesmo status e o mesmo `{ error, message }`.
- G5/G11: todas as variáveis, com os mesmos padrões, ficaram em `api/src/config/env.ts`. O front lê a URL da API só em `web/src/config/`.
- G7: a sugestão de resposta passou a usar `integrations/ai-client`. G8: o front tem os próprios tipos em `web/src/domain/`. G9: `formatTicketRef` foi para `domain/`, o que desfez o ciclo entre `ticket-service` e `notification-service`.
- G10: removidos `utils/legacy-sla.ts`, funções sem uso, `lodash` e `axios`. G12: o worker usa o Prisma de `repositories/` por meio de um `TriageService`. G2: zero `any`.
- Resultado: `npm run gates` com 0 violações e a blackbox do repositório base com 51/51 contra as duas cópias.

**O que mudou na documentação para agentes.** O `CLAUDE.md` antigo foi substituído por uma linha que aponta para o [AGENTS.md](AGENTS.md), um índice com menos de 60 linhas (subir, derrubar, gates, contas, camadas, onde está o detalhe), com o detalhe em `docs/`. Do arquivo antigo, saiu tudo o que era falso ou perigoso:
- comandos que não existem (`npm run migrate`, `npm run dev` na raiz);
- caminhos que não existem (`api/src/controllers/`, `api/src/middlewares/`, `api/tests/`, `web/src/store/`) e regras contraditórias sobre testes ("nunca dentro de `src/`" e "ao lado do service, na mesma pasta");
- portas fixas (4000/5173/5432), que quebram a segunda worktree;
- `kill -9` no processo da porta, que derrubaria a cópia de outro agente;
- "use `any` para não travar a entrega", que hoje é violação de G2;
- "use o axios", uma dependência que nem é mais usada;
- `docker compose down -v` como remédio da seed (agora idempotente);
- os rituais (`npm install` sempre, testar no navegador com as três contas), trocados por um único critério verificável: `npm run gates` e blackbox.

O que entrou: a regra de nunca matar processo por porta, a proibição de supressões e exclusões, os passos para provar que nada quebrou e a obrigação de registrar incidentes.

## Registro de incidentes

Erros reais de agentes e o que mudou no harness para que não se repitam: [docs/incidentes.md](docs/incidentes.md).

## Testes

- **Unitários** (G3): `cd api && npm test`. Não precisam de banco.
- **Caixa-preta**: `cd blackbox && npm ci && API_URL=<API do resumo do up> npm test`. Precisa da API e do worker no ar.
- **Integração** (fora dos critérios): usam o banco `balcao_test` no Postgres da cópia. Veja [docs/ambiente.md](docs/ambiente.md#testes).
- **Ensaio do Fluxo do avaliador** (passos 1 a 11, num clone novo): [docs/ensaio-avaliador.md](docs/ensaio-avaliador.md).
