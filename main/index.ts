import { app, BrowserWindow, ipcMain, screen, Menu, MenuItem, dialog } from 'electron'
import * as path from 'path'
import { ElectronPlatformAdapter } from './ElectronPlatformAdapter'
import { TTSManager } from './TTSManager'
import { PythonManager } from './PythonManager'
import { UserEvent, AppCategory } from '../shared/engine/SystemListener'
import { UserStateEngine } from '../shared/engine/UserStateEngine'
import { InteractionDecider, TriggerType } from '../shared/engine/InteractionDecider'
import { PersonaEngine } from '../shared/brain/PersonaEngine'
import { DialogueManager } from '../shared/brain/DialogueManager'
import { ActivityAnalyzer } from '../shared/brain/ActivityAnalyzer'
import { LLMClient } from '../shared/brain/LLMClient'
import { MemoryStore } from '../shared/brain/MemoryStore'
import { DEFAULT_PET_CONFIG, resolveCooldowns } from '../shared/config/PetConfig'
import type { PetConfig, Frequency, SessionInfo, SessionState } from '../shared/config/PetConfig'
import { ClaudeWatcher } from './ClaudeWatcher'

let mainWindow: BrowserWindow | null = null
let managementWindow: BrowserWindow | null = null
let systemListener: SystemListenerInstance | null = null
let pythonManager: PythonManager | null = null
let mousePassthrough = false
let lastContextMenuAt = 0
const COMPANION_WINDOW_WIDTH = 220
const COMPANION_WINDOW_HEIGHT = 420

function showCompanionMenu(): void {
  if (!mainWindow) return
  const now = Date.now()
  if (now - lastContextMenuAt < 250) return
  lastContextMenuAt = now
  const menu = Menu.buildFromTemplate([
    {
      label: '管理面板',
      click: () => {
        createManagementWindow()
      },
    },
    {
      label: 'Claude Code 会话',
      click: () => {
        const sessions = systemListener?.getClaudeSessions() ?? []
        if (sessions.length === 0) {
          dialog.showMessageBox(mainWindow!, { type: 'info', title: 'Claude Code', message: '未检测到活跃的 Claude Code 终端', buttons: ['确定'] })
          return
        }
        if (sessions.length === 1) {
          systemListener?.connectClaude(sessions[0].pid)
        } else {
          showSessionPicker(sessions)
        }
      },
    },
    { type: 'separator' },
    {
      label: '退出 Companion',
      click: () => {
        systemListener?.stop()
        app.quit()
      },
    },
  ])
  menu.popup({ window: mainWindow })
}

function showSessionPicker(sessions: SessionInfo[]): void {
  if (!mainWindow) return
  const menu = new Menu()
  for (const s of sessions) {
    menu.append(new MenuItem({
      label: `${s.name} (PID: ${s.pid}) — ${s.cwd}`,
      click: () => {
        systemListener?.connectClaude(s.pid)
      },
    }))
  }
  menu.popup({ window: mainWindow })
}

function loadRenderer(win: BrowserWindow, query?: Record<string, string>): void {
  if (process.env.NODE_ENV === 'development') {
    const params = query ? `?${new URLSearchParams(query).toString()}` : ''
    win.loadURL(`http://localhost:5173${params}`)
  } else {
    win.loadFile(path.join(__dirname, '..', '..', 'renderer', 'index.html'), { query })
  }
}

function broadcastConfigUpdate(config: Record<string, unknown>): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('companion:config-update', config)
    }
  }
}

function setMousePassthrough(ignore: boolean): void {
  if (!mainWindow) return
  if (mousePassthrough === ignore) return
  mousePassthrough = ignore
  mainWindow.setIgnoreMouseEvents(ignore, { forward: true })
}

class SystemListenerInstance {
  private adapter: ElectronPlatformAdapter
  private events: UserEvent[] = []
  private timer: NodeJS.Timeout | null = null
  private proactiveTimer: NodeJS.Timeout | null = null
  private proactiveRunning = false
  private freeChatTimer: NodeJS.Timeout | null = null
  private freeChatRunning = false
  private claudeWatcher: ClaudeWatcher | null = null
  private claudeActiveSessions: SessionInfo[] = []
  private claudeSessionState: SessionState | null = null
  private activityAnalyzer = new ActivityAnalyzer()
  private currentActivity = ''
  private activityStartedAt = 0
  private lastAppName = ''
  private lastWindowTitle = ''
  private stateEngine = new UserStateEngine()
  private decider: InteractionDecider
  private persona: PersonaEngine
  private dialogue: DialogueManager
  private tts: TTSManager
  private memory: MemoryStore
  private config: PetConfig

