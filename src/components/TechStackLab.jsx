import { useMemo, useState } from 'react'

// Factual skill metadata mapped only to Abdul Rehman's actual stack & projects.
// Zero fabricated proficiency percentages or synthetic ratings.
const SKILL_META = {
  React: {
    group: 'Frontend & Motion',
    role: 'Component UI & SPA State',
    detail: 'Building modular, responsive interfaces, modals, interactive filters, and full MERN frontend dashboards.',
    projects: ['furnexa', 'hotel-management'],
    tags: ['Components', 'Hooks', 'SPA'],
  },
  'Three.js': {
    group: 'Frontend & Motion',
    role: '3D Web Experiences',
    detail: 'Exploring real-time WebGL scenes, spatial product storytelling, and interactive 3D canvases on the web.',
    projects: ['furnexa'],
    tags: ['WebGL', '3D', 'Canvas'],
  },
  GSAP: {
    group: 'Frontend & Motion',
    role: 'Timeline Animation',
    detail: 'Choreographing scroll reveals, kinetic typography, and crisp staggered transitions for editorial landing pages.',
    projects: ['business-analytics-dashboard'],
    tags: ['Timelines', 'ScrollTrigger', 'Motion'],
  },
  'Locomotive Scroll': {
    group: 'Frontend & Motion',
    role: 'Smooth Inertia Scrolling',
    detail: 'Adding fluid wheel inertia and subtle parallax layers — powering this very portfolio experience.',
    projects: [],
    tags: ['Smooth Scroll', 'Parallax', 'UX'],
  },
  Figma: {
    group: 'Frontend & Motion',
    role: 'UI/UX Wireframing & Design',
    detail: 'Designing screen flows, visual hierarchy, and educational/promotional graphics (also used at Pi.Edu).',
    projects: ['citiguide', 'furnexa'],
    tags: ['Prototyping', 'Layouts', 'Design Systems'],
  },
  'Node.js': {
    group: 'Backend & APIs',
    role: 'JavaScript Runtime',
    detail: 'Powering RESTful backend servers, async workflows, and full-stack MERN integrations.',
    projects: ['furnexa', 'hotel-management'],
    tags: ['Runtime', 'REST', 'Async'],
  },
  Express: {
    group: 'Backend & APIs',
    role: 'API & Middleware Layer',
    detail: 'Structuring clean route controllers, role-based access middleware, and database CRUD endpoints.',
    projects: ['furnexa', 'hotel-management'],
    tags: ['Middleware', 'RBAC', 'Routing'],
  },
  'ASP.NET Core': {
    group: 'Backend & APIs',
    role: 'Enterprise MVC Platform',
    detail: 'Architected the full-stack Mall Management System covering shop operations and cinema ticket booking.',
    projects: ['mall-management'],
    tags: ['MVC', 'Server-Side', 'Auth'],
  },
  'C#': {
    group: 'Backend & APIs',
    role: 'Typed Backend Logic',
    detail: 'Implementing controllers, models, and business rules for ASP.NET Core web applications.',
    projects: ['mall-management'],
    tags: ['OOP', '.NET', 'Models'],
  },
  PHP: {
    group: 'Backend & APIs',
    role: 'Server-Side Web Scripting',
    detail: 'Building dynamic web pages, form processing, and relational database-backed backends.',
    projects: [],
    tags: ['Server', 'Web', 'Forms'],
  },
  Laravel: {
    group: 'Backend & APIs',
    role: 'MVC PHP Framework',
    detail: 'Organizing full-stack web apps with Eloquent models, Blade views, routing, and clean migrations.',
    projects: [],
    tags: ['MVC', 'Eloquent', 'Migrations'],
  },
  Python: {
    group: 'Backend & APIs',
    role: 'Data & Scripting',
    detail: 'Cleaning datasets, running exploratory analysis, and prototyping automation or AI-assisted workflows.',
    projects: ['business-analytics-dashboard'],
    tags: ['Analysis', 'Scripting', 'AI Prep'],
  },
  Flutter: {
    group: 'Mobile & Cross-Platform',
    role: 'Cross-Platform Mobile Apps',
    detail: 'Leading and shipping mobile experiences for CitiGuide (2× Project of the Month) and Furnexa AR companion flows.',
    projects: ['citiguide', 'furnexa'],
    tags: ['iOS & Android', 'Widgets', 'UI'],
  },
  Dart: {
    group: 'Mobile & Cross-Platform',
    role: 'Flutter App Logic',
    detail: 'Writing typed, structured mobile state management, navigation flows, and service integrations.',
    projects: ['citiguide', 'furnexa'],
    tags: ['Typed', 'Async', 'State'],
  },
  MongoDB: {
    group: 'Databases & Cloud',
    role: 'NoSQL Document Store',
    detail: 'Modeling flexible schemas for bookings, users, roles, and product records in MERN stack apps.',
    projects: ['furnexa', 'hotel-management'],
    tags: ['Documents', 'Collections', 'MERN'],
  },
  MySQL: {
    group: 'Databases & Cloud',
    role: 'Relational SQL Database',
    detail: 'Designing normalized relational tables, joins, and queries for PHP/Laravel and web projects.',
    projects: [],
    tags: ['SQL', 'Joins', 'Schemas'],
  },
  'SQL Server': {
    group: 'Databases & Cloud',
    role: 'Enterprise Relational DB',
    detail: 'Backing the ASP.NET Core Mall Management System with structured shop, showtime, and cinema seat tables.',
    projects: ['mall-management'],
    tags: ['MSSQL', 'MVC', 'Transactions'],
  },
  Firebase: {
    group: 'Databases & Cloud',
    role: 'Backend-as-a-Service',
    detail: 'Supporting real-time data, authentication, and fast mobile prototyping for Flutter apps like CitiGuide.',
    projects: ['citiguide'],
    tags: ['Auth', 'Cloud', 'Realtime'],
  },
  R: {
    group: 'Data & Analytics',
    role: 'Statistical Exploration',
    detail: 'Analyzing structured datasets, distributions, and comparative trends for academic data science work.',
    projects: ['business-analytics-dashboard'],
    tags: ['Statistics', 'Plots', 'EDA'],
  },
  Pandas: {
    group: 'Data & Analytics',
    role: 'Data Wrangling',
    detail: 'Cleaning, grouping, aggregating, and reshaping tabular business datasets in Python.',
    projects: ['business-analytics-dashboard'],
    tags: ['DataFrames', 'ETL', 'Cleaning'],
  },
  NumPy: {
    group: 'Data & Analytics',
    role: 'Numerical Computing',
    detail: 'Handling fast vectorized array math and summary calculations behind analytics scripts.',
    projects: ['business-analytics-dashboard'],
    tags: ['Arrays', 'Math', 'Metrics'],
  },
  Tableau: {
    group: 'Data & Analytics',
    role: 'BI Dashboards & Storytelling',
    detail: 'Turning analyzed datasets into executive KPI layouts, bar comparisons, and interactive trend views.',
    projects: ['business-analytics-dashboard'],
    tags: ['Dashboards', 'KPIs', 'Visuals'],
  },
}

