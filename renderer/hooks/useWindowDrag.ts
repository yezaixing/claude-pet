import { useEffect, useRef } from 'react'
import { useStore } from '../store'

export function useWindowDrag(enabled = true) {
  const ref = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const lastX = useRef(0)
  const lastY = useRef(0)

  useEffect(() => {
    if (!enabled) return
    const el = ref.current
    if (!el) return

    const setPetAnim = useStore.getState().setPetAnim

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return
      const target = e.target as HTMLElement
      if (!target.closest('[data-companion-hitbox]')) return
      if (target.closest('button, input, select, textarea, [data-no-drag]')) return
      dragging.current = true
      lastX.current = e.screenX
      lastY.current = e.screenY
    }

    const onMouseMove = (e: MouseEvent) => {
      if (!dragging.current) return
      const dx = e.screenX - lastX.current
      const dy = e.screenY - lastY.current
      lastX.current = e.screenX
      lastY.current = e.screenY
      if (dx !== 0 || dy !== 0) {
        window.companionAPI?.onWindowMove(dx, dy)
        setPetAnim(dx < 0 ? 'running-left' : 'running-right')
      }
    }

    const onMouseUp = () => {
      dragging.current = false
      setPetAnim('idle')
    }

    el.addEventListener('mousedown', onMouseDown)
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)

    return () => {
      el.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [enabled])

  return { dragRef: ref }
}
