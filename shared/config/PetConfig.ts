export enum SceneLabel {
  DeepWork = 'deep_work',
  CasualBrowsing = 'casual_browsing',
  Entertainment = 'entertainment',
  Afk = 'afk',
  ContextSwitching = 'context_switching',
}

export type AppearanceType = 'emoji' | 'image' | 'gif' | 'spritesheet'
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

export interface EmotionAppearance {
  type: AppearanceType
  value: string
  scale: number
}

export interface PetAppearance {
  type: AppearanceType
  value: string
  scale: number
  emotions?: Partial<Record<HatchPetAction, EmotionAppearance>>
}

export interface AppearancePreset {
  id: string
  displayName: string
  description?: string
  appearance: PetAppearance
  builtIn?: boolean
}

export interface LLMConfig {
  enabled: boolean
  apiUrl: string
  apiKey: string
  model: string
  systemPrompt: string
}

export type Frequency = 'low' | 'medium' | 'high'

export interface FrequencyCooldowns {
  cooldownSameTypeMs: number
  cooldownDismissedMs: number
  proactiveIntervalMs: number
}

export const FREQUENCY_COOLDOWNS: Record<Frequency, FrequencyCooldowns> = {
  low:    { cooldownSameTypeMs: 30 * 60 * 1000, cooldownDismissedMs: 60 * 60 * 1000, proactiveIntervalMs: 30 * 60 * 1000 },
  medium: { cooldownSameTypeMs: 15 * 60 * 1000, cooldownDismissedMs: 30 * 60 * 1000, proactiveIntervalMs: 15 * 60 * 1000 },
  high:   { cooldownSameTypeMs:  5 * 60 * 1000, cooldownDismissedMs: 10 * 60 * 1000, proactiveIntervalMs:  5 * 60 * 1000 },
}

export function resolveCooldowns(freq: Frequency): FrequencyCooldowns {
  return FREQUENCY_COOLDOWNS[freq]
}

export interface PetConfig {
  name: string
  character: string
  emotion: string
  appearance: PetAppearance
  customAppearancePresets?: AppearancePreset[]
  ttsEnabled: boolean
  ttsApiUrl: string
  gsviPath: string
  llm: LLMConfig
  pollIntervalMs: number
  eventHistoryWindowMs: number
  deepWorkThresholdMs: number
  afkThresholdMs: number
  contextSwitchWindowMs: number
  contextSwitchCount: number
  frequency: Frequency
  proactiveIntervalMs: number
  llmFreeChatIntervalMs: number
  bubbleAutoDismissMs: number
  cooldownSameTypeMs: number
  cooldownDismissedMs: number
  doNotDisturbApps: string[]
  quietHoursStart: number
  quietHoursEnd: number
}

export const DEFAULT_PET_CONFIG: PetConfig = {
  name: 'Clawd',
  character: 'Clawd',
  emotion: 'default',
  appearance: { type: 'spritesheet', value: 'pets/Clawd/spritesheet.webp', scale: 1 },
  ttsEnabled: false,
  ttsApiUrl: 'http://127.0.0.1:5000/tts',
  gsviPath: '',
  llm: { enabled: false, apiUrl: 'https://api.deepseek.com', apiKey: '', model: 'deepseek-chat', systemPrompt: '' },
  pollIntervalMs: 5000,
  eventHistoryWindowMs: 30 * 60 * 1000,
  deepWorkThresholdMs: 45 * 60 * 1000,
  afkThresholdMs: 5 * 60 * 1000,
  contextSwitchWindowMs: 5 * 60 * 1000,
  contextSwitchCount: 6,
  frequency: 'medium',
  proactiveIntervalMs: 15 * 60 * 1000,
  llmFreeChatIntervalMs: 0,
  bubbleAutoDismissMs: 20000,
  cooldownSameTypeMs: 15 * 60 * 1000,
  cooldownDismissedMs: 30 * 60 * 1000,
  doNotDisturbApps: ['zoom', 'teams', 'meet', 'obs'],
  quietHoursStart: 23,
  quietHoursEnd: 7,
}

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

export interface RecentMessage {
  type: string
  message: string
  toolName?: string
  timestamp: number
}

export interface SessionState {
  status: ClaudeSessionStatus
  message: string
  recentMessages: RecentMessage[]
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
