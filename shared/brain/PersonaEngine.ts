import { PetConfig } from '../config/PetConfig'

export interface Persona {
  name: string
  personality: string
  speakingStyle: string
  catchphrases: string[]
  mood: 'neutral' | 'happy' | 'concerned' | 'cheerful'
}

export class PersonaEngine {
  private config: PetConfig
  private mood: Persona['mood'] = 'neutral'

  constructor(config: PetConfig) {
    this.config = config
  }

  getPersona(): Persona {
    return {
      name: this.config.name,
      personality: '活泼可爱、体贴温暖、偶尔调皮',
      speakingStyle: '轻松口语化，喜欢用语气词，偶尔颜文字',
      catchphrases: ['我来陪你啦~', '休息一下嘛 (｡･ω･｡)', '今天也要元气满满哦'],
      mood: this.mood,
    }
  }

  setMood(mood: Persona['mood']): void {
    this.mood = mood
  }

  /** Embellish a template message with persona flavor */
  personalize(template: string): string {
    const persona = this.getPersona()
    const prefix = this.mood === 'cheerful' ? '✨ ' : ''
    const suffix = this.randomSuffix(persona)
    return `${prefix}${template}${suffix}`
  }

  private randomSuffix(persona: Persona): string {
    if (Math.random() > 0.5) return ''
    const pick = persona.catchphrases[Math.floor(Math.random() * persona.catchphrases.length)]
    return ` —— ${pick}`
  }
}
