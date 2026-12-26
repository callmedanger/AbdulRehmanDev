import { useEffect, useMemo, useRef, useState } from 'react'

// 4-quadrant orbital Stack Map layout matching the reference animated UI.
// Every skill maps factually to Abdul Rehman's actual portfolio stack & projects.
const QUADRANT_DEFS = [
  {
    id: 'frontend',
    label: 'Frontend & Motion',
    shortLabel: 'Frontend',
    subtitle: 'Interfaces, 3D & UI/UX',
    sectorClass: 's-fe',
    labelClass: 'q-fe',
    color: '#00a7a5',
    textLight: '#006b69',
    textDark: '#2dd4bf',
    tools: ['React', 'Three.js', 'GSAP', 'Locomotive Scroll', 'Figma'],
    projects: ['furnexa', 'citiguide', 'business-analytics-dashboard'],
  },
  {
    id: 'backend',
    label: 'Backend & APIs',
    shortLabel: 'Backend',
    subtitle: 'Server logic & MVC systems',
    sectorClass: 's-be',
    labelClass: 'q-be',
    color: '#5f9a00',
    textLight: '#437000',
    textDark: '#a3e635',
    tools: ['Node.js', 'Express', 'ASP.NET Core', 'C#', 'PHP', 'Laravel'],
    projects: ['furnexa', 'mall-management', 'hotel-management'],
  },
  {
    id: 'mobile-db',
    label: 'Mobile & Databases',
    shortLabel: 'Mobile & DB',
    subtitle: 'Cross-platform apps & data stores',
    sectorClass: 's-mb',
    labelClass: 'q-mb',
    color: '#e5322d',
    textLight: '#b81e1a',
    textDark: '#f87171',
    tools: ['Flutter', 'Dart', 'MongoDB', 'MySQL', 'SQL Server', 'Firebase'],
    projects: ['furnexa', 'citiguide', 'mall-management', 'hotel-management'],
  },
  {
    id: 'data',
    label: 'Data & Analytics',
    shortLabel: 'Data & AI',
    subtitle: 'Analysis, scripts & BI dashboards',
    sectorClass: 's-da',
    labelClass: 'q-da',
    color: '#6c7cff',
    textLight: '#4b59dd',
    textDark: '#8b97ff',
    tools: ['Python', 'R', 'Pandas', 'NumPy', 'Tableau'],
    projects: ['business-analytics-dashboard'],
  },
]

// Collision-free polar-to-Cartesian coordinates in map units (1em = 1cqw, -49..49)
const NODE_POSITIONS = {
  // Top-Right: Frontend & Motion
  'Locomotive Scroll': { x: 18, y: -39.5 },
  Figma: { x: 12.5, y: -29.5 },
  'Three.js': { x: 35, y: -29.5 },
  GSAP: { x: 16.5, y: -19 },
  React: { x: 33, y: -12.5 },
  // Bottom-Right: Backend & APIs
  'C#': { x: 24, y: 8 },
  PHP: { x: 39, y: 13 },
  'Node.js': { x: 23.5, y: 19 },
  Express: { x: 12.5, y: 30 },
  'ASP.NET Core': { x: 33, y: 30 },
  Laravel: { x: 20, y: 40.5 },
  // Bottom-Left: Mobile & Databases
  Dart: { x: -24, y: 8 },
  MySQL: { x: -39, y: 13 },
  Flutter: { x: -23.5, y: 19 },
  MongoDB: { x: -12.5, y: 30 },
  'SQL Server': { x: -33, y: 30 },
  Firebase: { x: -20, y: 40.5 },
  // Top-Left: Data & Analytics
  Python: { x: -18, y: -40 },
  Pandas: { x: -33.5, y: -30 },
  NumPy: { x: -14, y: -23.5 },
  Tableau: { x: -34.5, y: -17.5 },
  R: { x: -24, y: -8 },
}

