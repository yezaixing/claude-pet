import { LLMConfig } from '../config/PetConfig'

/** Extract text content from various OpenAI-compatible response shapes */
function extractContent(data: Record<string, unknown>): string {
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

function resolveUrl(apiUrl: string): string {
  if (apiUrl.endsWith('/chat/completions')) return apiUrl
  const base = apiUrl.replace(/\/+$/, '')
  return `${base}/v1/chat/completions`
}

const ACTIVITY_SYSTEM_PROMPT = `你是一个桌面宠物，正在观察用户的行为。
根据用户当前使用的应用和窗口标题，用一句简短的描述（10字以内）说出用户在做什么。
只输出描述，不要加任何标点或额外文字。

示例：
- 输入：Visual Studio Code / app.ts — MyApp → 输出：正在写代码
- 输入：Google Chrome / YouTube - 猫咪视频 → 输出：正在看视频
- 输入：Netflix / 甄嬛传 第3集 → 输出：正在追剧
- 输入：Spotify → 输出：正在听音乐
- 输入：文件资源管理器 → 输出：正在整理文件`

export class ActivityAnalyzer {
  /** Generate a natural-language activity description */
  async analyze(config: LLMConfig, appName: string, windowTitle: string): Promise<string> {
    if (!config.enabled || !config.apiKey) {
      return this.fallback(appName)
    }

    try {
      const url = resolveUrl(config.apiUrl)
      const userPrompt = `当前应用：${appName}，窗口标题：${windowTitle}`

      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({
          model: config.model,
          messages: [
            { role: 'system', content: ACTIVITY_SYSTEM_PROMPT },
            { role: 'user', content: userPrompt },
          ],
          max_tokens: 32,
          temperature: 0.3,
        }),
      })

      if (!resp.ok) return this.fallback(appName)

      const data = await resp.json() as Record<string, unknown>
      const content = extractContent(data)
      return content ? content.trim().slice(0, 20) : this.fallback(appName)
    } catch {
      return this.fallback(appName)
    }
  }

  private fallback(appName: string): string {
    return `正在使用 ${appName}`
  }
}
