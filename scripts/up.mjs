// npm run up — sobe o Balcão desta cópia (Postgres, migrations, seed, API, worker, front).
// Idempotente: rodar de novo sem derrubar reaproveita o que já está no ar. Ver SPEC-01.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, STATE_DIR, UPLOAD_DIR, bins, compose, ensureDir, fail, npm, run, step } from './lib/common.mjs'
import { createSlot, isPortFree, loadSlot } from './lib/slot.mjs'
import { belongsToCopy, isAlive, loadPids, savePids, startDetached, tailLog } from './lib/procs.mjs'

const API_DIR = path.join(ROOT, 'api')
const WEB_DIR = path.join(ROOT, 'web')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function checkPrereqs() {
  const major = Number(process.versions.node.split('.')[0])
  if (major < 22) fail(`Node.js 22 ou superior é necessário (atual: ${process.version}).`, 2)
  for (const [cmd, args, msg] of [
    ['git', ['--version'], 'Git não encontrado.'],
    ['docker', ['compose', 'version'], 'Docker Compose v2 não encontrado (comando `docker compose`).'],
    ['docker', ['info'], 'O Docker não está rodando. Inicie o Docker e rode `npm run up` de novo.'],
  ]) {
    try {
      run(cmd, args, { quiet: true })
    } catch {
      fail(msg, 2)
    }
  }
}

function dbRunning(slot) {
  const r = compose(slot, ['ps', '-q', '--status', 'running', 'db'], { quiet: true, allowFail: true })
  return r.status === 0 && r.stdout.trim() !== ''
}

async function resolveSlot(pids) {
  const existing = loadSlot()
  if (!existing) return createSlot()
  const busy = []
  for (const svc of ['api', 'web']) {
    if (!belongsToCopy(pids[svc]) && !(await isPortFree(existing.ports[svc]))) busy.push(`${svc} (${existing.ports[svc]})`)
  }
  if (!dbRunning(existing) && !(await isPortFree(existing.ports.db))) busy.push(`db (${existing.ports.db})`)
  if (busy.length) {
    fail(
      `Porta(s) desta cópia ocupada(s) por outro processo: ${busy.join(', ')}.\n` +
        '  Nada foi encerrado. Para escolher portas novas: npm run down -- --reset-ports && npm run up',
    )
  }
  return existing
}

// pkg '.' é a raiz: só o TypeScript 7 que o G1 usa (ver scripts/gates.mjs).
function install(pkg) {
  const dir = path.join(ROOT, pkg)
  const name = pkg === '.' ? 'raiz' : pkg
  const lock = fs.readFileSync(path.join(dir, 'package-lock.json'))
  const hash = crypto.createHash('sha1').update(lock).digest('hex')
  const marker = path.join(STATE_DIR, `installed-${name}.txt`)
  const current = fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8').trim() : ''
  if (fs.existsSync(path.join(dir, 'node_modules')) && current === hash) {
    console.log(`  ${name}: dependências em dia`)
    return false
  }
  console.log(`  ${name}: npm ci`)
  npm(['ci', '--no-audit', '--no-fund'], { cwd: dir })
  fs.writeFileSync(marker, hash + '\n')
  return true
}

function parseEnv(text) {
  const out = {}
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/)
    if (m) out[m[1]] = m[2].trim()
  }
  return out
}

// api/.env é gerado a cada subida; preserva só o que a pessoa pode querer mudar à mão.
function writeApiEnv(slot) {
  const example = parseEnv(fs.readFileSync(path.join(API_DIR, '.env.example'), 'utf8'))
  const envFile = path.join(API_DIR, '.env')
  const current = fs.existsSync(envFile) ? parseEnv(fs.readFileSync(envFile, 'utf8')) : {}
  const kept = {}
  for (const key of ['AI_MODE', 'OPENAI_API_KEY', 'JWT_SECRET', 'TRIAGE_INTERVAL_MS']) {
    if (current[key] !== undefined) kept[key] = current[key]
  }
  const db = `postgresql://balcao:balcao@127.0.0.1:${slot.ports.db}`
  const values = {
    ...example,
    ...kept,
    PORT: String(slot.ports.api),
    DATABASE_URL: `${db}/balcao`,
    DATABASE_URL_TEST: `${db}/balcao_test`,
    UPLOAD_DIR,
    WEB_ORIGIN: `http://localhost:${slot.ports.web}`,
  }
  const body = Object.entries(values)
    .map(([k, v]) => `${k}=${v}`)
    .join('\n')
  fs.writeFileSync(envFile, `# Gerado por \`npm run up\` para a cópia ${slot.slug}. Edições fora de AI_MODE, OPENAI_API_KEY, JWT_SECRET e TRIAGE_INTERVAL_MS são sobrescritas.\n${body}\n`)
  return values
}