  private appCategoryMap: Record<string, AppCategory> = {
    code: AppCategory.Work, vscode: AppCategory.Work, idea: AppCategory.Work,
    terminal: AppCategory.Work, notion: AppCategory.Work, excel: AppCategory.Work,
    word: AppCategory.Work, powerpoint: AppCategory.Work, obsidian: AppCategory.Work,
    figma: AppCategory.Work, cursor: AppCategory.Work,
    spotify: AppCategory.Entertainment, netflix: AppCategory.Entertainment,
    steam: AppCategory.Entertainment, netease: AppCategory.Entertainment,
    wechat: AppCategory.Social, discord: AppCategory.Social, telegram: AppCategory.Social,
    slack: AppCategory.Social, qq: AppCategory.Social, dingtalk: AppCategory.Social,
    explorer: AppCategory.System, finder: AppCategory.System,
  }

  constructor(adapter: ElectronPlatformAdapter, config: PetConfig) {
    this.adapter = adapter
    this.config = config
    this.memory = new MemoryStore()
    this.persona = new PersonaEngine(config)
    this.dialogue = new DialogueManager(this.persona, config.llm)
    this.tts = new TTSManager(config)
    this.decider = new InteractionDecider(config)

    adapter.getConfigPath().then(p => this.memory.setSavePath(p))
  }

  updateLLMConfig(llmConfig: typeof DEFAULT_PET_CONFIG.llm): void {
    this.dialogue.setLLMConfig(llmConfig)
    this.restartLLMFreeChatTimer()
  }

  updateTtsConfig(partial: Partial<Pick<PetConfig, 'ttsEnabled' | 'ttsApiUrl' | 'character' | 'emotion'>>): void {
    if (typeof partial.ttsEnabled === 'boolean') this.config = { ...this.config, ttsEnabled: partial.ttsEnabled }
    if (typeof partial.ttsApiUrl === 'string') this.config = { ...this.config, ttsApiUrl: partial.ttsApiUrl }
    if (typeof partial.character === 'string') this.config = { ...this.config, character: partial.character }
    if (typeof partial.emotion === 'string') this.config = { ...this.config, emotion: partial.emotion }
    this.tts.updateConfig(this.config)
  }

  updateLLMFreeChatInterval(ms: number): void {
    this.config = { ...this.config, llmFreeChatIntervalMs: ms }
    this.restartLLMFreeChatTimer()
  }

