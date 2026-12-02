# Registro de incidentes

Cada erro real de agente (ou defeito do harness que um agente encontrou) vira uma mudança no harness: gate, hook, script ou documento. A entrada aponta o commit dessa mudança, que se confere com `git show --stat <hash>`.

Formato: o que aconteceu → por que aconteceu (lacuna do harness) → mudança → commit.

## INC-01 — `up` não aguentava a segunda subida no Windows
- Data: 2026-11-28 · Agente: Claude Code · Fase: ambiente
- O que aconteceu: a segunda `npm run up` seguida falhou com `error: could not write config file .git/config: Permission denied`.
- Por que aconteceu: o `up` regravava `core.hooksPath` a cada subida, e o `.git/config` estava aberto por outro processo (editor/indexador). Uma escrita desnecessária virava falha da subida inteira, justo no critério "subir duas vezes sem derrubar".
- Mudança no harness: script — `scripts/up.mjs` lê `core.hooksPath` e só grava quando o valor é diferente de `.githooks`.
- Commit: `90ff058`

## INC-02 — knip em paralelo quebrava e escondia o G10
- Data: 2026-11-28 · Agente: Claude Code · Fase: gates
- O que aconteceu: o agente pôs os dois knips (api e web) para rodar em paralelo com tsc e eslint. No `harness/robustez`, uma dependência sem uso plantada em `web/package.json` não apareceu como `G10`: o knip do web quebrou dentro do `oxc-parser` e só restou `GERAL knip web falhou ao executar`. Rodando sozinho, ele acusava a dependência.
- Por que aconteceu: o gate tratava a quebra da ferramenta como um resultado qualquer. Uma regra podia "sumir" sob carga sem ninguém perceber, e o kit oficial passava porque não tinha esse caso.
- Mudança no harness: gate — `scripts/gates.mjs` roda knip api e web em sequência e repete a ferramenta uma vez quando ela quebra. O caso ficou na matriz `harness/robustez/violacoes/G10-dependencia-sem-uso-no-front`.
- Commit: `f07f7f6`

## INC-03 — API e worker morriam sem log com duas cópias no ar
- Data: 2026-12-01 · Agente: Claude Code · Fase: isolamento com duas worktrees
- O que aconteceu: com as cópias A e B no ar, a API e o worker das duas morreram duas vezes sem nenhuma linha no log (`curl <API>/api/health` → `000`, `ECONNREFUSED` no roteiro de isolamento). Os dois fronts (Vite) continuaram vivos.
- Por que aconteceu: o `up` iniciava API e worker pelo CLI do `tsx`, que cria um processo `node` filho. No Windows, esse filho ganhava um console próprio (`conhost`); o Vite, que roda num processo só, não. O gatilho exato não foi isolado: um vigia de PIDs ligado depois não pegou uma terceira queda espontânea. Além disso, o PID salvo era o do processo pai, não o do processo que servia a porta.
- Mudança no harness: script — `scripts/up.mjs` inicia API e worker com `node --env-file=.env --import tsx <entrada>`, num processo só. O PID salvo passa a ser o do processo que serve a porta, e o `down` encerra exatamente ele.
- Commit: `d97a3ba`
