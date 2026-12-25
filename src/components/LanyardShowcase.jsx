import { useEffect, useMemo, useRef, useState } from 'react'

function getTimeInZone(timeZone) {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date())
  } catch {
    return '--:--:--'
  }
}

function getLocalTime() {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date())
  } catch {
    return '--:--:--'
  }
}

export function LanyardShowcase({ projects, processSteps, onOpenProject }) {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  )
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
      : false
  )
  const [karachiTime, setKarachiTime] = useState(() => getTimeInZone('Asia/Karachi'))
  const [localTime, setLocalTime] = useState(getLocalTime)
  const [hoveredId, setHoveredId] = useState(null)
  const [dropped, setDropped] = useState(false)

  const stageRef = useRef(null)
  const phoneRefs = useRef([])
  const strapRefs = useRef([])
  const dragRef = useRef({ active: false, index: -1, startX: 0, startY: 0, lastX: 0, moved: false })

  // Pendulum physics state per phone (angle in rad, angular vel, y drop offset, y vel)
  const physRef = useRef([])

  const visibleProjects = useMemo(
    () => (isMobile ? projects.slice(0, 3) : projects.slice(0, 5)),
    [projects, isMobile]
  )

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768)
    window.addEventListener('resize', onResize)
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const onMq = (e) => setReducedMotion(e.matches)
    mq?.addEventListener?.('change', onMq)
    return () => {
      window.removeEventListener('resize', onResize)
      mq?.removeEventListener?.('change', onMq)
    }
  }, [])

  // Dual live clocks: Karachi vs Visitor's local clock
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.hidden) return
      setKarachiTime(getTimeInZone('Asia/Karachi'))
      setLocalTime(getLocalTime())
    }, 1000)
    return () => window.clearInterval(id)
  }, [])

  // Trigger drop-in bounce when scrolled into view
  useEffect(() => {
    const node = stageRef.current
    if (!node || typeof IntersectionObserver === 'undefined') {
      const t = window.setTimeout(() => setDropped(true), 0)
      return () => window.clearTimeout(t)
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setDropped(true)
          obs.disconnect()
        }
      },
      { threshold: 0.18 }
    )
    obs.observe(node)
    return () => obs.disconnect()
  }, [])

  // Run lightweight 60fps damped pendulum + drop-bounce physics loop
  useEffect(() => {
    const count = visibleProjects.length
    physRef.current = visibleProjects.map((_, i) => ({
      angle: ((i - (count - 1) / 2) * 0.08),
      vel: 0,
      dropY: dropped ? 0 : -220 - i * 48,
      dropVel: 0,
      tiltX: 0,
      tiltY: 0,
    }))

    if (reducedMotion || !dropped) return

    // Seed an initial gentle playful swing when dropping in
    physRef.current.forEach((p, i) => {
      p.dropY = -200 - i * 42
      p.dropVel = 0
      p.vel = (i % 2 === 0 ? 1 : -1) * (0.6 + i * 0.14)
    })

    let raf = 0
    let last = performance.now()
    const anchorY = 0

    const tick = (now) => {
      const dt = Math.min(0.032, (now - last) / 1000)
      last = now
      const stageRect = stageRef.current?.getBoundingClientRect()
      const stageW = stageRect?.width || 1100

      physRef.current.forEach((p, i) => {
        const isDragging = dragRef.current.active && dragRef.current.index === i

        // Vertical drop spring-bounce into rest position y=0
        const kDrop = 34
        const cDrop = 6.2
        const ay = -kDrop * p.dropY - cDrop * p.dropVel
        p.dropVel += ay * dt
        p.dropY += p.dropVel * dt

        // Pendulum angular gravity + damping + gentle idle breeze
        if (!isDragging) {
          const restAngle = (i - (count - 1) / 2) * 0.025
          const breeze = Math.sin(now * 0.0009 + i * 1.35) * 0.045
          const g = 14.5
          const damping = 1.95
          const alpha = -g * Math.sin(p.angle - restAngle) - damping * p.vel + breeze
          p.vel += alpha * dt
          p.angle += p.vel * dt
          p.angle = Math.max(-0.72, Math.min(0.72, p.angle))
        }

        const phoneEl = phoneRefs.current[i]
        const strapEl = strapRefs.current[i]
        const ropeLen = isMobile ? 115 + (i % 2) * 32 : 145 + (i % 2) * 58
        const deg = (p.angle * 180) / Math.PI

        if (phoneEl) {
          const px = Math.sin(p.angle) * ropeLen
          const py = Math.cos(p.angle) * ropeLen + p.dropY
          phoneEl.style.transform = `translate3d(${px}px, ${py}px, 0) rotate(${deg}deg) perspective(900px) rotateX(${p.tiltX}deg) rotateY(${p.tiltY}deg)`
        }

        if (strapEl) {
          // Anchor at top-center, stretch curved lanyard SVG path down to phone top ring
          const spread = (i - (count - 1) / 2) * (isMobile ? 96 : Math.min(190, stageW / (count + 0.9)))
          const startX = stageW / 2
          const endX = startX + spread + Math.sin(p.angle) * ropeLen
          const endY = Math.max(24, Math.cos(p.angle) * ropeLen + p.dropY + 6)
          const ctrlX = (startX + endX) / 2 + Math.sin(p.angle) * 24
          const ctrlY = (anchorY + endY) * 0.42
          strapEl.setAttribute('d', `M ${startX} 0 Q ${ctrlX} ${ctrlY} ${endX} ${endY}`)
        }
      })

      raf = window.requestAnimationFrame(tick)
    }

    raf = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(raf)
  }, [visibleProjects, dropped, reducedMotion, isMobile])

  const onPointerDown = (index, e) => {
    if (reducedMotion) return
    dragRef.current = {
      active: true,
      index,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      moved: false,
    }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  const onPointerMove = (index, e) => {
    const p = physRef.current[index]
    if (!p) return
    if (dragRef.current.active && dragRef.current.index === index) {
      const dx = e.clientX - dragRef.current.lastX
      const totalDist = Math.hypot(e.clientX - dragRef.current.startX, e.clientY - dragRef.current.startY)
      if (totalDist > 8) dragRef.current.moved = true
      dragRef.current.lastX = e.clientX
      p.angle = Math.max(-0.7, Math.min(0.7, p.angle + dx * 0.0085))
      p.vel = dx * 0.14
    } else if (!isMobile) {
      const rect = e.currentTarget.getBoundingClientRect()
      const nx = (e.clientX - rect.left) / rect.width - 0.5
      const ny = (e.clientY - rect.top) / rect.height - 0.5
      p.tiltY = nx * 14
      p.tiltX = -ny * 10
    }
  }

  const onPointerUp = (index, project) => {
    const wasMoved = dragRef.current.moved
    dragRef.current.active = false
    dragRef.current.index = -1
    if (!wasMoved) {
      onOpenProject(project)
    }
  }

  const onPointerLeave = (index) => {
    setHoveredId(null)
    const p = physRef.current[index]
    if (p) {
      p.tiltX = 0
      p.tiltY = 0
    }
  }

  return (
    <div className="lanyard-section-shell">
      <div className="lanyard-topbar">
        <div className="lanyard-brand">
          <span className="lanyard-dot" aria-hidden="true" />
          <span>04 / INTERACTIVE PROCESS &amp; LANYARD STAGE</span>
        </div>
      </div>

      {/* Interactive Physics Stage */}
      <div
        ref={stageRef}
        className={`lanyard-stage ${reducedMotion ? 'is-static' : ''}`}
      >
        {/* Top-center metal lanyard anchor clamp */}
        <div className="lanyard-anchor" aria-hidden="true">
          <span className="anchor-ring" />
          <span className="anchor-clamp" />
        </div>

        {/* Dynamic curved lanyard straps */}
        {!reducedMotion && (
          <svg className="lanyard-straps" aria-hidden="true">
            {visibleProjects.map((proj, i) => (
              <path
                key={proj.id}
                ref={(el) => {
                  strapRefs.current[i] = el
                }}
                d=""
                className={`lanyard-strap ${hoveredId === proj.id ? 'is-active' : ''}`}
              />
            ))}
          </svg>
        )}

        {/* Headline & Strong Value Statement behind hanging phones */}
        <div className="lanyard-copy">
          <h2 className="lanyard-headline">
            <span className="lh-line">FROM IDEA</span>
            <span className="lh-line lh-accent">TO SHIPPED PRODUCT.</span>
          </h2>
          <p className="lanyard-tagline">
            Full-stack web apps, cross-platform Flutter experiences, and data-driven dashboards — engineered cleanly, led from concept to launch, and built to deliver measurable outcomes.
          </p>
          <span className="lanyard-hint">
            <span className="hint-pulse" aria-hidden="true" />
            Real builds · Built &amp; led end-to-end
          </span>
        </div>

        {/* Hanging Mini Phone Mockups */}
        <div className="lanyard-phones" role="list" aria-label="Swinging project phones">
          {visibleProjects.map((project, i) => (
            <div
              key={project.id}
              className="lanyard-slot"
              role="listitem"
            >
              <button
                type="button"
                ref={(el) => {
                  phoneRefs.current[i] = el
                }}
                className={`lanyard-phone ${hoveredId === project.id ? 'is-hovered' : ''}`}
                onPointerDown={(e) => onPointerDown(i, e)}
                onPointerMove={(e) => onPointerMove(i, e)}
                onPointerUp={() => onPointerUp(i, project)}
                onPointerCancel={() => {
                  dragRef.current.active = false
                }}
                onPointerEnter={() => setHoveredId(project.id)}
                onPointerLeave={() => onPointerLeave(i)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onOpenProject(project)
                  }
                }}
                aria-label={`Open ${project.title} project details`}
                data-cursor="SWING"
              >
                <span className="lphone-clip" aria-hidden="true" />
                <span className="lphone-notch" aria-hidden="true" />
                <div className="lphone-screen">
                  <img
                    src={project.image}
                    alt={project.imageAlt}
                    className="lphone-img"
                    loading="lazy"
                    draggable={false}
                  />
                  <div className="lphone-overlay">
                    <span className="lphone-idx">{project.index}</span>
                    <strong className="lphone-title">{project.title}</strong>
                    <span className="lphone-role">{project.categoryLabel}</span>
                  </div>
                </div>
              </button>
            </div>
          ))}
        </div>

        {/* Bottom dual live clocks */}
        <div className="lanyard-clocks">
          <div>
            <small>MY TIME (KARACHI)</small>
            <strong>{karachiTime} PKT</strong>
          </div>
          <div className="lclock-right">
            <small>YOUR TIME</small>
            <strong>{localTime}</strong>
          </div>
        </div>
      </div>

      {/* Compact 4-Step Engineering Process Strip below the interactive lanyard */}
      <div className="lanyard-process-strip">
        {processSteps.map((item) => (
          <div key={item.step} className="lp-step">
            <span className="lp-num">{item.step}</span>
            <div>
              <strong>{item.title}</strong>
              <p>{item.description}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
