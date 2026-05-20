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

export default function MiniClaudePanel() {
  const showClaudePanel = useStore((s) => s.showClaudePanel)
  const sessionState = useStore((s) => s.sessionState)
  const selectedSessionPid = useStore((s) => s.selectedSessionPid)

  if (!showClaudePanel || !sessionState.sessionInfo) return null

  const si = sessionState.sessionInfo
  const statusColor = STATUS_COLORS[sessionState.status] ?? '#94a3b8'
  const statusLabel = STATUS_LABELS[sessionState.status] ?? sessionState.status

  const handleFocusTerminal = () => {
    if (selectedSessionPid !== null) {
      window.companionAPI?.focusTerminal(selectedSessionPid)
    }
  }

  const handleClose = () => {
    window.companionAPI?.closeSessionView()
  }

  return (
    <div className="mx-3 mb-2 bg-slate-900/90 border border-slate-700/50 rounded-xl overflow-hidden backdrop-blur-sm">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-slate-800/50 border-b border-slate-700/30">
        <div className="flex items-center gap-1.5">
          <div
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: statusColor }}
          />
          <span className="text-[10px] text-slate-400">Claude Code · {si.name}</span>
        </div>
        <div className="flex gap-1">
          <button
            onClick={handleFocusTerminal}
            className="text-[9px] px-2 py-0.5 bg-blue-800/50 border border-blue-600/30 text-blue-200 rounded hover:bg-blue-700/50 transition-colors"
          >
            终端
          </button>
          <button
            onClick={handleClose}
            className="text-[9px] px-1.5 py-0.5 border border-slate-600/30 text-slate-500 rounded hover:text-slate-300 hover:border-slate-500/50 transition-colors"
          >
            ✕ 退出
          </button>
        </div>
      </div>

      {/* Message */}
      <div className="px-3 py-2 min-h-[32px] max-h-[72px] overflow-y-auto">
        <p className="text-[10px] text-slate-300 leading-relaxed break-words">
          {sessionState.message || (
            <span style={{ color: statusColor }}>
              {sessionState.status === 'idle' ? '等待你的输入...' : `${statusLabel}...`}
            </span>
          )}
        </p>
      </div>

      {/* Status footer */}
      <div className="px-3 py-1 text-[8px] text-slate-600 border-t border-slate-800/50">
        状态: {statusLabel} · 工具: {sessionState.toolCallCount} · 子代理: {sessionState.subagentCount}
      </div>
    </div>
  )
}
