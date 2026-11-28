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

// O PID ainda é um processo desta cópia? (protege contra PID reaproveitado após reboot)
export function belongsToCopy(pid) {
  if (!isAlive(pid)) return false
  if (isWin) return true
  const r = spawnSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8' })
  return r.status === 0 && r.stdout.includes(ROOT)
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
