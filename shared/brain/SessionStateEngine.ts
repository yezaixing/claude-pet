import type { SessionState, ClaudeSessionStatus } from '../config/PetConfig'

export interface SessionEvent {
  type: 'thinking' | 'typing' | 'tool_use' | 'subagent_spawn' | 'error' | 'text'
  message: string
  toolName?: string
  timestamp: number
}

export class SessionStateEngine {
  private lastPosition = 0
  private events: SessionEvent[] = []
  private toolCallCount = 0
  private subagentCount = 0
  private currentStatus: ClaudeSessionStatus = 'sleep'

  reset(): void {
    this.lastPosition = 0
    this.events = []
    this.toolCallCount = 0
    this.subagentCount = 0
    this.currentStatus = 'sleep'
  }

  setSessionStart(): void {
    this.currentStatus = 'idle'
  }

  getRecentEvents(): SessionEvent[] {
    return this.events.slice(-30)
  }

  getState(): { status: ClaudeSessionStatus; message: string; recentMessages: { type: string; message: string; toolName?: string; timestamp: number }[]; toolCallCount: number; subagentCount: number } {
    const recent = this.events.slice(-30)
    return {
      status: this.currentStatus,
      message: this.events.length > 0 ? this.events[this.events.length - 1].message : '',
      recentMessages: recent.map(e => ({ type: e.type, message: e.message, toolName: e.toolName, timestamp: e.timestamp })),
      toolCallCount: this.toolCallCount,
      subagentCount: this.subagentCount,
    }
  }

  /**
   * Feed new lines from the JSONL file. Returns the number of new events parsed.
   */
  feedLines(lines: string[]): number {
    let count = 0
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed) continue
      try {
        const parsed = JSON.parse(trimmed)
        const event = this.parseEvent(parsed)
        if (event) {
          this.events.push(event)
          this.applyEvent(event)
          count++
        }
      } catch { /* skip malformed lines */ }
    }
    return count
  }

  private parseEvent(entry: Record<string, unknown>): SessionEvent | null {
    const type = entry.type as string

    // assistant message
    if (type === 'assistant') {
      const message = entry.message as Record<string, unknown> | undefined
      if (!message?.content || !Array.isArray(message.content)) return null
      const blocks = message.content as Array<Record<string, unknown>>

      // Check for tool_use blocks first (highest priority — indicates working)
      for (const block of blocks) {
        if (block.type === 'tool_use') {
          const toolName = String(block.name ?? '')
          const input = block.input as Record<string, unknown> | undefined
          // Subagent detection
          if (toolName === 'Agent' && input?.subagent_type) {
            return {
              type: 'subagent_spawn',
              message: `子代理: ${String(input.subagent_type)} — ${String(input.description ?? '').slice(0, 80)}`,
              toolName: 'Agent',
              timestamp: Date.now(),
            }
          }
          return {
            type: 'tool_use',
            message: `${toolName}: ${JSON.stringify(block.input).slice(0, 120)}`,
            toolName,
            timestamp: Date.now(),
          }
        }
      }

      // Check for thinking blocks
      for (const block of blocks) {
        if (block.type === 'thinking') {
          const thinking = String(block.thinking ?? '').slice(0, 150)
          return { type: 'thinking', message: thinking, timestamp: Date.now() }
        }
      }

      // Check for text blocks
      for (const block of blocks) {
        if (block.type === 'text') {
          const text = String(block.text ?? '').slice(0, 200)
          return { type: 'text', message: text, timestamp: Date.now() }
        }
      }

      return null
    }

    // user message — check for tool_result with error
    if (type === 'user') {
      const message = entry.message as Record<string, unknown> | undefined
      if (message?.content && Array.isArray(message.content)) {
        for (const block of message.content as Array<Record<string, unknown>>) {
          if (block.type === 'tool_result') {
            const content = String(block.content ?? '')
            if (block.is_error || content.toLowerCase().includes('error') || content.toLowerCase().includes('failed')) {
              return {
                type: 'error',
                message: content.slice(0, 200),
                timestamp: Date.now(),
              }
            }
          }
        }
      }
      return null
    }

    return null
  }

  private applyEvent(event: SessionEvent): void {
    switch (event.type) {
      case 'thinking':
        this.currentStatus = 'thinking'
        break
      case 'typing':
      case 'text':
        this.currentStatus = 'typing'
        break
      case 'tool_use':
        this.currentStatus = 'working'
        this.toolCallCount++
        break
      case 'subagent_spawn':
        this.currentStatus = 'subagents'
        this.subagentCount++
        break
      case 'error':
        this.currentStatus = 'error'
        break
    }
  }

  /** Call when session status goes from busy → idle (task complete) */
  markSuccess(): void {
    if (this.currentStatus !== 'error') {
      this.currentStatus = 'success'
    }
  }

  /** Call when session status goes from idle → busy */
  markBusy(): void {
    // currentStatus will be updated by events as they arrive
  }
}
