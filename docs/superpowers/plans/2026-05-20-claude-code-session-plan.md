# Claude Code 会话驱动桌宠 — 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 通过读取 Claude Code 本地日志驱动桌宠动画，新增 MiniClaudePanel 消息面板，管理面板新增「对话」tab。

**Architecture:** ClaudeWatcher 轮询 `~/.claude/sessions/` 检测进程 → SessionStateEngine 解析 JSONL 推断状态 → IPC 推送 renderer → 驱动动画 + MiniClaudePanel + 对话 tab。Claude Code 活跃时优先驱动动画，无 Claude Code 时回退活动监测。

**Tech Stack:** TypeScript, Electron IPC, React + Zustand, Node.js fs APIs

---

### Task 1: 类型定义 — PetConfig + HatchPetAction 扩展

**Files:**
- Modify: `shared/config/PetConfig.ts`

- [ ] **Step 1: 扩展 HatchPetAction 类型，新增 Claude Code 会话动画状态**

```typescript
// shared/config/PetConfig.ts — 替换 HatchPetAction
export type HatchPetAction =
  | 'idle'
  | 'running-right'
  | 'running-left'
  | 'waving'
  | 'jumping'
  | 'failed'
  | 'waiting'
  | 'running'
  | 'review'
  // Claude Code session states
  | 'thinking'
  | 'typing'
  | 'working'
  | 'subagents'
  | 'success'
  | 'error'
  | 'sleep'
```

- [ ] **Step 2: 在文件末尾新增 SessionInfo、SessionState、LlmChatMessage 类型**

```typescript
// 追加到 PetConfig.ts 末尾

export interface SessionInfo {
  pid: number
  sessionId: string
  cwd: string
  name: string
  status: 'busy' | 'idle'
  startedAt: number
}

export type ClaudeSessionStatus =
  | 'sleep'
  | 'idle'
  | 'thinking'
  | 'typing'
  | 'working'
  | 'subagents'
  | 'success'
  | 'error'

export interface SessionState {
  status: ClaudeSessionStatus
  message: string
  toolCallCount: number
  subagentCount: number
  sessionInfo: SessionInfo | null
}

export interface LlmChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: number
  streaming?: boolean
}
```

- [ ] **Step 3: 类型检查**

Run: `cd D:/desktop_pet/companion && ./node_modules/.bin/tsc --noEmit`
Expected: zero errors.

---

### Task 2: Store 扩展 — session + chat state

**Files:**
- Modify: `renderer/store.ts`

- [ ] **Step 1: 在 store.ts 顶部新增 import**

```typescript
import type { HatchPetAction, PetAppearance, AppearanceType } from '../shared/config/PetConfig'
import type { SessionState, SessionInfo, LlmChatMessage } from '../shared/config/PetConfig'
```

- [ ] **Step 2: 在 AppStore interface 中新增字段，追加到现有 interface 末尾（在 `setAppearance` 之后）**

```typescript
  // --- Claude Code session ---
  sessionMode: boolean
  setSessionMode: (v: boolean) => void
  sessionState: SessionState
  setSessionState: (s: SessionState) => void
  showClaudePanel: boolean
  setShowClaudePanel: (v: boolean) => void
  activeSessions: SessionInfo[]
  setActiveSessions: (list: SessionInfo[]) => void
  selectedSessionPid: number | null
  setSelectedSessionPid: (pid: number | null) => void
  // --- LLM Chat ---
  chatMessages: LlmChatMessage[]
  addChatMessage: (msg: Omit<LlmChatMessage, 'id' | 'timestamp'>) => void
  updateChatMessage: (id: string, content: string) => void
  clearChatMessages: () => void
```

- [ ] **Step 3: 在 create() 的初始 state 中新增默认值和中操作函数**

