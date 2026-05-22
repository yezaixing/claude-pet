import { UserState } from './UserStateEngine'
import { SceneLabel, PetConfig } from '../config/PetConfig'

export enum TriggerType {
  RestCare = 'rest_care',
  MusicCompanion = 'music_companion',
  FlowCare = 'flow_care',
  AnxietyComfort = 'anxiety_comfort',
  LateNight = 'late_night',
  Proactive = 'proactive',
}

export interface InteractionDecision {
  shouldTrigger: boolean
  type: TriggerType | null
  message: string
}

interface CooldownEntry {
  lastTriggered: number
  lastDismissed: number
}

export class InteractionDecider {
  private cooldowns = new Map<TriggerType, CooldownEntry>()
  private lastState: SceneLabel | null = null
  private doNotDisturb = false
  private config: PetConfig
  private cooldownSameTypeMs: number
  private cooldownDismissedMs: number

  constructor(config: PetConfig) {
    this.config = config
    this.cooldownSameTypeMs = config.cooldownSameTypeMs
    this.cooldownDismissedMs = config.cooldownDismissedMs
  }

  decide(state: UserState, isFullscreen: boolean, currentHour: number): InteractionDecision {
    if (this.shouldSuppress(isFullscreen, currentHour)) {
      return { shouldTrigger: false, type: null, message: '' }
    }

    const decision = this.evaluateRules(state, currentHour)
    if (decision?.type && !this.isOnCooldown(decision.type)) {
      this.recordTrigger(decision.type)
      return decision
    }

    return { shouldTrigger: false, type: null, message: '' }
  }

  dismiss(type: TriggerType): void {
    const entry = this.cooldowns.get(type)
    if (entry) {
      entry.lastDismissed = Date.now()
    }
  }

  setDoNotDisturb(enabled: boolean): void {
    this.doNotDisturb = enabled
  }

  updateCooldowns(sameTypeMs: number, dismissedMs: number): void {
    this.cooldownSameTypeMs = sameTypeMs
    this.cooldownDismissedMs = dismissedMs
  }

  private shouldSuppress(isFullscreen: boolean, hour: number): boolean {
    if (this.doNotDisturb) return true
    if (isFullscreen) return true
    const qs = this.config.quietHoursStart
    const qe = this.config.quietHoursEnd
    if (qs !== qe && (hour >= qs || hour < qe)) return true
    return false
  }

  private evaluateRules(state: UserState, hour: number): InteractionDecision | null {
    const prevScene = this.lastState
    this.lastState = state.sceneLabel

    // Rule 1: AFK > 5 min after work
    if (state.sceneLabel === SceneLabel.Afk && prevScene === SceneLabel.DeepWork && state.duration >= this.config.afkThresholdMs) {
      return { shouldTrigger: true, type: TriggerType.RestCare, message: '休息一下吧？我陪你~' }
    }

    // Rule 2: Opened entertainment/music app
    if (state.sceneLabel === SceneLabel.Entertainment && prevScene !== SceneLabel.Entertainment) {
      return { shouldTrigger: true, type: TriggerType.MusicCompanion, message: '今天想听点什么？轻松的还是动感的？' }
    }

    // Rule 3: Deep work > 45 min
    if (state.sceneLabel === SceneLabel.DeepWork && state.duration >= this.config.deepWorkThresholdMs) {
      return { shouldTrigger: true, type: TriggerType.FlowCare, message: '已经专注好久啦，站起来喝口水吧' }
    }

    // Rule 4: Context switching
    if (state.sceneLabel === SceneLabel.ContextSwitching) {
      return { shouldTrigger: true, type: TriggerType.AnxietyComfort, message: '看起来有点忙乱呢，需要我帮你理清思路吗？' }
    }

    // Rule 5: Late night working (23:00-02:00)
    if (hour >= 23 || hour < 2) {
      if (state.sceneLabel === SceneLabel.DeepWork || state.sceneLabel === SceneLabel.CasualBrowsing) {
        return { shouldTrigger: true, type: TriggerType.LateNight, message: '这么晚还在努力呀，但要注意身体哦' }
      }
    }

    return null
  }

  private isOnCooldown(type: TriggerType): boolean {
    const entry = this.cooldowns.get(type)
    if (!entry) return false
    const now = Date.now()
    if (now - entry.lastTriggered < this.cooldownSameTypeMs) return true
    if (now - entry.lastDismissed < this.cooldownDismissedMs) return true
    return false
  }

  private recordTrigger(type: TriggerType): void {
    const entry = this.cooldowns.get(type) || { lastTriggered: 0, lastDismissed: 0 }
    entry.lastTriggered = Date.now()
    this.cooldowns.set(type, entry)
  }
}
