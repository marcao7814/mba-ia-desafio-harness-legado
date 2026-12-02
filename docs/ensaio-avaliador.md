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