```typescript
  // 在 setAppearance 之后追加：

  // --- Claude Code session ---
  sessionMode: false,
  setSessionMode: (v) => set({ sessionMode: v }),

  sessionState: { status: 'sleep', message: '', toolCallCount: 0, subagentCount: 0, sessionInfo: null },
  setSessionState: (s) => set({ sessionState: s }),

  showClaudePanel: false,
  setShowClaudePanel: (v) => set({ showClaudePanel: v }),

  activeSessions: [],
  setActiveSessions: (list) => set({ activeSessions: list }),

  selectedSessionPid: null,
  setSelectedSessionPid: (pid) => set({ selectedSessionPid: pid }),

  // --- LLM Chat ---
  chatMessages: [],
  addChatMessage: (msg) => {
    const message: LlmChatMessage = { ...msg, id: String(++msgId), timestamp: Date.now() }
    set((s) => ({ chatMessages: [...s.chatMessages, message] }))
  },
  updateChatMessage: (id, content) =>
    set((s) => ({
      chatMessages: s.chatMessages.map((m) => (m.id === id ? { ...m, content, streaming: false } : m)),
    })),
  clearChatMessages: () => set({ chatMessages: [] }),
```

- [ ] **Step 4: 类型检查**

Run: `cd D:/desktop_pet/companion && ./node_modules/.bin/tsc --noEmit`
Expected: zero errors.

---

### Task 3: IPC 类型声明 — global.d.ts

**Files:**
- Modify: `renderer/global.d.ts`

- [ ] **Step 1: 在 CompanionAPI interface 中新增以下方法（在 `on:` 之前追加）**

```typescript
  // Claude Code session
  getActiveSessions: () => Promise<{ pid: number; sessionId: string; cwd: string; name: string; status: string; startedAt: number }[]>
  focusTerminal: (pid: number) => Promise<void>
  closeSessionView: () => Promise<void>
  // LLM Chat
  chatSend: (message: string) => Promise<void>
  onChatResponse: (callback: (data: { content: string; done: boolean; messageId: string }) => void) => void
```

- [ ] **Step 2: 类型检查**

Run: `cd D:/desktop_pet/companion && ./node_modules/.bin/tsc --noEmit`
Expected: zero errors (may have errors about unimplemented API — expected until preload is updated).

---

### Task 4: SessionStateEngine — JSONL 解析 + 状态推断

**Files:**
- Create: `shared/brain/SessionStateEngine.ts`

- [ ] **Step 1: 创建 SessionStateEngine 类**

