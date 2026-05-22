import { useEffect, useRef } from 'react'
import { useStore, PetState, PetAnimation } from './store'
import type { PetAppearance } from '../shared/config/PetConfig'
import { useWindowDrag } from './hooks/useWindowDrag'
import PetAvatar from './components/PetAvatar'
import ChatBubble from './components/ChatBubble'
import ManagementPanel from './components/ManagementPanel'
import MiniClaudePanel from './components/MiniClaudePanel'

export default function App() {
  const setPetState = useStore((s) => s.setPetState)
  const addMessage = useStore((s) => s.addMessage)
  const markFeedback = useStore((s) => s.markFeedback)
  const setPetAnim = useStore((s) => s.setPetAnim)
  const setAppearance = useStore((s) => s.setAppearance)
  const setSessionState = useStore((s) => s.setSessionState)
  const setShowClaudePanel = useStore((s) => s.setShowClaudePanel)
  const setActiveSessions = useStore((s) => s.setActiveSessions)
  const setSelectedSessionPid = useStore((s) => s.setSelectedSessionPid)
  const setSessionMode = useStore((s) => s.setSessionMode)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const bubbleDismissMsRef = useRef(20000)
  const bubbleDismissTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const isManager = new URLSearchParams(window.location.search).get('view') === 'manager'

  const handleContextMenu = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement
    if (!target.closest('[data-companion-hitbox]')) return
    e.preventDefault()
    e.stopPropagation()
    window.companionAPI?.showContextMenu()
  }

  // JS-based window drag via native events + IPC (reliable on all platforms)
  const { dragRef } = useWindowDrag()

  // Load config on startup
  useEffect(() => {
    const api = window.companionAPI
    if (api) {
      api.getConfig().then((cfg) => {
        if (cfg?.appearance) {
          setAppearance(cfg.appearance as PetAppearance)
        }
        if (typeof cfg?.bubbleAutoDismissMs === 'number') {
          bubbleDismissMsRef.current = cfg.bubbleAutoDismissMs
        }
      }).catch(() => {})
    }
  }, [setAppearance])

  // IPC events from main process
  useEffect(() => {
    const api = window.companionAPI
    if (!api) {
      console.log('[Companion] Browser dev mode (no Electron API)')
      return
    }

    api.on('companion:config-update', (config: unknown) => {
      const cfg = config as { appearance?: PetAppearance; bubbleAutoDismissMs?: number }
      if (cfg?.appearance) setAppearance(cfg.appearance)
      if (typeof cfg?.bubbleAutoDismissMs === 'number') {
        bubbleDismissMsRef.current = cfg.bubbleAutoDismissMs
      }
    })

    api.on('companion:pet-anim-update', (anim: unknown) => {
      setPetAnim(anim as PetAnimation)
      resetIdleTimer()
    })

    // State updates — both windows need these
    api.on('companion:state-update', (state: unknown) => {
      setPetState(state as PetState)
    })

    // Fallback poll — both windows
    const pollInterval = setInterval(async () => {
      try {
        const state = await api.getState()
        if (state) setPetState(state)
      } catch { /* not ready */ }
    }, 5000)

    api.on('companion:session-update', (state: unknown) => {
      const s = state as { status: string; message: string; recentMessages: { type: string; message: string; toolName?: string; timestamp: number }[]; toolCallCount: number; subagentCount: number; sessionInfo: { pid: number; sessionId: string; cwd: string; name: string; status: string; startedAt: number } | null }
      setSessionState({
        status: s.status as any,
        message: s.message,
        recentMessages: s.recentMessages ?? [],
        toolCallCount: s.toolCallCount,
        subagentCount: s.subagentCount,
        sessionInfo: s.sessionInfo as { pid: number; sessionId: string; cwd: string; name: string; status: 'busy' | 'idle'; startedAt: number } | null,
      })
      if (s.sessionInfo) setSessionMode(true)
    })

    api.on('companion:active-sessions', (list: unknown) => {
      setActiveSessions(list as any[])
    })

    api.on('companion:show-claude-panel', (show: unknown) => {
      setShowClaudePanel(!!show)
      if (show) {
        api.getActiveSessions().then((sessions) => {
          if (sessions.length > 0) {
            setSelectedSessionPid(sessions[sessions.length - 1].pid)
          }
        }).catch(() => {})
      } else {
        setSessionMode(false)
      }
    })

    if (isManager) return

    api.onPlayAudio((base64: string) => {
      if (audioRef.current) {
        audioRef.current.src = `data:audio/wav;base64,${base64}`
        audioRef.current.play().catch(() => {})
        setPetAnim('waving')
        resetIdleTimer()
        setTimeout(() => setPetAnim('idle'), 3000)
      }
    })

    api.on('companion:trigger-dialogue', (data: unknown) => {
      const d = data as { type: string; message: string }
      console.log('[Renderer] trigger-dialogue received:', d.type, d.message)
      const msgId = addMessage({ text: d.message, triggerType: d.type })
      setPetAnim('review')
      resetIdleTimer()
      setTimeout(() => setPetAnim('idle'), 4000)
      // Auto-dismiss after configured timeout (0 = never), per-message independent timer
      const dismissMs = bubbleDismissMsRef.current
      if (dismissMs > 0) {
        const timer = setTimeout(() => {
          markFeedback(msgId, 'ignored')
          window.companionAPI?.dismissDialog(d.type)
          bubbleDismissTimersRef.current.delete(msgId)
        }, dismissMs)
        bubbleDismissTimersRef.current.set(msgId, timer)
      }
    })

    return () => { clearInterval(pollInterval) }
  }, [setPetState, addMessage, setPetAnim, setAppearance, isManager])

  const resetIdleTimer = () => {
    if (idleTimer.current) clearTimeout(idleTimer.current)
    idleTimer.current = setTimeout(() => setPetAnim('waiting'), 30_000)
  }

  useEffect(() => {
    if (isManager) return
    resetIdleTimer()
    return () => { if (idleTimer.current) clearTimeout(idleTimer.current) }
  }, [isManager])

  useEffect(() => {
    if (isManager) return
    const api = window.companionAPI
    if (!api?.setMousePassthrough) return

    let ignoring = false
    const setIgnoring = (next: boolean) => {
      if (ignoring === next) return
      ignoring = next
      api.setMousePassthrough(next)
    }

    const updateHitTest = (e: MouseEvent) => {
      if (e.buttons !== 0) {
        setIgnoring(false)
        return
      }
      const target = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null
      setIgnoring(!target?.closest('[data-companion-hitbox]'))
    }

    const handleLeave = () => {
      setIgnoring(true)
    }

    window.addEventListener('mousemove', updateHitTest)
    window.addEventListener('mouseleave', handleLeave)
    setIgnoring(true)

    return () => {
      window.removeEventListener('mousemove', updateHitTest)
      window.removeEventListener('mouseleave', handleLeave)
      api.setMousePassthrough(false)
    }
  }, [isManager])

  if (isManager) {
    return (
      <div className="w-full h-screen bg-white/80 backdrop-blur-xl font-sans select-none">
        <ManagementPanel standalone />
      </div>
    )
  }

  return (
    <div
      ref={dragRef}
      onContextMenu={handleContextMenu}
      className="relative w-full h-screen bg-transparent overflow-hidden font-sans select-none"
    >
      <audio ref={audioRef} className="hidden" />

      {/* Pet avatar */}
      <div className="absolute bottom-32 left-0 right-0 flex justify-center pointer-events-none">
        <PetAvatar />
      </div>

      {/* Claude Code mini panel */}
      <div className="absolute bottom-0 left-0 right-0 z-10">
        <MiniClaudePanel />
      </div>

      {/* Chat bubbles */}
      <div>
        <ChatBubble />
      </div>

    </div>
  )
}
