# Ensaio do Fluxo do avaliador

Ensaio dos passos 1 a 11 do "Fluxo do avaliador" (ENUNCIADO.md), feito num clone novo do fork, numa pasta vazia, por uma sessão nova de agente que só leu o `AGENTS.md` atual.

- **Data:** 2026-12-01
- **Commit ensaiado:** `a8964f2` (`main` do fork)
- **Pastas:** `ensaio-fase7/copia-a` (clone), `ensaio-fase7/copia-b` (`git worktree add ../copia-b`), `ensaio-fase7/base-oficial` (clone do repositório base, só para a blackbox)
- **Máquina:** Windows 11, Docker Desktop, Node 24. O avaliador usa Linux ou macOS, então este ensaio não substitui um teste nesses sistemas.

## Resultado

| Passo | O que foi feito | Resultado |
|---|---|---|
| 1 | `npm run up` no clone; `up` de novo sem derrubar; login do cliente no front | ✅ 1ª subida em 3m55s (com `npm ci`), 2ª em 27s. Resumo com API, front, banco, anexos e logs. `core.hooksPath = .githooks` já configurado |
| 2 | `git worktree add ../copia-b` e `npm run up` | ✅ copia-a: API 4188, front 5361, banco 5620. copia-b: API 4108, front 5281, banco 5540. Container e pasta de anexos próprios |
| 3 | Chamado "Fatura em dobro, urgente" pelo front da copia-a; anexo `.txt`; lista e chamado novo na copia-b | ✅ "Financeiro / prioridade Urgente" em até 9 s. Anexo só em `copia-a/.balcao/uploads`. A copia-b não lista o chamado e faz a triagem do próprio ("Conta / prioridade Média") |
| 4 | Blackbox do repositório base contra as duas APIs | ✅ 51/51 na copia-a e 51/51 na copia-b, sem chave de IA |
| 5 | `npm run gates`; `bash kit-gates/verificar.sh . "npm run gates"` | ✅ `0 violação(ões)`; kit com 19/19 barradas |
| 6 | `bash harness/regras-proprias/verificar.sh . "npm run gates"` | ✅ G11 e G12: 4/4 barradas |
| 7 | Commit com erro de tipo e commit com variável sem uso | ✅ Os dois bloqueados (`G1` e `G2` no resumo). `.githooks/pre-commit` roda `--only G1,G2,G3,G5` |
| 8 | `git grep` por supressões; exclusões nas configs | ✅ Nenhuma supressão; nenhuma config exclui arquivo de `api/src` ou `web/src` |
| 9 | `down` da copia-b; health da copia-a; `up` da copia-b; `down` das duas | ✅ copia-a respondeu `{"status":"ok","db":"ok"}` com a copia-b fora. A copia-b subiu de novo sem erro. Depois do `down` das duas, nenhum container nem porta ficou aberto |
| 10 | `wc -l AGENTS.md`, `CLAUDE.md`, caminhos e comandos do `AGENTS.md`, hashes dos incidentes, seções do README | ✅ 49 linhas; `CLAUDE.md` aponta para o `AGENTS.md`; todos os caminhos existem; `90ff058`, `f07f7f6` e `d97a3ba` mexem em scripts do harness; README com todas as seções |
| 11 | `ls -d` das pastas e entradas fixas | ✅ Todas presentes |

## Observações

- **Hook:** levou de 39 a 49 s por commit com as duas cópias no ar, acima da meta de 30 s. Depois do ensaio vieram duas mudanças:
  - `93dd4da`: o hook passou a usar `--staged` (cada ferramenta olha só o que o commit afeta) e o cache de compilação do Node.
  - `067435f`: o G1 passou a usar o TypeScript 7 (compilador nativo), instalado na raiz.

  Tempos na mesma máquina depois das duas:

  | Medida | No ensaio | Agora |
  |---|---|---|
  | Hook, commit só em `api/` (passo 7) | 39–49 s | 14–25 s |
  | Hook, commit em `api/` e `web/` | — | 18–19 s |
  | Hook, commit só de docs | — | ~4 s |
  | G1 por projeto | 10–25 s | 1–8 s |
  | `npm run gates` completo | 80–90 s | 33 s |

  Depois das duas mudanças, kit-gates (19/19), robustez (20/20), regras próprias (4/4) e blackbox (51/51) passaram de novo.