```typescript
// shared/brain/SessionStateEngine.ts
import type { SessionState, ClaudeSessionStatus } from '../config/PetConfig'

export interface SessionEvent {
  type: 'thinking' | 'typing' | 'tool_use' | 'subagent_spawn' | 'error' | 'text'
  message: string
  toolName?: string
  timestamp: number
}

export class SessionStateEngine {
  private lastPosition = 0
  private events: SessionEvent[] = []
  private toolCallCount = 0
  private subagentCount = 0
  private currentStatus: ClaudeSessionStatus = 'sleep'

  reset(): void {
    this.lastPosition = 0
    this.events = []
    this.toolCallCount = 0
    this.subagentCount = 0
    this.currentStatus = 'sleep'
  }

  setSessionStart(): void {
    this.currentStatus = 'idle'
  }

  getRecentEvents(): SessionEvent[] {
    return this.events.slice(-30)
  }

  getState(): { status: ClaudeSessionStatus; message: string; toolCallCount: number; subagentCount: number } {
    return {
      status: this.currentStatus,
      message: this.events.length > 0 ? this.events[this.events.length - 1].message : '',
      toolCallCount: this.toolCallCount,
      subagentCount: this.subagentCount,
    }
  }

  /**
   * Feed new lines from the JSONL file. Returns the number of new events parsed.
   */
  feedLines(lines: string[]): number {
    let count = 0
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed) continue
      try {
        const parsed = JSON.parse(trimmed)
        const event = this.parseEvent(parsed)
        if (event) {
          this.events.push(event)
          this.applyEvent(event)
          count++
        }
      } catch { /* skip malformed lines */ }
    }
    return count
  }

  private parseEvent(entry: Record<string, unknown>): SessionEvent | null {
    const type = entry.type as string

    // assistant message
    if (type === 'assistant') {
      const message = entry.message as Record<string, unknown> | undefined
      if (!message?.content || !Array.isArray(message.content)) return null
      const blocks = message.content as Array<Record<string, unknown>>

      // Check for tool_use blocks
      for (const block of blocks) {
        if (block.type === 'tool_use') {
          const toolName = String(block.name ?? '')
          const input = block.input as Record<string, unknown> | undefined
          // Subagent detection
          if (toolName === 'Agent' && input?.subagent_type) {
            return {
              type: 'subagent_spawn',
              message: `Subagent: ${String(input.subagent_type)} — ${String(input.description ?? '').slice(0, 80)}`,
              toolName: 'Agent',
              timestamp: Date.now(),
            }
          }
          return {
            type: 'tool_use',
            message: `${toolName}: ${JSON.stringify(block.input).slice(0, 100)}`,
            toolName,
            timestamp: Date.now(),
          }
        }
      }

      // Check for thinking/text blocks in order
      for (const block of blocks) {
        if (block.type === 'thinking') {
          const thinking = String(block.thinking ?? '').slice(0, 120)
          return { type: 'thinking', message: thinking, timestamp: Date.now() }
        }
      }
      for (const block of blocks) {
        if (block.type === 'text') {
          const text = String(block.text ?? '').slice(0, 200)
          return { type: 'text', message: text, timestamp: Date.now() }
        }
      }

      // stop_reason fallback
      if (message.stop_reason === 'end_turn' || message.stop_reason === 'stop_sequence') {
        return { type: 'text', message: '', timestamp: Date.now() }
      }
      return null
    }

    // user message — check for tool_result with error
    if (type === 'user') {
      const message = entry.message as Record<string, unknown> | undefined
      if (message?.content && Array.isArray(message.content)) {
        for (const block of message.content as Array<Record<string, unknown>>) {
          if (block.type === 'tool_result') {
            const content = String(block.content ?? '')
            if (block.is_error || content.toLowerCase().includes('error') || content.toLowerCase().includes('failed')) {
              return {
                type: 'error',
                message: content.slice(0, 150),
                timestamp: Date.now(),
              }
            }
          }
        }
      }
      return null
    }

    return null
  }

  private applyEvent(event: SessionEvent): void {
    switch (event.type) {
      case 'thinking':
        this.currentStatus = 'thinking'
        break
      case 'typing':
      case 'text':
        this.currentStatus = 'typing'
        break
      case 'tool_use':
        this.currentStatus = 'working'
        this.toolCallCount++
        break
      case 'subagent_spawn':
        this.currentStatus = 'subagents'
        this.subagentCount++
        break
      case 'error':
        this.currentStatus = 'error'
        break
    }
  }

  /** Call when session status goes from busy → idle (task complete) */
  markSuccess(): void {
    if (this.currentStatus !== 'error') {
      this.currentStatus = 'success'
    }
  }

  /** Call when session status goes from idle → busy */
  markBusy(): void {
    // currentStatus will be updated by events as they arrive
  }
}
```

- [ ] **Step 2: 类型检查**

Run: `cd D:/desktop_pet/companion && ./node_modules/.bin/tsc --noEmit`
Expected: zero errors.

---

### Task 5: ClaudeWatcher — 轮询 session 目录

**Files:**
- Create: `main/ClaudeWatcher.ts`

- [ ] **Step 1: 创建 ClaudeWatcher 类**

