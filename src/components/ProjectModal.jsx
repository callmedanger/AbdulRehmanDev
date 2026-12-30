import { useEffect, useRef } from 'react'
import { trackEvent } from '../utils/analyticsTracker'
import { ProjectArtwork } from './ProjectArtwork'

export function ProjectModal({ project, onClose, email }) {
  const closeBtnRef = useRef(null)

  useEffect(() => {
    if (!project) return
    const prevFocus = document.activeElement
    closeBtnRef.current?.focus()
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = ''
      prevFocus?.focus?.()
    }
  }, [project, onClose])

  if (!project) return null

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <span className="modal-eyebrow">
              {project.index} / {project.year} · {project.role}
            </span>
            <h2 id="project-modal-title" className="modal-title">
              {project.title}
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="Close project details"
          >
            ✕
          </button>
        </div>

        <div className="modal-body">
          <div className="modal-artwork-wrap">
            <ProjectArtwork
              image={project.image}
              imageAlt={project.imageAlt}
              title={project.title}
              badgeText="CONCEPT VISUAL"
            />
            <p className="modal-caption">{project.visualNote}</p>
          </div>

          <div className="modal-details">
            <p className="modal-lead">{project.subtitle}</p>
            <p className="modal-copy">{project.summary}</p>

            <div className="modal-result">
              <span className="modal-label">OUTCOME</span>
              <p>{project.result}</p>
            </div>

            <div className="modal-block">
              <span className="modal-label">KEY RESPONSIBILITIES</span>
              <ul className="modal-list">
                {project.highlights.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="modal-block">
              <span className="modal-label">STACK</span>
              <div className="chip-row">
                {project.stack.map((tech) => (
                  <span key={tech} className="stack-chip">
                    {tech}
                  </span>
                ))}
              </div>
            </div>

            <div className="modal-actions">
              {project.liveUrl && (
                <a
                  className="btn btn--primary"
                  href={project.liveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackEvent('project_live_click', project.title, project.liveUrl)}
                >
                  Visit Live Demo ↗
                </a>
              )}
              <a
                className={project.liveUrl ? 'btn btn--ghost' : 'btn btn--primary'}
                href={`mailto:${email}?subject=${encodeURIComponent(`Inquiry about ${project.title}`)}`}
                onClick={() => trackEvent('email_click', `Project: ${project.title}`)}
              >
                Discuss this project
              </a>
              <button type="button" className="btn btn--ghost" onClick={onClose}>
                Back to work
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
