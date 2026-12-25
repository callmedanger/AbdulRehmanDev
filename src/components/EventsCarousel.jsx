import { useCallback, useEffect, useRef, useState } from 'react'

export function EventsCarousel({ items }) {
  const [active, setActive] = useState(0)
  const [paused, setPaused] = useState(false)
  const [inView, setInView] = useState(false)
  const [lightbox, setLightbox] = useState(null)
  const dragStartXRef = useRef(null)
  const rootRef = useRef(null)
  const total = items.length

  const goTo = useCallback(
    (index) => {
      setActive(((index % total) + total) % total)
    },
    [total]
  )

  const next = useCallback(() => goTo(active + 1), [active, goTo])
  const prev = useCallback(() => goTo(active - 1), [active, goTo])

  // Track visibility so auto-advance NEVER ticks while offscreen above or below.
  // When scrolling down to Events for the first time, it is guaranteed to start on slide 01 (Aptech Vision).
  useEffect(() => {
    const node = rootRef.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => setInView(entry.isIntersecting))
      },
      { threshold: 0.25 }
    )
    obs.observe(node)
    return () => obs.disconnect()
  }, [])

  // Gentle auto-advance ONLY when visible in viewport and not paused/lightboxed/reduced-motion
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (!inView || paused || lightbox || prefersReduced || total <= 1) return
    const id = window.setInterval(() => {
      setActive((i) => (i + 1) % total)
    }, 5600)
    return () => window.clearInterval(id)
  }, [inView, paused, lightbox, total])

  // Keyboard support for lightbox
  useEffect(() => {
    if (!lightbox) return
    const onKey = (e) => {
      if (e.key === 'Escape') setLightbox(null)
      if (e.key === 'ArrowRight') {
        const nextIdx = (items.findIndex((i) => i.id === lightbox.id) + 1) % total
        setLightbox(items[nextIdx])
        setActive(nextIdx)
      }
      if (e.key === 'ArrowLeft') {
        const prevIdx = (items.findIndex((i) => i.id === lightbox.id) - 1 + total) % total
        setLightbox(items[prevIdx])
        setActive(prevIdx)
      }
    }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [lightbox, items, total])

  const handlePointerDown = (e) => {
    dragStartXRef.current = e.clientX
  }

  const handlePointerUp = (e) => {
    if (dragStartXRef.current === null) return
    const dx = e.clientX - dragStartXRef.current
    dragStartXRef.current = null
    if (Math.abs(dx) > 48) {
      if (dx < 0) next()
      else prev()
    }
  }

  const current = items[active]

  return (
    <div
      ref={rootRef}
      className="events-carousel"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <div
        className="events-stage"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') next()
          if (e.key === 'ArrowLeft') prev()
        }}
        tabIndex={0}
        role="region"
        aria-roledescription="carousel"
        aria-label="Event highlights carousel"
        data-cursor="DRAG"
      >
        <div
          className="events-track"
          style={{ transform: `translate3d(-${active * 100}%, 0, 0)` }}
        >
          {items.map((item) => (
            <article key={item.id} className="events-slide">
              {item.video ? (
                <div className="events-photo-btn events-video-frame">
                  <video
                    className="events-video"
                    controls
                    playsInline
                    preload="metadata"
                    poster={item.image}
                    aria-label={`Video: ${item.title}`}
                  >
                    <source src={item.video} type="video/mp4" />
                    Your browser does not support the video element.
                  </video>
                  <span className="events-photo-tag">{item.tag}</span>
                </div>
              ) : (
                <button
                  type="button"
                  className="events-photo-btn"
                  onClick={() => setLightbox(item)}
                  aria-label={`Open full view of ${item.title}`}
                  data-cursor="ZOOM"
                >
                  {/* Soft blurred ambient layer so full uncropped portrait photos sit seamlessly */}
                  <img
                    src={item.image}
                    alt=""
                    aria-hidden="true"
                    className="events-photo-bg"
                    loading="lazy"
                  />
                  <img
                    src={item.image}
                    alt={item.imageAlt}
                    className="events-photo"
                    loading="lazy"
                    decoding="async"
                  />
                  <span className="events-photo-tag">{item.tag}</span>
                  <span className="events-zoom-hint" aria-hidden="true">↗</span>
                </button>
              )}

              <div className="events-slide-copy">
                <div className="events-meta-line">
                  <span className="events-index">{item.index} / 0{total}</span>
                  <span className="events-loc">{item.location} · {item.date}</span>
                </div>
                <h3 className="events-slide-title">{item.title}</h3>
                <p className="events-slide-caption">{item.caption}</p>

                <div className="events-slide-controls">
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={prev}
                    aria-label="Previous event photo"
                    data-cursor="PREV"
                  >
                    ← Prev
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={next}
                    aria-label="Next event photo"
                    data-cursor="NEXT"
                  >
                    Next →
                  </button>
                  <button
                    type="button"
                    className="btn btn--text btn--sm"
                    onClick={() => setPaused((p) => !p)}
                  >
                    {paused ? '▶ Auto-Play' : '❚❚ Pause'}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>

      {/* Progress & Thumbnail Strip */}
      <div className="events-thumbs" role="tablist" aria-label="Choose event highlight">
        {items.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={idx === active}
            className={`event-thumb ${idx === active ? 'is-active' : ''}`}
            onClick={() => goTo(idx)}
            data-cursor="VIEW"
          >
            <img
              src={item.image}
              alt=""
              className="event-thumb-img"
              style={{ objectPosition: item.focus || 'center 18%' }}
              loading="lazy"
            />
            <div className="event-thumb-meta">
              <span>{item.index}</span>
              <strong>{item.title.split('—')[0].trim()}</strong>
            </div>
          </button>
        ))}
      </div>

      <p className="events-note">
        Showing slide {current.index} of 0{total}: <strong>{current.title}</strong>. Captions are editable in <code>src/config/portfolioConfig.js</code>.
      </p>

      {/* Lightbox Modal */}
      {lightbox && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightbox(null)
          }}
        >
          <div className="modal-panel modal-panel--lightbox">
            <div className="modal-header">
              <div>
                <span className="modal-eyebrow">
                  {lightbox.tag} · {lightbox.location}
                </span>
                <h2 className="modal-title">{lightbox.title}</h2>
              </div>
              <button
                type="button"
                className="modal-close"
                onClick={() => setLightbox(null)}
                aria-label="Close full image"
              >
                ✕
              </button>
            </div>
            <div className="lightbox-body">
              <img
                src={lightbox.image}
                alt={lightbox.imageAlt}
                className="lightbox-img"
              />
              <p className="lightbox-caption">{lightbox.caption}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
