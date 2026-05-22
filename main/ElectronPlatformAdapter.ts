import { app, BrowserWindow, Notification, powerMonitor } from 'electron'
import * as fs from 'fs'
import * as path from 'path'
import { PlatformAdapter, ActiveWindowInfo } from '../shared/platform/PlatformAdapter'
import { PetConfig, DEFAULT_PET_CONFIG } from '../shared/config/PetConfig'

export class ElectronPlatformAdapter implements PlatformAdapter {
  private configPath: string

  constructor() {
    this.configPath = path.join(app.getPath('userData'), 'companion-config.json')
  }

  async getActiveWindow(): Promise<ActiveWindowInfo | null> {
    try {
      const activeWin = await import('active-win')
      const win = await activeWin.default()
      if (!win) return null
      return {
        appName: win.owner.name,
        windowTitle: win.title,
        pid: win.owner.processId,
      }
    } catch {
      return null
    }
  }

  async getIdleTime(): Promise<number> {
    try {
      return powerMonitor.getSystemIdleTime() * 1000
    } catch {
      return 0
    }
  }

  async speak(audioBase64: string): Promise<void> {
    // Send audio data to renderer for playback via Web Audio API
    const win = BrowserWindow.getAllWindows()[0]
    if (win) {
      win.webContents.send('companion:play-audio', audioBase64)
    }
  }

  async showNotification(title: string, body: string): Promise<void> {
    if (Notification.isSupported()) {
      new Notification({ title, body }).show()
    }
  }

  getConfigPath(): Promise<string> {
    return Promise.resolve(this.configPath)
  }

  async readConfig(): Promise<PetConfig> {
    try {
      if (fs.existsSync(this.configPath)) {
        const raw = fs.readFileSync(this.configPath, 'utf-8')
        return { ...DEFAULT_PET_CONFIG, ...JSON.parse(raw) }
      }
    } catch { /* fall through */ }
    return { ...DEFAULT_PET_CONFIG }
  }

  async writeConfig(config: Partial<PetConfig>): Promise<void> {
    const current = await this.readConfig()
    const merged = { ...current, ...config }
    fs.writeFileSync(this.configPath, JSON.stringify(merged, null, 2), 'utf-8')
  }
}
