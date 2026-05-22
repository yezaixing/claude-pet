import { PetConfig } from '../shared/config/PetConfig'

export class TTSManager {
  private config: PetConfig

  constructor(config: PetConfig) {
    this.config = config
  }

  async speak(text: string): Promise<void> {
    try {
      const response = await fetch(this.config.ttsApiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          character: this.config.character,
          emotion: this.config.emotion,
          text,
          text_language: 'zh',
          format: 'WAV',
        }),
      })

      if (!response.ok) {
        console.error(`[TTS] API error: ${response.status}`)
        return
      }

      const audioBuffer = await response.arrayBuffer()
      const base64 = Buffer.from(audioBuffer).toString('base64')
      return this.playBase64(base64)
    } catch (err) {
      console.error('[TTS] fetch failed:', err)
    }
  }

  /** Override for testing — play via Electron audio */
  private async playBase64(_base64: string): Promise<void> {
    // Audio playback is triggered from renderer via IPC
    // The base64 data will be sent to the renderer process
  }

  /** Generate base64 audio data for renderer playback */
  updateConfig(config: PetConfig): void {
    this.config = config
  }

  async generateAudio(text: string): Promise<string | null> {
    if (!this.config.ttsEnabled) return null
    try {
      const response = await fetch(this.config.ttsApiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          character: this.config.character,
          emotion: this.config.emotion,
          text,
          text_language: 'zh',
          format: 'WAV',
        }),
      })

      if (!response.ok) return null

      const audioBuffer = await response.arrayBuffer()
      return Buffer.from(audioBuffer).toString('base64')
    } catch (err) {
      console.error('[TTS] generate failed:', err)
      return null
    }
  }
}
