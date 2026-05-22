import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('companionAPI', {
  // Audio
  onPlayAudio: (callback: (base64: string) => void) => {
    ipcRenderer.on('companion:play-audio', (_event, base64: string) => callback(base64))
  },

  // Window info
  getActiveWindow: () => ipcRenderer.invoke('companion:get-active-window'),
  getIdleTime: () => ipcRenderer.invoke('companion:get-idle-time'),
  getState: () => ipcRenderer.invoke('companion:get-state'),

  // Config
  getConfig: () => ipcRenderer.invoke('companion:get-config'),
  saveConfig: (config: Record<string, unknown>) =>
    ipcRenderer.invoke('companion:save-config', config),

  // Interaction
  sendFeedback: (type: string, feedback: string) =>
    ipcRenderer.invoke('companion:feedback', type, feedback),
  dismissDialog: (type: string) => ipcRenderer.invoke('companion:dismiss', type),

  // Window drag
  onWindowMove: (dx: number, dy: number) => {
    ipcRenderer.send('companion:window-move', dx, dy)
  },

  // Python backend
  getPythonStatus: () => ipcRenderer.invoke('companion:python-status'),
  startPython: () => ipcRenderer.invoke('companion:python-start'),
  stopPython: () => ipcRenderer.invoke('companion:python-stop'),

  // LLM
  testLLM: (config: Record<string, unknown>) =>
    ipcRenderer.invoke('companion:llm-test', config),

  // Context menu
  showContextMenu: () => {
    ipcRenderer.send('companion:show-context-menu')
  },
  setMousePassthrough: (ignore: boolean) => {
    ipcRenderer.send('companion:set-mouse-passthrough', ignore)
  },

  // Pet animation
  setPetAnim: (anim: string) => ipcRenderer.invoke('companion:set-pet-anim', anim),

  // Quit app
  quitApp: () => ipcRenderer.send('companion:quit'),

  // Claude Code session
  getActiveSessions: () => ipcRenderer.invoke('companion:get-active-sessions'),
  focusTerminal: (pid: number) => ipcRenderer.invoke('companion:focus-terminal', pid),
  closeSessionView: () => ipcRenderer.invoke('companion:close-session-view'),
  // TTS
  fetchTtsCharacters: (ttsApiUrl: string) => ipcRenderer.invoke('companion:fetch-tts-characters', ttsApiUrl),
  // LLM Chat
  chatSend: (message: string, messageId: string, history: Array<{ role: string; content: string }>) =>
    ipcRenderer.invoke('companion:chat-send', message, messageId, history),
  onChatResponse: (callback: (data: { content: string; done: boolean; messageId: string }) => void) => {
    ipcRenderer.on('companion:chat-response', (_event, data) => callback(data))
  },

  // Event listener
  on: (channel: string, callback: (...args: unknown[]) => void) => {
    const validChannels = [
      'companion:play-audio',
      'companion:state-update',
      'companion:trigger-dialogue',
      'companion:python-log',
      'companion:open-panel',
      'companion:config-update',
      'companion:pet-anim-update',
      'companion:session-update',
      'companion:active-sessions',
      'companion:show-claude-panel',
      'companion:chat-response',
    ]
    if (validChannels.includes(channel)) {
      ipcRenderer.on(channel, (_event, ...args) => callback(...args))
    }
  },
})
