import { useEffect, useRef, useState } from 'react'
import { ProjectArtwork } from './ProjectArtwork'

export function ReelModal({ isOpen, projects, onClose, onOpenProject }) {
  if (!isOpen) return null
  return (
    <ReelModalContent
      projects={projects}
      onClose={onClose}
      onOpenProject={onOpenProject}
    />
  )
}

function ReelModalContent({ projects, onClose, onOpenProject }) {
  const [activeIndex, setActiveIndex] = useState(0)
  const [playing, setPlaying] = useState(true)
  const closeBtnRef = useRef(null)

  useEffect(() => {
    const prevFocus = document.activeElement
    closeBtnRef.current?.focus()
    document.body.style.overflow = 'hidden'
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') {
        setActiveIndex((idx) => (idx + 1) % projects.length)
      }
      if (e.key === 'ArrowLeft') {
        setActiveIndex((idx) => (idx - 1 + projects.length) % projects.length)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = ''
      prevFocus?.focus?.()
    }
  }, [onClose, projects.length])

  useEffect(() => {
    if (!playing) return
    const id = window.setInterval(() => {
      setActiveIndex((idx) => (idx + 1) % projects.length)
    }, 3600)
    return () => window.clearInterval(id)
  }, [playing, projects.length])

  const current = projects[activeIndex]

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reel-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="modal-panel modal-panel--reel">
        <div className="modal-header">
          <div>
            <span className="modal-eyebrow">INTERACTIVE SHOWCASE REEL · DEMO VISUALS</span>
            <h2 id="reel-modal-title" className="modal-title">
              Selected Work Walkthrough
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="Close reel"
          >
            ✕
          </button>
        </div>

        <div className="reel-stage">
          <div className="reel-frame">
            <ProjectArtwork
              image={current.image}
              imageAlt={current.imageAlt}
              title={current.title}
              badgeText="CONCEPT PREVIEW"
            />
          </div>
          <div className="reel-meta">
            <div className="reel-index">
              {current.index} / 0{projects.length} · {current.role.toUpperCase()}
            </div>
            <h3>{current.title}</h3>
            <p>{current.subtitle}</p>
            <div className="reel-result">{current.result}</div>
            <div className="reel-controls">
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() =>
                  setActiveIndex((idx) => (idx - 1 + projects.length) % projects.length)
                }
              >
                ← Prev
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setPlaying((p) => !p)}
              >
                {playing ? 'Pause' : 'Play'}
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setActiveIndex((idx) => (idx + 1) % projects.length)}
              >
                Next →
              </button>
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={() => {
                  onClose()
                  onOpenProject(current)
                }}
              >
                Open Case Study
              </button>
            </div>
          </div>
        </div>

        <div className="reel-tabs" role="tablist" aria-label="Choose project slide">
          {projects.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={idx === activeIndex}
              className={`reel-tab ${idx === activeIndex ? 'is-active' : ''}`}
              onClick={() => {
                setActiveIndex(idx)
                setPlaying(false)
              }}
            >
              <span>{p.index}</span>
              <strong>{p.title}</strong>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
