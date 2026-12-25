import { useState } from 'react'

// Displays high-craft concept product imagery for each project, with graceful
// fallback if an asset fails to load. Always carries a clear preview badge.

export function ProjectArtwork({ image, imageAlt, title, badgeText = 'CONCEPT VISUAL' }) {
  const [failed, setFailed] = useState(false)

  return (
    <div className="proj-visual">
      {!failed && image ? (
        <img
          src={image}
          alt={imageAlt || `${title} concept visual`}
          className="proj-visual-img"
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="proj-visual-fallback" aria-hidden="true">
          <span>{title}</span>
        </div>
      )}
      <div className="proj-visual-scrim" aria-hidden="true" />
      <span className="proj-visual-badge">{badgeText}</span>
    </div>
  )
}
