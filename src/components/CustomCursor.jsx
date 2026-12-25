import { useEffect, useRef, useState } from 'react'

// Subtle editorial magnetic ring cursor for fine-pointer desktop devices.
// Automatically hidden during the scripted build intro, on touch devices, and under reduced motion.

export function CustomCursor({ hidden }) {
  const dotRef = useRef(null)
  const ringRef = useRef(null)
  const [label, setLabel] = useState('')
  const [hovering, setHovering] = useState(false)
  const [pressed, setPressed] = useState(false)
  const [enabled, setEnabled] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const fine = window.matchMedia('(pointer: fine)').matches
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!fine || reduced) return

    const t = window.setTimeout(() => setEnabled(true), 0)
    document.documentElement.classList.add('has-custom-cursor')

    let mx = window.innerWidth / 2
    let my = window.innerHeight / 2
    let rx = mx
    let ry = my
    let raf = 0

    const onMove = (e) => {
      mx = e.clientX
      my = e.clientY
      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${mx}px, ${my}px, 0) translate(-50%, -50%)`
      }
      const target = e.target?.closest?.('[data-cursor], a, button, [role="tab"]')
      if (target) {
        setHovering(true)
        setLabel(target.getAttribute?.('data-cursor') || '')
      } else {
        setHovering(false)
        setLabel('')
      }
    }

    const onDown = () => setPressed(true)
    const onUp = () => setPressed(false)
    const onLeave = () => {
      setHovering(false)
      setLabel('')
    }

    const tick = () => {
      rx += (mx - rx) * 0.16
      ry += (my - ry) * 0.16
      if (ringRef.current) {
        ringRef.current.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`
      }
      raf = window.requestAnimationFrame(tick)
    }

    window.addEventListener('mousemove', onMove, { passive: true })
    window.addEventListener('mousedown', onDown)
    window.addEventListener('mouseup', onUp)
    document.addEventListener('mouseleave', onLeave)
    raf = window.requestAnimationFrame(tick)

    return () => {
      window.clearTimeout(t)
      window.cancelAnimationFrame(raf)
      document.documentElement.classList.remove('has-custom-cursor')
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('mouseup', onUp)
      document.removeEventListener('mouseleave', onLeave)
    }
  }, [])

  if (!enabled || hidden) return null

  return (
    <div className="custom-cursor-layer" aria-hidden="true">
      <div
        ref={ringRef}
        className={`cursor-ring ${hovering ? 'is-hover' : ''} ${label ? 'has-label' : ''} ${pressed ? 'is-down' : ''}`}
      >
        {label && <span className="cursor-label">{label}</span>}
      </div>
      <div ref={dotRef} className={`cursor-dot ${pressed ? 'is-down' : ''}`} />
    </div>
  )
}
