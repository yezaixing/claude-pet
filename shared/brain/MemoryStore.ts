export interface UserMemory {
  name: string
  preferences: string[]
  interactionFeedback: Record<string, 'liked' | 'disliked' | 'ignored'>
  frequentApps: { appName: string; count: number }[]
  firstSeen: number
  lastSeen: number
}

const DEFAULT_MEMORY: UserMemory = {
  name: '',
  preferences: [],
  interactionFeedback: {},
  frequentApps: [],
  firstSeen: Date.now(),
  lastSeen: Date.now(),
}

export class MemoryStore {
  private memory: UserMemory
  private savePath: string | null = null

  constructor() {
    this.memory = { ...DEFAULT_MEMORY, firstSeen: Date.now(), lastSeen: Date.now() }
  }

  getMemory(): UserMemory {
    return this.memory
  }

  recordInteraction(triggerType: string, feedback: 'liked' | 'disliked' | 'ignored'): void {
    this.memory.interactionFeedback[triggerType] = feedback
    this.memory.lastSeen = Date.now()
  }

  recordAppUsage(appName: string): void {
    const existing = this.memory.frequentApps.find(a => a.appName === appName)
    if (existing) {
      existing.count++
    } else {
      this.memory.frequentApps.push({ appName, count: 1 })
    }
    this.memory.frequentApps.sort((a, b) => b.count - a.count)
    this.memory.frequentApps = this.memory.frequentApps.slice(0, 20)
    this.memory.lastSeen = Date.now()
  }

  setUserName(name: string): void {
    this.memory.name = name
  }

  setPreference(pref: string): void {
    if (!this.memory.preferences.includes(pref)) {
      this.memory.preferences.push(pref)
    }
  }

  toJSON(): string {
    return JSON.stringify(this.memory, null, 2)
  }

  loadFromJSON(json: string): void {
    try {
      const parsed = JSON.parse(json)
      this.memory = { ...DEFAULT_MEMORY, ...parsed }
    } catch {
      // keep defaults
    }
  }

  setSavePath(path: string): void {
    this.savePath = path
  }

  getSavePath(): string | null {
    return this.savePath
  }
}
