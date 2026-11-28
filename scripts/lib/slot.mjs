// Identidade da cópia (slot) e alocação de portas. Ver ADR-002.
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { ROOT, STATE_DIR, readJson, run, writeJson } from './common.mjs'

export const SLOT_FILE = path.join(STATE_DIR, 'slot.json')
const BASES = { api: 4000, web: 5173, db: 5432 }
const SPREAD = 200

function hashOf(text) {
  return crypto.createHash('sha1').update(text).digest('hex')
}

export function slugFor(root) {
  const base =
    path
      .basename(root)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 30) || 'balcao'
  return `${base}-${hashOf(root).slice(0, 6)}`
}

function canListen(port, host) {
  return new Promise((resolve) => {
    const srv = net.createServer()
    srv.once('error', (err) => resolve(err.code === 'EADDRNOTAVAIL' || err.code === 'EAFNOSUPPORT'))
    srv.listen({ port, host, exclusive: true }, () => srv.close(() => resolve(true)))
  })
}

function canConnect(port, host) {
  return new Promise((resolve) => {
    const sock = net.connect({ port, host })
    const done = (ok) => {
      sock.destroy()
      resolve(ok)
    }
    sock.setTimeout(300, () => done(false))
    sock.once('connect', () => done(true))
    sock.once('error', () => done(false))
  })
}

// Livre = dá para ouvir em 127.0.0.1 e ::1 e ninguém responde nela.
export async function isPortFree(port) {
  if (!(await canListen(port, '127.0.0.1'))) return false
  if (!(await canListen(port, '::1'))) return false
  return !(await canConnect(port, '127.0.0.1'))
}

// Portas já reservadas por outras worktrees deste repositório.
function portsOfOtherWorktrees() {
  const reserved = new Set()
  const r = run('git', ['worktree', 'list', '--porcelain'], { quiet: true, allowFail: true })
  if (r.status !== 0) return reserved
  for (const line of r.stdout.split(/\r?\n/)) {
    if (!line.startsWith('worktree ')) continue
    const dir = line.slice('worktree '.length).trim()
    let real
    try {
      real = fs.realpathSync(dir)
    } catch {
      continue
    }
    if (real === ROOT) continue
    const other = readJson(path.join(real, '.balcao', 'slot.json'))
    if (other?.ports) Object.values(other.ports).forEach((p) => reserved.add(p))
  }
  return reserved
}

async function pickPort(base, offset, taken) {
  for (let p = base + offset, tries = 0; tries < 1000; p++, tries++) {
    if (taken.has(p)) continue
    if (await isPortFree(p)) return p
  }
  throw new Error(`nenhuma porta livre a partir de ${base + offset}`)
}

export function loadSlot() {
  return readJson(SLOT_FILE)
}

export async function createSlot() {
  const slug = slugFor(ROOT)
  const offset = parseInt(hashOf(ROOT).slice(0, 8), 16) % SPREAD
  const taken = portsOfOtherWorktrees()
  const ports = {}
  for (const [svc, base] of Object.entries(BASES)) {
    ports[svc] = await pickPort(base, offset, taken)
    taken.add(ports[svc])
  }
  const slot = { slug, root: ROOT, compose: `balcao-${slug}`, ports, createdAt: new Date().toISOString() }
  writeJson(SLOT_FILE, slot)
  return slot
}
