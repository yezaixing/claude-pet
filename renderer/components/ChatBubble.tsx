import { useState, useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useStore, ChatMessage } from '../store'

function MessageBubble({ msg }: { msg: ChatMessage }) {
  const markFeedback = useStore((s) => s.markFeedback)
  const [displayedText, setDisplayedText] = useState('')
  const [showCursor, setShowCursor] = useState(true)
  const [textDone, setTextDone] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  const displayedRef = useRef(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (displayedRef.current) return
    displayedRef.current = true
    let i = 0
    const interval = setInterval(() => {
      i++
      setDisplayedText(msg.text.slice(0, i))
      if (i >= msg.text.length) {
        clearInterval(interval)
        setTimeout(() => setShowCursor(false), 600)
        setTimeout(() => setTextDone(true), 300)
      }
    }, 50)
    return () => clearInterval(interval)
  }, [msg.text])

  // Auto-scroll to bottom as typewriter types
  useEffect(() => {
    const el = scrollRef.current
    if (el) {
      el.scrollTop = el.scrollHeight
    }
  }, [displayedText])

  if (msg.feedback) return null

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.85, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.92, y: 6 }}
      transition={{
        type: 'spring',
        stiffness: 350,
        damping: 26,
        mass: 0.8,
      }}
      className="relative w-[200px]"
      data-companion-hitbox
    >
      {/* Speech bubble tail */}
      <div className="absolute -bottom-1 left-4 w-2 h-2 rotate-45 rounded-sm
                      bg-white/85 border-r border-b border-slate-200/50" />

      {/* Bubble body */}
      <div
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        className="relative w-[200px] h-[120px] bg-white/80 backdrop-blur-xl rounded-xl
                      text-slate-800 text-xs
                      shadow-xl shadow-slate-900/10
                      border border-slate-200/50 overflow-hidden">
        {/* Inner light reflection */}
        <div className="absolute inset-0 bg-gradient-to-br from-white/40 via-transparent to-transparent pointer-events-none" />

        {/* Scrollable text area */}
        <div
          ref={scrollRef}
          className={`chat-scroll h-full px-3 pt-2 pb-7 ${isHovered ? 'overflow-y-auto' : 'overflow-hidden'}`}
        >
          <p className="leading-snug">
            {displayedText}
            {showCursor && (
              <motion.span
                animate={{ opacity: [1, 0] }}
                transition={{ duration: 0.55, repeat: Infinity, repeatType: 'reverse' }}
                className="text-indigo-400 font-light"
              >
                |
              </motion.span>
            )}
          </p>
        </div>

        {/* Feedback buttons — fixed at bottom */}
        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: textDone ? 1 : 0, y: textDone ? 0 : 4 }}
          transition={{ duration: 0.25 }}
          className="absolute bottom-0 left-0 right-0 px-3 pb-1.5 pt-1 flex gap-1.5
                     border-t border-slate-200/50 bg-white/85 backdrop-blur-md"
        >
          <button
            onClick={() => {
              markFeedback(msg.id, 'liked')
              window.companionAPI?.sendFeedback(msg.triggerType, 'liked')
            }}
            className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700
                       hover:bg-emerald-200 active:scale-95 transition-all duration-150"
          >
            点赞
          </button>
          <button
            onClick={() => {
              markFeedback(msg.id, 'ignored')
              window.companionAPI?.dismissDialog(msg.triggerType)
            }}
            className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-500
                       hover:bg-slate-200 hover:text-slate-600 active:scale-95 transition-all duration-150"
          >
            忽略
          </button>
          <button
            onClick={() => {
              markFeedback(msg.id, 'disliked')
              window.companionAPI?.sendFeedback(msg.triggerType, 'disliked')
            }}
            className="text-[10px] px-2 py-0.5 rounded-full bg-red-100 text-red-500
                       hover:bg-red-200 active:scale-95 transition-all duration-150"
          >
            不喜欢
          </button>
        </motion.div>
      </div>
    </motion.div>
  )
}

export default function ChatBubble() {
  const messages = useStore((s) => s.messages)
  const activeMessages = messages.filter((m) => !m.feedback)
  const visible = activeMessages.slice(-1)

  return (
    <div className="absolute top-0 right-2 pointer-events-none">
      <AnimatePresence>
        {visible.map((msg, i) => (
          <motion.div
            key={msg.id}
            layout
            className="pointer-events-auto"
            style={{ marginTop: i > 0 ? 4 : 0 }}
          >
            <MessageBubble msg={msg} />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
