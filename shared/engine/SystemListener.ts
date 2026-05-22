export enum AppCategory {
  Work = 'work',
  Entertainment = 'entertainment',
  Social = 'social',
  System = 'system',
  Other = 'other',
}

export interface UserEvent {
  timestamp: number
  appName: string
  windowTitle: string
  category: AppCategory
  idleMs: number
}

export interface SystemListenerConfig {
  pollIntervalMs: number
  historyWindowMs: number
}