export function TechStackLab({ skillGroups, projects = [], onOpenProject }) {
  const [activeId, setActiveId] = useState(QUADRANT_DEFS[0].id)
  const [isPaused, setIsPaused] = useState(false)
  const [isVisible, setIsVisible] = useState(false)
  const rootRef = useRef(null)

  // Build quadrant list synced against portfolioConfig.skills so edits stay truthful
  const quadrants = useMemo(() => {
    const configSet = new Set(skillGroups.flatMap((g) => g.items))
    return QUADRANT_DEFS.map((q) => {
      const validTools = q.tools.filter((t) => configSet.has(t))
      return {
        ...q,
        tools: validTools.length > 0 ? validTools : q.tools,
      }
    })
  }, [skillGroups])

  const allNodes = useMemo(
    () =>
      quadrants.flatMap((q) =>
        q.tools.map((name) => ({
          name,
          groupId: q.id,
          color: q.color,
          coords: NODE_POSITIONS[name] || { x: 0, y: 0 },
        }))
      ),
    [quadrants]
  )

  const activeQuadrant = useMemo(
    () => quadrants.find((q) => q.id === activeId) || quadrants[0],
    [quadrants, activeId]
  )

  const linkedProjects = useMemo(
    () => projects.filter((p) => activeQuadrant?.projects?.includes(p.id)),
    [projects, activeQuadrant]
  )

  // Observe visibility so auto-cycle runs smoothly while the section is on screen
  useEffect(() => {
    const el = rootRef.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsVisible(true)
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => setIsVisible(entry.isIntersecting),
      { threshold: 0.15 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Auto-cycle active quadrant (pauses on hover/focus or reduced motion)
  useEffect(() => {
    if (isPaused || !isVisible) return
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (prefersReduced) return

    const ids = quadrants.map((q) => q.id)
    const timer = window.setInterval(() => {
      setActiveId((prev) => {
        const idx = ids.indexOf(prev)
        return ids[(idx + 1) % ids.length]
      })
    }, 3400)

    return () => window.clearInterval(timer)
  }, [isPaused, isVisible, quadrants])

  const activateGroup = (id) => {
    setActiveId(id)
  }

  return (
    <div
      ref={rootRef}
      className="stack-lab"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={() => setIsPaused(false)}
    >
      {/* Left: Animated Orbital Stack Map */}
      <div className="orbit-wrap">
        <div
          className="orbit"
          role="img"
          aria-label="Interactive skill map with Abdul Rehman at the centre and four skill groups around it: Frontend & Motion, Backend & APIs, Mobile & Databases, and Data & Analytics. The full list appears beside it."
        >
          {/* Crosshair Axes */}
          <span className="axis ax-h" aria-hidden="true" />
          <span className="axis ax-v" aria-hidden="true" />

          {/* Quadrant Radial Glow Sectors */}
          {quadrants.map((q) => (
            <span
              key={`sector-${q.id}`}
              className={`sector ${q.sectorClass} ${activeId === q.id ? 'is-on' : ''}`}
              style={{ '--c': q.color }}
              aria-hidden="true"
            />
          ))}

          {/* Concentric Spinning Orbital Rings with Satellite Dots */}
          <i className="ring ring-hub dash" style={{ '--r': 22, '--c': '#00a7a5', '--t': '30s' }} aria-hidden="true">
            <b className="sat" />
          </i>
          <i className="ring ring-a" style={{ '--r': 30, '--c': '#5f9a00', '--t': '46s' }} aria-hidden="true">
            <b className="sat" />
          </i>
          <i className="ring ring-b" style={{ '--r': 41.5, '--c': '#6c7cff', '--t': '64s' }} aria-hidden="true">
            <b className="sat" />
          </i>
          <i className="ring ring-edge dash" style={{ '--r': 48.5 }} aria-hidden="true" />

          {/* Center Pulsing Hub */}
          <div className="orbit-hub" aria-hidden="true">
            <span className="orbit-hub-mark">
              <span className="orbit-hub-glyph">&lt;/&gt;</span>
            </span>
            <strong>Mr AR</strong>
            <small>STACK</small>
          </div>

          {/* Floating Coordinate-Placed Skill Pill Nodes */}
          {allNodes.map((node) => {
            const isOn = activeId === node.groupId
            return (
              <div
                key={node.name}
                className={`orbit-node ${isOn ? 'is-on' : 'is-dim'}`}
                style={{
                  '--c': node.color,
                  '--x': node.coords.x,
                  '--y': node.coords.y,
                }}
              >
                <button
                  type="button"
                  className="orbit-node-pill"
                  onMouseEnter={() => activateGroup(node.groupId)}
                  onFocus={() => activateGroup(node.groupId)}
                  onClick={() => activateGroup(node.groupId)}
                  data-cursor="STACK"
                  aria-label={`${node.name} — highlight group`}
                >
                  {node.name}
                </button>
              </div>
            )
          })}

          {/* Corner Quadrant Labels */}
          {quadrants.map((q) => (
            <span
              key={`q-${q.id}`}
              className={`q-label ${q.labelClass} ${activeId === q.id ? 'is-on' : 'is-dim'}`}
              style={{
                '--c': q.color,
                '--ct-light': q.textLight,
                '--ct-dark': q.textDark,
              }}
              aria-hidden="true"
            >
              <i />
              {q.shortLabel}
            </span>
          ))}
        </div>
      </div>

      {/* Right: Synchronized 4-Quadrant Skill Group List */}
      <div className="stack-groups-wrap">
        <ul className="stack-groups" aria-label="Skill groups">
          {quadrants.map((q) => {
            const isOn = activeId === q.id
            return (
              <li
                key={q.id}
                className={`stack-group ${isOn ? 'is-on' : 'is-dim'}`}
                style={{
                  '--c': q.color,
                  '--ct-light': q.textLight,
                  '--ct-dark': q.textDark,
                }}
                onMouseEnter={() => activateGroup(q.id)}
              >
                <button
                  type="button"
                  className="stack-group-hit"
                  onClick={() => activateGroup(q.id)}
                  onFocus={() => activateGroup(q.id)}
                  aria-pressed={isOn}
                  data-cursor="VIEW"
                >
                  <span className="sg-key" aria-hidden="true" />
                  <div className="sg-body">
                    <h3>{q.label}</h3>
                    <p>{q.subtitle}</p>
                    <ul className="sg-tools">
                      {q.tools.map((tool) => (
                        <li key={tool}>{tool}</li>
                      ))}
                    </ul>
                  </div>
                </button>
              </li>
            )
          })}
        </ul>

        {/* Fixed-height linked projects strip (prevents layout jump on auto-cycle) */}
        <div
          className="stack-linked"
          style={{
            '--c': activeQuadrant.color,
            '--ct-light': activeQuadrant.textLight,
            '--ct-dark': activeQuadrant.textDark,
          }}
          aria-live="polite"
        >
          <span className="stack-linked-label">USED IN</span>
          <div className="stack-linked-list">
            {linkedProjects.map((proj) => (
              <button
                key={proj.id}
                type="button"
                className="stack-linked-btn"
                onClick={() => onOpenProject?.(proj)}
                data-cursor="CASE"
              >
                <span>{proj.title}</span>
                <span aria-hidden="true">↗</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
