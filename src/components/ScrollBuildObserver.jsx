import { useEffect, useRef, useState } from 'react'

// Scroll-triggered scripted design-tool builder for below-the-fold sections.
// As the user scrolls down into any [data-scroll-build] block, a colored cursor
// sweeps across its bounding outline and reveals it cleanly — zero layout shift.
// Respects prefers-reduced-motion and clears immediately if scrolled away or finished.

const AGENT_COLORS = {
  layout: { name: 'Layout', color: '#e5322d' },
  type: { name: 'Type', color: '#3b82f6' },
  media: { name: 'Media', color: '#10b981' },
  motion: { name: 'Motion', color: '#f59e0b' },
  system: { name: 'System', color: '#a855f7' },
}

export function ScrollBuildObserver({ disabled, resetKey }) {
  const [activeItems, setActiveItems] = useState([])
  const rafMapRef = useRef(new Map())
  const seenRef = useRef(new Set())

  useEffect(() => {
    const rafMap = rafMapRef.current
    if (disabled) {
      document.querySelectorAll('[data-scroll-build]').forEach((el) => {
        el.dataset.sbState = 'done'
        el.style.removeProperty('--sb-p')
      })
      return
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (prefersReduced) {
      document.querySelectorAll('[data-scroll-build]').forEach((el) => {
        el.dataset.sbState = 'done'
        el.style.removeProperty('--sb-p')
      })
      return
    }

    // Reset seen set on Replay so scrolling re-assembles the entire page
    seenRef.current = new Set()
    const nodes = Array.from(document.querySelectorAll('[data-scroll-build]'))
    nodes.forEach((el) => {
      const rect = el.getBoundingClientRect()
      if (rect.top < window.innerHeight * 0.92 && resetKey === 0) {
        // Already visible on load — mark done cleanly
        el.dataset.sbState = 'done'
        el.style.setProperty('--sb-p', '1')
        seenRef.current.add(el)
      } else {
        el.dataset.sbState = 'waiting'
        el.style.setProperty('--sb-p', '0')
      }
    })

    const isMobile = window.innerWidth < 768
    const duration = isMobile ? 620 : 880

    const animateElement = (el, index) => {
      const agentKey = el.dataset.sbAgent || 'layout'
      const agent = AGENT_COLORS[agentKey] || AGENT_COLORS.layout
      const id = `sb-${agentKey}-${index}-${Math.random().toString(36).slice(2, 6)}`
      const start = performance.now()
      el.dataset.sbState = 'building'

      const step = (now) => {
        const raw = (now - start) / duration
        const p = Math.max(0, Math.min(1, raw))
        const eased = 1 - Math.pow(1 - p, 3)
        el.style.setProperty('--sb-p', eased.toFixed(4))

        const rect = el.getBoundingClientRect()
        const visible = rect.bottom > 0 && rect.top < window.innerHeight

        if (p < 1 && visible) {
          const sx = rect.left + Math.min(rect.width * 0.12, 32)
          const sy = rect.top + Math.min(rect.height * 0.15, 28)
          const ex = rect.left + Math.min(rect.width - 18, rect.width * 0.86)
          const ey = rect.top + Math.min(rect.height - 18, 120)
          const cx = sx + (ex - sx) * eased
          const cy = sy + (ey - sy) * eased

          setActiveItems((prev) => {
            const others = prev.filter((item) => item.id !== id)
            return [
              ...others.slice(-3), // Keep at most 4 simultaneous cursor tags
              {
                id,
                left: rect.left,
                top: rect.top,
                width: Math.max(24, rect.width),
                height: Math.max(24, rect.height),
                cx,
                cy,
                color: agent.color,
                name: agent.name,
                progress: eased,
                sizeText: `${Math.round(rect.width)}×${Math.round(rect.height)}`,
              },
            ]
          })
          const frameId = window.requestAnimationFrame(step)
          rafMap.set(id, frameId)
        } else {
          el.dataset.sbState = 'done'
          el.style.setProperty('--sb-p', '1')
          el.style.removeProperty('--sb-p')
          setActiveItems((prev) => prev.filter((item) => item.id !== id))
          rafMap.delete(id)
        }
      }

      const frameId = window.requestAnimationFrame(step)
      rafMap.set(id, frameId)
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && !seenRef.current.has(entry.target)) {
            seenRef.current.add(entry.target)
            const idx = nodes.indexOf(entry.target)
            // Small stagger when multiple siblings enter together
            const delay = Math.min(180, (idx % 3) * 70)
            window.setTimeout(() => animateElement(entry.target, idx), delay)
            observer.unobserve(entry.target)
          }
        })
      },
      { threshold: 0.14, rootMargin: '0px 0px -40px 0px' }
    )

    nodes.forEach((el) => {
      if (!seenRef.current.has(el)) observer.observe(el)
    })

    return () => {
      observer.disconnect()
      rafMap.forEach((fid) => window.cancelAnimationFrame(fid))
      rafMap.clear()
      setActiveItems([])
    }
  }, [disabled, resetKey])

  if (!activeItems.length) return null

  return (
    <div className="scroll-build-overlay" aria-hidden="true">
      {activeItems.map((box) => (
        <div key={box.id}>
          <div
            className="build-outline"
            style={{
              transform: `translate3d(${box.left}px, ${box.top}px, 0)`,
              width: `${box.width}px`,
              height: `${box.height}px`,
              borderColor: box.color,
              opacity: box.progress > 0.8 ? (1 - box.progress) / 0.2 : 0.92,
            }}
          >
            <span className="build-handle build-handle--tl" style={{ borderColor: box.color }} />
            <span className="build-handle build-handle--tr" style={{ borderColor: box.color }} />
            <span className="build-handle build-handle--bl" style={{ borderColor: box.color }} />
            <span className="build-handle build-handle--br" style={{ borderColor: box.color }} />
            <span className="build-outline-badge" style={{ backgroundColor: box.color }}>
              {box.name} · {box.sizeText}
            </span>
          </div>
          <div
            className="build-cursor"
            style={{
              transform: `translate3d(${box.cx}px, ${box.cy}px, 0)`,
              opacity: box.progress > 0.85 ? (1 - box.progress) / 0.15 : 1,
            }}
          >
            <svg width="20" height="22" viewBox="0 0 22 24" fill="none" className="build-cursor-svg">
              <path
                d="M2.2 1.8L19.4 10.6L11.3 12.8L8.4 21.4L2.2 1.8Z"
                fill={box.color}
                stroke="#08080a"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
            </svg>
            <span className="build-cursor-tag" style={{ backgroundColor: box.color }}>
              {box.name}
            </span>
          </div>
        </div>
      ))}
    </div>
  )
}