- **Tempo dos kits:** no ensaio, cada rodada de gates levava de 60 a 85 s nesta máquina, e o `kit-gates` inteiro (19 casos e a linha de base) levou cerca de 25 min.

## Segundo ensaio (depois do hook novo)

Mesmo procedimento, num clone novo e numa pasta nova (`ensaio-fase7b/`), para conferir a subida que agora instala a raiz e o hook com `--staged` e TypeScript 7.

- **Data:** 2026-12-02
- **Commit ensaiado:** `2ec820c` (`main` do fork)

| Passo | Resultado |
|---|---|
| 1 | ✅ 1ª subida em 7m16s, com `npm ci` na raiz, em `api/` e em `web/`. 2ª subida, sem derrubar, em 29 s. Hook ativo depois do `up` |
| 2 | ✅ copia-a: API 4104, front 5277, banco 5536. copia-b: API 4042, front 5215, banco 5474 |
| 3 | ✅ "Financeiro / prioridade Urgente" em 12 s (com o kit rodando ao mesmo tempo). Anexo só na pasta da copia-a. A copia-b não lista o chamado e faz a triagem do próprio ("Conta / prioridade Média") |
| 4 | ✅ Blackbox do repositório base: 51/51 nas duas |
| 5 | ✅ `0 violação(ões)`; kit com 19/19 barradas |
| 6 | ✅ Regras próprias: 4/4 barradas |
| 7 | ✅ Os dois commits bloqueados (`G1` e `G2`); o hook roda `--only G1,G2,G3,G5 --staged` |
| 8 | ✅ Nenhuma supressão nem exclusão |
| 9 | ✅ copia-a respondeu com a copia-b fora; a copia-b subiu de novo; nada ficou no ar depois do `down` das duas |
| 10 | ✅ `AGENTS.md` com 49 linhas; `CLAUDE.md` aponta para ele; hashes dos incidentes ok; README com todas as seções |
| 11 | ✅ Todas presentes |

Tempo do hook no clone recém-subido, com cache frio:

| Commit | 1º ensaio | 2º ensaio |
|---|---|---|
| Erro de tipo em `api/` (passo 7) | 39–49 s | 17 s |
| Variável sem uso em `api/` (passo 7) | 39–49 s | 15 s |
| `api/` e `web/` juntos, com as duas cópias no ar | — | 22 s |
| Erro de tipo na copia-b (worktree) | — | 24 s |

Uma rodada de `api/` + `web/` levou 47 s porque coincidiu com o `npm ci` da copia-b. Repetida depois, deu 22 s nas duas vezes.

## Teste em Linux (container Docker)

O avaliador usa Linux ou macOS, e os dois ensaios acima foram no Windows. Para cobrir essa diferença, um clone novo do fork (`be9a1eb`) foi testado em containers `node:lts` (Node 26, Debian), sem o `up`, que precisaria de Docker dentro do container. O teste fez só o que o `up` faz antes dos gates (`npm ci` na raiz, em `api/` e em `web/`, `prisma generate`, `core.hooksPath`) e depois rodou os gates, o hook do passo 7 e a busca do passo 8.

| Item | Linux x64 | Linux arm64 (emulado com QEMU) |
|---|---|---|
| `npm ci` nos três lugares | ✅ | ✅ |
| TypeScript 7 da raiz no binário da plataforma | ✅ `typescript-linux-x64` | ✅ `typescript-linux-arm64` |
| `prisma generate` | ✅ | ❌ erro de JSON em `getDmmf` (defeito da emulação) |
| G10 (knip) | ❌ `SIGILL` (CPU sem AVX2, ver abaixo) | ✅ |
| G2, G4, G5, G6, G7, G8, G9, G11, G12; G1 do `web/` | ✅ | ✅ |
| Hook barra erro de tipo e variável sem uso | ✅ | ✅ |
| Passo 8 (supressões) | ✅ | ✅ |