```typescript
// main/ClaudeWatcher.ts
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
  return p.replace(/^[A-Za-z]:/, '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/[:\/]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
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

  private pollSessions(): void {
    const dir = getSessionsDir()
    let files: string[]
    try { files = fs.readdirSync(dir).filter(f => f.endsWith('.json')) }
    catch { return }

    const sessions: SessionInfo[] = []
    const currentPids = new Set<number>()

    for (const file of files) {
      const pid = parseInt(file.replace('.json', ''), 10)
      if (isNaN(pid)) continue
      currentPids.add(pid)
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
        // Detect busy → idle (success)
        if (this.previousStatus === 'busy' && current.status === 'idle') {
          this.engine.markSuccess()
        }
        // Detect idle → busy
        if (this.previousStatus === 'idle' && current.status === 'busy') {
          this.engine.markBusy()
        }
        this.previousStatus = current.status
        this.emitState(current, sessions)
      }
    }

    // Always push session list
    this.onChange(sessions, null, null)
  }

  private setupJsonlWatch(): void {
    if (this.jsonlTimer) { clearInterval(this.jsonlTimer) }
    const session = this.findCurrentSession()
    if (!session) return

    this.currentSessionId = session.sessionId
    const slug = pathToSlug(session.cwd)
    this.currentJsonlPath = path.join(getProjectsDir(), slug, `${session.sessionId}.jsonl`)

    if (session.status === 'idle') {
      this.engine.setSessionStart()
      this.emitState(session, [])
    }

    this.jsonlTimer = setInterval(() => this.pollJsonl(), 500)
  }

  private findCurrentSession(): SessionInfo | null {
    if (this.currentPid === null) return null
    const dir = getSessionsDir()
    try {
      const file = path.join(dir, `${this.currentPid}.json`)
      const raw = fs.readFileSync(file, 'utf-8')
      const data = JSON.parse(raw)
      return { pid: data.pid, sessionId: data.sessionId, cwd: data.cwd, name: data.name, status: data.status, startedAt: data.startedAt }
    } catch { return null }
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

    // Read new content
    const fd = fs.openSync(this.currentJsonlPath, 'r')
    const buf = Buffer.alloc(stat.size - this.lastJsonlSize)
    fs.readSync(fd, buf, 0, buf.length, this.lastJsonlSize)
    fs.closeSync(fd)
    this.lastJsonlSize = stat.size

    const newLines = buf.toString('utf-8').split('\n').filter(l => l.trim())
    this.engine.feedLines(newLines)

    const session = this.findCurrentSession()
    if (session) {
      this.emitState(session, [])
    }
  }

  private emitState(session: SessionInfo, _all: SessionInfo[]): void {
    const state = this.engine.getState()
    const full: SessionState = {
      ...state,
      sessionInfo: session,
    }
    this.onChange([], full, session)
  }
}
```

- [ ] **Step 2: 类型检查**

Run: `cd D:/desktop_pet/companion && ./node_modules/.bin/tsc --noEmit`
Expected: zero errors.

---

### Task 6: main/index.ts — 集成 ClaudeWatcher + 新 IPC + 右键菜单

**Files:**
- Modify: `main/index.ts`

- [ ] **Step 1: 顶部新增 import**

```typescript
import { ClaudeWatcher } from './ClaudeWatcher'
import type { SessionInfo, SessionState } from '../shared/config/PetConfig'
```

- [ ] **Step 2: 在 SystemListenerInstance 类中新增 claudeWatcher 字段，在 start() 中启动它，在 stop() 中停止它**

在 `private freeChatRunning = false` 之后添加：
```typescript
  private claudeWatcher: ClaudeWatcher | null = null
  private claudeActiveSessions: SessionInfo[] = []
  private claudeSessionState: SessionState | null = null
```

- [ ] **Step 3: 在 SystemListenerInstance.start() 中初始化 ClaudeWatcher**

在 `this.poll()` 之前添加：
```typescript
    // Claude Code session watcher
    this.claudeWatcher = new ClaudeWatcher((sessions, state) => {
      if (sessions) this.claudeActiveSessions = sessions
      if (state) {
        this.claudeSessionState = state
        // Push session state to all windows
        for (const win of BrowserWindow.getAllWindows()) {
          if (!win.isDestroyed()) {
            win.webContents.send('companion:session-update', state)
          }
        }
      }
      // Push active sessions list
      const activeList = sessions || this.claudeActiveSessions
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) {
          win.webContents.send('companion:active-sessions', activeList)
        }
      }
      // Drive pet animation when in session mode
      if (state && state.status !== 'sleep') {
        mainWindow?.webContents.send('companion:pet-anim-update', state.status)
      }
    })
    this.claudeWatcher.start()
```

- [ ] **Step 4: 在 SystemListenerInstance.stop() 中停止 ClaudeWatcher**

在 `stop()` 方法中添加：
```typescript
    this.claudeWatcher?.stop()
```

