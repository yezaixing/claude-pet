import { useEffect, useRef } from 'react'
import { useStore } from '../store'

const STATUS_LABELS: Record<string, string> = {
  sleep: '休眠',
  idle: '等待中',
  thinking: '思考中',
  typing: '输入中',
  working: '工作中',
  subagents: '子代理',
  success: '完成',
  error: '错误',
}

const STATUS_COLORS: Record<string, string> = {
  sleep: '#64748b',
  idle: '#94a3b8',
  thinking: '#facc15',
  typing: '#60a5fa',
  working: '#4ade80',
  subagents: '#c084fc',
  success: '#4ade80',
  error: '#f87171',
}

const EVENT_ICONS: Record<string, string> = {
  thinking: '💭',
  text: '💬',
  tool_use: '🔧',
  subagent_spawn: '👥',
  error: '❌',
  typing: '⌨️',
}

export default function MiniClaudePanel() {
  const showClaudePanel = useStore((s) => s.showClaudePanel)
  const sessionState = useStore((s) => s.sessionState)
  const selectedSessionPid = useStore((s) => s.selectedSessionPid)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = scrollRef.current
    if (el) {
      el.scrollTop = el.scrollHeight
    }
  }, [sessionState.recentMessages])

  if (!showClaudePanel || !sessionState.sessionInfo) return null

  const si = sessionState.sessionInfo
  const statusColor = STATUS_COLORS[sessionState.status] ?? '#94a3b8'
  const statusLabel = STATUS_LABELS[sessionState.status] ?? sessionState.status

  const handleFocusTerminal = () => {
    console.log('[MiniClaudePanel] focusTerminal called, selectedSessionPid:', selectedSessionPid)
    if (selectedSessionPid !== null) {
      window.companionAPI?.focusTerminal(selectedSessionPid)
        .then(() => console.log('[MiniClaudePanel] focusTerminal resolved'))
        .catch((e: unknown) => console.log('[MiniClaudePanel] focusTerminal rejected:', e))
    } else {
      console.log('[MiniClaudePanel] focusTerminal SKIPPED: selectedSessionPid is null')
    }
  }

  const handleClose = () => {
    window.companionAPI?.closeSessionView()
  }

  const messages = sessionState.recentMessages ?? []

  return (
    <div data-companion-hitbox className="mx-3 mb-2 bg-white/80 border border-slate-200/50 rounded-xl overflow-hidden backdrop-blur-xl flex flex-col max-h-[128px] shadow-lg shadow-slate-900/5">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-1 bg-white/90 border-b border-slate-200/50 shrink-0">
        <div className="flex items-center gap-1.5">
          <div
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: statusColor }}
          />
          <span className="text-[10px] text-slate-600">claude:PID {si.pid}</span>
        </div>
        <div className="flex gap-1">
          <button
            onClick={handleFocusTerminal}
            className="text-[9px] px-2 py-0.5 bg-indigo-100 border border-indigo-200/50 text-indigo-700 rounded hover:bg-indigo-200 transition-colors"
          >
            终端
          </button>
          <button
            onClick={handleClose}
            className="text-[9px] px-1.5 py-0.5 border border-slate-200/50 text-slate-400 rounded hover:text-slate-600 hover:border-slate-300/50 transition-colors"
          >
            ✕ 退出
          </button>
        </div>
      </div>

      {/* Scrollable message history */}
      <div
        ref={scrollRef}
        className="px-3 py-1 flex-1 min-h-0 overflow-y-auto space-y-0.5"
      >
        {messages.length === 0 ? (
          <p className="text-[10px] text-slate-400">
            <span style={{ color: statusColor }}>
              {statusLabel}...
            </span>
          </p>
        ) : (
          messages.map((m, i) => (
            <div key={i} className="flex gap-1.5 text-[10px] leading-relaxed">
              <span className="shrink-0 mt-px text-[9px] opacity-70">
                {EVENT_ICONS[m.type] ?? '·'}
              </span>
              <span className="text-slate-700 break-all">
                {m.message}
              </span>
            </div>
          ))
        )}
      </div>

      {/* Status footer */}
      <div className="px-3 py-0.5 text-[8px] text-slate-400 border-t border-slate-200/50 shrink-0">
        状态: {statusLabel} · 工具: {sessionState.toolCallCount} · 子代理: {sessionState.subagentCount}
      </div>
    </div>
  )
}
