// npm run gates — roda TODAS as verificações (sem parar na primeira falha) e termina
// com uma linha por violação: "<ID> <arquivo> [dependência]". Sai com 1 se houver alguma.
//   --only G1,G2   roda só as regras citadas (usado pelo hook de pre-commit)
//   --verbose      mostra a saída crua das ferramentas antes da lista
//   --staged       limita G1–G3 ao que os arquivos staged afetam (usado pelo hook; ver stagedScope)
// Ferramentas e motivos: documentacao/ADR-004 e docs/gates.md.
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, STATE_DIR, ensureDir } from './lib/common.mjs'
import { checkSourceRules } from './gates/source-rules.mjs'

const args = process.argv.slice(2)
const verbose = args.includes('--verbose')
const onlyArg = args.find((a) => a.startsWith('--only'))
const onlyValue = onlyArg?.includes('=') ? onlyArg.split('=')[1] : onlyArg ? args[args.indexOf(onlyArg) + 1] : undefined
const only = onlyValue ? new Set(onlyValue.split(',').map((s) => s.trim().toUpperCase())) : null

const API = path.join(ROOT, 'api')
const WEB = path.join(ROOT, 'web')
const bin = {
  // G1 usa o TypeScript 7 (compilador nativo, ~10x mais rápido) instalado na raiz. O 5.x de
  // api/ e web/ continua lá porque typescript-eslint, knip e a checagem AST usam a API JS dele.
  tsc: path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc'),
  eslintApi: path.join(API, 'node_modules', 'eslint', 'bin', 'eslint.js'),
  eslintWeb: path.join(WEB, 'node_modules', 'eslint', 'bin', 'eslint.js'),
  vitest: path.join(API, 'node_modules', 'vitest', 'vitest.mjs'),
  depcruise: path.join(API, 'node_modules', 'dependency-cruiser', 'bin', 'dependency-cruiser.mjs'),
  knip: path.join(API, 'node_modules', 'knip', 'bin', 'knip.js'),
}

class ToolError extends Error {}

// --staged: o hook precisa ficar abaixo de 30 s, e rodar 2 tsc + 2 eslint + vitest no projeto
// inteiro em paralelo passa disso em máquina de 4 núcleos (cada um gasta ~10 s só carregando).
// Então cada checagem roda só onde o commit mexe, sem perder correção:
//   tsc    — projeto inteiro, mas só api/ ou web/ se houver arquivo staged nele (G8: são independentes)
//   eslint — só os arquivos staged (as regras são por arquivo); projeto inteiro se a config mudar
//   vitest — `vitest related` dos arquivos staged; suíte inteira se algo foi apagado ou a config mudou
// Retorno de stagedScope: null = projeto inteiro · [] = nada a checar · [arquivos] relativos ao projeto.
const STAGED = args.includes('--staged') ? listStaged() : null

function listStaged() {
  const out = execFileSync('git', ['diff', '--cached', '--name-status', '--no-renames', '-z'], { cwd: ROOT, encoding: 'utf8' })
  const parts = out.split('\0').filter(Boolean)
  const files = []
  for (let i = 0; i + 1 < parts.length; i += 2) files.push({ status: parts[i], path: parts[i + 1] })
  return files
}

function stagedScope(project, { source, full, fullOnDelete }) {
  if (!STAGED) return null
  const mine = STAGED.filter((f) => f.path.startsWith(`${project}/`))
  if (mine.some((f) => full.test(f.path) || (fullOnDelete && f.status === 'D'))) return null
  return mine.filter((f) => f.status !== 'D' && source.test(f.path)).map((f) => f.path.slice(project.length + 1))
}

const touches = (project) => !STAGED || STAGED.some((f) => f.path.startsWith(`${project}/`))
const SKIPPED = { violations: [], raw: '', skipped: true }

