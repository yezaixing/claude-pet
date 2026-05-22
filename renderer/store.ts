import { create } from 'zustand'

import type { HatchPetAction, PetAppearance, AppearanceType, SessionState, SessionInfo, LlmChatMessage } from '../shared/config/PetConfig'

export type PetAnimation = HatchPetAction

export interface PetState {
  sceneLabel: string
  activityScore: number
  duration: number
  activeAppCategory: string
  currentActivity: string
  activityStartedAt: number
}

export interface ChatMessage {
  id: string
  text: string
  triggerType: string
  timestamp: number
  feedback?: 'liked' | 'disliked' | 'ignored'
  displayed: boolean
}

interface AppStore {
  petAnim: PetAnimation
  setPetAnim: (anim: PetAnimation) => void
  petState: PetState
  setPetState: (state: PetState) => void
  messages: ChatMessage[]
  addMessage: (msg: Omit<ChatMessage, 'id' | 'timestamp' | 'displayed'>) => string
  markFeedback: (id: string, feedback: 'liked' | 'disliked' | 'ignored') => void
  panelOpen: boolean
  togglePanel: () => void
  appearance: PetAppearance
  setAppearance: (a: PetAppearance) => void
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
  addChatMessage: (msg: Omit<LlmChatMessage, 'id' | 'timestamp'>) => string
  updateChatMessage: (id: string, content: string) => void
  clearChatMessages: () => void
}

let msgId = 0

export const useStore = create<AppStore>((set) => ({
  petAnim: 'idle',
  setPetAnim: (anim) => set({ petAnim: anim }),

  petState: {
    sceneLabel: 'casual_browsing',
    activityScore: 50,
    duration: 0,
    activeAppCategory: 'other',
    currentActivity: '未知',
    activityStartedAt: 0,
  },
  setPetState: (state) => set({ petState: state }),

  messages: [],
  addMessage: (msg) => {
    const id = String(++msgId)
    const message: ChatMessage = { ...msg, id, timestamp: Date.now(), displayed: false }
    set((s) => ({ messages: [...s.messages, message] }))
    return id
  },
  markFeedback: (id, feedback) =>
    set((s) => ({
      messages: s.messages.map((m) => (m.id === id ? { ...m, feedback } : m)),
    })),

  panelOpen: false,
  togglePanel: () => set((s) => ({ panelOpen: !s.panelOpen })),

  appearance: { type: 'spritesheet' as AppearanceType, value: 'pets/Clawd/spritesheet.webp', scale: 1 },
  setAppearance: (a) => set({ appearance: a }),

  // --- Claude Code session ---
  sessionMode: false,
  setSessionMode: (v) => set({ sessionMode: v }),

  sessionState: { status: 'sleep', message: '', recentMessages: [], toolCallCount: 0, subagentCount: 0, sessionInfo: null },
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
    const id = String(++msgId)
    const message: LlmChatMessage = { ...msg, id, timestamp: Date.now() }
    set((s) => ({ chatMessages: [...s.chatMessages, message] }))
    return id
  },
  updateChatMessage: (id, content) =>
    set((s) => ({
      chatMessages: s.chatMessages.map((m) => (m.id === id ? { ...m, content, streaming: false } : m)),
    })),
  clearChatMessages: () => set({ chatMessages: [] }),
}))
