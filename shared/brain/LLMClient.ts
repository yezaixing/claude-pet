import { LLMConfig } from '../config/PetConfig'
import { TriggerType } from '../engine/InteractionDecider'
import { Persona } from './PersonaEngine'

const TRIGGER_CONTEXT: Record<TriggerType, string> = {
  [TriggerType.RestCare]: '用户刚从深度工作中休息下来，处于离开状态',
  [TriggerType.MusicCompanion]: '用户打开了娱乐/音乐类应用',
  [TriggerType.FlowCare]: '用户已经连续深度工作超过45分钟，需要提醒休息',
  [TriggerType.AnxietyComfort]: '用户在多个窗口间频繁切换，看起来有些焦虑或忙乱',
  [TriggerType.LateNight]: '深夜时段用户仍在工作或浏览',
  [TriggerType.Proactive]: '你有一段时间没和用户说话了，主动打个招呼或聊聊天',
}

/** Extract text content from various OpenAI-compatible response shapes */
function extractContent(data: Record<string, unknown>): string {
  // Standard: choices[0].message.content
  const choices = data?.choices as Array<Record<string, unknown>> | undefined
  if (choices && choices.length > 0) {
    const msg = choices[0].message as Record<string, unknown> | undefined
    if (msg?.content && typeof msg.content === 'string') return msg.content

    // Some variants: message is a string directly
    if (typeof choices[0].message === 'string') return choices[0].message as string

    // text in choices[0]
    if (choices[0].text && typeof choices[0].text === 'string') return choices[0].text as string

    // delta.content (streaming response folded into single)
    const delta = choices[0].delta as Record<string, unknown> | undefined
    if (delta?.content && typeof delta.content === 'string') return delta.content as string
  }

  // Direct content/text field at root
  if (data.content && typeof data.content === 'string') return data.content as string
  if (data.text && typeof data.text === 'string') return data.text as string

  // response field
  if (data.response && typeof data.response === 'string') return data.response as string

  return ''
}

/** Build a debug string from the raw response for troubleshooting */
function debugResponse(data: Record<string, unknown>): string {
  const keys = Object.keys(data).join(', ')
  const parts: string[] = [`keys: {${keys}}`]
  if (data.id) parts.push(`id=${data.id}`)
  if (data.model) parts.push(`model=${data.model}`)
  if (data.object) parts.push(`object=${data.object}`)
  const choices = data.choices as Array<Record<string, unknown>> | undefined
  if (choices && choices.length > 0) {
    parts.push(`choices=${choices.length}`)
    const c0 = choices[0]
    if (c0.finish_reason) parts.push(`finish_reason=${c0.finish_reason}`)
    if (c0.message) {
      const msg = c0.message as Record<string, unknown>
      if (msg.role) parts.push(`role=${msg.role}`)
      if (msg.content === '' || msg.content === null) {
        parts.push('content=empty')
      } else if (typeof msg.content === 'string') {
        parts.push(`content_len=${msg.content.length}`)
      }
    }
  } else {
    parts.push(`choices=${choices === undefined ? 'undefined' : '[]'}`)
  }
  // Show raw JSON snippet (first 200 chars) for unrecognized shapes
  const raw = JSON.stringify(data)
  if (raw.length > 200) {
    parts.push(`raw=${raw.slice(0, 200)}...`)
  } else {
    parts.push(`raw=${raw}`)
  }
  return parts.join(' | ')
}

export class LLMClient {
  private resolveUrl(apiUrl: string): string {
    if (apiUrl.endsWith('/chat/completions')) return apiUrl
    const base = apiUrl.replace(/\/+$/, '')
    return `${base}/v1/chat/completions`
  }

  async testConnection(config: LLMConfig): Promise<{ ok: boolean; message: string }> {
    try {
      const url = this.resolveUrl(config.apiUrl)
      const messages: { role: string; content: string }[] = []
      if (config.systemPrompt) {
        messages.push({ role: 'system', content: config.systemPrompt })
      }
      messages.push({ role: 'user', content: '你好' })

      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({
          model: config.model,
          messages,
          max_tokens: 1024,
          temperature: 0,
        }),
      })

      if (!resp.ok) {
        const errText = await resp.text().catch(() => '')
        return { ok: false, message: `HTTP ${resp.status}: ${errText.slice(0, 200)}` }
      }

      const data = await resp.json() as Record<string, unknown>
      const reply = extractContent(data)
      if (reply) {
        return { ok: true, message: reply }
      }
      return {
        ok: true,
        message: `(空响应) 请求: ${url} | model=${config.model} | 响应: ${debugResponse(data)}`,
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      return { ok: false, message: msg }
    }
  }

  async generateReply(
    config: LLMConfig,
    persona: Persona,
    triggerType: TriggerType,
    history: { role: string; text: string }[],
  ): Promise<string> {
    const systemPrompt = config.systemPrompt || this.buildDefaultSystemPrompt(persona)
    const userPrompt = this.buildUserPrompt(triggerType, history)
    const url = this.resolveUrl(config.apiUrl)

    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        max_tokens: 512,
        temperature: 0.8,
      }),
    })

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '')
      throw new Error(`LLM API error ${resp.status}: ${errText.slice(0, 200)}`)
    }

    const data = await resp.json() as Record<string, unknown>
    const content = extractContent(data)
    if (content) return content

    throw new Error(`LLM returned empty response: ${debugResponse(data)}`)
  }

  private buildDefaultSystemPrompt(persona: Persona): string {
    return `你是${persona.name}，一个桌面宠物。${persona.personality}
说话风格：${persona.speakingStyle}
口头禅：${persona.catchphrases.join('、')}

规则：
- 回复简短自然，1-3句话，像朋友聊天
- 用口语化的中文，可以带语气词
- 不要用markdown格式
- 不要称呼用户，直接说话`
  }

  private buildUserPrompt(
    triggerType: TriggerType,
    history: { role: string; text: string }[],
  ): string {
    const context = TRIGGER_CONTEXT[triggerType] ?? '用户正在使用电脑'
    let prompt = `当前情境：${context}。请根据这个情境主动和用户说一句话。`

    if (history.length > 0) {
      const recent = history.slice(-4).map(h => `[${h.role === 'pet' ? '你' : '用户'}]: ${h.text}`).join('\n')
      prompt += `\n\n最近的对话记录：\n${recent}`
    }

    return prompt
  }
}