export function TechStackLab({ skillGroups, projects, onOpenProject }) {
  const [selectedGroup, setSelectedGroup] = useState('All')
  const [activeSkill, setActiveSkill] = useState('React')
  const [pulseCount, setPulseCount] = useState(0)

  const allSkills = useMemo(
    () =>
      skillGroups.flatMap((g) =>
        g.items.map((name) => ({
          name,
          group: g.group,
          ...(SKILL_META[name] || {
            role: g.group,
            detail: 'Used across coursework, prototypes, and personal builds.',
            projects: [],
            tags: [g.group],
          }),
        }))
      ),
    [skillGroups]
  )

  const visibleSkills = useMemo(() => {
    if (selectedGroup === 'All') return allSkills
    return allSkills.filter((s) => s.group === selectedGroup)
  }, [allSkills, selectedGroup])

  const currentSkill =
    visibleSkills.find((s) => s.name === activeSkill) ||
    allSkills.find((s) => s.name === activeSkill) ||
    visibleSkills[0] ||
    allSkills[0]

  const linkedProjects = useMemo(
    () => projects.filter((p) => currentSkill?.projects?.includes(p.id)),
    [projects, currentSkill]
  )

  const pickSkill = (name) => {
    setActiveSkill(name)
    setPulseCount((c) => c + 1)
  }

  const cycle = (dir) => {
    const list = visibleSkills.length ? visibleSkills : allSkills
    const idx = Math.max(0, list.findIndex((s) => s.name === currentSkill.name))
    const next = list[(idx + dir + list.length) % list.length]
    pickSkill(next.name)
  }

  const shuffle = () => {
    const pool = visibleSkills.filter((s) => s.name !== currentSkill.name)
    if (!pool.length) return
    const next = pool[Math.floor(Math.random() * pool.length)]
    pickSkill(next.name)
  }

  return (
    <div className="stack-lab">
      {/* Group Filter Pills */}
      <div className="stack-lab-filters" role="tablist" aria-label="Filter technologies by discipline">
        <button
          type="button"
          role="tab"
          aria-selected={selectedGroup === 'All'}
          className={`cat-pill ${selectedGroup === 'All' ? 'is-active' : ''}`}
          onClick={() => setSelectedGroup('All')}
          data-cursor="ALL"
        >
          <span>All Stack</span>
          <span className="cat-count">{allSkills.length}</span>
        </button>
        {skillGroups.map((g) => (
          <button
            key={g.group}
            type="button"
            role="tab"
            aria-selected={selectedGroup === g.group}
            className={`cat-pill ${selectedGroup === g.group ? 'is-active' : ''}`}
            onClick={() => {
              setSelectedGroup(g.group)
              if (!g.items.includes(activeSkill)) {
                pickSkill(g.items[0])
              }
            }}
            data-cursor="FILTER"
          >
            <span>{g.group}</span>
            <span className="cat-count">{g.items.length}</span>
          </button>
        ))}
      </div>

      {/* Playable Tile Deck + Live Inspector */}
      <div className="stack-lab-grid">
        <div className="stack-deck" role="listbox" aria-label="Choose a technology to inspect">
          {visibleSkills.map((skill, idx) => {
            const isActive = skill.name === currentSkill.name
            return (
              <button
                key={skill.name}
                type="button"
                role="option"
                aria-selected={isActive}
                className={`stack-tile ${isActive ? 'is-active' : ''}`}
                onClick={() => pickSkill(skill.name)}
                data-cursor="INSPECT"
              >
                <span className="stack-tile-idx">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <strong className="stack-tile-name">{skill.name}</strong>
                <span className="stack-tile-sub">{skill.role}</span>
              </button>
            )
          })}
        </div>

        {/* Live Inspector Console */}
        <aside className="stack-inspector" aria-live="polite" key={`${currentSkill.name}-${pulseCount}`}>
          <div className="inspector-top">
            <span className="inspector-group">{currentSkill.group}</span>
            <div className="inspector-controls">
              <button
                type="button"
                className="inspector-btn"
                onClick={() => cycle(-1)}
                aria-label="Previous technology"
                data-cursor="PREV"
              >
                ←
              </button>
              <button
                type="button"
                className="inspector-btn"
                onClick={() => cycle(1)}
                aria-label="Next technology"
                data-cursor="NEXT"
              >
                →
              </button>
              <button
                type="button"
                className="inspector-btn inspector-btn--accent"
                onClick={shuffle}
                data-cursor="RANDOM"
              >
                ↻ Random
              </button>
            </div>
          </div>

          <h3 className="inspector-title">{currentSkill.name}</h3>
          <p className="inspector-role">{currentSkill.role}</p>
          <p className="inspector-desc">{currentSkill.detail}</p>

          <div className="inspector-tags">
            {currentSkill.tags.map((tag) => (
              <span key={tag} className="inspector-tag">
                {tag}
              </span>
            ))}
          </div>

          <div className="inspector-projects">
            <span className="modal-label">USED IN PROJECTS</span>
            {linkedProjects.length > 0 ? (
              <div className="inspector-proj-row">
                {linkedProjects.map((proj) => (
                  <button
                    key={proj.id}
                    type="button"
                    className="inspector-proj-btn"
                    onClick={() => onOpenProject(proj)}
                    data-cursor="CASE"
                  >
                    <span>{proj.index}</span>
                    <strong>{proj.title}</strong>
                    <span aria-hidden="true">↗</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="inspector-empty">
                Applied across landing pages, academic exercises, and ongoing full-stack practice.
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