- [ ] **Step 5: 修改右键菜单 showCompanionMenu()**

```typescript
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
```

- [ ] **Step 6: 在 SystemListenerInstance 中新增辅助方法**

```typescript
  getClaudeSessions(): SessionInfo[] {
    return this.claudeActiveSessions
  }

  connectClaude(pid: number): void {
    this.claudeWatcher?.connectTo(pid)
    // Notify renderer to show MiniClaudePanel
    mainWindow?.webContents.send('companion:show-claude-panel', true)
  }

  disconnectClaude(): void {
    this.claudeWatcher?.disconnect()
    mainWindow?.webContents.send('companion:show-claude-panel', false)
  }
```

- [ ] **Step 7: 添加多终端选择弹窗函数**

```typescript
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
```

在文件顶部添加 MenuItem import（`const { app, BrowserWindow, ipcMain, shell, dialog, Menu, MenuItem } = require('electron')`）。

- [ ] **Step 8: 新增 IPC handler**

在 `app.whenReady()` 内的 IPC 注册区域末尾添加：

```typescript
  // Claude Code session
  ipcMain.handle('companion:get-active-sessions', () => {
    return systemListener?.getClaudeSessions() ?? []
  })

  ipcMain.handle('companion:focus-terminal', async (_e, pid: number) => {
    // Find the terminal window by process ID and bring it to front
    // On Windows, use PowerShell to find the main window handle
    const { execSync } = require('child_process')
    try {
      const result = execSync(
        `powershell -Command "Get-Process -Id ${pid} -ErrorAction SilentlyContinue | Select-Object -ExpandProperty MainWindowHandle"`,
        { encoding: 'utf-8', timeout: 3000 }
      ).trim()
      if (result && result !== '0') {
        execSync(`powershell -Command "[Console.Window]::Focus()"`, { timeout: 2000 })
      }
      // Fallback: try to focus the console window via the process
      execSync(`powershell -Command "
        $wshell = New-Object -ComObject wscript.shell
        $wshell.AppActivate((Get-Process -Id ${pid}).MainWindowTitle)
      "`, { encoding: 'utf-8', timeout: 3000 })
    } catch { /* best effort */ }
  })

  ipcMain.handle('companion:close-session-view', async () => {
    systemListener?.disconnectClaude()
  })

  // LLM Chat — in main process so we can call LLM API
  ipcMain.handle('companion:chat-send', async (_e, message: string) => {
    if (!llmConfig) return
    const { DialogueManager } = await import('../shared/brain/DialogueManager')
    const dm = new DialogueManager()
    // Use a simple chat completion
    const response = await dm.generateFreeChat(message, 0, 0)
    if (response.message) {
      mainWindow?.webContents.send('companion:chat-response', {
        content: response.message,
        done: true,
        messageId: String(Date.now()),
      })
    }
  })
```

- [ ] **Step 9: 类型检查**

Run: `cd D:/desktop_pet/companion && ./node_modules/.bin/tsc --noEmit`
Expected: handle any new errors.

---

### Task 7: preload.ts — 暴露新 IPC 通道

**Files:**
- Modify: `main/preload.ts`

- [ ] **Step 1: 在 preload.ts 的 validChannels 数组中新增通道名**

```typescript
    const validChannels = [
      'companion:play-audio',
      'companion:state-update',
      'companion:trigger-dialogue',
      'companion:python-log',
      'companion:open-panel',
      'companion:config-update',
      'companion:pet-anim-update',
      // Claude Code session
      'companion:session-update',
      'companion:active-sessions',
      'companion:show-claude-panel',
      'companion:chat-response',
    ]
```

- [ ] **Step 2: 在 contextBridge.exposeInMainWorld 返回对象中新增方法**

在 `quitApp` 之后 `on` 之前追加：
```typescript
    // Claude Code session
    getActiveSessions: () => ipcRenderer.invoke('companion:get-active-sessions'),
    focusTerminal: (pid: number) => ipcRenderer.invoke('companion:focus-terminal', pid),
    closeSessionView: () => ipcRenderer.invoke('companion:close-session-view'),
    // LLM Chat
    chatSend: (message: string) => ipcRenderer.invoke('companion:chat-send', message),
    onChatResponse: (callback: (data: { content: string; done: boolean; messageId: string }) => void) => {
      ipcRenderer.on('companion:chat-response', (_event, data) => callback(data))
    },
