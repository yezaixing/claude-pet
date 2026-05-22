import { useState, useEffect, useCallback, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useStore, PetAnimation } from '../store'
import type { AppearancePreset, AppearanceType, EmotionAppearance, Frequency, PetAppearance } from '../../shared/config/PetConfig'
import { FREQUENCY_COOLDOWNS } from '../../shared/config/PetConfig'
import { BUILT_IN_PETS } from '../pets'

const SCENE_LABELS: Record<string, string> = {
  deep_work: '深度工作', casual_browsing: '休闲浏览',
  entertainment: '娱乐', afk: '离开', context_switching: '焦虑切换',
}

const ACTION_LABELS: Record<PetAnimation, string> = {
  idle: '发呆',
  'running-right': '向右跑',
  'running-left': '向左跑',
  waving: '挥手',
  jumping: '跳跃',
  failed: '失败',
  waiting: '等待',
  running: '原地跑',
  review: '审阅',
  thinking: '思考',
  typing: '打字',
  working: '工作中',
  subagents: '子代理',
  success: '成功',
  error: '错误',
  sleep: '休眠',
}

const TYPE_OPTIONS: { value: AppearanceType; label: string }[] = [
  { value: 'emoji', label: 'Emoji' },
  { value: 'image', label: '图片' },
  { value: 'gif', label: 'GIF' },
  { value: 'spritesheet', label: 'Pet' },
]

function normalizeAssetValue(value: string): string {
  const trimmed = value.trim()
  if (/^[a-z]+:\/\//i.test(trimmed) || trimmed.startsWith('data:')) return trimmed
  if (/^[a-z]:\\/i.test(trimmed)) return `file:///${trimmed.replace(/\\/g, '/')}`
  return trimmed.replace(/\\/g, '/')
}

function createPresetId(name: string): string {
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return `custom-${slug || 'pet'}-${Date.now()}`
}

function EmotionRow({
  label,
  animKey,
  globalAppearance,
  savedOverride,
  onSave,
}: {
  label: string
  animKey: PetAnimation
  globalAppearance: { type: AppearanceType; value: string; scale: number }
  savedOverride?: Partial<EmotionAppearance> | null
  onSave: (key: PetAnimation, override: EmotionAppearance | null) => void
}) {
  const hasOverride = !!(savedOverride?.value)
  const [enabled, setEnabled] = useState(hasOverride)
  const [type, setType] = useState<AppearanceType>(savedOverride?.type ?? globalAppearance.type)
  const [value, setValue] = useState(savedOverride?.value ?? '')
  const [scale, setScale] = useState(savedOverride?.scale ?? globalAppearance.scale)

  const handleApply = () => {
    if (enabled && value.trim()) {
      onSave(animKey, { type, value: value.trim(), scale })
    } else {
      setEnabled(false)
      onSave(animKey, null)
    }
  }

  return (
    <div className="space-y-1 py-1.5 border-b border-slate-200/50 last:border-0">
      <div className="flex items-center justify-between">
        <span className="text-slate-800 text-[11px]">{label}</span>
        <label className="flex items-center gap-1 text-[10px] text-slate-500 cursor-pointer">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => { setEnabled(e.target.checked); if (!e.target.checked) onSave(animKey, null) }}
            className="accent-indigo-500 w-3 h-3"
          />
          独立设置
        </label>
      </div>

      {enabled && (
        <div className="space-y-1 pl-1">
          <div className="flex gap-1">
            {TYPE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                onClick={() => setType(opt.value)}
                className={`px-1.5 py-0.5 rounded text-[9px] transition-colors ${
                  type === opt.value
                    ? 'bg-indigo-100 text-indigo-800'
                    : 'bg-white/60 text-slate-500 hover:bg-slate-100'
                }`}
              >{opt.label}</button>
            ))}
          </div>
          <div className="flex gap-1">
            <input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={type === 'emoji' ? 'emoji' : 'URL/路径 (.png/.gif/.webp)'}
              className="flex-1 bg-white/60 border border-slate-200/60 rounded px-1.5 py-0.5
                         text-slate-700 text-[10px] focus:outline-none focus:border-indigo-400/50"
            />
            <button
              onClick={handleApply}
              className="px-2 py-0.5 rounded bg-indigo-100 hover:bg-indigo-200
                         text-indigo-700 text-[10px] transition-colors shrink-0"
            >应用</button>
          </div>
          <div className="flex items-center gap-1">
            <span className="text-slate-500 text-[10px] shrink-0">缩放</span>
            <input
              type="range" min="0.3" max="2.5" step="0.1"
              value={scale}
              onChange={(e) => setScale(parseFloat(e.target.value))}
              className="flex-1 h-1 accent-indigo-500"
            />
            <span className="text-[10px] w-6 text-right">{scale}x</span>
          </div>
        </div>
      )}
    </div>
  )
}

