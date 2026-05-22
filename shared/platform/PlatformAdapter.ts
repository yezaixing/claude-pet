import { PetConfig } from '../config/PetConfig'

export interface ActiveWindowInfo {
  appName: string
  windowTitle: string
  pid: number
}

export interface PlatformAdapter {
  getActiveWindow(): Promise<ActiveWindowInfo | null>
  getIdleTime(): Promise<number>
  speak(audioBase64: string): Promise<void>
  showNotification(title: string, body: string): Promise<void>
  getConfigPath(): Promise<string>
  readConfig(): Promise<PetConfig>
  writeConfig(config: Partial<PetConfig>): Promise<void>
}
