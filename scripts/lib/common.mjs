// Utilitários compartilhados pelos scripts do harness. Sem dependências externas.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = fs.realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'))
export const STATE_DIR = path.join(ROOT, '.balcao')
export const LOG_DIR = path.join(STATE_DIR, 'logs')
export const UPLOAD_DIR = path.join(STATE_DIR, 'uploads')
export const isWin = process.platform === 'win32'

export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true })
}

export function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

export function writeJson(file, data) {
  ensureDir(path.dirname(file))
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
}

export function step(msg) {
  console.log(`\n▸ ${msg}`)
}

export function fail(msg, code = 1) {
  console.error(`\n✖ ${msg}`)
  process.exit(code)
}

// Executa um comando e espera terminar. Lança erro se sair com código diferente de zero.
export function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, {
    cwd: opts.cwd ?? ROOT,
    env: { ...process.env, ...opts.env },
    stdio: opts.quiet ? 'pipe' : 'inherit',
    encoding: 'utf8',
    shell: opts.shell ?? false,
  })
  if (r.error) throw r.error
  if (r.status !== 0 && !opts.allowFail) {
    const out = opts.quiet ? `\n${r.stdout ?? ''}${r.stderr ?? ''}` : ''
    throw new Error(`comando falhou (${r.status}): ${cmd} ${args.join(' ')}${out}`)
  }
  return r
}

// npm: usa o npm-cli.js do próprio npm que chamou o script (portável, sem shell);
// fora do `npm run`, cai para o executável do PATH.
export function npm(args, opts = {}) {
  const cli = process.env.npm_execpath
  if (cli && cli.endsWith('.js')) return run(process.execPath, [cli, ...args], opts)
  return run('npm', args, { ...opts, shell: isWin })
}

// Docker Compose do projeto desta cópia.
export function compose(slot, args, opts = {}) {
  return run(
    'docker',
    ['compose', '-p', slot.compose, '-f', path.join(ROOT, 'docker-compose.yml'), '--project-directory', ROOT, ...args],
    { ...opts, env: { DB_PORT: String(slot.ports.db), ...opts.env } },
  )
}

// Caminhos dos binários JS usados diretamente com o node (evita .cmd/.sh e shells).
export const bins = {
  tsx: path.join(ROOT, 'api', 'node_modules', 'tsx', 'dist', 'cli.mjs'),
  prisma: path.join(ROOT, 'api', 'node_modules', 'prisma', 'build', 'index.js'),
  vite: path.join(ROOT, 'web', 'node_modules', 'vite', 'bin', 'vite.js'),
}
