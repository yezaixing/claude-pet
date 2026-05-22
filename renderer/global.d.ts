interface CompanionAPI {
  onPlayAudio: (callback: (base64: string) => void) => void
  getActiveWindow: () => Promise<{ appName: string; windowTitle: string; pid: number } | null>
  getIdleTime: () => Promise<number>
  getState: () => Promise<{
    activityScore: number
    sceneLabel: string
    duration: number
    activeAppCategory: string
    currentActivity: string
    activityStartedAt: number
  } | null>
  getConfig: () => Promise<Record<string, unknown>>
  saveConfig: (config: Record<string, unknown>) => Promise<void>
  sendFeedback: (type: string, feedback: string) => Promise<void>
  dismissDialog: (type: string) => Promise<void>
  onWindowMove: (dx: number, dy: number) => void
  getPythonStatus: () => Promise<string>
  startPython: () => Promise<boolean>
  stopPython: () => Promise<boolean>
  testLLM: (config: Record<string, unknown>) => Promise<{ ok: boolean; message: string }>
  showContextMenu: () => void
  setMousePassthrough: (ignore: boolean) => void
  setPetAnim: (anim: string) => Promise<void>
  quitApp: () => void
  // Claude Code session
  getActiveSessions: () => Promise<{ pid: number; sessionId: string; cwd: string; name: string; status: string; startedAt: number }[]>
  focusTerminal: (pid: number) => Promise<void>
  closeSessionView: () => Promise<void>
  // TTS
  fetchTtsCharacters: (ttsApiUrl: string) => Promise<{ ok: boolean; error?: string; data: Record<string, string[]> | null }>
  // LLM Chat
  chatSend: (message: string, messageId: string, history: Array<{ role: string; content: string }>) => Promise<void>
  onChatResponse: (callback: (data: { content: string; done: boolean; messageId: string }) => void) => void
  on: (channel: string, callback: (...args: unknown[]) => void) => void
}

interface Window {
  companionAPI: CompanionAPI
}