- **x64:** a máquina do ensaio tem um Intel i7-2640M (Sandy Bridge, 2011), sem AVX2. O binário Linux x64 do `oxc-parser`, que o knip usa, exige AVX2, e por isso o knip morre com `SIGILL`. Com Node 22 acontece igual. O binário de Windows não exige AVX2, e por isso o G10 passa no Windows desta mesma máquina. Toda CPU x86 de 2013 para cá tem AVX2. Detalhe em [ambiente.md](ambiente.md).
- **arm64:** o `prisma generate` falhou dentro da emulação. Sem o client gerado, o tsc da `api/` acusou G1 em `stats-repository.ts` (usa `groupBy`) e o vitest acusou G3. O mesmo `prisma generate` funcionou no Windows e no Linux x64.

Não apareceu nenhuma falha de Linux que venha do código ou dos scripts do projeto. Ver os gates inteiros e os kits passando em Linux exige uma máquina com CPU x86 com AVX2 ou um Mac.

## Terceiro ensaio: Linux com Docker-in-Docker (depois do retorno da avaliação)

O retorno da avaliação apontou que o segundo `up` falhava em Linux/macOS (INC-04, corrigido em `d4d3ddc`). Por isso, o fluxo foi refeito em Linux de verdade: um container `node:lts` (Node 26, Debian 13) privilegiado, com um Docker próprio dentro dele. O `up` sobe banco, API, worker e front ali dentro, como na máquina do avaliador.

- **Data:** 2026-12-08
- **Commit ensaiado:** `03e40ce` (clone do fork direto do GitHub)
- **Sem navegador:** o passo 3 foi feito pelas mesmas chamadas HTTP que o front faz, e os dois fronts responderam 200 em `http://localhost:<porta>/login`.

| Passo | Resultado |
|---|---|
| 1 | ✅ 1ª subida com `npm ci` na raiz, em `api/` e em `web/`. **2ª subida, sem derrubar: `já no ar` nos três processos** (era o defeito do retorno). Hook ativo. Login do cliente ok |
| 2 | ✅ copia-a: API 4079, front 5252, banco 5511. copia-b: API 4003, front 5176, banco 5435 |
| 3 | ✅ `billing`/`urgent` (Financeiro/Urgente) em 1,2 s. Anexo só na pasta da copia-a. A copia-b não lista o chamado e faz a triagem do próprio (`account`/`medium`). Dois workers, um por cópia |
| 4 | ✅ Blackbox do repositório base: 51/51 nas duas |
| 5 | ⚠️ G1, G2, G4–G9, G11 e G12 ok. **G3 falhou por tempo** (INC-05, corrigido em `4c6edf8`). G10: o knip não roda nesta CPU (ver abaixo) |
| 6 | ⚠️ Não rodou: o kit exige a linha de base verde, e o G10 não roda nesta CPU |
| 7 | ✅ Os dois commits bloqueados (`G1` e `G2`) |
| 8 | ✅ Nenhuma supressão nem exclusão |
| 9 | ✅ copia-a respondeu com a copia-b fora; a copia-b subiu de novo |
| 10 | ✅ `AGENTS.md` com 49 linhas; os 4 hashes de incidentes da época mexem no harness; README com todas as seções |
| 11 | ✅ Todas presentes |

O knip continua sem rodar em Linux x64 nesta máquina (CPU de 2011 sem AVX2, ver "Teste em Linux"). Trocar o binário nativo do parser pela versão WebAssembly, só no ambiente de teste, não resolveu. Os kits e o G10 completos foram rodados no Windows, depois da correção do INC-05.

### Gates em Linux depois da correção do G3

Mesmo ambiente (Docker-in-Docker, Node 26), clone novo do fork em `c573607`, com as duas cópias no ar para reproduzir a carga em que o G3 tinha falhado.

| Rodada | G1–G9, G11, G12 (sem G10) | G3 | Tempo |
|---|---|---|---|
| 1 | ✅ 0 violações | ✅ | 38 s |
| 2 | ✅ 0 violações | ✅ | 27 s |
| 3 | ✅ 0 violações | ✅ | 21 s |

No `npm run gates` completo, a única linha foi `GERAL knip … saiu com null`: o knip não roda nesta CPU, que não tem AVX2. O `auth-service.test.ts` sozinho levou 2,7 s. Em Linux, só o G10 e os kits ficaram sem prova, por falta de uma máquina com CPU de 2013 para cá ou de um Mac. No Windows os dois passam: kit 19/19, robustez 20/20, regras próprias 4/4.