  start(intervalMs: number): void {
    // Claude Code session watcher
    this.claudeWatcher = new ClaudeWatcher((sessions, state) => {
      if (sessions.length > 0) this.claudeActiveSessions = sessions
      if (state) {
        this.claudeSessionState = state
        // Push session state to all windows
        for (const win of BrowserWindow.getAllWindows()) {
          if (!win.isDestroyed()) {
            win.webContents.send('companion:session-update', state)
          }
        }
        // Drive pet animation when in session mode
        if (state.status !== 'sleep' && state.sessionInfo) {
          mainWindow?.webContents.send('companion:pet-anim-update', state.status)
        }
      }
      // Push active sessions list
      const activeList = sessions.length > 0 ? sessions : this.claudeActiveSessions
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) {
          win.webContents.send('companion:active-sessions', activeList)
        }
      }
    })
    this.claudeWatcher.start()

    this.poll()
    this.timer = setInterval(() => this.poll(), intervalMs)
    this.startProactiveTimer()
    this.startLLMFreeChatTimer()
  }

  stop(): void {
    this.claudeWatcher?.stop()
    if (this.timer) { clearInterval(this.timer); this.timer = null }
    this.stopProactiveTimer()
    this.stopLLMFreeChatTimer()
  }

  updateProactiveInterval(ms: number): void {
    this.config = { ...this.config, proactiveIntervalMs: ms }
    this.restartProactiveTimer()
  }

  updateQuietHours(start: number, end: number): void {
    this.config = { ...this.config, quietHoursStart: start, quietHoursEnd: end }
    console.log(`[Config] Quiet hours updated: ${start}:00 - ${end}:00`)
  }

  getConfig(): PetConfig {
    return this.config
  }

  private startProactiveTimer(): void {
    this.stopProactiveTimer()
    const intervalMs = this.config.proactiveIntervalMs
    console.log(`[Proactive] Starting timer with interval: ${Math.round(intervalMs / 1000)}s (${intervalMs}ms)`)
    this.proactiveTimer = setInterval(() => this.fireProactive(), intervalMs)
  }

  private stopProactiveTimer(): void {
    if (this.proactiveTimer) {
      clearInterval(this.proactiveTimer)
      this.proactiveTimer = null
    }
  }

  private restartProactiveTimer(): void {
    this.startProactiveTimer()
  }

  private startLLMFreeChatTimer(): void {
    this.stopLLMFreeChatTimer()
    const intervalMs = this.config.llmFreeChatIntervalMs
    if (intervalMs <= 0) return
    console.log(`[FreeChat] Starting timer with interval: ${Math.round(intervalMs / 1000)}s`)
    this.freeChatTimer = setInterval(() => this.fireLLMFreeChat(), intervalMs)
  }

  private stopLLMFreeChatTimer(): void {
    if (this.freeChatTimer) {
      clearInterval(this.freeChatTimer)
      this.freeChatTimer = null
    }
  }

  private restartLLMFreeChatTimer(): void {
    this.startLLMFreeChatTimer()
  }

  private async fireLLMFreeChat(): Promise<void> {
    if (this.freeChatRunning) return
    this.freeChatRunning = true

    try {
      const isFullscreen = mainWindow?.isFullScreen() ?? false
      const hour = new Date().getHours()

      if (isFullscreen) return
      const qs = this.config.quietHoursStart
      const qe = this.config.quietHoursEnd
      if (qs !== qe && (hour >= qs || hour < qe)) return

      const activityDesc = this.currentActivity || this.lastAppName || '未知'
      const duration = this.activityStartedAt > 0 ? Date.now() - this.activityStartedAt : 0
      const score = this.stateEngine.computeState(this.events, Date.now()).activityScore

      console.log(`[FreeChat] Checking with activity: "${activityDesc}"`)
      const result = await this.dialogue.generateFreeChat(activityDesc, duration, score)

      if (result.shouldSpeak && mainWindow) {
        const state = this.buildState()
        mainWindow.webContents.send('companion:trigger-dialogue', {
          type: TriggerType.Proactive,
          message: result.message,
          state,
        })
        const audioBase64 = await this.tts.generateAudio(result.message)
        if (audioBase64) {
          mainWindow.webContents.send('companion:play-audio', audioBase64)
        }
      }
    } catch (err) {
      console.error('[FreeChat] Error:', err)
    } finally {
      this.freeChatRunning = false
    }
  }

  private async fireProactive(): Promise<void> {
    console.log('[Proactive] Timer fired')
    if (this.proactiveRunning) {
      console.log('[Proactive] Skipped (previous still running)')
      return
    }
    this.proactiveRunning = true

    try {
      const isFullscreen = mainWindow?.isFullScreen() ?? false
      const hour = new Date().getHours()

      if (isFullscreen) {
        console.log('[Proactive] Suppressed (fullscreen)')
        return
      }
      const qs = this.config.quietHoursStart
      const qe = this.config.quietHoursEnd
      if (qs !== qe && (hour >= qs || hour < qe)) {
        console.log(`[Proactive] Suppressed (quiet hours: ${qs}-${qe}, now: ${hour})`)
        return
      }

      console.log('[Proactive] Generating message...')
      const message = await this.dialogue.generateReply(TriggerType.Proactive, '随便和用户说句话')
      console.log(`[Proactive] Message generated: "${message}"`)
      if (mainWindow) {
        const state = this.stateEngine.computeState(this.events, Date.now())
        mainWindow.webContents.send('companion:trigger-dialogue', {
          type: TriggerType.Proactive,
          message,
          state,
        })
        console.log('[Proactive] Sent to renderer')
      } else {
        console.log('[Proactive] No mainWindow!')
      }
      const audioBase64 = await this.tts.generateAudio(message)
      if (audioBase64 && mainWindow) {
        mainWindow.webContents.send('companion:play-audio', audioBase64)
      }
    } catch (err) {
      console.error('[Proactive] Error:', err)
    } finally {
      this.proactiveRunning = false
    }
  }

  buildState() {
    const base = this.stateEngine.computeState(this.events, Date.now())
    return {
      ...base,
      currentActivity: this.currentActivity || base.currentActivity,
      activityStartedAt: this.activityStartedAt || base.activityStartedAt,
    }
  }

  private async poll(): Promise<void> {
    const winInfo = await this.adapter.getActiveWindow()
    const idleMs = await this.adapter.getIdleTime()

    if (winInfo) {
      const category = this.classifyApp(winInfo.appName)
      const event: UserEvent = {
        timestamp: Date.now(),
        appName: winInfo.appName,
        windowTitle: winInfo.windowTitle,
        category,
        idleMs,
      }
      this.events.push(event)

      // Trim to 30 min window
      const cutoff = Date.now() - 30 * 60 * 1000
      this.events = this.events.filter(e => e.timestamp >= cutoff)

      this.memory.recordAppUsage(winInfo.appName)

      // Detect activity change: app or window title changed
      const appChanged = winInfo.appName !== this.lastAppName
      const titleChanged = winInfo.windowTitle !== this.lastWindowTitle
      if (appChanged || titleChanged) {
        this.lastAppName = winInfo.appName
        this.lastWindowTitle = winInfo.windowTitle
        this.activityStartedAt = Date.now()
        this.currentActivity = `正在使用 ${winInfo.appName}`

        // Fire-and-forget LLM activity analysis (do not block poll)
        const config = this.config.llm
        this.activityAnalyzer.analyze(config, winInfo.appName, winInfo.windowTitle).then(desc => {
          this.currentActivity = desc
          if (mainWindow) {
            mainWindow.webContents.send('companion:state-update', this.buildState())
          }
        }).catch(() => {})
      }

      // Initialize activity on first poll
      if (!this.activityStartedAt) {
        this.lastAppName = winInfo.appName
        this.lastWindowTitle = winInfo.windowTitle
        this.activityStartedAt = Date.now()
        this.currentActivity = `正在使用 ${winInfo.appName}`
      }
    }

    const state = this.buildState()
    const isFullscreen = mainWindow?.isFullScreen() ?? false
    const hour = new Date().getHours()

    const decision = this.decider.decide(state, isFullscreen, hour)

    if (decision.shouldTrigger && decision.type) {
      const message = await this.dialogue.generateReply(decision.type, decision.message)
      if (mainWindow) {
        mainWindow.webContents.send('companion:trigger-dialogue', {
          type: decision.type,
          message,
          state,
        })
      }
      const audioBase64 = await this.tts.generateAudio(message)
      if (audioBase64 && mainWindow) {
        mainWindow.webContents.send('companion:play-audio', audioBase64)
      }
    }

    // Push state update to renderer
    if (mainWindow) {
      mainWindow.webContents.send('companion:state-update', state)
      console.log(`[Companion] ${winInfo?.appName ?? 'unknown'} | ${state.currentActivity} | scene: ${state.sceneLabel} | score: ${state.activityScore}`)
    }
  }

  private classifyApp(appName: string): AppCategory {
    const lower = appName.toLowerCase()
    for (const [key, cat] of Object.entries(this.appCategoryMap)) {
      if (lower.includes(key)) return cat
    }
    return AppCategory.Other
  }

  getEvents(): UserEvent[] { return this.events }
  getDecider(): InteractionDecider { return this.decider }
  getMemory(): MemoryStore { return this.memory }
  getDialogue(): DialogueManager { return this.dialogue }

  getClaudeSessions(): SessionInfo[] {
    return this.claudeWatcher?.getActiveSessions() ?? []
  }

  connectClaude(pid: number): void {
    this.claudeWatcher?.connectTo(pid)
    mainWindow?.webContents.send('companion:show-claude-panel', true)
  }

  disconnectClaude(): void {
    this.claudeWatcher?.disconnect()
    mainWindow?.webContents.send('companion:show-claude-panel', false)
  }
}

