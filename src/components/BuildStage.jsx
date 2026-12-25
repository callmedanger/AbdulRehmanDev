export function BuildStage({
  phase,
  mode,
  progress,
  elapsedMs,
  durationMs,
  reducedMotion,
  frameState,
  simulationLabel,
  onSkip,
  onPauseToggle,
  onReplay,
}) {
  const isAnimating = phase === 'playing' || phase === 'paused'
  const secs = (elapsedMs / 1000).toFixed(1).padStart(4, '0')
  const totalSecs = (durationMs / 1000).toFixed(1).padStart(4, '0')

  return (
    <>
      {isAnimating && (
        <div
          className="build-stage"
          aria-hidden="true"
          data-testid="build-stage-overlay"
        >
          {frameState.outlines.map((box) => (
            <div
              key={box.id}
              className="build-outline"
              style={{
                transform: `translate3d(${box.left}px, ${box.top}px, 0)`,
                width: `${box.width}px`,
                height: `${box.height}px`,
                borderColor: box.color,
                opacity: box.progress > 0.88 ? (1 - box.progress) / 0.12 : 1,
              }}
            >
              <span className="build-handle build-handle--tl" style={{ borderColor: box.color }} />
              <span className="build-handle build-handle--tr" style={{ borderColor: box.color }} />
              <span className="build-handle build-handle--bl" style={{ borderColor: box.color }} />
              <span className="build-handle build-handle--br" style={{ borderColor: box.color }} />
              <span
                className="build-outline-badge"
                style={{ backgroundColor: box.color }}
              >
                {box.cursorName} · {box.sizeText}
              </span>
            </div>
          ))}

          {frameState.cursors.map((cursor) => (
            <div
              key={cursor.id}
              className={`build-cursor ${cursor.clicking ? 'is-clicking' : ''}`}
              style={{
                transform: `translate3d(${cursor.x}px, ${cursor.y}px, 0)`,
                opacity: cursor.opacity,
              }}
            >
              <svg
                width="22"
                height="24"
                viewBox="0 0 22 24"
                fill="none"
                className="build-cursor-svg"
              >
                <path
                  d="M2.2 1.8L19.4 10.6L11.3 12.8L8.4 21.4L2.2 1.8Z"
                  fill={cursor.color}
                  stroke="#08080a"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
              </svg>
              <span
                className="build-cursor-tag"
                style={{ backgroundColor: cursor.color }}
              >
                {cursor.name}
              </span>
            </div>
          ))}
        </div>
      )}

      {isAnimating && (
        <aside
          className="build-hud"
          aria-label="Intro simulation controls"
          data-testid="build-hud"
        >
          <div className="build-hud-meta">
            <span className="build-hud-dot" aria-hidden="true" />
            <span className="build-hud-title">
              {mode === 'extended' ? 'REPLAY' : 'INTRO'} · {simulationLabel}
            </span>
          </div>

          <div className="build-hud-track" aria-hidden="true">
            <div
              className="build-hud-fill"
              style={{ transform: `scaleX(${Math.max(0, Math.min(1, progress))})` }}
            />
          </div>

          <div className="build-hud-actions">
            <span className="build-hud-time" aria-hidden="true">
              {secs}s / {totalSecs}s
            </span>
            <button
              type="button"
              className="hud-btn"
              onClick={onPauseToggle}
            >
              {phase === 'paused' ? 'Resume' : 'Pause'}
            </button>
            <button
              type="button"
              className="hud-btn hud-btn--accent"
              onClick={onSkip}
            >
              Skip
            </button>
          </div>
        </aside>
      )}

      {phase === 'done' && !reducedMotion && (
        <div className="sr-only" aria-live="polite">
          Scripted intro animation finished. Portfolio content is fully interactive.
        </div>
      )}

      {phase === 'done' && reducedMotion && (
        <div className="reduced-motion-note">
          <span>Reduced motion enabled — showing static portfolio</span>
          <button
            type="button"
            className="text-link-btn"
            onClick={() => onReplay('extended')}
            disabled
            title="Disabled while prefers-reduced-motion is active"
          >
            Animation paused by OS setting
          </button>
        </div>
      )}
    </>
  )
}
