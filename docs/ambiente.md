# Ambiente: subida, isolamento e problemas comuns

## Comandos (na raiz da cópia)

| Comando | O que faz |
|---|---|
| `npm run up` | Confere Node ≥ 22, Git e Docker; escolhe as portas da cópia; instala a raiz, `api/` e `web/` com `npm ci` (só quando o lockfile mudou); gera `api/.env`; sobe o Postgres da cópia; `prisma generate` + `migrate deploy`; seed; inicia API, worker e front; espera os três responderem; ativa o hook (`core.hooksPath = .githooks`); imprime o resumo. |
| `npm run down` | Encerra API, worker e front desta cópia (pelos PIDs salvos) e derruba o compose dela. Não toca em outras cópias. |
| `npm run down -- --purge` | Igual, e apaga o volume do banco (próxima subida recria e roda a seed). |
| `npm run down -- --reset-ports` | Igual, e esquece as portas: a próxima subida escolhe outras. |

`npm run up` é idempotente: rodar de novo sem derrubar reaproveita o que está no ar, reaplica migrations pendentes e roda a seed de novo sem duplicar (upsert por e-mail).

## Como as cópias não se esbarram

Cada cópia (clone ou `git worktree`) tem um **slot**, gravado em `.balcao/slot.json`:

- **slug** = nome da pasta + 6 caracteres do hash do caminho. Ele nomeia o projeto compose `balcao-<slug>`, e portanto o container e o volume do banco.
- **portas**: para API, front e banco, a busca começa em `4000`, `5173` e `5432` mais um deslocamento derivado do hash do caminho, e avança até achar porta livre que nenhuma outra worktree do repositório tenha reservado. As portas ficam fixas para a cópia nas próximas subidas.
- **endereços só por configuração**: a API recebe `PORT`, `DATABASE_URL`, `UPLOAD_DIR` e `WEB_ORIGIN` pelo `api/.env` gerado (lido só em `api/src/config/`); o front recebe `VITE_API_URL` e `VITE_PORT` no ambiente do Vite (lido só em `web/src/config/`). Nenhum endereço fixo no código: o gate G11 barra.
- **anexos**: `<cópia>/.balcao/uploads`.
- **worker**: um por cópia, lendo o banco da cópia.

## `.balcao/` (ignorado pelo Git)

| Caminho | Conteúdo |
|---|---|
| `slot.json` | slug, portas, nome do projeto compose |
| `pids.json` | PIDs de api, worker e web iniciados pelo `up` |
| `logs/api.log`, `logs/worker.log`, `logs/web.log` | saída de cada processo (acumulada, com marca de início) |
| `uploads/` | anexos |
| `installed-*.txt` | hash do lockfile instalado (evita `npm ci` repetido) |
| `vitest-gates.json`, `tsc7-*.tsbuildinfo`, `eslint-*.cache` | relatório e caches dos gates |

## Problemas comuns

- **"Porta(s) desta cópia ocupada(s) por outro processo"**: algum programa de fora ocupou uma porta que já era da cópia. O `up` não mata nada. Rode `npm run down -- --reset-ports && npm run up`.
- **"O Docker não está rodando"**: inicie o Docker e rode `npm run up` de novo.
- **Algum serviço "encerrou durante a subida" ou "não respondeu"**: o `up` mostra as últimas linhas do log. O log inteiro está em `.balcao/logs/<serviço>.log`.
- **Chamado parado em "Em triagem"**: veja `.balcao/logs/worker.log`. Rode `npm run up` de novo: ele reinicia só o que caiu.
- **Banco num estado estranho**: `npm run down -- --purge && npm run up`.
- **Erro de CORS no navegador**: abra o front pelo endereço exato que o `up` imprimiu (`http://localhost:<porta>`).
- **Hook falha com "dependências ausentes"**: rode `npm run up` nesta cópia (cada worktree tem os próprios `node_modules`).
- **`GERAL knip … saiu com null` em Linux x64**: o knip morreu com `SIGILL` (instrução ilegal). O binário Linux x64 do `oxc-parser`, que o knip usa, exige uma CPU com AVX2 (Intel ou AMD de 2013 para cá). Em CPU mais antiga, o G10 não roda nesse sistema. O binário de Windows e o de arm64 não têm essa exigência. Confira com `grep -c avx2 /proc/cpuinfo`: 0 confirma a causa.

## Testes

- Unitários (G3): `npm test` dentro de `api/`. Não precisam de banco.
- Caixa-preta: `cd blackbox && npm ci && API_URL=<API do resumo do up> npm test`. Precisa da API e do worker no ar.
- Integração (fora dos critérios): usam `DATABASE_URL_TEST` do `api/.env` (banco `balcao_test` no Postgres da cópia). Na primeira vez, crie e migre a base, com o container que o resumo do `up` mostra na linha "Banco:":
  ```bash
  docker exec <container> psql -U balcao -c "CREATE DATABASE balcao_test"
  cd api && DATABASE_URL=<DATABASE_URL_TEST do api/.env> npx prisma migrate deploy
  npm run test:integration
  ```
