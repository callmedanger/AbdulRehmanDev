import { useEffect, useRef } from 'react'
import { downloadCvSummary } from '../utils/downloadCv'

export function CvModal({ isOpen, config, onClose }) {
  const closeBtnRef = useRef(null)

  useEffect(() => {
    if (!isOpen) return
    const prevFocus = document.activeElement
    closeBtnRef.current?.focus()
    document.body.style.overflow = 'hidden'
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = ''
      prevFocus?.focus?.()
    }
  }, [isOpen, onClose])

  if (!isOpen) return null
  const { profile, experience, education, events, skills, projects, landingPages } = config

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cv-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="modal-panel modal-panel--cv">
        <div className="modal-header no-print">
          <div>
            <span className="modal-eyebrow">CURRICULUM VITAE · SUMMARY</span>
            <h2 id="cv-modal-title" className="modal-title">
              {profile.fullName}
            </h2>
          </div>
          <div className="cv-header-actions">
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() => downloadCvSummary(config)}
              data-cursor="SAVE"
            >
              ↓ Download CV
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => window.print()}
            >
              Print / PDF
            </button>
            <button
              ref={closeBtnRef}
              type="button"
              className="modal-close"
              onClick={onClose}
              aria-label="Close CV preview"
            >
              ✕
            </button>
          </div>
        </div>

        <article className="cv-sheet">
          <header className="cv-top">
            <h1>{profile.fullName}</h1>
            <p className="cv-role">{profile.roleHeadline}</p>
            <p className="cv-contact-line">
              {profile.location} · {profile.email} · LinkedIn: {profile.socials.linkedin}
            </p>
          </header>

          <section className="cv-section">
            <h3>Experience</h3>
            {experience.map((item) => (
              <div key={item.id || item.role} className="cv-row">
                <div>
                  <strong>{item.role}</strong> — {item.org} ({item.meta})
                </div>
                <span className="cv-date">{item.period}</span>
                <p>{item.detail}</p>
              </div>
            ))}
          </section>

          <section className="cv-section">
            <h3>Selected Projects</h3>
            {projects.map((p) => (
              <div key={p.id} className="cv-row">
                <div>
                  <strong>{p.title}</strong> ({p.role}) — {p.category}
                </div>
                <span className="cv-date">{p.year}</span>
                <p>{p.subtitle}. Result: {p.result}.</p>
              </div>
            ))}
          </section>

          <section className="cv-section">
            <h3>Live Landing Pages ({landingPages.length})</h3>
            <p className="cv-skills-line">
              {landingPages.map((lp) => lp.title).join(' · ')}
            </p>
          </section>

          <section className="cv-section">
            <h3>Events &amp; Hackathons</h3>
            {events.map((ev) => (
              <div key={ev.title} className="cv-row">
                <div>
                  <strong>{ev.title}</strong> — {ev.meta}
                </div>
                <p>{ev.detail}</p>
              </div>
            ))}
          </section>

          <section className="cv-section">
            <h3>Education &amp; Certifications</h3>
            {education.map((ed) => (
              <div key={ed.title} className="cv-row">
                <div>
                  <strong>{ed.title}</strong> — {ed.org}
                </div>
                <span className="cv-date">{ed.period}</span>
                <p>{ed.detail}</p>
              </div>
            ))}
          </section>

          <section className="cv-section">
            <h3>Technical Skills</h3>
            <p className="cv-skills-line">
              {skills.flatMap((g) => g.items).join(' · ')}
            </p>
          </section>

          <p className="cv-note no-print">
            Click <strong>↓ Download CV</strong> to save a standalone printable summary file (<code>Abdul-Rehman-Ilyas-CV.html</code>), or use <strong>Print / PDF</strong> to export directly as PDF.
          </p>
        </article>
      </div>
    </div>
  )
}