function createWindow(): void {
  const { width: screenWidth, height: screenHeight } = screen.getPrimaryDisplay().workAreaSize
  const winW = COMPANION_WINDOW_WIDTH
  const winH = COMPANION_WINDOW_HEIGHT

  mainWindow = new BrowserWindow({
    width: winW,
    height: winH,
    x: screenWidth - winW - 20,
    y: screenHeight - winH - 20,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  // Suppress Windows system menu on frameless window
  mainWindow.on('system-context-menu', (event) => {
    event.preventDefault()
    setMousePassthrough(false)
    showCompanionMenu()
  })

  mainWindow.webContents.on('context-menu', (event) => {
    event.preventDefault()
    setMousePassthrough(false)
    showCompanionMenu()
  })

  loadRenderer(mainWindow)
  if (process.env.NODE_ENV === 'development') {
    mainWindow.webContents.openDevTools({ mode: 'detach' })
  }
}

function createManagementWindow(): void {
  if (managementWindow && !managementWindow.isDestroyed()) {
    managementWindow.show()
    managementWindow.focus()
    return
  }

  managementWindow = new BrowserWindow({
    width: 760,
    height: 860,
    minWidth: 680,
    minHeight: 720,
    title: 'Companion 管理面板',
    backgroundColor: '#020617',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  managementWindow.on('closed', () => {
    managementWindow = null
  })

  loadRenderer(managementWindow, { view: 'manager' })
}

// IPC handlers
function setupIPC(adapter: ElectronPlatformAdapter, config: PetConfig): void {
  const listener = new SystemListenerInstance(adapter, config)
  systemListener = listener

  ipcMain.handle('companion:get-active-window', async () => adapter.getActiveWindow())
  ipcMain.handle('companion:get-idle-time', async () => adapter.getIdleTime())
  ipcMain.handle('companion:get-config', async () => adapter.readConfig())
  ipcMain.handle('companion:get-state', () => {
    return listener.buildState()
  })
  ipcMain.handle('companion:feedback', (_e, type: string, feedback: string) => {
    listener.getMemory().recordInteraction(type, feedback as 'liked' | 'disliked' | 'ignored')
    if (feedback === 'ignored') {
      listener.getDecider().dismiss(type as TriggerType)
    }
  })
  ipcMain.handle('companion:dismiss', (_e, type: string) => {
    listener.getDecider().dismiss(type as TriggerType)
  })
  ipcMain.handle('companion:save-config', async (_e, config: Record<string, unknown>) => {
    console.log('[Config] save-config received:', JSON.stringify(config))
    if (config.llm) {
      listener.updateLLMConfig(config.llm as typeof DEFAULT_PET_CONFIG.llm)
    }
    if (typeof config.frequency === 'string') {
      const cd = resolveCooldowns(config.frequency as Frequency)
      listener.getDecider().updateCooldowns(cd.cooldownSameTypeMs, cd.cooldownDismissedMs)
    }
    if (typeof config.proactiveIntervalMs === 'number') {
      console.log(`[Config] Updating proactive interval to ${config.proactiveIntervalMs}ms`)
      listener.updateProactiveInterval(config.proactiveIntervalMs)
    }
    if (typeof config.llmFreeChatIntervalMs === 'number') {
      console.log(`[Config] Updating LLM free chat interval to ${config.llmFreeChatIntervalMs}ms`)
      listener.updateLLMFreeChatInterval(config.llmFreeChatIntervalMs)
    }
    if (typeof config.gsviPath === 'string') {
      pythonManager?.stopHealthCheck()
      if (config.gsviPath) {
        pythonManager = new PythonManager(config.gsviPath)
        pythonManager.startHealthCheck((newStatus) => {
          if (mainWindow) mainWindow.webContents.send('companion:python-log', `[HealthCheck] Status: ${newStatus}`)
        })
      } else {
        pythonManager = null
      }
    }
    if (typeof config.ttsEnabled === 'boolean' || typeof config.ttsApiUrl === 'string' || typeof config.character === 'string' || typeof config.emotion === 'string') {
      listener.updateTtsConfig({
        ttsEnabled: typeof config.ttsEnabled === 'boolean' ? config.ttsEnabled : undefined,
        ttsApiUrl: typeof config.ttsApiUrl === 'string' ? config.ttsApiUrl : undefined,
        character: typeof config.character === 'string' ? config.character : undefined,
        emotion: typeof config.emotion === 'string' ? config.emotion : undefined,
      })
    }
    if (typeof config.quietHoursStart === 'number' || typeof config.quietHoursEnd === 'number') {
      listener.updateQuietHours(
        (config.quietHoursStart as number) ?? listener.getConfig().quietHoursStart,
        (config.quietHoursEnd as number) ?? listener.getConfig().quietHoursEnd,
      )
    }
    await adapter.writeConfig(config)
    const updated = await adapter.readConfig()
    broadcastConfigUpdate(updated as unknown as Record<string, unknown>)
  })

  // Forward pet animation changes from management window to main window
  ipcMain.handle('companion:set-pet-anim', async (_e, anim: string) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('companion:pet-anim-update', anim)
    }
  })

  // LLM test
  ipcMain.handle('companion:llm-test', async (_e, llmConfig: unknown) => {
    const client = new LLMClient()
    return client.testConnection(llmConfig as typeof DEFAULT_PET_CONFIG.llm)
  })

  // Context menu — triggered from renderer right-click
  ipcMain.on('companion:show-context-menu', () => {
    setMousePassthrough(false)
    showCompanionMenu()
  })

  ipcMain.on('companion:set-mouse-passthrough', (_e, ignore: boolean) => {
    setMousePassthrough(ignore)
  })

  // Window drag — move window by pixel delta
  ipcMain.on('companion:window-move', (_e, dx: number, dy: number) => {
    if (!mainWindow) return
    const [x, y] = mainWindow.getPosition()
    mainWindow.setBounds({
      x: x + dx,
      y: y + dy,
      width: COMPANION_WINDOW_WIDTH,
      height: COMPANION_WINDOW_HEIGHT,
    })
  })

  // Python backend
  ipcMain.handle('companion:python-status', () => pythonManager?.getStatus() ?? 'not_configured')
  ipcMain.handle('companion:python-start', async () => {
    if (!pythonManager) return false
    return pythonManager.start((msg) => {
      if (mainWindow) mainWindow.webContents.send('companion:python-log', msg)
    })
  })
  ipcMain.handle('companion:python-stop', () => {
    if (!pythonManager) return false
    return pythonManager.stop((msg) => {
      if (mainWindow) mainWindow.webContents.send('companion:python-log', msg)
    })
  })

  // Start health check — detects manually started servers too
  pythonManager?.startHealthCheck((newStatus) => {
    if (mainWindow) mainWindow.webContents.send('companion:python-log', `[HealthCheck] Status: ${newStatus}`)
  })

  // Quit
  ipcMain.on('companion:quit', () => {
    listener.stop()
    app.quit()
  })

  // Claude Code session
  ipcMain.handle('companion:get-active-sessions', () => {
    return systemListener?.getClaudeSessions() ?? []
  })

  ipcMain.handle('companion:focus-terminal', async (_e, pid: number) => {
    const log = (...args: unknown[]) => console.log('[focusTerminal]', ...args)
    const { execSync } = require('child_process')
    const script = [
      `$targetPid = ${pid}`,
      // Walk up parent chain (per-level WMI filter — faster than fetching all processes)`,
      `$visited = @{}`,
      `$current = $targetPid`,
      `$terminalPid = 0`,
      `for ($i = 0; $i -lt 10; $i++) {`,
      `  if (-not $current -or $visited.ContainsKey($current)) { break }`,
      `  $visited[$current] = $true`,
      `  try {`,
      `    $proc = Get-Process -Id $current -ErrorAction Stop`,
      `    if ($proc.MainWindowTitle) { $terminalPid = $current; Write-Host "Found: PID=$current Name=$($proc.ProcessName)" ; break }`,
      `  } catch { break }`,
      `  try { $current = (Get-CimInstance Win32_Process -Filter "ProcessId=$current").ParentProcessId } catch { break }`,
      `}`,
      `if ($terminalPid -eq 0) { Write-Host "NOT_FOUND"; exit 1 }`,
      // Send Alt key to release foreground lock, then AppActivate (fast, no P/Invoke compilation)
      `Add-Type -AssemblyName System.Windows.Forms`,
      `[System.Windows.Forms.SendKeys]::SendWait('%')`,
      `$wshell = New-Object -ComObject wscript.shell`,
      `$title = (Get-Process -Id $terminalPid).MainWindowTitle`,
      `$ok = $wshell.AppActivate($title)`,
      `Write-Host "AppActivate title=[$title] result=$ok"`,
    ].join('\n')
    try {
      const encoded = Buffer.from(script, 'utf16le').toString('base64')
      const output = execSync(`powershell -EncodedCommand ${encoded}`, {
        encoding: 'utf-8',
        timeout: 5000,
      }).trim()
      if (output) {
        log(output.split('\n').map((l: string) => '  ' + l).join('\n'))
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      log('ERROR:', msg)
    }
  })

  ipcMain.handle('companion:close-session-view', async () => {
    systemListener?.disconnectClaude()
  })

  ipcMain.handle('companion:fetch-tts-characters', async (_e, ttsApiUrl: string) => {
    try {
      const base = ttsApiUrl.replace(/\/+$/, '').replace(/\/tts$/, '')
      const resp = await fetch(`${base}/character_list`)
      if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}`, data: null }
      const data = await resp.json()
      return { ok: true, data }
    } catch (err: unknown) {
      return { ok: false, error: err instanceof Error ? err.message : String(err), data: null }
    }
  })

  // LLM Chat
  ipcMain.handle('companion:chat-send', async (event, message: string, messageId: string, history: Array<{ role: string; content: string }>) => {
    try {
      const config = await adapter.readConfig()
      const llmConfig = config.llm
      if (!llmConfig?.enabled) {
        event.sender.send('companion:chat-response', {
          content: '请先在设置中配置并启用 LLM',
          done: true,
          messageId,
        })
        return
      }

      const client = new LLMClient()
      const systemPrompt = llmConfig.systemPrompt || `你是 Clawd，一个桌面宠物伙伴。性格活泼可爱，喜欢帮助用户。
说话风格：简短自然，1-3句话，口语化中文，可以带语气词。不要用markdown。`

      const messages: Array<{ role: string; content: string }> = [
        { role: 'system', content: systemPrompt },
        ...history.map(h => ({ role: h.role, content: h.content })),
        { role: 'user', content: message },
      ]

      // Use OpenAI-compatible streaming endpoint
      const apiUrl = llmConfig.apiUrl.replace(/\/+$/, '')
      const url = apiUrl.endsWith('/chat/completions')
        ? apiUrl
        : `${apiUrl}/v1/chat/completions`

      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${llmConfig.apiKey}`,
        },
        body: JSON.stringify({
          model: llmConfig.model,
          messages,
          max_tokens: 1024,
          temperature: 0.8,
        }),
      })

      if (!resp.ok) {
        const errText = await resp.text().catch(() => '')
        event.sender.send('companion:chat-response', {
          content: `LLM 请求失败 (${resp.status}): ${errText.slice(0, 200)}`,
          done: true,
          messageId,
        })
        return
      }

      const data = await resp.json() as Record<string, unknown>
      const choices = data?.choices as Array<Record<string, unknown>> | undefined
      const choiceMsg = choices?.[0]?.message as Record<string, unknown> | undefined
      const content = typeof choiceMsg?.content === 'string'
        ? (choiceMsg.content as string)
        : typeof choices?.[0]?.text === 'string'
          ? choices[0].text as string
          : typeof data?.content === 'string'
            ? data.content as string
            : ''

      event.sender.send('companion:chat-response', {
        content: content || '(空响应)',
        done: true,
        messageId,
      })
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      event.sender.send('companion:chat-response', {
        content: `请求异常: ${msg}`,
        done: true,
        messageId,
      })
    }
  })

  listener.start(DEFAULT_PET_CONFIG.pollIntervalMs)
}

app.whenReady().then(async () => {
  const adapter = new ElectronPlatformAdapter()

  // Init Python manager for GSVI
  const config = await adapter.readConfig()
  console.log('[Startup] Config loaded. proactiveIntervalMs =', config.proactiveIntervalMs,
    'frequency =', config.frequency,
    'quietHours =', config.quietHoursStart, '-', config.quietHoursEnd)
  const gsviPath = config.gsviPath || ''
  if (gsviPath) {
    pythonManager = new PythonManager(gsviPath)
  }

  createWindow()
  setupIPC(adapter, config)
})

app.on('window-all-closed', () => {
  systemListener?.stop()
  pythonManager?.stopHealthCheck()
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})