function ChatTab() {
  const chatMessages = useStore((s) => s.chatMessages)
  const addChatMessage = useStore((s) => s.addChatMessage)
  const updateChatMessage = useStore((s) => s.updateChatMessage)
  const clearChatMessages = useStore((s) => s.clearChatMessages)
  const petState = useStore((s) => s.petState)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [chatMessages])

  useEffect(() => {
    const api = window.companionAPI
    if (!api) return
    api.onChatResponse((data: { content: string; done: boolean; messageId: string }) => {
      updateChatMessage(data.messageId, data.content)
      setSending(false)
    })
  }, [updateChatMessage])

  const handleSend = async () => {
    const text = input.trim()
    if (!text || sending) return
    setInput('')
    setSending(true)
    const api = window.companionAPI
    if (!api) {
      addChatMessage({ role: 'user', content: text })
      addChatMessage({ role: 'assistant', content: `[开发模式] 收到: ${text}`, streaming: false })
      setSending(false)
      return
    }
    const history = chatMessages
      .filter(m => !m.streaming && m.content)
      .map(m => ({ role: m.role, content: m.content }))
    addChatMessage({ role: 'user', content: text })
    const msgId = addChatMessage({ role: 'assistant', content: '', streaming: true })
    await api.chatSend(text, msgId, history)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[10px] text-slate-500">
          与 AI 对话 · 当前: {petState.currentActivity || '未知'}
        </span>
        <button
          onClick={clearChatMessages}
          className="text-[9px] text-slate-400 hover:text-slate-600 transition-colors"
        >
          清空
        </button>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto mb-2 space-y-2 min-h-[160px] max-h-[280px]">
        {chatMessages.length === 0 && (
          <p className="text-[10px] text-slate-400 text-center mt-8">
            开始与 AI 对话吧
          </p>
        )}
        {chatMessages.map((m) => (
          <div key={m.id} className={`flex gap-1.5 ${m.role === 'user' ? 'justify-end' : ''}`}>
            {m.role === 'assistant' && (
              <div className="w-4 h-4 rounded-full bg-indigo-100 flex items-center justify-center text-[7px] flex-shrink-0 mt-0.5 text-indigo-700">
                AI
              </div>
            )}
            <div
              className={`max-w-[85%] rounded-lg px-2 py-1 text-[10px] ${
                m.role === 'user'
                  ? 'bg-indigo-50 text-slate-700'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              {m.content || (m.streaming ? <span className="text-amber-600 text-[9px]">思考中...</span> : '')}
            </div>
            {m.role === 'user' && (
              <div className="w-4 h-4 rounded-full bg-slate-200 flex items-center justify-center text-[7px] flex-shrink-0 mt-0.5 text-slate-600">
                我
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex gap-1.5">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="输入消息... (Enter 发送)"
          disabled={sending}
          className="flex-1 bg-white/60 border border-slate-200 rounded-md px-2 py-1 text-[10px] text-slate-700 placeholder-slate-400 outline-none focus:border-indigo-400/50 disabled:opacity-50"
        />
        <button
          onClick={handleSend}
          disabled={sending || !input.trim()}
          className="px-3 py-1 bg-indigo-100 border border-indigo-200/50 text-indigo-700 text-[10px] rounded-md hover:bg-indigo-200 disabled:opacity-40 transition-colors"
        >
          发送
        </button>
      </div>
    </div>
  )
}

export default function ManagementPanel({ standalone = false }: { standalone?: boolean }) {
  const panelOpen = useStore((s) => s.panelOpen)
  const togglePanel = useStore((s) => s.togglePanel)
  const petState = useStore((s) => s.petState)
  const petAnim = useStore((s) => s.petAnim)
  const setPetAnim = useStore((s) => s.setPetAnim)
  const appearance = useStore((s) => s.appearance)
  const setAppearance = useStore((s) => s.setAppearance)

  // Global form
  const [editType, setEditType] = useState<AppearanceType>(appearance.type)
  const [editValue, setEditValue] = useState(appearance.value)
  const [editScale, setEditScale] = useState(appearance.scale)

  // Python
  const [pythonStatus, setPythonStatus] = useState('not_configured')
  const [pythonLogs, setPythonLogs] = useState<string[]>([])
  // LLM
  const [llmEnabled, setLlmEnabled] = useState(false)
  const [llmApiUrl, setLlmApiUrl] = useState('')
  const [llmApiKey, setLlmApiKey] = useState('')
  const [llmModel, setLlmModel] = useState('')
  const [llmSystemPrompt, setLlmSystemPrompt] = useState('')
  const [llmTestResult, setLlmTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [llmTesting, setLlmTesting] = useState(false)
  // TTS
  const [ttsEnabled, setTtsEnabled] = useState(false)
  const [ttsApiUrl, setTtsApiUrl] = useState('http://127.0.0.1:5000/tts')
  const [gsviPath, setGsviPath] = useState('')
  const [ttsCharacter, setTtsCharacter] = useState('')
  const [ttsEmotion, setTtsEmotion] = useState('default')
  const [ttsCharacters, setTtsCharacters] = useState<Record<string, string[]>>({})
  const [ttsFetching, setTtsFetching] = useState(false)
  const [proactiveIntervalMin, setProactiveIntervalMin] = useState(15)
  const [llmFreeChatIntervalMin, setLlmFreeChatIntervalMin] = useState(0)
  const [frequency, setFrequency] = useState<Frequency>('medium')
  const [quietStart, setQuietStart] = useState(23)
  const [quietEnd, setQuietEnd] = useState(7)
  const [bubbleAutoDismissSec, setBubbleAutoDismissSec] = useState(20)
  const [tab, setTab] = useState<'state' | 'appearance' | 'chat' | 'backend'>('state')
  const [customPresets, setCustomPresets] = useState<AppearancePreset[]>([])
  const [presetName, setPresetName] = useState('')
  const [presetDescription, setPresetDescription] = useState('')
  const [presetType, setPresetType] = useState<AppearanceType>('spritesheet')
  const [presetValue, setPresetValue] = useState('')
  const [presetScale, setPresetScale] = useState(1)
  const visible = standalone || panelOpen
  const allPresets = [...BUILT_IN_PETS, ...customPresets]

  useEffect(() => {
    const api = window.companionAPI
    if (!api) return
    api.on('companion:python-log', (msg: unknown) => {
      setPythonLogs((prev) => [...prev.slice(-50), String(msg)])
    })
    api.getPythonStatus().then((s) => setPythonStatus(String(s ?? 'not_configured')))
    api.getConfig().then((c) => {
      if (c?.llm) {
        setLlmEnabled(!!(c.llm as Record<string, unknown>).enabled)
        setLlmApiUrl(String((c.llm as Record<string, unknown>).apiUrl ?? ''))
        setLlmApiKey(String((c.llm as Record<string, unknown>).apiKey ?? ''))
        setLlmModel(String((c.llm as Record<string, unknown>).model ?? ''))
        setLlmSystemPrompt(String((c.llm as Record<string, unknown>).systemPrompt ?? ''))
      }
      if (typeof c?.ttsEnabled === 'boolean') setTtsEnabled(c.ttsEnabled)
      if (typeof c?.ttsApiUrl === 'string') setTtsApiUrl(c.ttsApiUrl)
      if (typeof c?.gsviPath === 'string') setGsviPath(c.gsviPath)
      if (typeof c?.character === 'string') setTtsCharacter(c.character)
      if (typeof c?.emotion === 'string') setTtsEmotion(c.emotion)
      if (typeof c?.proactiveIntervalMs === 'number') {
        setProactiveIntervalMin(Math.round(c.proactiveIntervalMs / 60000))
      }
      if (typeof c?.llmFreeChatIntervalMs === 'number') {
        setLlmFreeChatIntervalMin(Math.round(c.llmFreeChatIntervalMs / 60000))
      }
      if (typeof c?.frequency === 'string') {
        setFrequency(c.frequency as Frequency)
      }
      if (typeof c?.quietHoursStart === 'number') {
        setQuietStart(c.quietHoursStart)
      }
      if (typeof c?.quietHoursEnd === 'number') {
        setQuietEnd(c.quietHoursEnd)
      }
      if (typeof c?.bubbleAutoDismissMs === 'number') {
        setBubbleAutoDismissSec(Math.round(c.bubbleAutoDismissMs / 1000))
      }
      if (Array.isArray(c?.customAppearancePresets)) {
        setCustomPresets(c.customAppearancePresets as AppearancePreset[])
      }
    })
    const iv = setInterval(async () => {
      api.getPythonStatus().then((s) => setPythonStatus(String(s ?? 'not_configured')))
    }, 5000)
    return () => clearInterval(iv)
  }, [])

  const saveAppearance = useCallback(async (a: PetAppearance) => {
    setAppearance(a)
    await window.companionAPI?.saveConfig({ appearance: a })
  }, [setAppearance])

  const handleApplyGlobal = useCallback(async () => {
    const a = { ...appearance, type: editType, value: editValue, scale: editScale }
    await saveAppearance(a)
  }, [editType, editValue, editScale, appearance, saveAppearance])

  const handleSelectPreset = useCallback(async (petId: string) => {
    const pet = allPresets.find((item) => item.id === petId)
    if (!pet) return
    setEditType(pet.appearance.type)
    setEditValue(pet.appearance.value)
    setEditScale(pet.appearance.scale)
    await saveAppearance(pet.appearance)
  }, [allPresets, saveAppearance])

  const handleAddPreset = useCallback(async () => {
    const displayName = presetName.trim()
    const value = normalizeAssetValue(presetValue)
    if (!displayName || !value) return

    const newPreset: AppearancePreset = {
      id: createPresetId(displayName),
      displayName,
      description: presetDescription.trim(),
      appearance: {
        type: presetType,
        value,
        scale: presetScale,
      },
    }
    const next = [...customPresets, newPreset]
    setCustomPresets(next)
    setPresetName('')
    setPresetDescription('')
    setPresetValue('')
    setEditType(newPreset.appearance.type)
    setEditValue(newPreset.appearance.value)
    setEditScale(newPreset.appearance.scale)
    await window.companionAPI?.saveConfig({ customAppearancePresets: next, appearance: newPreset.appearance })
    setAppearance(newPreset.appearance)
  }, [customPresets, presetDescription, presetName, presetScale, presetType, presetValue, setAppearance])

  const handleRemovePreset = useCallback(async (presetId: string) => {
    const next = customPresets.filter((preset) => preset.id !== presetId)
    setCustomPresets(next)
    await window.companionAPI?.saveConfig({ customAppearancePresets: next })
  }, [customPresets])

  const handleEmotionOverride = useCallback(async (animKey: PetAnimation, override: EmotionAppearance | null) => {
    const emotions = { ...appearance.emotions }
    if (override) {
      emotions[animKey] = override
    } else {
      delete emotions[animKey]
    }
    const a = { ...appearance, emotions }
    await saveAppearance(a)
  }, [appearance, saveAppearance])

  const handleStartPython = useCallback(async () => {
    const api = window.companionAPI
    if (!api) return
    setPythonLogs((prev) => [...prev, 'Starting...'])
    await api.startPython()
  }, [])

  const handleStopPython = useCallback(async () => {
    const api = window.companionAPI
    if (!api) return
    setPythonLogs((prev) => [...prev, 'Stopping...'])
    await api.stopPython()
  }, [])

  const handleSaveLLM = useCallback(async () => {
    const api = window.companionAPI
    if (!api) return
    await api.saveConfig({
      llm: { enabled: llmEnabled, apiUrl: llmApiUrl, apiKey: llmApiKey, model: llmModel, systemPrompt: llmSystemPrompt },
    })
  }, [llmEnabled, llmApiUrl, llmApiKey, llmModel, llmSystemPrompt])

  const handleTestLLM = useCallback(async () => {
    const api = window.companionAPI
    if (!api) return
    setLlmTesting(true)
    setLlmTestResult(null)
    const result = await api.testLLM({
      enabled: llmEnabled, apiUrl: llmApiUrl, apiKey: llmApiKey, model: llmModel, systemPrompt: llmSystemPrompt,
    })
    setLlmTestResult(result)
    setLlmTesting(false)
  }, [llmEnabled, llmApiUrl, llmApiKey, llmModel, llmSystemPrompt])

  const handleIntervalChange = useCallback(async (minutes: number) => {
    setProactiveIntervalMin(minutes)
    await window.companionAPI?.saveConfig({ proactiveIntervalMs: minutes * 60 * 1000 })
  }, [])

  const handleQuietHoursChange = useCallback(async (start: number, end: number) => {
    setQuietStart(start)
    setQuietEnd(end)
    await window.companionAPI?.saveConfig({ quietHoursStart: start, quietHoursEnd: end })
  }, [])

  const handleBubbleAutoDismissChange = useCallback(async (seconds: number) => {
    setBubbleAutoDismissSec(seconds)
    await window.companionAPI?.saveConfig({ bubbleAutoDismissMs: seconds * 1000 })
  }, [])

  const handleLLMFreeChatIntervalChange = useCallback(async (minutes: number) => {
    setLlmFreeChatIntervalMin(minutes)
    await window.companionAPI?.saveConfig({ llmFreeChatIntervalMs: minutes * 60 * 1000 })
  }, [])

  const handleFetchTtsCharacters = useCallback(async () => {
    const api = window.companionAPI
    if (!api) return
    setTtsFetching(true)
    const result = await api.fetchTtsCharacters(ttsApiUrl)
    setTtsFetching(false)
    if (result.ok && result.data) {
      setTtsCharacters(result.data as Record<string, string[]>)
      // Auto-select first character if none selected
      const chars = Object.keys(result.data as Record<string, string[]>)
      if (chars.length > 0 && !ttsCharacter) {
        setTtsCharacter(chars[0])
        setTtsEmotion('default')
      }
    }
  }, [ttsApiUrl, ttsCharacter])

  const handleSaveTts = useCallback(async () => {
    const api = window.companionAPI
    if (!api) return
    await api.saveConfig({
      ttsEnabled,
      ttsApiUrl,
      character: ttsCharacter,
      emotion: ttsEmotion,
    })
  }, [ttsEnabled, ttsApiUrl, ttsCharacter, ttsEmotion])

  const handleFrequencyChange = useCallback(async (freq: Frequency) => {
    setFrequency(freq)
    const cd = FREQUENCY_COOLDOWNS[freq]
    setProactiveIntervalMin(Math.round(cd.proactiveIntervalMs / 60000))
    await window.companionAPI?.saveConfig({
      frequency: freq,
      proactiveIntervalMs: cd.proactiveIntervalMs,
      cooldownSameTypeMs: cd.cooldownSameTypeMs,
      cooldownDismissedMs: cd.cooldownDismissedMs,
    })
  }, [])

  // Esc key to close
  useEffect(() => {
    if (!panelOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') togglePanel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [panelOpen, togglePanel])

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          transition={{ type: 'spring', stiffness: 400, damping: 30 }}
          className={`${standalone ? 'fixed inset-0 bg-white/80 backdrop-blur-xl' : 'absolute inset-2 bg-white/75 backdrop-blur-xl rounded-xl'}
                     text-xs text-slate-700 border border-slate-200/50 overflow-hidden
                     flex flex-col z-20 shadow-2xl shadow-slate-900/10`}
          data-no-drag
          data-companion-hitbox
        >
          {/* Header */}
          <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200/60 shrink-0">
            <span className="text-[12px] font-medium text-slate-800">桌宠管理</span>
            <button
              onClick={() => standalone ? window.close() : togglePanel()}
              className="w-5 h-5 flex items-center justify-center rounded-full
                         bg-slate-100 text-slate-500 hover:bg-slate-200
                         transition-colors text-[14px] leading-none"
              aria-label="关闭面板"
            >✕</button>
          </div>

          {/* Tabs */}
          <div className="flex border-b border-slate-200/60 shrink-0">
            {(['state', 'appearance', 'chat', 'backend'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`flex-1 py-1.5 text-[11px] transition-colors ${
                  tab === t
                    ? 'bg-indigo-100 text-indigo-800'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {t === 'state' ? '状态' : t === 'appearance' ? '外观' : t === 'chat' ? '对话' : '设置'}
              </button>
            ))}
          </div>

            <div className="p-3 overflow-y-auto flex-1">
              {tab === 'state' && (
                <div className="grid grid-cols-2 gap-y-1.5 gap-x-2">
                  <span className="text-slate-500">当前活动</span>
                  <span>{petState.currentActivity || (SCENE_LABELS[petState.sceneLabel] ?? petState.sceneLabel)}</span>
                  <span className="text-slate-500">活跃度</span>
                  <div className="flex items-center gap-1">
                    <div className="w-14 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-indigo-400 to-indigo-300 rounded-full transition-all duration-500"
                        style={{ width: `${petState.activityScore}%` }}
                      />
                    </div>
                    <span>{petState.activityScore}</span>
                  </div>
                  <span className="text-slate-500">持续</span>
                  <span>
                    {petState.activityStartedAt > 0
                      ? Math.round((Date.now() - petState.activityStartedAt) / 60000)
                      : Math.round(petState.duration / 60000)} 分钟
                  </span>
                  <span className="text-slate-500">分类</span>
                  <span>{petState.activeAppCategory}</span>
                </div>
              )}

              {tab === 'chat' && (
                <ChatTab />
              )}

              {tab === 'appearance' && (
                <div className="space-y-2">
                  <div className="pb-2 border-b border-slate-200/60">
                    <span className="text-slate-500 text-[10px] font-medium">形象预设</span>
                    <div className="grid grid-cols-2 gap-1 mt-1">
                      {allPresets.map((pet) => {
                        const selected = appearance.type === pet.appearance.type && appearance.value === pet.appearance.value
                        return (
                          <div
                            key={pet.id}
                            className={`px-2 py-1 rounded text-left transition-colors ${
                              selected
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-white/60 text-slate-800 hover:bg-slate-100'
                            }`}
                            title={pet.description}
                          >
                            <button
                              onClick={() => handleSelectPreset(pet.id)}
                              className="w-full text-left"
                            >
                              <span className="block text-[11px] leading-tight">{pet.displayName}</span>
                              <span className="block text-[9px] text-slate-800/50 truncate">{pet.appearance.type}</span>
                            </button>
                            {!pet.builtIn && (
                              <button
                                onClick={() => handleRemovePreset(pet.id)}
                                className="mt-1 text-[9px] text-red-500 hover:text-red-600"
                              >
                                删除
                              </button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  <div className="pb-2 border-b border-slate-200/60">
                    <span className="text-slate-500 text-[10px] font-medium">添加形象预设</span>
                    <div className="grid grid-cols-2 gap-1 mt-1">
                      <input
                        value={presetName}
                        onChange={(e) => setPresetName(e.target.value)}
                        placeholder="预设名称，如 Clawd 2"
                        className="bg-white/60 border border-slate-200/60 rounded px-2 py-1 text-slate-700 text-[11px] focus:outline-none focus:border-indigo-400/50"
                      />
                      <input
                        value={presetDescription}
                        onChange={(e) => setPresetDescription(e.target.value)}
                        placeholder="描述，可选"
                        className="bg-white/60 border border-slate-200/60 rounded px-2 py-1 text-slate-700 text-[11px] focus:outline-none focus:border-indigo-400/50"
                      />
                    </div>
                    <div className="flex gap-1 mt-1">
                      {TYPE_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          onClick={() => setPresetType(opt.value)}
                          className={`px-2 py-0.5 rounded text-[9px] transition-colors ${
                            presetType === opt.value
                              ? 'bg-indigo-100 text-indigo-800'
                              : 'bg-white/60 text-slate-500 hover:bg-slate-100'
                          }`}
                        >{opt.label}</button>
                      ))}
                    </div>
                    <input
                      value={presetValue}
                      onChange={(e) => setPresetValue(e.target.value)}
                      placeholder={presetType === 'emoji' ? 'emoji 或文字' : '相对路径 pets/Name/spritesheet.webp，或 file:///C:/.../spritesheet.webp'}
                      className="w-full mt-1 bg-white/60 border border-slate-200/60 rounded px-2 py-1 text-slate-700 text-[11px] focus:outline-none focus:border-indigo-400/50"
                    />
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-slate-500 text-[10px] shrink-0">缩放</span>
                      <input
                        type="range" min="0.3" max="2.5" step="0.1"
                        value={presetScale}
                        onChange={(e) => setPresetScale(parseFloat(e.target.value))}
                        className="flex-1 h-1 accent-indigo-500"
                      />
                      <span className="text-[10px] w-6 text-right">{presetScale}x</span>
                      <button
                        onClick={handleAddPreset}
                        disabled={!presetName.trim() || !presetValue.trim()}
                        className="px-2 py-1 rounded bg-indigo-100 hover:bg-indigo-200 text-indigo-700 text-[10px] transition-colors shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        添加并应用
                      </button>
                    </div>
                    <p className="text-[9px] text-slate-400 mt-1 leading-relaxed">
                      Hatch Pet 预设请选择 Pet，并填写 8x9 atlas 的 spritesheet.webp。相对路径会从应用静态目录加载；本机路径请使用 file:///C:/... 或直接粘贴 C:\ 路径。
                    </p>
                  </div>

                  {/* Global default */}
                  <div className="pb-2 border-b border-slate-200/60">
                    <span className="text-slate-500 text-[10px] font-medium">默认外观</span>
                    <div className="flex gap-1 mt-1">
                      {TYPE_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          onClick={() => setEditType(opt.value)}
                          className={`px-2 py-0.5 rounded text-[9px] transition-colors ${
                            editType === opt.value
                              ? 'bg-indigo-100 text-indigo-800'
                              : 'bg-white/60 text-slate-500 hover:bg-slate-100'
                          }`}
                        >{opt.label}</button>
                      ))}
                    </div>
                    <div className="flex gap-1 mt-1">
                      <input
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        placeholder={editType === 'emoji' ? 'emoji 或文字' : 'URL/路径 (.png/.gif/.webp)'}
                        className="flex-1 bg-white/60 border border-slate-200/60 rounded px-2 py-1
                                   text-slate-700 text-[11px] focus:outline-none focus:border-indigo-400/50"
                      />
                      <button
                        onClick={handleApplyGlobal}
                        className="px-2 py-1 rounded bg-indigo-100 hover:bg-indigo-200
                                   text-indigo-700 text-[10px] transition-colors shrink-0"
                      >应用</button>
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-slate-500 text-[10px] shrink-0">缩放</span>
                      <input
                        type="range" min="0.3" max="2.5" step="0.1"
                        value={editScale}
                        onChange={(e) => setEditScale(parseFloat(e.target.value))}
                        className="flex-1 h-1 accent-indigo-500"
                      />
                      <span className="text-[10px] w-6 text-right">{editScale}x</span>
                    </div>
                  </div>

                  {/* Action preview */}
                  <div>
                    <span className="text-slate-500 text-[10px] font-medium">动作预览</span>
                    <div className="grid grid-cols-3 gap-1 mt-1 mb-2">
                      {(Object.keys(ACTION_LABELS) as PetAnimation[]).map((key) => (
                        <button
                          key={key}
                          onClick={() => { setPetAnim(key); window.companionAPI?.setPetAnim(key) }}
                          className={`px-1.5 py-1 rounded text-[10px] transition-colors ${
                            petAnim === key
                              ? 'bg-indigo-100 text-indigo-800'
                              : 'bg-white/60 text-slate-800 hover:bg-slate-100'
                          }`}
                        >
                          {ACTION_LABELS[key]}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Per-action overrides */}
                  <div>
                    <span className="text-slate-500 text-[10px] font-medium">动作独立外观</span>
                    <p className="text-[9px] text-slate-400 mb-1">勾选后可单独设置每个 Hatch Pet 动作的外观，未勾选的沿用默认</p>
                    {(Object.keys(ACTION_LABELS) as PetAnimation[]).map((key) => (
                      <EmotionRow
                        key={key}
                        label={ACTION_LABELS[key]}
                        animKey={key}
                        globalAppearance={{ type: editType, value: editValue, scale: editScale }}
                        savedOverride={appearance.emotions?.[key]}
                        onSave={handleEmotionOverride}
                      />
                    ))}
                  </div>
                </div>
              )}

              {tab === 'backend' && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">GSVI 状态</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] ${
                        pythonStatus === 'running'
                          ? 'bg-emerald-100 text-emerald-700'
                          : pythonStatus === 'starting'
                          ? 'bg-amber-100 text-amber-700'
                          : pythonStatus === 'error'
                          ? 'bg-red-100 text-red-600'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >{pythonStatus}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500 text-[10px] shrink-0">路径</span>
                    <input
                      type="text"
                      value={gsviPath}
                      onChange={(e) => setGsviPath(e.target.value)}
                      onBlur={async () => {
                        await window.companionAPI?.saveConfig({ gsviPath })
                      }}
                      placeholder="D:\GSVI\GPT-SoVITS-Inference"
                      className="flex-1 bg-white/60 border border-slate-200/60 rounded px-2 py-1
                                 text-slate-700 text-[10px] focus:outline-none focus:border-indigo-400/50"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={handleStartPython}
                      disabled={pythonStatus === 'running' || pythonStatus === 'starting'}
                      className="flex-1 py-1 rounded bg-emerald-50 hover:bg-emerald-100
                                 text-emerald-700 text-[11px] transition-colors
                                 disabled:opacity-40 disabled:cursor-not-allowed"
                    >启动 GSVI</button>
                    <button
                      onClick={handleStopPython}
                      disabled={pythonStatus !== 'running'}
                      className="flex-1 py-1 rounded bg-red-50 hover:bg-red-100
                                 text-red-600 text-[11px] transition-colors
                                 disabled:opacity-40 disabled:cursor-not-allowed"
                    >停止</button>
                  </div>
                  {pythonLogs.length > 0 && (
                    <div className="mt-1 bg-slate-100 rounded p-2 max-h-[120px] overflow-y-auto
                                    text-[10px] text-slate-600 font-mono leading-relaxed">
                      {pythonLogs.slice(-20).map((line, i) => (
                        <div key={i}>{line}</div>
                      ))}
                    </div>
                  )}

                  {/* TTS settings */}
                  <div className="mt-3 pt-3 border-t border-slate-200/60">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 text-[10px] font-medium">TTS 语音合成</span>
                      <label className="flex items-center gap-1 text-[10px] text-slate-500 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={ttsEnabled}
                          onChange={async (e) => {
                            setTtsEnabled(e.target.checked)
                            await window.companionAPI?.saveConfig({ ttsEnabled: e.target.checked })
                          }}
                          className="accent-indigo-500 w-3 h-3"
                        />
                        启用
                      </label>
                    </div>
                    {ttsEnabled && (
                      <>
                        <div className="flex items-center gap-2 mt-2">
                          <span className="text-slate-500 text-[10px] shrink-0">API</span>
                          <input
                            type="text"
                            value={ttsApiUrl}
                            onChange={(e) => setTtsApiUrl(e.target.value)}
                            onBlur={() => handleSaveTts()}
                            className="flex-1 bg-white/60 border border-slate-200/60 rounded px-2 py-1
                                       text-slate-700 text-[10px] focus:outline-none focus:border-indigo-400/50"
                          />
                        </div>
                        <div className="flex items-center gap-2 mt-1.5">
                          <span className="text-slate-500 text-[10px] shrink-0">角色</span>
                          <select
                            value={ttsCharacter}
                            onChange={(e) => {
                              setTtsCharacter(e.target.value)
                              setTtsEmotion('default')
                            }}
                            onBlur={() => handleSaveTts()}
                            className="flex-1 bg-white/60 border border-slate-200/60 rounded px-2 py-1
                                       text-slate-700 text-[10px] focus:outline-none focus:border-indigo-400/50"
                          >
                            <option value="">选择角色</option>
                            {Object.keys(ttsCharacters).map((name) => (
                              <option key={name} value={name}>{name}</option>
                            ))}
                          </select>
                          <button
                            onClick={handleFetchTtsCharacters}
                            disabled={ttsFetching}
                            className="px-2 py-1 bg-indigo-50 border border-indigo-200/50 text-indigo-700 text-[9px] rounded
                                       hover:bg-indigo-100 disabled:opacity-40 transition-colors shrink-0"
                          >
                            {ttsFetching ? '...' : '刷新'}
                          </button>
                        </div>
                        {ttsCharacter && ttsCharacters[ttsCharacter]?.length > 1 && (
                          <div className="flex items-center gap-2 mt-1.5">
                            <span className="text-slate-500 text-[10px] shrink-0">情感</span>
                            <select
                              value={ttsEmotion}
                              onChange={(e) => setTtsEmotion(e.target.value)}
                              onBlur={() => handleSaveTts()}
                              className="flex-1 bg-white/60 border border-slate-200/60 rounded px-2 py-1
                                         text-slate-700 text-[10px] focus:outline-none focus:border-indigo-400/50"
                            >
                              {(ttsCharacters[ttsCharacter] || ['default']).map((em) => (
                                <option key={em} value={em}>{em}</option>
                              ))}
                            </select>
                          </div>
                        )}
                        {Object.keys(ttsCharacters).length === 0 && (
                          <p className="text-[9px] text-slate-400 mt-1">
                            点击「刷新」从 GSVI 获取角色列表
                          </p>
                        )}
                      </>
                    )}
                  </div>

                  {/* Proactive interval setting */}
                  <div className="mt-3 pt-3 border-t border-slate-200/60">
                    <span className="text-slate-500 text-[10px] font-medium">交互频率</span>
                    <div className="flex gap-1.5 mt-1.5">
                      {([
                        ['low', '低'],
                        ['medium', '中'],
                        ['high', '高'],
                      ] as [Frequency, string][]).map(([freq, label]) => {
                        const cd = FREQUENCY_COOLDOWNS[freq]
                        return (
                          <button
                            key={freq}
                            onClick={() => handleFrequencyChange(freq)}
                            className={`flex-1 py-1 rounded text-[10px] transition-colors ${
                              frequency === freq
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-white/60 text-slate-500 hover:bg-slate-100'
                            }`}
                          >
                            {label}
                            <span className="block text-[8px] text-slate-400">
                              {Math.round(cd.proactiveIntervalMs / 60000)}min
                            </span>
                          </button>
                        )
                      })}
                    </div>
                    <div className="flex items-center gap-2 mt-2">
                      <span className="text-slate-500 text-[10px] shrink-0">自定义</span>
                      <input
                        type="number"
                        min={1}
                        max={120}
                        value={proactiveIntervalMin}
                        onChange={(e) => {
                          const v = Math.max(1, Math.min(120, parseInt(e.target.value) || 1))
                          setProactiveIntervalMin(v)
                          setFrequency(prev => prev) // keep preset highlight, user is customizing
                        }}
                        onBlur={(e) => {
                          const v = Math.max(1, Math.min(120, parseInt(e.target.value) || 1))
                          handleIntervalChange(v)
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            const v = Math.max(1, Math.min(120, parseInt((e.target as HTMLInputElement).value) || 1))
                            handleIntervalChange(v)
                          }
                        }}
                        className="w-14 bg-white/60 border border-slate-200/60 rounded px-2 py-1
                                   text-slate-700 text-[11px] text-center focus:outline-none focus:border-indigo-400/50"
                      />
                      <span className="text-slate-500 text-[10px]">分钟</span>
                    </div>
                    <p className="text-[9px] text-slate-400 mt-1">
                      主动弹出间隔，不受场景规则影响。低=30min 中=15min 高=5min
                    </p>
                  </div>

                  {/* LLM free chat interval */}
                  <div className="mt-3 pt-3 border-t border-slate-200/60">
                    <span className="text-slate-500 text-[10px] font-medium">LLM 自由发言间隔</span>
                    <p className="text-[9px] text-slate-400 mt-0.5 mb-2">
                      LLM 根据当前活动自由决定是否说话（0 = 关闭）
                    </p>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        value={llmFreeChatIntervalMin}
                        onChange={(e) => {
                          const v = Math.max(0, parseInt(e.target.value) || 0)
                          setLlmFreeChatIntervalMin(v)
                        }}
                        onBlur={(e) => {
                          const v = Math.max(0, parseInt(e.target.value) || 0)
                          handleLLMFreeChatIntervalChange(v)
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            const v = Math.max(0, parseInt((e.target as HTMLInputElement).value) || 0)
                            handleLLMFreeChatIntervalChange(v)
                          }
                        }}
                        className="w-14 bg-white/60 border border-slate-200/60 rounded px-2 py-1
                                   text-slate-700 text-[11px] text-center focus:outline-none focus:border-indigo-400/50"
                      />
                      <span className="text-slate-500 text-[10px]">分钟</span>
                    </div>
                  </div>

                  {/* Quiet hours */}
                  <div className="mt-3 pt-3 border-t border-slate-200/60">
                    <span className="text-slate-500 text-[10px] font-medium">静音时段</span>
                    <p className="text-[9px] text-slate-400 mt-0.5 mb-2">
                      此时间段内不弹出任何消息（包括主动消息和场景消息）
                    </p>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={23}
                        value={quietStart}
                        onChange={(e) => {
                          const v = Math.max(0, Math.min(23, parseInt(e.target.value) || 0))
                          handleQuietHoursChange(v, quietEnd)
                        }}
                        className="w-12 bg-white/60 border border-slate-200/60 rounded px-2 py-1
                                   text-slate-700 text-[11px] text-center focus:outline-none focus:border-indigo-400/50"
                      />
                      <span className="text-slate-500 text-[10px]">点 至</span>
                      <input
                        type="number"
                        min={0}
                        max={23}
                        value={quietEnd}
                        onChange={(e) => {
                          const v = Math.max(0, Math.min(23, parseInt(e.target.value) || 0))
                          handleQuietHoursChange(quietStart, v)
                        }}
                        className="w-12 bg-white/60 border border-slate-200/60 rounded px-2 py-1
                                   text-slate-700 text-[11px] text-center focus:outline-none focus:border-indigo-400/50"
                      />
                      <span className="text-slate-500 text-[10px]">点</span>
                    </div>
                    <p className="text-[9px] text-slate-400 mt-1">
                      设为相同值（如 0~0）则不启用静音时段
                    </p>
                  </div>

                  {/* Chat bubble auto-dismiss */}
                  <div className="mt-3 pt-3 border-t border-slate-200/60">
                    <span className="text-slate-500 text-[10px] font-medium">聊天气泡自动关闭</span>
                    <p className="text-[9px] text-slate-400 mt-0.5 mb-2">
                      气泡弹出后未理会自动关闭（0 = 永不自动关闭）
                    </p>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={300}
                        value={bubbleAutoDismissSec}
                        onChange={(e) => {
                          const v = Math.max(0, Math.min(300, parseInt(e.target.value) || 0))
                          setBubbleAutoDismissSec(v)
                        }}
                        onBlur={(e) => {
                          const v = Math.max(0, Math.min(300, parseInt(e.target.value) || 0))
                          handleBubbleAutoDismissChange(v)
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            const v = Math.max(0, Math.min(300, parseInt((e.target as HTMLInputElement).value) || 0))
                            handleBubbleAutoDismissChange(v)
                          }
                        }}
                        className="w-14 bg-white/60 border border-slate-200/60 rounded px-2 py-1
                                   text-slate-700 text-[11px] text-center focus:outline-none focus:border-indigo-400/50"
                      />
                      <span className="text-slate-500 text-[10px]">秒</span>
                    </div>
                  </div>

                  {/* LLM Config */}
                  <div className="mt-3 pt-3 border-t border-slate-200/60">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-slate-500 text-[10px] font-medium">大模型 (LLM)</span>
                      <label className="flex items-center gap-1 text-[10px] text-slate-500 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={llmEnabled}
                          onChange={(e) => setLlmEnabled(e.target.checked)}
                          className="accent-indigo-500 w-3 h-3"
                        />
                        启用
                      </label>
                    </div>
                    {llmEnabled && (
                      <div className="space-y-1.5">
                        <input
                          value={llmApiUrl}
                          onChange={(e) => setLlmApiUrl(e.target.value)}
                          placeholder="API 地址 (https://api.deepseek.com)"
                          className="w-full bg-white/60 border border-slate-200/60 rounded px-2 py-1
                                     text-slate-700 text-[10px] focus:outline-none focus:border-indigo-400/50"
                        />
                        <input
                          value={llmApiKey}
                          onChange={(e) => setLlmApiKey(e.target.value)}
                          placeholder="API Key (sk-...)"
                          type="password"
                          className="w-full bg-white/60 border border-slate-200/60 rounded px-2 py-1
                                     text-slate-700 text-[10px] focus:outline-none focus:border-indigo-400/50"
                        />
                        <div className="flex gap-1">
                          <input
                            value={llmModel}
                            onChange={(e) => setLlmModel(e.target.value)}
                            placeholder="模型名 (deepseek-chat)"
                            className="flex-1 bg-white/60 border border-slate-200/60 rounded px-2 py-1
                                       text-slate-700 text-[10px] focus:outline-none focus:border-indigo-400/50"
                          />
                          <button
                            onClick={handleSaveLLM}
                            className="px-2 py-1 rounded bg-indigo-100 hover:bg-indigo-200
                                       text-indigo-700 text-[10px] transition-colors shrink-0"
                          >保存</button>
                        </div>
                        {/* System prompt */}
                        <textarea
                          value={llmSystemPrompt}
                          onChange={(e) => setLlmSystemPrompt(e.target.value)}
                          placeholder="自定义 Prompt（可选，留空则使用默认人设）"
                          rows={3}
                          className="w-full bg-white/60 border border-slate-200/60 rounded px-2 py-1
                                     text-slate-700 text-[10px] focus:outline-none focus:border-indigo-400/50
                                     resize-none"
                        />
                        {/* Test button */}
                        <div className="flex items-center gap-2">
                          <button
                            onClick={handleTestLLM}
                            disabled={llmTesting || !llmApiUrl || !llmApiKey}
                            className="px-2 py-1 rounded bg-indigo-50 hover:bg-indigo-100
                                       text-indigo-600 text-[10px] transition-colors shrink-0
                                       disabled:opacity-40 disabled:cursor-not-allowed"
                          >{llmTesting ? '测试中...' : '测试连接'}</button>
                        </div>
                        {llmTestResult && (
                          <div>
                            <div className={`mt-1 p-1.5 rounded text-[10px] break-words leading-relaxed max-h-[160px] overflow-y-auto select-text ${
                              llmTestResult.ok
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/50'
                                : 'bg-red-50 text-red-600 border border-red-200/50'
                            }`}>
                              {llmTestResult.ok ? '✓ ' : '✗ '}{llmTestResult.message}
                            </div>
                            <button
                              onClick={() => navigator.clipboard.writeText(llmTestResult.message)}
                              className="mt-1 text-[9px] text-slate-400 hover:text-slate-800 transition-colors"
                            >复制结果</button>
                          </div>
                        )}
                        <p className="text-[9px] text-slate-400">
                          支持 OpenAI 兼容 API（DeepSeek、通义千问、智谱等）。配置后对话由大模型生成，未配置则使用内置模板。
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={() => window.companionAPI?.quitApp()}
              className="w-full py-1.5 text-[11px] text-red-400/60 hover:text-red-400
                         hover:bg-red-500/10 transition-colors shrink-0 border-t border-slate-200/50"
            >退出 Companion</button>
          </motion.div>
      )}
    </AnimatePresence>
  )
}
