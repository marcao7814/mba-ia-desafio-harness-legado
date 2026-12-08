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

## INC-04 — segundo `up` tratava a própria API como processo de fora no Linux/macOS
- Data: 2026-12-08 · Agente: Claude Code · Fase: correção (retorno da avaliação)
- O que aconteceu: num clone novo em Linux, a segunda `npm run up` seguida, sem derrubar, falhou com `Porta(s) desta cópia ocupada(s) por outro processo: api (4152)`. Os dois ensaios do fluxo do avaliador passaram, porque rodaram no Windows.
- Por que aconteceu: o `belongsToCopy` (`scripts/lib/procs.mjs`) decidia se um PID era da cópia procurando a pasta dela na linha de comando do processo. Desde o INC-03, a API e o worker sobem com `src/main.ts` relativo e `cwd` em `api/`, então a linha de comando não cita a pasta. No Windows, a função sempre responde "é da cópia", e por isso o caminho Linux/macOS nunca foi exercitado. O worker tinha o mesmo defeito: um segundo `up` iniciaria outro worker na mesma cópia.
- Mudança no harness: script — o `belongsToCopy` aceita a linha de comando com a pasta da cópia **ou** um processo rodando dentro dela (`/proc/<pid>/cwd` no Linux, `lsof` no macOS) e usa `ps -ww`. O `up` inicia API e worker com caminho absoluto. Conferido em Linux (Docker-in-Docker, Node 26): no commit anterior, o segundo `up` falha; com a correção, sai 0 com `já no ar` nos três processos e um worker só. Lição: o ensaio do fluxo do avaliador precisa rodar em Linux ou macOS, não só no Windows.
- Commit: `d4d3ddc`

## INC-05 — G3 falhava sem nenhum teste quebrado em CPU lenta
- Data: 2026-12-08 · Agente: Claude Code · Fase: ensaio do fluxo do avaliador em Linux
- O que aconteceu: no ensaio em Linux (Docker-in-Docker, duas cópias no ar), `npm run gates` na `main` acusou `G3 api/src/services/auth-service.test.ts`. Rodado sozinho logo depois, o teste passou três vezes, levando de 2,8 s a 7,8 s.
- Por que aconteceu: o teste faz três operações de `bcryptjs` (bcrypt em JavaScript puro, custo 10). O G3 roda em paralelo com as outras sete checagens, e numa CPU lenta ou ocupada o teste passava do limite padrão de 5 s do vitest. O gate falhava por tempo, não por regra, justo no critério "o comando de gates passa na `main`". No Windows, com a máquina livre, o teste cabia no limite, e o problema não tinha aparecido.
- Mudança no harness: configuração de gate — `api/vitest.config.mts` com `testTimeout: 30_000`. O teste plantado do kit (`G03-teste-falhando`) continua barrado: asserção errada falha na hora, sem depender do tempo.
- Commit: `4c6edf8`