const rel = (p, base = ROOT) => {
  const abs = path.isAbsolute(p) ? p : path.join(base, p)
  return path.relative(ROOT, abs).split(path.sep).join('/')
}

function exec(file, argv, cwd) {
  return new Promise((resolve) => {
    if (!fs.existsSync(file)) {
      resolve({ code: -1, stdout: '', stderr: `não encontrado: ${rel(file)} (rode npm run up para instalar as dependências)` })
      return
    }
    // NODE_COMPILE_CACHE (Node ≥ 22): guarda o bytecode de typescript/eslint/vitest em .balcao/ e
    // corta a carga das ferramentas, que é a maior parte do tempo do hook. O Node invalida a
    // entrada quando o arquivo-fonte muda, então não afeta o resultado.
    const env = { NODE_COMPILE_CACHE: path.join(STATE_DIR, 'node-compile-cache'), ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' }
    const child = spawn(process.execPath, [file, ...argv], { cwd, env })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (d) => (stdout += d))
    child.stderr.on('data', (d) => (stderr += d))
    child.on('close', (code) => resolve({ code, stdout, stderr }))
    child.on('error', (err) => resolve({ code: -1, stdout, stderr: String(err) }))
  })
}

function parseJson(text, tool) {
  const start = text.search(/[[{]/)
  try {
    return JSON.parse(start > 0 ? text.slice(start) : text)
  } catch {
    throw new ToolError(`${tool}: saída JSON ilegível`)
  }
}

// G1 — tsc
const tsc = (name, tscBin, cwd) => async () => {
  // --incremental: o tsc reaproveita o grafo de tipos da última execução (correto por
  // construção) e deixa o hook de pre-commit abaixo de 30 s. O cache fica em .balcao/.
  if (!touches(name)) return SKIPPED
  ensureDir(STATE_DIR)
  const buildInfo = path.join(STATE_DIR, `tsc7-${name}.tsbuildinfo`)
  const r = await exec(tscBin, ['--noEmit', '-p', 'tsconfig.json', '--pretty', 'false', '--incremental', '--tsBuildInfoFile', buildInfo], cwd)
  const out = []
  for (const line of (r.stdout + r.stderr).split(/\r?\n/)) {
    const m = line.match(/^(.+?)\(\d+,\d+\): error TS\d+/)
    if (m) out.push({ rule: 'G1', file: rel(m[1], cwd) })
    else if (/error TS\d+/.test(line)) out.push({ rule: 'G1', file: rel(cwd), extra: line.trim() })
  }
  if (r.code !== 0 && out.length === 0) throw new ToolError(`tsc ${name} saiu com ${r.code}: ${r.stderr || r.stdout}`)
  return { violations: out, raw: r.stdout + r.stderr }
}

// G2 — eslint
const eslint = (name, eslintBin, cwd) => async () => {
  // --cache é seguro aqui: nenhuma regra usa informação de tipos de outros arquivos, e o
  // eslint invalida o cache quando o conteúdo do arquivo ou o config muda.
  const files = stagedScope(name, {
    source: /\.[cm]?[jt]sx?$/,
    full: /(^|\/)(eslint\.config\.[cm]?[jt]s|package(-lock)?\.json)$/,
  })
  if (files && files.length === 0) return SKIPPED
  ensureDir(STATE_DIR)
  const cache = path.join(STATE_DIR, `eslint-${name}.cache`)
  // Com lista de arquivos, --no-warn-ignored evita que um arquivo ignorado pela config vire aviso (e violação).
  const targets = files ? [...files, '--no-warn-ignored'] : ['.']
  const r = await exec(
    eslintBin,
    [...targets, '--format', 'json', '--max-warnings', '0', '--no-inline-config', '--cache', '--cache-strategy', 'content', '--cache-location', cache],
    cwd,
  )
  if (r.code !== 0 && r.code !== 1) throw new ToolError(`eslint ${name} saiu com ${r.code}: ${r.stderr || r.stdout}`)
  const report = parseJson(r.stdout, `eslint ${name}`)
  const out = report.filter((f) => f.messages.length > 0).map((f) => ({ rule: 'G2', file: rel(f.filePath) }))
  return { violations: out, raw: report.flatMap((f) => f.messages.map((m) => `${rel(f.filePath)}:${m.line} ${m.ruleId ?? ''} ${m.message}`)).join('\n') }
}

// G3 — testes unitários da API
async function vitest() {
  const files = stagedScope('api', {
    source: /\.[cm]?tsx?$/,
    full: /(^|\/)(vitest\.config[^/]*|package(-lock)?\.json|tsconfig\.json)$/,
    fullOnDelete: true,
  })
  if (files && files.length === 0) return SKIPPED
  ensureDir(STATE_DIR)
  const outFile = path.join(STATE_DIR, 'vitest-gates.json')
  fs.rmSync(outFile, { force: true })
  const mode = files ? ['related', ...files, '--run', '--passWithNoTests'] : ['run']
  const r = await exec(bin.vitest, [...mode, '--reporter=json', `--outputFile=${outFile}`], API)
  if (files && r.code === 0 && !fs.existsSync(outFile)) return { violations: [], raw: r.stdout + r.stderr }
  if (!fs.existsSync(outFile)) throw new ToolError(`vitest saiu com ${r.code} sem relatório: ${r.stderr || r.stdout}`)
  const report = JSON.parse(fs.readFileSync(outFile, 'utf8'))
  const out = report.testResults.filter((t) => t.status !== 'passed').map((t) => ({ rule: 'G3', file: rel(t.name) }))
  if (r.code !== 0 && out.length === 0) out.push({ rule: 'G3', file: 'api/src', extra: '(erro fora dos testes; rode com --verbose)' })
  return { violations: out, raw: r.stdout + r.stderr }
}

// G4, G6, G7, G8, G9, G12 — dependency-cruiser
async function depcruise() {
  const r = await exec(bin.depcruise, ['api/src', 'web/src', '--config', '.dependency-cruiser.cjs', '--output-type', 'json', '--no-progress'], ROOT)
  const report = parseJson(r.stdout, 'dependency-cruiser')
  if (!report.summary) throw new ToolError(`dependency-cruiser saiu com ${r.code}: ${r.stderr}`)
  const out = []
  for (const v of report.summary.violations) {
    out.push({ rule: v.rule.name, file: v.from })
    if (v.rule.name === 'G9' && Array.isArray(v.cycle)) {
      for (const c of v.cycle) {
        const name = typeof c === 'string' ? c : c.name
        if (/^(api|web)\/src\//.test(name)) out.push({ rule: 'G9', file: name })
      }
    }
  }
  return { violations: out, raw: report.summary.violations.map((v) => `${v.rule.name} ${v.from} -> ${v.to}`).join('\n') }
}

// G10 — knip. Roda api e web em sequência e repete uma vez se a ferramenta quebrar:
// duas instâncias em paralelo com tsc/eslint às vezes derrubam o oxc-parser por memória,
// e uma quebra silenciosa esconderia a violação (achado no harness/robustez).
async function knipOnce(name, dir) {
  let r
  for (let attempt = 1; attempt <= 2; attempt++) {
    r = await exec(bin.knip, ['--directory', dir, '--reporter', 'json', '--no-progress', '--no-exit-code'], ROOT)
    if (r.code === 0) break
  }
  if (r.code !== 0) throw new ToolError(`knip ${name} saiu com ${r.code}: ${r.stderr || r.stdout}`)
  const report = parseJson(r.stdout, `knip ${name}`)
  const out = []
  for (const f of report.files ?? []) out.push({ rule: 'G10', file: rel(f, path.join(ROOT, dir)) })
  for (const issue of report.issues ?? []) {
    const file = rel(issue.file, path.join(ROOT, dir))
    for (const key of ['dependencies', 'devDependencies', 'optionalPeerDependencies']) {
      for (const dep of issue[key] ?? []) out.push({ rule: 'G10', file, extra: dep.name })
    }
    for (const key of ['files']) if ((issue[key] ?? []).length) out.push({ rule: 'G10', file })
    for (const key of ['exports', 'types', 'nsExports', 'nsTypes']) {
      if ((issue[key] ?? []).length) out.push({ rule: 'G10', file, extra: `(${issue[key].map((e) => e.name).join(', ')})` })
    }
  }
  return { violations: out, raw: r.stdout }
}

async function knip() {
  const api = await knipOnce('api', 'api')
  const web = await knipOnce('web', 'web')
  return { violations: [...api.violations, ...web.violations], raw: `${api.raw}\n${web.raw}` }
}

async function sourceRules() {
  return { violations: checkSourceRules(), raw: '' }
}

const CHECKS = [
  { label: 'G1  tsc api', rules: ['G1'], run: tsc('api', bin.tsc, API) },
  { label: 'G1  tsc web', rules: ['G1'], run: tsc('web', bin.tsc, WEB) },
  { label: 'G2  eslint api', rules: ['G2'], run: eslint('api', bin.eslintApi, API) },
  { label: 'G2  eslint web', rules: ['G2'], run: eslint('web', bin.eslintWeb, WEB) },
  { label: 'G3  vitest api', rules: ['G3'], run: vitest },
  { label: 'G5  G11 ast', rules: ['G5', 'G11'], run: sourceRules },
  { label: 'G4  G6 G7 G8 G9 G12 dependency-cruiser', rules: ['G4', 'G6', 'G7', 'G8', 'G9', 'G12'], run: depcruise },
  { label: 'G10 knip api+web', rules: ['G10'], run: knip },
]

const ruleOrder = (id) => (id === 'GERAL' ? 0 : Number(id.slice(1)))

async function main() {
  const selected = CHECKS.filter((c) => !only || c.rules.some((r) => only.has(r)))
  if (selected.length === 0) {
    console.error(`Nenhuma regra conhecida em --only ${onlyValue}`)
    process.exit(2)
  }
  const started = Date.now()
  const results = await Promise.all(
    selected.map(async (c) => {
      const t0 = Date.now()
      try {
        const res = await c.run()
        const violations = res.violations.filter((v) => !only || only.has(v.rule))
        return { check: c, violations, raw: res.raw, ms: Date.now() - t0, skipped: res.skipped }
      } catch (err) {
        return { check: c, violations: [{ rule: 'GERAL', file: c.label.replace(/^\S+\s+/, ''), extra: `falhou ao executar: ${err.message.split('\n')[0]}` }], raw: err.message, ms: Date.now() - t0 }
      }
    }),
  )

  for (const r of results) {
    if (r.skipped) {
      console.log(`[${r.check.label}] pulado (nenhum arquivo staged afeta esta checagem)`)
      continue
    }
    const status = r.violations.length === 0 ? 'ok' : `${r.violations.length} violação(ões)`
    console.log(`[${r.check.label}] ${status} (${(r.ms / 1000).toFixed(1)}s)`)
    if (verbose && r.raw) console.log(r.raw.trim().replace(/^/gm, '    '))
  }

  const lines = new Set()
  for (const r of results) for (const v of r.violations) lines.add([v.rule, v.file, v.extra].filter(Boolean).join(' '))
  const sorted = [...lines].sort((a, b) => ruleOrder(a.split(' ')[0]) - ruleOrder(b.split(' ')[0]) || a.localeCompare(b))

  console.log('\n== Violações ==')
  if (sorted.length === 0) console.log('(nenhuma)')
  for (const line of sorted) console.log(line)
  console.log(`== ${sorted.length} violação(ões) em ${((Date.now() - started) / 1000).toFixed(1)}s ==`)
  process.exit(sorted.length ? 1 : 0)
}

main()
