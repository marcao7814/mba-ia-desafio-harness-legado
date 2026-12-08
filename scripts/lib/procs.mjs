// Processos em segundo plano da cópia: início detached, PIDs, encerramento da árvore. Ver ADR-003.
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { LOG_DIR, ROOT, STATE_DIR, ensureDir, isWin, readJson, writeJson } from './common.mjs'

export const PIDS_FILE = path.join(STATE_DIR, 'pids.json')

export function loadPids() {
  return readJson(PIDS_FILE, {})
}

export function savePids(pids) {
  writeJson(PIDS_FILE, pids)
}

export function isAlive(pid) {
  if (!pid) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    return err.code === 'EPERM'
  }
}

const insideRoot = (dir) => dir === ROOT || dir.startsWith(ROOT + path.sep)

// Diretório de trabalho de outro processo: /proc no Linux, lsof no macOS. null se não der para ler.
function processCwd(pid) {
  if (process.platform === 'linux') {
    try {
      return fs.readlinkSync(`/proc/${pid}/cwd`)
    } catch {
      return null
    }
  }
  const r = spawnSync('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'], { encoding: 'utf8' })
  const line = r.status === 0 ? r.stdout.split('\n').find((l) => l.startsWith('n')) : undefined
  return line ? line.slice(1) : null
}

// O PID ainda é um processo desta cópia? (protege contra PID reaproveitado após reboot)
// Vale se a linha de comando cita a pasta da cópia OU se o processo roda dentro dela. Só a linha
// de comando não basta: API e worker já subiram com caminho relativo (`src/main.ts`), e então o
// segundo `up` tratava a própria API como processo de fora (retorno da correção).
export function belongsToCopy(pid) {
  if (!isAlive(pid)) return false
  if (isWin) return true
  const r = spawnSync('ps', ['-ww', '-p', String(pid), '-o', 'command='], { encoding: 'utf8' })
  if (r.status === 0 && r.stdout.includes(ROOT)) return true
  const cwd = processCwd(pid)
  return cwd !== null && insideRoot(cwd)
}

export function startDetached(name, cmd, args, { cwd, env }) {
  ensureDir(LOG_DIR)
  const logFile = path.join(LOG_DIR, `${name}.log`)
  const fd = fs.openSync(logFile, 'a')
  fs.writeSync(fd, `\n===== ${new Date().toISOString()} iniciando ${name} =====\n`)
  const child = spawn(cmd, args, {
    cwd,
    env: { ...process.env, ...env },
    detached: true,
    stdio: ['ignore', fd, fd],
    windowsHide: true,
  })
  child.unref()
  fs.closeSync(fd)
  return { pid: child.pid, logFile }
}

function groupAlive(pid) {
  try {
    process.kill(-pid, 0)
    return true
  } catch (err) {
    return err.code === 'EPERM'
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Encerra o processo e todos os filhos (grupo no Linux/macOS, árvore no Windows).
export async function killTree(pid) {
  if (!isAlive(pid)) return
  if (isWin) {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
    return
  }
  try {
    process.kill(-pid, 'SIGTERM')
  } catch {
    try {
      process.kill(pid, 'SIGTERM')
    } catch {
      return
    }
  }
  for (let i = 0; i < 50; i++) {
    if (!groupAlive(pid) && !isAlive(pid)) return
    await sleep(100)
  }
  try {
    process.kill(-pid, 'SIGKILL')
  } catch {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      /* já saiu */
    }
  }
}

export function tailLog(logFile, lines = 30) {
  try {
    return fs.readFileSync(logFile, 'utf8').split(/\r?\n/).slice(-lines).join('\n')
  } catch {
    return '(sem log)'
  }
}