async function httpOk(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(2000) })
    return res.status < 500
  } catch {
    return false
  }
}

async function waitReady(name, urls, pid, logFile, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    for (const url of urls) if (await httpOk(url)) return
    if (!isAlive(pid)) fail(`${name} encerrou durante a subida. Últimas linhas de ${logFile}:\n${tailLog(logFile)}`)
    await sleep(500)
  }
  fail(`${name} não respondeu em ${timeoutMs / 1000}s. Últimas linhas de ${logFile}:\n${tailLog(logFile)}`)
}

async function main() {
  checkPrereqs()
  ensureDir(STATE_DIR)
  ensureDir(UPLOAD_DIR)
  const pids = loadPids()

  step('Cópia')
  const slot = await resolveSlot(pids)
  console.log(`  ${slot.slug} — API ${slot.ports.api}, front ${slot.ports.web}, banco ${slot.ports.db}`)

  step('Hook do Git')
  const hooksPath = run('git', ['config', '--get', 'core.hooksPath'], { quiet: true, allowFail: true }).stdout.trim()
  if (hooksPath !== '.githooks') run('git', ['config', 'core.hooksPath', '.githooks'], { quiet: true })
  console.log('  core.hooksPath = .githooks')

  step('Dependências')
  install('.')
  const apiInstalled = install('api')
  install('web')

  step('Configuração')
  const env = writeApiEnv(slot)
  console.log('  api/.env gerado')

  step('Banco')
  compose(slot, ['up', '-d', '--wait'])

  step('Prisma')
  if (apiInstalled || !fs.existsSync(path.join(API_DIR, 'node_modules', '.prisma', 'client', 'index.js'))) {
    run(process.execPath, [bins.prisma, 'generate'], { cwd: API_DIR })
  }
  run(process.execPath, [bins.prisma, 'migrate', 'deploy'], { cwd: API_DIR, env: { DATABASE_URL: env.DATABASE_URL } })

  step('Seed')
  run(process.execPath, [bins.tsx, '--env-file=.env', 'prisma/seed.ts'], { cwd: API_DIR })

  step('Serviços')
  // API e worker rodam em um processo só (`node --import tsx`), e não pelo CLI do tsx:
  // o CLI cria um node filho que, no Windows, ganha console próprio e morria sem log
  // (INC-03). Com um processo só, o PID salvo é o processo que serve a porta.
  // Caminhos absolutos: a linha de comando cita a pasta da cópia, e o belongsToCopy reconhece o
  // processo no próximo `up` (com `src/main.ts` relativo, a API virava "processo de fora").
  const services = {
    api: { args: ['--env-file=.env', '--import', 'tsx', path.join(API_DIR, 'src', 'main.ts')], cwd: API_DIR },
    worker: { args: ['--env-file=.env', '--import', 'tsx', path.join(API_DIR, 'src', 'jobs', 'triage-worker.ts')], cwd: API_DIR },
    web: {
      args: [bins.vite, '--port', String(slot.ports.web), '--strictPort'],
      cwd: WEB_DIR,
      env: { VITE_API_URL: `http://localhost:${slot.ports.api}`, VITE_PORT: String(slot.ports.web) },
    },
  }
  const logs = {}
  for (const [name, svc] of Object.entries(services)) {
    if (belongsToCopy(pids[name])) {
      console.log(`  ${name}: já no ar (pid ${pids[name]})`)
      logs[name] = path.join(STATE_DIR, 'logs', `${name}.log`)
      continue
    }
    const { pid, logFile } = startDetached(name, process.execPath, svc.args, { cwd: svc.cwd, env: svc.env })
    pids[name] = pid
    logs[name] = logFile
    savePids(pids)
    console.log(`  ${name}: iniciado (pid ${pid})`)
  }

  step('Aguardando')
  await waitReady('API', [`http://127.0.0.1:${slot.ports.api}/api/health`], pids.api, logs.api)
  console.log('  API respondendo')
  await waitReady('Front', [`http://127.0.0.1:${slot.ports.web}/`, `http://[::1]:${slot.ports.web}/`], pids.web, logs.web)
  console.log('  front respondendo')
  await sleep(2000)
  if (!isAlive(pids.worker)) fail(`O worker encerrou. Últimas linhas de ${logs.worker}:\n${tailLog(logs.worker)}`)
  console.log('  worker rodando')

  console.log(`
Balcão no ar (${slot.slug})
  API:      http://localhost:${slot.ports.api}
  Front:    http://localhost:${slot.ports.web}
  Banco:    postgresql://balcao:balcao@127.0.0.1:${slot.ports.db}/balcao (container ${slot.compose}-db-1)
  Anexos:   ${UPLOAD_DIR}
  Logs:     ${path.join(STATE_DIR, 'logs')}
  IA:       ${env.AI_MODE}
  Derrubar: npm run down`)
}

main().catch((err) => fail(err.message))
