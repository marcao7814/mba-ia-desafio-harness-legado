// npm run down — derruba só o que a subida desta cópia iniciou.
//   --purge        apaga também o volume do banco
//   --reset-ports  esquece as portas desta cópia (a próxima subida escolhe outras)
import fs from 'node:fs'
import { compose, fail, step } from './lib/common.mjs'
import { SLOT_FILE, loadSlot } from './lib/slot.mjs'
import { PIDS_FILE, isAlive, killTree, loadPids } from './lib/procs.mjs'

const flags = new Set(process.argv.slice(2))

async function main() {
  const slot = loadSlot()
  if (!slot) {
    console.log('Nada a derrubar: esta cópia ainda não subiu (sem .balcao/slot.json).')
    return
  }

  step('Serviços')
  const pids = loadPids()
  for (const name of ['web', 'worker', 'api']) {
    const pid = pids[name]
    if (isAlive(pid)) {
      await killTree(pid)
      console.log(`  ${name}: encerrado (pid ${pid})`)
    } else {
      console.log(`  ${name}: não estava rodando`)
    }
  }
  fs.rmSync(PIDS_FILE, { force: true })

  step('Banco')
  compose(slot, ['down', ...(flags.has('--purge') ? ['--volumes'] : [])])

  if (flags.has('--reset-ports')) {
    fs.rmSync(SLOT_FILE, { force: true })
    console.log('\n  portas esquecidas; a próxima subida escolhe novas')
  }

  console.log(`\nBalcão ${slot.slug} derrubado.`)
}

main().catch((err) => fail(err.message))