```

- [ ] **Step 3: 类型检查**

Run: `cd D:/desktop_pet/companion && ./node_modules/.bin/tsc --noEmit`
Expected: zero errors.

---

### Task 8: MiniClaudePanel — 桌宠下方消息面板

**Files:**
- Create: `renderer/components/MiniClaudePanel.tsx`

- [ ] **Step 1: 创建 MiniClaudePanel 组件**

```typescript
// renderer/components/MiniClaudePanel.tsx
import { useStore } from '../store'

const STATUS_LABELS: Record<string, string> = {
  sleep: '休眠',
  idle: '等待中',
  thinking: '思考中',
  typing: '输入中',
  working: '工作中',
  subagents: '子代理',
  success: '完成',
  error: '错误',
}

const STATUS_COLORS: Record<string, string> = {
  sleep: '#64748b', idle: '#94a3b8', thinking: '#facc15',
  typing: '#60a5fa', working: '#4ade80', subagents: '#c084fc',
  success: '#4ade80', error: '#f87171',
}

export default function MiniClaudePanel() {
  const showClaudePanel = useStore((s) => s.showClaudePanel)
  const sessionState = useStore((s) => s.sessionState)
  const selectedSessionPid = useStore((s) => s.selectedSessionPid)

  if (!showClaudePanel || !sessionState.sessionInfo) return null

  const si = sessionState.sessionInfo
  const statusColor = STATUS_COLORS[sessionState.status] ?? '#94a3b8'
  const statusLabel = STATUS_LABELS[sessionState.status] ?? sessionState.status

  const handleFocusTerminal = () => {
    if (selectedSessionPid !== null) {
      window.companionAPI?.focusTerminal(selectedSessionPid)
    }
  }

  const handleClose = () => {
    window.companionAPI?.closeSessionView()
  }

  return (
    <div className="mx-3 mb-2 bg-slate-900/90 border border-slate-700/50 rounded-xl overflow-hidden backdrop-blur-sm">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-slate-800/50 border-b border-slate-700/30">
        <div className="flex items-center gap-1.5">
          <div
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: statusColor }}
          />
          <span className="text-[10px] text-slate-400">Claude Code · {si.name}</span>
        </div>
        <div className="flex gap-1">
          <button
            onClick={handleFocusTerminal}
            className="text-[9px] px-2 py-0.5 bg-blue-800/50 border border-blue-600/30 text-blue-200 rounded hover:bg-blue-700/50 transition-colors"
          >
            终端
          </button>
          <button
            onClick={handleClose}
            className="text-[9px] px-1.5 py-0.5 border border-slate-600/30 text-slate-500 rounded hover:text-slate-300 hover:border-slate-500/50 transition-colors"
          >
            ✕ 退出
          </button>
        </div>
      </div>

      {/* Message */}
      <div className="px-3 py-2 min-h-[32px] max-h-[72px] overflow-y-auto">
        <p className="text-[10px] text-slate-300 leading-relaxed break-words">
          {sessionState.message || (
            <span style={{ color: statusColor }}>
              {sessionState.status === 'idle' ? '等待你的输入...' : `${statusLabel}...`}
            </span>
          )}
        </p>
      </div>

      {/* Status footer */}
      <div className="px-3 py-1 text-[8px] text-slate-600 border-t border-slate-800/50">
        状态: {statusLabel} · 工具: {sessionState.toolCallCount} · 子代理: {sessionState.subagentCount}
      </div>
    </div>
  )
}
```

- [ ] **Step 2: 类型检查**

Run: `cd D:/desktop_pet/companion && ./node_modules/.bin/tsc --noEmit`
Expected: zero errors.

---

### Task 9: ManagementPanel — 新增「对话」tab + 重命名「设置」

**Files:**
- Modify: `renderer/components/ManagementPanel.tsx`

- [ ] **Step 1: 修改 tab 类型和标签**

将 `const [tab, setTab] = useState<'state' | 'appearance' | 'backend'>('state')` 改为：
```typescript
const [tab, setTab] = useState<'state' | 'appearance' | 'chat' | 'backend'>('state')
```

将 tab 标签映射改为：
```typescript
{['state', 'appearance', 'chat', 'backend'].map((t) => (
  // ...
  {t === 'state' ? '状态' : t === 'appearance' ? '外观' : t === 'chat' ? '对话' : '设置'}
))}
```

- [ ] **Step 2: 新增对话 tab 的 UI 内容**

在 `{tab === 'appearance' && (` 之前插入：
```typescript
              {tab === 'chat' && (
                <ChatTab />
              )}
```

- [ ] **Step 3: 在文件末尾创建 ChatTab 内部组件**

在 ManagementPanel 函数之前添加：
```typescript
function ChatTab() {
  const chatMessages = useStore((s) => s.chatMessages)
  const addChatMessage = useStore((s) => s.addChatMessage)
  const updateChatMessage = useStore((s) => s.updateChatMessage)
  const clearChatMessages = useStore((s) => s.clearChatMessages)
  const petState = useStore((s) => s.petState)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [chatMessages])

  useEffect(() => {
    const api = window.companionAPI
    if (!api) return
    api.onChatResponse((data) => {
      updateChatMessage(data.messageId, data.content)
      setSending(false)
    })
  }, [updateChatMessage])

  const handleSend = async () => {
    const text = input.trim()
    if (!text || sending) return
    setInput('')
    setSending(true)
    const api = window.companionAPI
    if (!api) {
      // Dev mode — echo
      addChatMessage({ role: 'user', content: text })
      addChatMessage({ role: 'assistant', content: `[开发模式] 收到: ${text}`, streaming: false })
      setSending(false)
      return
    }
    addChatMessage({ role: 'user', content: text })
    const msgId = String(Date.now())
    addChatMessage({ role: 'assistant', content: '', streaming: true })
    await api.chatSend(text)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between mb-2">
        <span className="text-[10px] text-sky-400/60">
          与 AI 对话 · 当前: {petState.currentActivity || '未知'}
        </span>
        <button
          onClick={clearChatMessages}
          className="text-[9px] text-slate-600 hover:text-slate-400 transition-colors"
        >
          清空
        </button>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto mb-2 space-y-2 min-h-[160px] max-h-[280px]">
        {chatMessages.length === 0 && (
          <p className="text-[10px] text-slate-600 text-center mt-8">
            开始与 AI 对话吧
          </p>
        )}
        {chatMessages.map((m) => (
          <div key={m.id} className={`flex gap-1.5 ${m.role === 'user' ? 'justify-end' : ''}`}>
            {m.role === 'assistant' && (
              <div className="w-4 h-4 rounded-full bg-blue-800 flex items-center justify-center text-[7px] flex-shrink-0 mt-0.5">
                AI
              </div>
            )}
            <div
              className={`max-w-[85%] rounded-lg px-2 py-1 text-[10px] ${
                m.role === 'user'
                  ? 'bg-blue-700/40 text-slate-200'
                  : 'bg-slate-800/60 text-slate-300'
              }`}
            >
              {m.content || (m.streaming ? <span className="text-yellow-400 text-[9px]">思考中...</span> : '')}
            </div>
            {m.role === 'user' && (
              <div className="w-4 h-4 rounded-full bg-slate-600 flex items-center justify-center text-[7px] flex-shrink-0 mt-0.5">
                我
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Input */}
      <div className="flex gap-1.5">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="输入消息... (Enter 发送)"
          disabled={sending}
          className="flex-1 bg-slate-800 border border-slate-700 rounded-md px-2 py-1 text-[10px] text-slate-200 placeholder-slate-600 outline-none focus:border-sky-600/50 disabled:opacity-50"
        />
        <button
          onClick={handleSend}
          disabled={sending || !input.trim()}
          className="px-3 py-1 bg-sky-700/50 border border-sky-600/30 text-sky-200 text-[10px] rounded-md hover:bg-sky-700/70 disabled:opacity-40 transition-colors"
        >
          发送
        </button>
      </div>
    </div>
  )
}
```

在 ManagementPanel.tsx 顶部新增 import：
```typescript
import { useState, useEffect, useRef, useCallback } from 'react'
```

- [ ] **Step 2: 类型检查**

Run: `cd D:/desktop_pet/companion && ./node_modules/.bin/tsc --noEmit`
Expected: zero errors.

---

### Task 10: App.tsx — 集成 MiniClaudePanel + session IPC

**Files:**
- Modify: `renderer/App.tsx`

- [ ] **Step 1: 在顶部新增 import**

```typescript
import MiniClaudePanel from './components/MiniClaudePanel'
```

- [ ] **Step 2: 从 store 中读取新的 session 相关 state**

```typescript
  const setSessionState = useStore((s) => s.setSessionState)
  const setShowClaudePanel = useStore((s) => s.setShowClaudePanel)
  const setActiveSessions = useStore((s) => s.setActiveSessions)
  const setSelectedSessionPid = useStore((s) => s.setSelectedSessionPid)
  const setSessionMode = useStore((s) => s.setSessionMode)
```

- [ ] **Step 3: 在主 useEffect 中（在 `if (isManager) return` 之前）添加 session IPC 监听**

```typescript
    api.on('companion:session-update', (state: unknown) => {
      const s = state as SessionState
      setSessionState(s)
      if (s.sessionInfo) setSessionMode(true)
    })

    api.on('companion:active-sessions', (list: unknown) => {
      setActiveSessions(list as SessionInfo[])
    })

    api.on('companion:show-claude-panel', (show: unknown) => {
      setShowClaudePanel(!!show)
      if (show) {
        // Save the selected PID
        api.getActiveSessions().then((sessions) => {
          if (sessions.length > 0) {
            setSelectedSessionPid(sessions[sessions.length - 1].pid)
          }
        })
      } else {
        setSessionMode(false)
      }
    })
```

- [ ] **Step 4: 在 JSX 中的 PetAvatar 和 ChatBubble 之间插入 MiniClaudePanel**

```tsx
      {/* Pet avatar */}
      <div className="absolute bottom-8 left-0 right-0 flex justify-center pointer-events-none">
        <PetAvatar />
      </div>

      {/* Claude Code mini panel */}
      <div className="absolute bottom-0 left-0 right-0 z-10">
        <MiniClaudePanel />
      </div>

      {/* Chat bubbles */}
```

- [ ] **Step 5: 类型检查**

Run: `cd D:/desktop_pet/companion && ./node_modules/.bin/tsc --noEmit`
Expected: zero errors.

---

## Self-Review

### 1. Spec coverage
- Claude Code 优先模式 → Task 6 polls ClaudeWatcher, session IPC listener in Task 10
- 动画状态映射 (8 states) → Task 1 types + Task 4 SessionStateEngine detection + Task 6 pushes status as pet-anim-update
- 轮询策略 (2s meta / 500ms JSONL) → Task 5 ClaudeWatcher
- MiniClaudePanel + 两个按钮 → Task 8
- 对话 Tab → Task 9
- 右键菜单「Claude Code 会话」→ Task 6 step 5
- 多终端选择 → Task 6 step 7 (showSessionPicker)
- Store 扩展 → Task 2
- IPC 通道 (6 new) → Task 3 + Task 7
- 退出回退到活动监测 → Task 5 disconnect() + Task 10 show-claude-panel false

### 2. Placeholder scan
- No TBD/TODO/fill-in-later found
- All code steps include complete implementation

### 3. Type consistency
- `SessionState` interface defined in Task 1, used consistently in Tasks 2, 4, 5, 8, 10
- `SessionInfo` interface defined in Task 1, used in Tasks 5, 6, 8, 10
- `LlmChatMessage` defined in Task 1, used in Tasks 2, 9
- `HatchPetAction` extended in Task 1, new values used in Task 6
- IPC channel names consistent across Tasks 3, 6, 7, 10
