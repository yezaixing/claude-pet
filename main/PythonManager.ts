import { ChildProcess, spawn } from 'child_process'
import * as path from 'path'
import * as fs from 'fs'
import * as http from 'http'

export class PythonManager {
  private process: ChildProcess | null = null
  private status: 'stopped' | 'starting' | 'running' | 'error' = 'stopped'
  private gsviPath: string
  private pythonExe: string
  private healthTimer: ReturnType<typeof setInterval> | null = null
  private apiUrl: string

  constructor(gsviPath: string, apiUrl = 'http://127.0.0.1:5000') {
    this.gsviPath = gsviPath
    this.apiUrl = apiUrl
    this.pythonExe = path.join(gsviPath, 'runtime', 'python.exe')
  }

  getStatus(): string {
    return this.status
  }

  /** Detect if GSVI server is already running via HTTP health check */
  async checkHealth(): Promise<boolean> {
    return new Promise((resolve) => {
      const req = http.get(`${this.apiUrl}/character_list`, (res) => {
        resolve(res.statusCode === 200)
      })
      req.on('error', () => resolve(false))
      req.setTimeout(3000, () => { req.destroy(); resolve(false) })
    })
  }

  /** Start the health-check loop to detect manually started servers */
  startHealthCheck(onStatusChange: (status: string) => void): void {
    if (this.healthTimer) return
    this.healthTimer = setInterval(async () => {
      const alive = await this.checkHealth()
      const newStatus = alive ? 'running' : this.process ? this.status : 'stopped'
      if (newStatus !== this.status) {
        this.status = newStatus
        onStatusChange(newStatus)
      }
    }, 5000)
  }

  stopHealthCheck(): void {
    if (this.healthTimer) { clearInterval(this.healthTimer); this.healthTimer = null }
  }

  async start(onLog: (msg: string) => void): Promise<boolean> {
    // Check if already running
    if (await this.checkHealth()) {
      this.status = 'running'
      onLog('[Python] GSVI is already running on ' + this.apiUrl)
      return true
    }

    if (this.process) return false

    // Try pure_api.py first, then app.py
    let apiScript = path.join(this.gsviPath, 'pure_api.py')
    if (!fs.existsSync(apiScript)) {
      apiScript = path.join(this.gsviPath, 'app.py')
    }
    if (!fs.existsSync(apiScript)) {
      onLog(`[Python] Entry script not found. Tried: pure_api.py, app.py in ${this.gsviPath}`)
      this.status = 'error'
      return false
    }

    if (!fs.existsSync(this.pythonExe)) {
      onLog(`[Python] python.exe not found: ${this.pythonExe}`)
      this.status = 'error'
      return false
    }

    this.status = 'starting'
    onLog(`[Python] Starting: ${path.basename(apiScript)} ...`)

    try {
      this.process = spawn(this.pythonExe, [apiScript], {
        cwd: this.gsviPath,
        env: { ...process.env },
        stdio: ['pipe', 'pipe', 'pipe'],
      })

      this.process.stdout?.on('data', (data: Buffer) => {
        const msg = data.toString().trim()
        if (msg) onLog(msg)
        if (msg.includes('Uvicorn running') || msg.includes('http://') || msg.includes('0.0.0.0')) {
          this.status = 'running'
          onLog('[Python] GSVI server is running')
        }
      })

      this.process.stderr?.on('data', (data: Buffer) => {
        const msg = data.toString().trim()
        if (msg) onLog(msg)
      })

      this.process.on('close', (code) => {
        onLog(`[Python] Process exited (code ${code})`)
        this.process = null
        this.status = 'stopped'
      })

      this.process.on('error', (err) => {
        onLog(`[Python] Error: ${err.message}`)
        this.status = 'error'
        this.process = null
      })

      // Poll health until running or timeout
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 2000))
        if (await this.checkHealth()) {
          this.status = 'running'
          onLog('[Python] Server confirmed running via HTTP')
          return true
        }
        if ((this.status as string) === 'error' || (this.status as string) === 'stopped') return false
      }

      onLog('[Python] Timed out waiting for server to start (check console for errors)')
      this.status = 'error'
      return false
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      onLog(`[Python] Failed: ${msg}`)
      this.status = 'error'
      return false
    }
  }

  stop(onLog: (msg: string) => void): boolean {
    if (!this.process) {
      onLog('[Python] No managed process to stop')
      return false
    }
    onLog('[Python] Stopping GSVI server...')
    this.process.kill('SIGTERM')
    this.process = null
    this.status = 'stopped'
    return true
  }
}
