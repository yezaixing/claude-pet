import { SceneLabel } from '../config/PetConfig'
import { UserEvent, AppCategory } from './SystemListener'

export interface UserState {
  activityScore: number        // 0-100
  sceneLabel: SceneLabel
  duration: number             // ms — current activity duration
  activeAppCategory: AppCategory
  currentActivity: string      // LLM-generated activity description
  activityStartedAt: number    // timestamp when current activity started
}

// ---- configurable classification table ----
const CATEGORY_MAP: Record<string, AppCategory> = {
  // Work
  code: AppCategory.Work, idea: AppCategory.Work, terminal: AppCategory.Work,
  notion: AppCategory.Work, excel: AppCategory.Work, word: AppCategory.Work,
  powerpoint: AppCategory.Work, vscode: AppCategory.Work, obsidian: AppCategory.Work,
  figma: AppCategory.Work, cursor: AppCategory.Work, webstorm: AppCategory.Work,
  clion: AppCategory.Work, pycharm: AppCategory.Work, sublime: AppCategory.Work,
  atom: AppCategory.Work, gvim: AppCategory.Work,
  // Entertainment
  spotify: AppCategory.Entertainment, netflix: AppCategory.Entertainment,
  steam: AppCategory.Entertainment, netease: AppCategory.Entertainment,
  game: AppCategory.Entertainment,
  // Social
  wechat: AppCategory.Social, discord: AppCategory.Social, telegram: AppCategory.Social,
  slack: AppCategory.Social, qq: AppCategory.Social, dingtalk: AppCategory.Social,
  teams: AppCategory.Social,
  // System
  explorer: AppCategory.System, finder: AppCategory.System,
}

function classifyApp(appName: string): AppCategory {
  const lower = appName.toLowerCase()
  for (const [key, category] of Object.entries(CATEGORY_MAP)) {
    if (lower.includes(key)) return category
  }
  return AppCategory.Other
}

export class UserStateEngine {
  computeState(events: UserEvent[], now: number): UserState {
    if (events.length === 0) {
      return { activityScore: 0, sceneLabel: SceneLabel.Afk, duration: 0, activeAppCategory: AppCategory.Other, currentActivity: '未知', activityStartedAt: now }
    }

    const recentEvents = events.filter(e => now - e.timestamp < 5 * 60 * 1000)
    const lastEvent = events[events.length - 1]

    // activity score: based on idle time and switch frequency
    const idleRatio = Math.min(lastEvent.idleMs / 60_000, 1)
    const switchCount = this.countSwitches(events, now, 5 * 60 * 1000)
    const switchScore = Math.min(switchCount / 10, 1)
    const activityScore = Math.round((1 - idleRatio * 0.7) * 100 - switchScore * 20)

    // scene label
    const sceneLabel = this.determineScene(events, now, lastEvent)

    // duration of current scene
    const duration = this.computeSceneDuration(events, now, sceneLabel)

    return {
      activityScore: Math.max(0, Math.min(100, activityScore)),
      sceneLabel,
      duration,
      activeAppCategory: classifyApp(lastEvent.appName),
      currentActivity: lastEvent.appName,
      activityStartedAt: 0,
    }
  }

  private countSwitches(events: UserEvent[], now: number, windowMs: number): number {
    let count = 0
    const threshold = now - windowMs
    for (let i = 1; i < events.length; i++) {
      if (events[i].timestamp < threshold) continue
      if (events[i].appName !== events[i - 1].appName) count++
    }
    return count
  }

  private determineScene(events: UserEvent[], now: number, last: UserEvent): SceneLabel {
    const afkThresholdMs = 5 * 60 * 1000
    if (last.idleMs >= afkThresholdMs) return SceneLabel.Afk

    const switches5m = this.countSwitches(events, now, 5 * 60 * 1000)
    if (switches5m > 6) return SceneLabel.ContextSwitching

    const category = classifyApp(last.appName)
    if (category === AppCategory.Entertainment) return SceneLabel.Entertainment

    // deep work: work app for > 20 min with few switches
    const deepWorkEvents = events.filter(
      e => now - e.timestamp < 20 * 60 * 1000 && classifyApp(e.appName) === AppCategory.Work
    )
    if (category === AppCategory.Work && deepWorkEvents.length > 0) return SceneLabel.DeepWork

    return SceneLabel.CasualBrowsing
  }

  private computeSceneDuration(events: UserEvent[], now: number, scene: SceneLabel): number {
    let start = now
    for (let i = events.length - 1; i >= 0; i--) {
      const s = this.determineScene(events.slice(0, i + 1), events[i].timestamp, events[i])
      if (s !== scene) break
      start = events[i].timestamp
    }
    return now - start
  }
}
