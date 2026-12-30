import { useEffect, useMemo, useRef, useState } from 'react'
import LocomotiveScroll from 'locomotive-scroll'
import 'locomotive-scroll/locomotive-scroll.css'
import { BuildStage } from './components/BuildStage'
import { CustomCursor } from './components/CustomCursor'
import { CvModal } from './components/CvModal'
import { EventsCarousel } from './components/EventsCarousel'
import { LanyardShowcase } from './components/LanyardShowcase'
import { LeadForm } from './components/LeadForm'
import { ProjectArtwork } from './components/ProjectArtwork'
import { ProjectModal } from './components/ProjectModal'
import { ReelModal } from './components/ReelModal'
import { ScrollBuildObserver } from './components/ScrollBuildObserver'
import { TechStackLab } from './components/TechStackLab'
import { PORTFOLIO_CONFIG } from './config/portfolioConfig'
import { useBuildTimeline } from './hooks/useBuildTimeline'
import { initAnalyticsTracker, trackEvent } from './utils/analyticsTracker'
import { downloadCvSummary } from './utils/downloadCv'

export default function App() {
  const {
    profile,
    nav,
    heroTelemetry,
    projectCategories,
    projects,
    landingPages,
    eventGallery,
    experience,
    events,
    education,
    process,
    skills,
    intro,
    theme,
    monogram,
  } = PORTFOLIO_CONFIG

  const [colorMode, setColorMode] = useState(() => {
    try {
      const saved = window.localStorage.getItem('portfolio-color-mode')
      return saved === 'light' || saved === 'dark' ? saved : 'light'
    } catch {
      return 'light'
    }
  })
  const [activeCategory, setActiveCategory] = useState('all')
  const [selectedProject, setSelectedProject] = useState(null)
  const [reelOpen, setReelOpen] = useState(false)
  const [cvOpen, setCvOpen] = useState(false)
  const [copiedEmail, setCopiedEmail] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [portraitFailed, setPortraitFailed] = useState(false)
  const scrollRef = useRef(null)

  const timeline = useBuildTimeline(intro)

  // Initialize silent background visitor analytics (skips /analytics route automatically)
  useEffect(() => {
    return initAnalyticsTracker()
  }, [])

  // Apply light/dark theme attribute on <html> and persist preference
  useEffect(() => {
    document.documentElement.dataset.theme = colorMode
    try {
      window.localStorage.setItem('portfolio-color-mode', colorMode)
    } catch {
      // Ignore storage errors in restricted contexts
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]')
    if (metaTheme) {
      metaTheme.setAttribute('content', colorMode === 'light' ? '#f4f1ea' : '#08080a')
    }
  }, [colorMode])

  const toggleTheme = () => {
    const next = colorMode === 'dark' ? 'light' : 'dark'
    setColorMode(next)
    trackEvent('theme_toggle', next)
  }

  const filteredProjects = useMemo(() => {
    if (activeCategory === 'all') return projects
    if (activeCategory === 'landing') return []
    return projects.filter((p) => p.categories.includes(activeCategory))
  }, [activeCategory, projects])

  const showLandingPages = activeCategory === 'landing'

  const categoryCount = (id) => {
    if (id === 'all') return projects.length
    if (id === 'landing') return landingPages.length
    return projects.filter((p) => p.categories.includes(id)).length
  }

  // Initialize Locomotive Scroll v5 for smooth inertia scrolling & parallax
  useEffect(() => {
    if (typeof window === 'undefined') return
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (prefersReduced) return

    const instance = new LocomotiveScroll({
      autoStart: true,
      lenisOptions: {
        lerp: 0.085,
        duration: 1.15,
        smoothWheel: true,
        wheelMultiplier: 0.95,
      },
    })
    scrollRef.current = instance

    return () => {
      instance.destroy()
      scrollRef.current = null
    }
  }, [])

  // Pause smooth scrolling when any modal overlay is open
  useEffect(() => {
    const anyModal = Boolean(selectedProject || reelOpen || cvOpen)
    if (!scrollRef.current) return
    if (anyModal) {
      scrollRef.current.stop?.()
    } else {
      scrollRef.current.start?.()
    }
  }, [selectedProject, reelOpen, cvOpen])

  // Apply theme tokens from single config object (light mode overrides live in CSS)
  const themeVars = useMemo(() => {
    if (colorMode === 'light') {
      return {}
    }
    return {
      '--bg': theme.bg,
      '--surface': theme.surface,
      '--surface-elevated': theme.surfaceElevated,
      '--ink': theme.ink,
      '--ink-muted': theme.inkMuted,
      '--ink-faint': theme.inkFaint,
      '--line': theme.line,
      '--line-strong': theme.lineStrong,
      '--accent': theme.accent,
      '--accent-soft': theme.accentSoft,
    }
  }, [theme, colorMode])

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(profile.email)
      setCopiedEmail(true)
      trackEvent('email_copy', profile.email)
      window.setTimeout(() => setCopiedEmail(false), 2400)
    } catch {
      setCopiedEmail(false)
    }
  }

  return (
    <div className="site-shell" style={themeVars}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      {/* Decorative subtle architectural grid & ambient light */}
      <div className="bg-atmosphere" aria-hidden="true" />

      {/* Top Navigation */}
      <header
        className="site-header"
        data-build="site-header"
        data-build-agent="layout"
        data-build-order="1"
        data-build-type="wipe-y"
        data-build-label="Header Bar"
      >
        <a href="#top" className="brand-mark" aria-label="Mr AR home">
          Mr AR
        </a>
        <nav className="site-nav" aria-label="Primary navigation">
          {nav.map((item) => (
            <a key={item.href} href={item.href} className="nav-link">
              {item.label}
            </a>
          ))}
        </nav>

        <div className="header-right">
          <button
            type="button"
            className="theme-toggle"
            onClick={toggleTheme}
            aria-label={`Switch to ${colorMode === 'dark' ? 'light' : 'dark'} theme`}
            title={`Switch to ${colorMode === 'dark' ? 'light' : 'dark'} theme`}
            data-cursor={colorMode === 'dark' ? 'LIGHT' : 'DARK'}
          >
            <span aria-hidden="true">{colorMode === 'dark' ? '☀' : '☾'}</span>
            <span className="theme-toggle-text">{colorMode === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
          <button
            type="button"
            className="mobile-menu-btn"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileMenuOpen((v) => !v)}
          >
            {mobileMenuOpen ? '✕' : '≡'}
          </button>
        </div>
      </header>

      {mobileMenuOpen && (
        <nav id="mobile-nav-drawer" className="mobile-drawer" aria-label="Mobile navigation">
          {nav.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="mobile-drawer-link"
              onClick={() => setMobileMenuOpen(false)}
            >
              {item.label}
            </a>
          ))}
          <button
            type="button"
            className="mobile-drawer-action"
            onClick={() => {
              toggleTheme()
              setMobileMenuOpen(false)
            }}
          >
            {colorMode === 'dark' ? '☀ Switch to Light Theme' : '☾ Switch to Dark Theme'}
          </button>
        </nav>
      )}

      <main id="main-content">
        {/* HERO SECTION */}
        <section id="top" className="hero" aria-label="Introduction">
          <div className="hero-inner">
            {/*
            <div
              className="hero-eyebrow"
              data-build="hero-eyebrow" 
              data-build-agent="motion"
              data-build-order="2"
              data-build-type="wipe-x"
              data-build-label="Status Line"
            >
              <span className="eyebrow-dot" aria-hidden="true" />
              <span>{profile.location.toUpperCase()} · {profile.availability.toUpperCase()}</span>
            </div>
            */}

            <div className="hero-poster">
              <div
                className="hero-type-stack"
                data-build="hero-headline"
                data-build-agent="type"
                data-build-order="3"
                data-build-type="wipe-y"
                data-build-label="Display Name"
              >
                <h1 className="hero-display">
                  <span className="display-line display-line--solid">{profile.firstName}</span>
                  <span className="display-line display-line--accent-stroke">
                    {profile.middleName}
                  </span>
                  <span className="display-line display-line--solid">
                    {profile.lastName}
                    <span className="display-period" aria-hidden="true">.</span>
                  </span>
                </h1>
              </div>

              <div
                className="hero-portrait-wrap"
                data-scroll
                data-scroll-speed="0.08"
                data-build="hero-portrait"
                data-build-agent="media"
                data-build-order="4"
                data-build-type="mask"
                data-build-label="Portrait Cutout"
              >
                <div className="portrait-glow" aria-hidden="true" />
                <div className="portrait-frame-tick portrait-frame-tick--tl" aria-hidden="true" />
                <div className="portrait-frame-tick portrait-frame-tick--tr" aria-hidden="true" />

                {/* Floating AI & IT Field Orbit Elements around portrait */}
                <div className="hero-float-layer" aria-hidden="true">
                  <div className="hf-chip hf-chip--1">
                    <span className="hf-dot" />
                    <span>AI · AR SYSTEMS</span>
                  </div>
                  <div className="hf-chip hf-chip--2">
                    <span className="hf-code">&lt;/&gt;</span>
                    <span>MERN STACK</span>
                  </div>
                  <div className="hf-chip hf-chip--3">
                    <span className="hf-dot hf-dot--blue" />
                    <span>FLUTTER · DART</span>
                  </div>
                  <div className="hf-chip hf-chip--4">
                    <span className="hf-code">fn()</span>
                    <span>DATA &amp; IOT</span>
                  </div>
                  <svg className="hf-orbit-ring" viewBox="0 0 420 420" fill="none">
                    <circle cx="210" cy="210" r="196" stroke="currentColor" strokeOpacity="0.12" strokeDasharray="4 8" />
                    <circle cx="210" cy="210" r="146" stroke="#e5322d" strokeOpacity="0.18" strokeDasharray="2 10" />
                    <circle cx="48" cy="148" r="3" fill="#e5322d" />
                    <circle cx="372" cy="260" r="2.5" fill="currentColor" fillOpacity="0.45" />
                  </svg>
                </div>

                {!portraitFailed ? (
                  <img
                    src={profile.portrait}
                    alt={profile.portraitAlt}
                    className="hero-portrait"
                    data-build-hero-img="true"
                    loading="eager"
                    decoding="async"
                    onError={() => setPortraitFailed(true)}
                  />
                ) : (
                  <div className="portrait-fallback" role="img" aria-label={profile.fullName}>
                    <span>{monogram}</span>
                  </div>
                )}
                <div className="portrait-fade" aria-hidden="true" />
              </div>

              <div
                className="hero-copy-card"
                data-build="hero-bio"
                data-build-agent="type"
                data-build-order="5"
                data-build-type="wipe-x"
                data-build-label="Role & CTA"
              >
                <p className="hero-role">{profile.roleHeadline}</p>
                <p className="hero-bio">{profile.bio}</p>
                <div className="hero-cta-row">
                  <a
                    href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(profile.email)}&su=${encodeURIComponent('Hiring Inquiry — Abdul Rehman Ilyas')}`}
                    className="btn btn--primary"
                    data-cursor="MAIL"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackEvent('email_click', 'Hero Gmail')}
                  >
                    Hire Me / Email
                  </a>
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={() => {
                      trackEvent('cv_download', 'Hero')
                      downloadCvSummary(PORTFOLIO_CONFIG)
                    }}
                    data-cursor="SAVE"
                  >
                    ↓ Download CV
                  </button>
                  <button
                    type="button"
                    className="btn btn--text"
                    onClick={() => {
                      trackEvent('reel_open', 'Hero')
                      setReelOpen(true)
                    }}
                    data-cursor="REEL"
                  >
                    ▶ Watch Reel
                  </button>
                </div>

                <div className="hero-links">
                  <a
                    href={profile.socials.linkedin}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="micro-link"
                    data-cursor="OPEN"
                    onClick={() => trackEvent('linkedin_click', 'Hero')}
                  >
                    LinkedIn ↗
                  </a>
                  {profile.socials.github && (
                    <a
                      href={profile.socials.github}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="micro-link"
                      data-cursor="OPEN"
                      onClick={() => trackEvent('github_click', 'Hero')}
                    >
                      GitHub ↗
                    </a>
                  )}
                  {/* <button
                    type="button"
                    className="micro-link micro-link--btn"
                    onClick={() => setCvOpen(true)}
                    data-cursor="CV"
                  >
                  Live preview summary
                  </button> */}
                  <span className="sim-caption">{intro.simulationLabel}</span>
                </div>
              </div>
            </div>

            {/* Bottom Telemetry Bar */}
            <div
              className="hero-telemetry"
              data-build="hero-telemetry"
              data-build-agent="motion"
              data-build-order="6"
              data-build-type="wipe-y"
              data-build-label="Focus Strip"
            >
              {heroTelemetry.map((item) => (
                <div key={item.index} className="telemetry-cell">
                  <span className="telemetry-idx">{item.index}</span>
                  <div>
                    <span className="telemetry-label">{item.label}</span>
                    <strong className="telemetry-val">{item.value}</strong>
                  </div>
                </div>
              ))}
              <a href="#work" className="telemetry-scroll" data-cursor="DOWN">
                <span>Scroll to build</span>
                <span aria-hidden="true">↓</span>
              </a>
            </div>
          </div>
        </section>

        {/* SELECTED WORK — Categorized Projects + Live Netlify Landing Pages */}
        <section id="work" className="section" aria-labelledby="work-heading">
          <div className="section-inner">
            <div
              className="section-head"
              data-scroll-build="true"
              data-sb-agent="type"
            >
              <div>
                <span className="section-kicker">01 / SELECTED WORK</span>
                <h2 id="work-heading" className="section-title">
                  PROJECTS
                </h2>
              </div>
              <div className="section-head-right">
                <p className="section-lead">
                  Filter by category across Web Apps, Mobile Apps, Data Science, and 9 live Netlify landing pages. Project cards use clearly labeled concept visuals.
                </p>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => {
                    trackEvent('reel_open', 'Projects Section')
                    setReelOpen(true)
                  }}
                  data-cursor="REEL"
                >
                  ▶ Open Showcase Reel
                </button>
              </div>
            </div>

            {/* Category Filter Tabs */}
            <div
              className="category-bar"
              role="tablist"
              aria-label="Filter projects by category"
              data-scroll-build="true"
              data-sb-agent="motion"
            >
              {projectCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={activeCategory === cat.id}
                  className={`cat-pill ${activeCategory === cat.id ? 'is-active' : ''}`}
                  onClick={() => {
                    trackEvent('category_filter', cat.label)
                    setActiveCategory(cat.id)
                  }}
                  data-cursor="FILTER"
                >
                  <span>{cat.label}</span>
                  <span className="cat-count">{categoryCount(cat.id)}</span>
                </button>
              ))}
            </div>

            {/* Featured Core Projects Grid */}
            {filteredProjects.length > 0 && (
              <div className="projects-grid">
                {filteredProjects.map((project, idx) => (
                  <article
                    key={project.id}
                    className={`project-card ${project.wide && activeCategory === 'all' ? 'project-card--wide' : ''}`}
                    data-scroll-build="true"
                    data-sb-agent={idx % 2 === 0 ? 'system' : 'media'}
                  >
                    <button
                      type="button"
                      className="project-card-hit"
                      onClick={() => {
                        trackEvent('project_open', project.title)
                        setSelectedProject(project)
                      }}
                      aria-label={`View case study for ${project.title}`}
                      data-cursor="CASE"
                    >
                      <div className="project-media">
                        <ProjectArtwork
                          image={project.image}
                          imageAlt={project.imageAlt}
                          title={project.title}
                          badgeText={project.categoryLabel}
                        />
                      </div>
                      <div className="project-body">
                        <div className="project-meta">
                          <span className="project-idx">{project.index} / {project.year}</span>
                          <span className="project-role">{project.role}</span>
                        </div>
                        <h3 className="project-title">{project.title}</h3>
                        <p className="project-sub">{project.subtitle}</p>
                        <p className="project-result">
                          <span className="result-dot" aria-hidden="true" />
                          {project.result}
                        </p>
                        <div className="project-footer">
                          <span className="project-cat">{project.category}</span>
                          <span className="project-cta">
                            {project.liveUrl ? 'Live · Inspect ↗' : 'Inspect ↗'}
                          </span>
                        </div>
                      </div>
                    </button>
                  </article>
                ))}
              </div>
            )}

            {/* Live Netlify Landing Pages Grid */}
            {showLandingPages && (
              <div
                className={`landing-pages-wrap ${filteredProjects.length > 0 ? 'landing-pages-wrap--spaced' : ''}`}
                data-scroll-build="true"
                data-sb-agent="layout"
              >
                <div className="subhead-row">
                  <div>
                    <span className="section-kicker">LIVE DEPLOYED UI SHOWCASE · NETLIFY</span>
                    <h3 className="subhead-title">
                      LANDING PAGES ({landingPages.length})
                    </h3>
                  </div>
                  <p className="subhead-note">
                    Click any card to open the live deployed frontend build in a new tab.
                  </p>
                </div>

                <div className="landing-grid">
                  {landingPages.map((lp) => (
                    <a
                      key={lp.id}
                      href={lp.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="landing-card"
                      data-cursor="LIVE"
                      onClick={() => trackEvent('landing_click', lp.title, lp.url)}
                    >
                      <div className="landing-card-top">
                        <span className="landing-idx">{lp.index}</span>
                        <span className="landing-tag">{lp.tag}</span>
                      </div>
                      <h4 className="landing-title">{lp.title}</h4>
                      <p className="landing-desc">{lp.summary}</p>
                      <div className="landing-footer">
                        <span className="landing-host">{lp.url.replace(/^https?:\/\//, '').replace(/\/$/, '')}</span>
                        <span className="landing-open">Open ↗</span>
                      </div>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* EVENTS & HIGHLIGHTS CAROUSEL */}
        <section id="events" className="section section--tinted" aria-labelledby="events-gallery-heading">
          <div className="section-inner">
            <div
              className="section-head"
              data-scroll-build="true"
              data-sb-agent="media"
            >
              <div>
                <span className="section-kicker">02 / IN THE FIELD</span>
                <h2 id="events-gallery-heading" className="section-title">
                  EVENTS
                </h2>
              </div>
              <p className="section-lead">
                Live project demos, stage pitches, hardware lab testing, and tech expos across Karachi. Drag, swipe, or click any photo to zoom.
              </p>
            </div>

            <div data-scroll-build="true" data-sb-agent="system">
              <EventsCarousel items={eventGallery} />
            </div>
          </div>
        </section>

        {/* EXPERIENCE, EVENTS & EDUCATION */}
        <section id="experience" className="section" aria-labelledby="experience-heading">
          <div className="section-inner">
            <div
              className="section-head"
              data-scroll-build="true"
              data-sb-agent="layout"
            >
              <div>
                <span className="section-kicker">03 / BACKGROUND</span>
                <h2 id="experience-heading" className="section-title">
                  EXPERIENCE
                </h2>
              </div>
              <p className="section-lead">
                Actual roles sourced directly from my LinkedIn experience, alongside hackathons, education, and certifications.
              </p>
            </div>

            <div className="ledger-grid">
              <div
                className="ledger-col"
                data-scroll-build="true"
                data-sb-agent="system"
              >
                <h3 className="ledger-heading">Work &amp; Leadership (LinkedIn)</h3>
                <div className="ledger-list">
                  {experience.map((item) => (
                    <div key={item.id} className="ledger-row">
                      <span className="ledger-period">{item.period}</span>
                      <div className="ledger-content">
                        <strong>{item.role}</strong>
                        <span className="ledger-org">
                          {item.org} · {item.meta}
                        </span>
                        <p>{item.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div
                className="ledger-col"
                data-scroll-build="true"
                data-sb-agent="motion"
              >
                <h3 className="ledger-heading">Events &amp; Hackathons</h3>
                <div className="ledger-list">
                  {events.map((ev) => (
                    <div key={ev.title} className="ledger-row">
                      <span className="ledger-period">{ev.meta}</span>
                      <div className="ledger-content">
                        <strong>{ev.title}</strong>
                        <p>{ev.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>

                <h3 className="ledger-heading ledger-heading--spaced">Education &amp; Certifications</h3>
                <div className="ledger-list">
                  {education.map((ed) => (
                    <div key={ed.title} className="ledger-row">
                      <span className="ledger-period">{ed.period}</span>
                      <div className="ledger-content">
                        <strong>{ed.title}</strong>
                        <span className="ledger-org">{ed.org}</span>
                        <p>{ed.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* PROCESS — Interactive 3D-Perspective Lanyard Phone Showcase (#1E1D1C) */}
        <section id="process" className="section section--lanyard" aria-label="Interactive Lanyard Showcase and Process">
          <div className="section-inner">
            <LanyardShowcase
              projects={projects}
              processSteps={process}
              onOpenProject={(proj) => setSelectedProject(proj)}
            />
          </div>
        </section>

        {/* SKILLS */}
        <section id="stack" className="section" aria-labelledby="stack-heading">
          <div className="section-inner">
            <div
              className="section-head"
              data-scroll-build="true"
              data-sb-agent="system"
            >
              <div>
                <span className="section-kicker">05 / CAPABILITIES</span>
                <h2 id="stack-heading" className="section-title">
                  TECH STACK
                </h2>
              </div>
              <p className="section-lead">
                Core technologies spanning full-stack web engineering, cross-platform mobile apps, databases, UI/UX design, and data tooling.
              </p>
            </div>

            <div data-scroll-build="true" data-sb-agent="layout">
              <TechStackLab
                skillGroups={skills}
                projects={projects}
                onOpenProject={(proj) => setSelectedProject(proj)}
              />
            </div>
          </div>
        </section>

        {/* CONTACT */}
        <section id="contact" className="section section--tinted contact-section" aria-labelledby="contact-heading">
          <div
            className="section-inner"
            data-scroll-build="true"
            data-sb-agent="type"
          >
            <span className="section-kicker">06 / GET IN TOUCH</span>
            <h2 id="contact-heading" className="contact-title">
              LET&apos;S BUILD
              <br />
              SOMETHING <span className="accent-text">SHARP.</span>
            </h2>
            <p className="contact-lead">
              Available for software engineering roles, internships, and select freelance web or Flutter builds. Send your project details below or reach out directly by email or LinkedIn.
            </p>

            <div className="contact-actions">
              <a
                href={`mailto:${profile.email}?subject=${encodeURIComponent('Project or Role Opportunity')}`}
                className="btn btn--primary btn--lg"
                data-cursor="MAIL"
                onClick={() => trackEvent('email_click', 'Contact mailto')}
              >
                {profile.email}
              </a>
              <button
                type="button"
                className="btn btn--ghost btn--lg"
                onClick={() => {
                  trackEvent('cv_download', 'Contact')
                  downloadCvSummary(PORTFOLIO_CONFIG)
                }}
                data-cursor="SAVE"
              >
                ↓ Download CV
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--lg"
                onClick={handleCopyEmail}
                data-cursor="COPY"
              >
                {copiedEmail ? '✓ Email Copied' : 'Copy Email'}
              </button>
              <a
                href={profile.socials.linkedin}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn--ghost btn--lg"
                data-cursor="OPEN"
                onClick={() => trackEvent('linkedin_click', 'Contact')}
              >
                LinkedIn ↗
              </a>
              <button
                type="button"
                className="btn btn--text"
                onClick={() => {
                  trackEvent('cv_preview', 'Contact')
                  setCvOpen(true)
                }}
                data-cursor="CV"
              >
                Preview CV
              </button>
            </div>

            <div className="contact-form-wrap">
              <LeadForm />
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <div className="footer-left">
            <strong>{profile.fullName}</strong>
            {/* <span>{siteName} · {profile.location}</span> */}
          </div>
          <div className="footer-center">
            <span className="footer-sim-note">{intro.simulationLabel}</span>
          </div>
          <div className="footer-right">
            <button
              type="button"
              className="text-link-btn"
              onClick={() => {
                trackEvent('replay_intro', 'Footer')
                timeline.replay('intro')
              }}
              disabled={timeline.reducedMotion}
            >
              ↻ Replay Intro
            </button>
            <a href="#top" className="text-link-btn">
              Back to top ↑
            </a>
          </div>
        </div>
      </footer>

      {/* Signature Scripted Design-Tool Cursor Overlay & HUD (Hero Intro) */}
      <BuildStage
        phase={timeline.phase}
        mode={timeline.mode}
        progress={timeline.progress}
        elapsedMs={timeline.elapsedMs}
        durationMs={timeline.durationMs}
        reducedMotion={timeline.reducedMotion}
        frameState={timeline.frameState}
        simulationLabel={intro.simulationLabel}
        onSkip={timeline.skip}
        onPauseToggle={timeline.togglePause}
        onReplay={timeline.replay}
      />

      {/* Full-Page Scroll-Triggered Design-Tool Build Animation */}
      <ScrollBuildObserver
        disabled={timeline.isActive || timeline.reducedMotion}
        resetKey={timeline.replayCount}
      />

      {/* Custom Magnetic Ring Cursor (desktop only, hidden during hero intro) */}
      <CustomCursor hidden={timeline.isActive} />

      {/* Interactive Modals */}
      <ProjectModal
        project={selectedProject}
        onClose={() => setSelectedProject(null)}
        email={profile.email}
      />
      <ReelModal
        isOpen={reelOpen}
        projects={projects}
        onClose={() => setReelOpen(false)}
        onOpenProject={(proj) => setSelectedProject(proj)}
      />
      <CvModal
        isOpen={cvOpen}
        config={PORTFOLIO_CONFIG}
        onClose={() => setCvOpen(false)}
      />
    </div>
  )
}
