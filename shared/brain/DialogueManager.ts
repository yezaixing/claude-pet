import { TriggerType } from '../engine/InteractionDecider'
import { PersonaEngine } from './PersonaEngine'
import { LLMClient } from './LLMClient'
import { LLMConfig } from '../config/PetConfig'

export interface DialogueEntry {
  role: 'pet' | 'user'
  text: string
  timestamp: number
  triggerType?: TriggerType
}

export interface DialogueContext {
  history: DialogueEntry[]
  activeTrigger: TriggerType | null
}

export class DialogueManager {
  private context: DialogueContext = { history: [], activeTrigger: null }
  private persona: PersonaEngine
  private llmClient: LLMClient
  private llmConfig: LLMConfig | null = null

  constructor(persona: PersonaEngine, llmConfig?: LLMConfig) {
    this.persona = persona
    this.llmClient = new LLMClient()
    if (llmConfig) this.llmConfig = llmConfig
  }

  setLLMConfig(config: LLMConfig): void {
    this.llmConfig = config
  }

  /** Build a reply — LLM if configured, otherwise template-based */
  async generateReply(triggerType: TriggerType, baseMessage: string): Promise<string> {
    let reply: string

    if (this.llmConfig?.enabled && this.llmConfig.apiKey) {
      try {
        const history = this.context.history.map(e => ({ role: e.role, text: e.text }))
        reply = await this.llmClient.generateReply(
          this.llmConfig,
          this.persona.getPersona(),
          triggerType,
          history,
        )
        if (!reply) throw new Error('Empty LLM response')
      } catch (err) {
        // Fall back to template on any LLM error
        reply = this.persona.personalize(baseMessage)
      }
    } else {
      reply = this.persona.personalize(baseMessage)
    }

    this.addEntry('pet', reply, triggerType)
    this.context.activeTrigger = triggerType
    return reply
  }

  addUserReply(text: string): void {
    this.addEntry('user', text)
  }

  getContext(): DialogueContext {
    return this.context
  }

  clearActiveTrigger(): void {
    this.context.activeTrigger = null
  }

  /** LLM-driven free chat — decide whether to speak and what to say based on current activity */
  async generateFreeChat(activityDescription: string, durationMs: number, activityScore: number): Promise<{ shouldSpeak: boolean; message: string }> {
    if (!this.llmConfig?.enabled || !this.llmConfig.apiKey) {
      return { shouldSpeak: false, message: '' }
    }

    try {
      const persona = this.persona.getPersona()
      const systemPrompt = this.llmConfig.systemPrompt || `你是${persona.name}，一个桌面宠物。${persona.personality}\n说话风格：${persona.speakingStyle}`
      const mins = Math.round(durationMs / 60000)

      const historyBlock = this.context.history.length > 0
        ? '\n最近对话：\n' + this.context.history.slice(-4).map(h => `[${h.role === 'pet' ? '你' : '用户'}]: ${h.text}`).join('\n')
        : ''

      const userPrompt = `用户当前状态：
- 正在做什么：${activityDescription}
- 持续时间：${mins} 分钟
- 活跃度：${activityScore}/100
${historyBlock}

请决定是否主动和用户说话。回复 JSON 格式（只返回 JSON，不要任何其他文字）：
{"shouldSpeak": true/false, "message": "要说的话"}

如果说话，内容自然随意，结合用户当前做的事，1-3句话，像朋友随口聊天。
如果觉得现在不适合说话（比如活跃度太低或用户在忙），shouldSpeak 设为 false。`

      const baseUrl = this.llmConfig.apiUrl.endsWith('/chat/completions')
        ? this.llmConfig.apiUrl
        : this.llmConfig.apiUrl.replace(/\/+$/, '') + '/v1/chat/completions'

      const resp = await fetch(baseUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.llmConfig.apiKey}`,
        },
        body: JSON.stringify({
          model: this.llmConfig.model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          max_tokens: 256,
          temperature: 0.9,
        }),
      })

      if (!resp.ok) return { shouldSpeak: false, message: '' }

      const data = await resp.json() as Record<string, unknown>
      const raw = this.extractResponseContent(data)
      if (!raw) return { shouldSpeak: false, message: '' }

      // Parse JSON from LLM response
      const jsonMatch = raw.match(/\{[\s\S]*\}/)
      if (!jsonMatch) return { shouldSpeak: false, message: '' }

      const parsed = JSON.parse(jsonMatch[0])
      if (parsed.shouldSpeak && typeof parsed.message === 'string' && parsed.message.trim()) {
        const message = parsed.message.trim()
        this.addEntry('pet', message, undefined)
        return { shouldSpeak: true, message }
      }

      return { shouldSpeak: false, message: '' }
    } catch {
      return { shouldSpeak: false, message: '' }
    }
  }

  private extractResponseContent(data: Record<string, unknown>): string {
    const choices = data?.choices as Array<Record<string, unknown>> | undefined
    if (choices && choices.length > 0) {
      const msg = choices[0].message as Record<string, unknown> | undefined
      if (msg?.content && typeof msg.content === 'string') return msg.content
      if (typeof choices[0].message === 'string') return choices[0].message as string
      if (choices[0].text && typeof choices[0].text === 'string') return choices[0].text as string
    }
    if (data.content && typeof data.content === 'string') return data.content as string
    if (data.text && typeof data.text === 'string') return data.text as string
    if (data.response && typeof data.response === 'string') return data.response as string
    return ''
  }

  private addEntry(role: 'pet' | 'user', text: string, triggerType?: TriggerType): void {
    this.context.history.push({ role, text, timestamp: Date.now(), triggerType })
    if (this.context.history.length > 50) {
      this.context.history = this.context.history.slice(-50)
    }
  }
}
