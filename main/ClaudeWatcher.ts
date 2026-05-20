import * as fs from 'fs'
import * as path from 'path'
import * as os from 'os'
import { SessionStateEngine } from '../shared/brain/SessionStateEngine'
import type { SessionInfo, SessionState } from '../shared/config/PetConfig'

function getSessionsDir(): string {
  return path.join(os.homedir(), '.claude', 'sessions')
}

function getProjectsDir(): string {
  return path.join(os.homedir(), '.claude', 'projects')
}

/** Convert a filesystem path to Claude Code's project-slug format */
function pathToSlug(p: string): string {
  return p
    .replace(/^[A-Za-z]:/, '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/[:/]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

export type SessionChangeCallback = (
  activeSessions: SessionInfo[],
  sessionState: SessionState | null,
  currentSession: SessionInfo | null
) => void

export class ClaudeWatcher {
  private timer: NodeJS.Timeout | null = null
  private jsonlTimer: NodeJS.Timeout | null = null
  private engine = new SessionStateEngine()
  private knownPids = new Set<number>()
  private currentPid: number | null = null
  private currentSessionId: string | null = null
  private currentJsonlPath: string | null = null
  private lastJsonlSize = 0
  private previousStatus: string | null = null
  private onChange: SessionChangeCallback

  constructor(onChange: SessionChangeCallback) {
    this.onChange = onChange
  }

  start(): void {
    this.pollSessions()
    this.timer = setInterval(() => this.pollSessions(), 2000)
  }

  stop(): void {
    if (this.timer) { clearInterval(this.timer); this.timer = null }
    if (this.jsonlTimer) { clearInterval(this.jsonlTimer); this.jsonlTimer = null }
  }

  /** User selected a session to connect to */
  connectTo(pid: number): void {
    this.currentPid = pid
    this.engine.reset()
    this.lastJsonlSize = 0
    this.previousStatus = null
    this.setupJsonlWatch()
  }

  /** User closed session view */
  disconnect(): void {
    this.currentPid = null
    this.currentSessionId = null
    this.currentJsonlPath = null
    if (this.jsonlTimer) { clearInterval(this.jsonlTimer); this.jsonlTimer = null }
    this.engine.reset()
    this.onChange([], null, null)
  }

  getActiveSessions(): SessionInfo[] {
    const dir = getSessionsDir()
    const sessions: SessionInfo[] = []
    try {
      const files = fs.readdirSync(dir).filter(f => f.endsWith('.json'))
      for (const file of files) {
        const pid = parseInt(file.replace('.json', ''), 10)
        if (isNaN(pid)) continue
        try {
          const raw = fs.readFileSync(path.join(dir, file), 'utf-8')
          const data = JSON.parse(raw)
          sessions.push({
            pid: data.pid ?? pid,
            sessionId: data.sessionId ?? '',
            cwd: data.cwd ?? '',
            name: data.name ?? '',
            status: data.status ?? 'idle',
            startedAt: data.startedAt ?? 0,
          })
        } catch { /* skip */ }
      }
    } catch { /* dir may not exist */ }
    return sessions
  }

  private pollSessions(): void {
    const sessions = this.getActiveSessions()
    const currentPids = new Set(sessions.map(s => s.pid))

    // Detect removed sessions
    for (const oldPid of this.knownPids) {
      if (!currentPids.has(oldPid) && oldPid === this.currentPid) {
        this.disconnect()
      }
    }
    this.knownPids = currentPids

    // If we have a connected session, check for status transitions
    if (this.currentPid !== null) {
      const current = sessions.find(s => s.pid === this.currentPid)
      if (current) {
        // Detect busy → idle (task completed — success)
        if (this.previousStatus === 'busy' && current.status === 'idle') {
          this.engine.markSuccess()
        }
        // Detect idle → busy (Claude started processing)
        if (this.previousStatus === 'idle' && current.status === 'busy') {
          this.engine.markBusy()
        }
        this.previousStatus = current.status
        this.emitState(current)
      }
    }

    // Always push session list
    this.onChange(sessions, null, null)
  }

  private setupJsonlWatch(): void {
    if (this.jsonlTimer) { clearInterval(this.jsonlTimer) }
    const sessions = this.getActiveSessions()
    const session = sessions.find(s => s.pid === this.currentPid)
    if (!session) return

    this.currentSessionId = session.sessionId
    const slug = pathToSlug(session.cwd)
    this.currentJsonlPath = path.join(getProjectsDir(), slug, `${session.sessionId}.jsonl`)

    if (session.status === 'idle') {
      this.engine.setSessionStart()
      this.emitState(session)
    }

    this.jsonlTimer = setInterval(() => this.pollJsonl(), 500)
  }

  private pollJsonl(): void {
    if (!this.currentJsonlPath) return
    let stat: fs.Stats
    try { stat = fs.statSync(this.currentJsonlPath) }
    catch { return }

    if (stat.size <= this.lastJsonlSize) {
      this.lastJsonlSize = stat.size
      return
    }

    const newSize = stat.size - this.lastJsonlSize
    const fd = fs.openSync(this.currentJsonlPath, 'r')
    const buf = Buffer.alloc(newSize)
    fs.readSync(fd, buf, 0, newSize, this.lastJsonlSize)
    fs.closeSync(fd)
    this.lastJsonlSize = stat.size

    const newLines = buf.toString('utf-8').split('\n').filter(l => l.trim())
    this.engine.feedLines(newLines)

    const sessions = this.getActiveSessions()
    const session = sessions.find(s => s.pid === this.currentPid)
    if (session) {
      this.emitState(session)
    }
  }

  private emitState(session: SessionInfo): void {
    const state = this.engine.getState()
    const full: SessionState = {
      ...state,
      sessionInfo: session,
    }
    this.onChange([], full, session)
  }
}
