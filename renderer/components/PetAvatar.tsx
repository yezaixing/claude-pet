import { useEffect, useMemo, useState } from 'react'
import { useStore, PetAnimation } from '../store'
import type { EmotionAppearance } from '../../shared/config/PetConfig'

const ANIM_LABELS: Record<PetAnimation, string> = {
  idle: 'Idle',
  'running-right': 'Run Right',
  'running-left': 'Run Left',
  waving: 'Waving',
  jumping: 'Jumping',
  failed: 'Failed',
  waiting: 'Waiting',
  running: 'Running',
  review: 'Review',
  thinking: 'Thinking',
  typing: 'Typing',
  working: 'Working',
  subagents: 'Subagents',
  success: 'Success',
  error: 'Error',
  sleep: 'Sleep',
}

const SPRITE_CELL_WIDTH = 192
const SPRITE_CELL_HEIGHT = 208
const SPRITE_COLUMNS = 8
const SPRITE_ROWS = 9

const SPRITE_ANIMS: Record<PetAnimation, { row: number; frames: number; fps: number }> = {
  idle: { row: 0, frames: 6, fps: 4 },
  'running-right': { row: 1, frames: 8, fps: 8 },
  'running-left': { row: 2, frames: 8, fps: 8 },
  waving: { row: 3, frames: 4, fps: 7 },
  jumping: { row: 4, frames: 5, fps: 7 },
  failed: { row: 5, frames: 8, fps: 5 },
  waiting: { row: 6, frames: 6, fps: 3 },
  running: { row: 7, frames: 6, fps: 8 },
  review: { row: 8, frames: 6, fps: 5 },
  thinking: { row: 0, frames: 6, fps: 4 },
  typing: { row: 6, frames: 6, fps: 6 },
  working: { row: 7, frames: 6, fps: 8 },
  subagents: { row: 0, frames: 6, fps: 4 },
  success: { row: 3, frames: 4, fps: 7 },
  error: { row: 5, frames: 8, fps: 5 },
  sleep: { row: 6, frames: 6, fps: 2 },
}

function getEmotionAppearance(
  appearance: { type: string; value: string; scale: number; emotions?: Record<string, Partial<EmotionAppearance>> },
  anim: PetAnimation,
): EmotionAppearance {
  const override = appearance.emotions?.[anim]
  if (override?.value) {
    return {
      type: (override.type ?? appearance.type) as EmotionAppearance['type'],
      value: override.value,
      scale: override.scale ?? appearance.scale,
    }
  }
  return { type: appearance.type as EmotionAppearance['type'], value: appearance.value, scale: appearance.scale }
}

function toAssetUrl(value: string): string {
  if (/^[a-z]+:\/\//i.test(value) || value.startsWith('data:')) return value
  if (/^[a-z]:\\/i.test(value)) return `file:///${value.replace(/\\/g, '/')}`
  return value.replace(/\\/g, '/')
}

export default function PetAvatar() {
  const petAnim = useStore((s) => s.petAnim)
  const appearance = useStore((s) => s.appearance)
  const current = getEmotionAppearance(appearance, petAnim)
  const spriteAnim = useMemo(() => SPRITE_ANIMS[petAnim], [petAnim])
  const [spriteFrame, setSpriteFrame] = useState(0)

  useEffect(() => {
    setSpriteFrame(0)
    if (current.type !== 'spritesheet') return

    const interval = window.setInterval(() => {
      setSpriteFrame((frame) => (frame + 1) % spriteAnim.frames)
    }, 1000 / spriteAnim.fps)

    return () => window.clearInterval(interval)
  }, [current.type, current.value, spriteAnim.frames, spriteAnim.fps])

  const getAnimClass = () => {
    switch (petAnim) {
      case 'waving': return 'animate-bounce'
      case 'waiting': return 'opacity-80'
      case 'jumping': return 'animate-bounce'
      case 'failed': return 'opacity-70'
      default:       return ''
    }
  }

  const isImageType = current.type === 'image' || current.type === 'gif'
  const isSpritesheet = current.type === 'spritesheet'
  const spriteFrameIndex = spriteFrame % spriteAnim.frames
  const assetUrl = toAssetUrl(current.value)

  return (
    <div
      className="inline-flex flex-col items-center justify-center h-32 px-3 pointer-events-auto"
      data-companion-hitbox
    >
      {isSpritesheet ? (
        <div
          className={`relative select-none ${getAnimClass()}`}
          style={{
            width: 120,
            height: 120,
            filter: 'drop-shadow(0 4px 16px rgba(0, 0, 0, 0.08))',
          }}
        >
          <div
            className="absolute left-1/2 top-1/2 transition-opacity duration-500"
            style={{
              width: SPRITE_CELL_WIDTH,
              height: SPRITE_CELL_HEIGHT,
              backgroundImage: `url("${assetUrl}")`,
              backgroundRepeat: 'no-repeat',
              backgroundSize: `${SPRITE_COLUMNS * SPRITE_CELL_WIDTH}px ${SPRITE_ROWS * SPRITE_CELL_HEIGHT}px`,
              backgroundPosition: `-${spriteFrameIndex * SPRITE_CELL_WIDTH}px -${spriteAnim.row * SPRITE_CELL_HEIGHT}px`,
              imageRendering: 'pixelated',
              transform: `translate(-50%, -50%) scale(${0.58 * current.scale})`,
              transformOrigin: 'center',
            }}
            aria-label="pet"
          />
        </div>
      ) : isImageType ? (
        <div className={getAnimClass()}>
          <img
            src={assetUrl}
            alt="pet"
            className="transition-all duration-500 select-none"
            style={{
              transform: `scale(${current.scale})`,
              filter: 'drop-shadow(0 4px 16px rgba(0, 0, 0, 0.08))',
              maxWidth: '120px',
              maxHeight: '100px',
              objectFit: 'contain',
            }}
            draggable={false}
          />
        </div>
      ) : (
        <div className={getAnimClass()}>
          <div
            className="text-5xl transition-all duration-500 select-none"
            style={{
              textShadow: '0 4px 20px rgba(14, 165, 233, 0.4)',
              transform: `scale(${current.scale})`,
            }}
          >
            {current.value}
          </div>
        </div>
      )}
      <span className="text-xs text-slate-700/80 mt-1 transition-opacity duration-300 px-2 py-0.5 rounded-full bg-white/40 backdrop-blur-sm">
        {ANIM_LABELS[petAnim]}
      </span>
    </div>
  )
}
