import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  clearLocalSessions,
  deleteLocalSession,
  getLocalAnalyticsData,
} from '../utils/analyticsTracker'
import '../styles/analytics.css'

const TOKEN_STORAGE_KEY = 'ar_analytics_token'
const SECTION_LABELS = {
  top: 'Hero',
  work: 'Projects',
  events: 'Events',
  experience: 'Experience',
  process: 'Process',
  stack: 'Tech Stack',
  contact: 'Contact',
}

function formatDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  const rem = s % 60
  if (m < 60) return rem ? `${m}m ${rem}s` : `${m}m`
  const h = Math.floor(m / 60)
  return `${h}h ${m % 60}m`
}

function formatDateTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function timeAgo(iso) {
  if (!iso) return ''
  const diffSec = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000))
  if (diffSec < 60) return `${diffSec}s ago`
  const m = Math.floor(diffSec / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}

function locationLabel(geo) {
  if (!geo) return 'Unknown'
  const parts = [geo.city, geo.country].filter(Boolean)
  return parts.length ? parts.join(', ') : 'Unknown'
}

export function AnalyticsDashboard() {
  const [colorMode, setColorMode] = useState(() => {
    try {
      const saved = window.localStorage.getItem('portfolio-color-mode')
      return saved === 'light' || saved === 'dark' ? saved : 'dark'
    } catch {
      return 'dark'
    }
  })
  const [token, setToken] = useState(() => {
    try {
      return window.sessionStorage.getItem(TOKEN_STORAGE_KEY) || ''
    } catch {
      return ''
    }
  })
  const [mode, setMode] = useState('checking') // checking | locked | local | live
  const [configMsg, setConfigMsg] = useState('')
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState('')
  const [authBusy, setAuthBusy] = useState(false)

  const [range, setRange] = useState('7d')
  const [filter, setFilter] = useState('all')
  const [includeBots, setIncludeBots] = useState(false)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [autoRefresh, setAutoRefresh] = useState(true)

  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [selectedSession, setSelectedSession] = useState(null)

  useEffect(() => {
    document.title = 'Analytics — Abdul Rehman Portfolio'
    document.documentElement.dataset.theme = colorMode
  }, [colorMode])

  // Debounce search input
  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearch(searchInput)
      setPage(1)
    }, 220)
    return () => window.clearTimeout(t)
  }, [searchInput])

  // Initial check: is serverless backend configured & is saved token still valid?
  useEffect(() => {
    let cancelled = false
    const check = async () => {
      if (!token) {
        try {
          const probe = await fetch('/api/analytics', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'verify' }),
          })
          if (cancelled) return
          if (probe.status === 404 || probe.status === 503) {
            const payload = await probe.json().catch(() => ({}))
            setConfigMsg(
              payload?.error ||
                'Serverless API (/api/analytics) is not active in local Vite dev mode.'
            )
            setMode('locked')
            return
          }
          setMode('locked')
        } catch {
          if (!cancelled) {
            setConfigMsg('Backend API unreachable — you can inspect Local Preview Mode data.')
            setMode('locked')
          }
        }
        return
      }

      try {
        const res = await fetch('/api/analytics', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ action: 'verify' }),
        })
        if (cancelled) return
        if (res.ok) {
          setMode('live')
        } else if (res.status === 404 || res.status === 503) {
          const payload = await res.json().catch(() => ({}))
          setConfigMsg(payload?.error || 'Backend not configured.')
          setMode('locked')
        } else {
          window.sessionStorage.removeItem(TOKEN_STORAGE_KEY)
          setToken('')
          setMode('locked')
        }
      } catch {
        if (!cancelled) setMode('locked')
      }
    }
    check()
    return () => {
      cancelled = true
    }
  }, [token])

  const fetchDashboard = useCallback(async () => {
    if (mode === 'local') {
      setLoading(true)
      const localData = getLocalAnalyticsData({ range, filter, search, page, limit: 25 })
      setData(localData)
      setLoadError('')
      setLoading(false)
      return
    }
    if (mode !== 'live') return

    setLoading(true)
    setLoadError('')
    try {
      const qs = new URLSearchParams({
        range,
        filter,
        includeBots: String(includeBots),
        search,
        page: String(page),
        limit: '25',
      })
      const res = await fetch(`/api/analytics?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.status === 401) {
        window.sessionStorage.removeItem(TOKEN_STORAGE_KEY)
        setToken('')
        setMode('locked')
        return
      }
      if (res.status === 503 || res.status === 404) {
        const payload = await res.json().catch(() => ({}))
        setConfigMsg(payload?.error || 'MongoDB backend is not configured yet.')
        setMode('local')
        return
      }
      if (!res.ok) {
        const errPayload = await res.json().catch(() => ({}))
        throw new Error(errPayload?.error || `HTTP ${res.status}`)
      }
      const json = await res.json()
      setData(json)
    } catch (err) {
      setLoadError(`Could not load analytics data (${err?.message || 'network error'}).`)
    } finally {
      setLoading(false)
    }
  }, [mode, range, filter, includeBots, search, page, token])

  useEffect(() => {
    if (mode !== 'live' && mode !== 'local') return
    const timer = window.setTimeout(() => {
      fetchDashboard()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [mode, fetchDashboard])

  useEffect(() => {
    if (!autoRefresh || (mode !== 'live' && mode !== 'local')) return
    const id = window.setInterval(fetchDashboard, 30000)
    return () => window.clearInterval(id)
  }, [autoRefresh, mode, fetchDashboard])

  const handleLogin = async (e) => {
    e.preventDefault()
    setAuthError('')
    setAuthBusy(true)
    try {
      const res = await fetch('/api/analytics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', password }),
      })
      if (res.status === 404 || res.status === 503) {
        const payload = await res.json().catch(() => ({}))
        setConfigMsg(
          payload?.error || 'API route not configured yet. Use Local Preview Mode below to test.'
        )
        setAuthError('Serverless MongoDB backend is not configured yet.')
        return
      }
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.token) {
        setAuthError(json.error || 'Incorrect password.')
        return
      }
      window.sessionStorage.setItem(TOKEN_STORAGE_KEY, json.token)
      setToken(json.token)
      setPassword('')
      setMode('live')
    } catch {
      setAuthError('Unable to reach /api/analytics. Use Local Preview Mode for local testing.')
    } finally {
      setAuthBusy(false)
    }
  }

  const handleLogout = () => {
    try {
      window.sessionStorage.removeItem(TOKEN_STORAGE_KEY)
    } catch {
      // Ignore
    }
    setToken('')
    setData(null)
    setSelectedSession(null)
    setMode('locked')
  }

  const handleDeleteSession = async (sessionId, e) => {
    e?.stopPropagation()
    if (!window.confirm('Delete this visitor session record?')) return
    if (mode === 'local') {
      deleteLocalSession(sessionId)
      if (selectedSession?.sessionId === sessionId) setSelectedSession(null)
      fetchDashboard()
      return
    }
    try {
      const res = await fetch('/api/analytics', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ sessionId }),
      })
      if (res.ok) {
        if (selectedSession?.sessionId === sessionId) setSelectedSession(null)
        fetchDashboard()
      }
    } catch {
      setLoadError('Failed to delete session.')
    }
  }

  const handleClearAll = async () => {
    if (!window.confirm('Clear ALL tracked visitor sessions? This cannot be undone.')) return
    if (mode === 'local') {
      clearLocalSessions()
      setSelectedSession(null)
      fetchDashboard()
      return
    }
    try {
      const res = await fetch('/api/analytics', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ all: true }),
      })
      if (res.ok) {
        setSelectedSession(null)
        fetchDashboard()
      }
    } catch {
      setLoadError('Failed to clear analytics data.')
    }
  }

  const handleExportCsv = async () => {
    if (mode === 'local') {
      const sessions = data?.sessions || []
      const headers = ['Accessed At', 'Visitor ID', 'City', 'Country', 'Device', 'OS', 'Browser', 'Referrer', 'Duration(s)', 'Scroll Time(s)', 'Max Scroll(%)', 'Actions']
      const rows = sessions.map((s) => [
        s.accessedAt,
        s.visitorId,
        s.geo?.city || '',
        s.geo?.country || '',
        s.device?.deviceType || '',
        s.device?.os || '',
        s.device?.browser || '',
        s.referrerHost || 'Direct',
        s.durationSec || 0,
        s.scrollTimeSec || 0,
        s.maxScrollDepth || 0,
        Array.isArray(s.events) ? s.events.length : 0,
      ])
      const csv = [headers.join(','), ...rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n')
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `portfolio-analytics-local-${range}.csv`
      a.click()
      URL.revokeObjectURL(url)
      return
    }

    try {
      const qs = new URLSearchParams({
        range,
        filter,
        includeBots: String(includeBots),
        search,
        format: 'csv',
      })
      const res = await fetch(`/api/analytics?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) return
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `portfolio-analytics-${range}.csv`
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      setLoadError('CSV export failed.')
    }
  }

  const maxDaily = useMemo(() => {
    const arr = data?.daily || []
    return Math.max(1, ...arr.map((d) => d.sessions))
  }, [data])

  const maxHourly = useMemo(() => {
    const arr = data?.hourly || []
    return Math.max(1, ...arr.map((h) => h.count))
  }, [data])

  const toggleTheme = () => {
    setColorMode((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark'
      try {
        window.localStorage.setItem('portfolio-color-mode', next)
      } catch {
        // Ignore
      }
      return next
    })
  }

  if (mode === 'checking') {
    return (
      <div className="an-shell" data-theme={colorMode}>
        <div className="an-bg-grid" aria-hidden="true" />
        <div className="an-gate">
          <div className="an-gate-card" style={{ textAlign: 'center' }}>
            <span className="an-kicker">Mr AR / Telemetry</span>
            <p className="an-gate-desc" style={{ marginTop: 14, marginBottom: 0 }}>
              Checking analytics session…
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (mode === 'locked') {
    return (
      <div className="an-shell" data-theme={colorMode}>
        <div className="an-bg-grid" aria-hidden="true" />
        <div className="an-gate">
          <div className="an-gate-card">
            <span className="an-kicker">● Private Route /analytics</span>
            <h1 className="an-gate-title">Visitor Analytics</h1>
            <p className="an-gate-desc">
              Enter your owner password to inspect live visitor traffic, locations, access times,
              scroll depth, and interaction telemetry.
            </p>

            <form onSubmit={handleLogin}>
              <label htmlFor="an-password-input" className="an-label">
                Dashboard Password
              </label>
              <input
                id="an-password-input"
                type="password"
                className="an-input"
                placeholder="Enter ANALYTICS_PASSWORD"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus
                required
              />
              {authError && <p className="an-error">{authError}</p>}
              <button type="submit" className="an-btn an-btn--primary an-btn--full" disabled={authBusy}>
                {authBusy ? 'Verifying…' : 'Unlock Dashboard →'}
              </button>
            </form>

            {configMsg && (
              <div className="an-notice">
                <strong>Setup / Local Mode:</strong> {configMsg}
                <br />
                Add <code>MONGODB_URI</code> and <code>ANALYTICS_PASSWORD</code> in Vercel
                Environment Variables to collect real visitors across all devices.
                <button
                  type="button"
                  className="an-btn an-btn--full"
                  style={{ marginTop: 10 }}
                  onClick={() => {
                    setAuthError('')
                    setMode('local')
                  }}
                >
                  Open Local Preview Mode (This Browser)
                </button>
              </div>
            )}

            <div className="an-gate-footer">
              <a href="/" className="an-btn" style={{ padding: '6px 10px' }}>
                ← Back to Portfolio
              </a>
              <button type="button" className="an-btn" onClick={toggleTheme} style={{ padding: '6px 10px' }}>
                {colorMode === 'dark' ? '☀ Light' : '☾ Dark'}
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const summary = data?.summary || {
    totalVisitors: 0,
    totalSessions: 0,
    returningSessions: 0,
    returningRate: 0,
    liveNow: 0,
    avgDurationSec: 0,
    avgActiveTimeSec: 0,
    avgScrollTimeSec: 0,
    avgScrollDepth: 0,
    avgScrollDistancePx: 0,
    totalEvents: 0,
    bounceRate: 0,
  }

  const sessions = data?.sessions || []
  const pagination = data?.pagination || { page: 1, total: 0, totalPages: 1 }

  return (
    <div className="an-shell" data-theme={colorMode}>
      <div className="an-bg-grid" aria-hidden="true" />

      <header className="an-header">
        <div className="an-header-inner">
          <div className="an-brand-group">
            <a href="/" className="an-brand">
              <span>Mr AR</span>
              <span className="an-brand-slash">/</span>
              <span>Analytics</span>
            </a>
            <span className={`an-mode-pill ${mode === 'live' ? 'an-mode-pill--live' : 'an-mode-pill--local'}`}>
              <span className="an-dot" aria-hidden="true" />
              {mode === 'live' ? 'MongoDB Live' : 'Local Preview'}
            </span>
          </div>

          <div className="an-header-actions">
            <button
              type="button"
              className={`an-btn ${autoRefresh ? 'an-btn--active' : ''}`}
              onClick={() => setAutoRefresh((v) => !v)}
              title="Auto-refresh every 30 seconds"
            >
              {autoRefresh ? '● Auto 30s' : 'Auto Off'}
            </button>
            <button type="button" className="an-btn" onClick={fetchDashboard} disabled={loading}>
              {loading ? 'Refreshing…' : '↻ Refresh'}
            </button>
            <button type="button" className="an-btn" onClick={handleExportCsv}>
              ↓ CSV
            </button>
            <button type="button" className="an-btn" onClick={toggleTheme}>
              {colorMode === 'dark' ? '☀' : '☾'}
            </button>
            <a href="/" className="an-btn">
              ← Portfolio
            </a>
            <button type="button" className="an-btn" onClick={handleLogout}>
              Lock
            </button>
          </div>
        </div>
      </header>

      <main className="an-main">
        {mode === 'local' && (
          <div className="an-banner">
            <strong>Local Preview Mode:</strong> Showing visits saved in this browser&apos;s{' '}
            <code>localStorage</code> because <code>MONGODB_URI</code> / <code>ANALYTICS_PASSWORD</code>{' '}
            aren&apos;t connected yet. Open <code>/</code> in a tab and scroll/click around, then refresh here.
            When deployed on Vercel with those two env vars set, every real visitor from every device is saved to MongoDB Atlas.
          </div>
        )}

        {loadError && <div className="an-error" style={{ marginBottom: 18 }}>{loadError}</div>}

        {/* Range & Toolbar */}
        <div className="an-toolbar">
          <div className="an-range-group" role="group" aria-label="Date range">
            {[
              { id: 'today', label: 'Today' },
              { id: '24h', label: '24h' },
              { id: '7d', label: '7 Days' },
              { id: '30d', label: '30 Days' },
              { id: 'all', label: 'All Time' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                className={`an-btn ${range === item.id ? 'an-btn--active' : ''}`}
                onClick={() => {
                  setRange(item.id)
                  setPage(1)
                }}
              >
                {item.label}
              </button>
            ))}
            {mode === 'live' && (
              <button
                type="button"
                className={`an-btn ${includeBots ? 'an-btn--active' : ''}`}
                onClick={() => setIncludeBots((v) => !v)}
              >
                {includeBots ? 'Bots: Shown' : 'Bots: Hidden'}
              </button>
            )}
          </div>

          <span className="an-updated">
            {data?.generatedAt ? `Updated ${formatDateTime(data.generatedAt)}` : ''}
          </span>
        </div>

        {/* KPI Cards */}
        <section className="an-kpi-grid" aria-label="Summary metrics">
          <div className="an-kpi-card an-kpi-card--accent">
            <span className="an-kpi-label">Unique Visitors</span>
            <strong className="an-kpi-value">{summary.totalVisitors.toLocaleString()}</strong>
            <span className="an-kpi-sub">Distinct browsers/devices</span>
          </div>
          <div className="an-kpi-card">
            <span className="an-kpi-label">Total Sessions</span>
            <strong className="an-kpi-value">{summary.totalSessions.toLocaleString()}</strong>
            <span className="an-kpi-sub">{summary.returningSessions} returning visits</span>
          </div>
          <div className="an-kpi-card">
            <span className="an-kpi-label">Live Right Now</span>
            <strong className="an-kpi-value">{summary.liveNow}</strong>
            <span className="an-kpi-sub">Active in last 2 min</span>
          </div>
          <div className="an-kpi-card">
            <span className="an-kpi-label">Avg Scroll Time</span>
            <strong className="an-kpi-value">{formatDuration(summary.avgScrollTimeSec)}</strong>
            <span className="an-kpi-sub">Active scrolling per visit</span>
          </div>
          <div className="an-kpi-card">
            <span className="an-kpi-label">Avg Session Time</span>
            <strong className="an-kpi-value">{formatDuration(summary.avgDurationSec)}</strong>
            <span className="an-kpi-sub">Avg active: {formatDuration(summary.avgActiveTimeSec)}</span>
          </div>
          <div className="an-kpi-card">
            <span className="an-kpi-label">Avg Scroll Depth</span>
            <strong className="an-kpi-value">{summary.avgScrollDepth}%</strong>
            <span className="an-kpi-sub">{summary.avgScrollDistancePx.toLocaleString()} px avg distance</span>
          </div>
          <div className="an-kpi-card">
            <span className="an-kpi-label">Returning Rate</span>
            <strong className="an-kpi-value">{summary.returningRate}%</strong>
            <span className="an-kpi-sub">Repeat visitor share</span>
          </div>
          <div className="an-kpi-card">
            <span className="an-kpi-label">Bounce Rate</span>
            <strong className="an-kpi-value">{summary.bounceRate}%</strong>
            <span className="an-kpi-sub">{summary.totalEvents} total interactions</span>
          </div>
        </section>

        {/* Daily & Hourly Charts */}
        <section className="an-grid-2">
          <div className="an-panel">
            <div className="an-panel-head">
              <h2 className="an-panel-title">Daily Visits</h2>
              <span className="an-panel-meta">{(data?.daily || []).length} days</span>
            </div>
            {(data?.daily || []).length === 0 ? (
              <div className="an-empty">No traffic recorded in this range yet.</div>
            ) : (
              <>
                <div className="an-bar-chart">
                  {data.daily.map((d) => (
                    <div
                      key={d.date}
                      className="an-bar-col"
                      title={`${d.date}: ${d.sessions} sessions, ${d.visitors} unique`}
                    >
                      <div
                        className="an-bar-fill an-bar-fill--accent"
                        style={{ height: `${Math.max(4, (d.sessions / maxDaily) * 100)}%` }}
                      />
                    </div>
                  ))}
                </div>
                <div className="an-bar-labels">
                  <span>{data.daily[0]?.date}</span>
                  <span>{data.daily[data.daily.length - 1]?.date}</span>
                </div>
              </>
            )}
          </div>

          <div className="an-panel">
            <div className="an-panel-head">
              <h2 className="an-panel-title">Access Time (24h Distribution)</h2>
              <span className="an-panel-meta">UTC server hour</span>
            </div>
            <div className="an-bar-chart">
              {(data?.hourly || []).map((h) => (
                <div
                  key={h.hour}
                  className="an-bar-col"
                  title={`${String(h.hour).padStart(2, '0')}:00 — ${h.count} visits`}
                >
                  <div
                    className="an-bar-fill"
                    style={{ height: h.count ? `${Math.max(5, (h.count / maxHourly) * 100)}%` : '2%' }}
                  />
                </div>
              ))}
            </div>
            <div className="an-bar-labels">
              <span>00:00</span>
              <span>06:00</span>
              <span>12:00</span>
              <span>18:00</span>
              <span>23:00</span>
            </div>
          </div>
        </section>

        {/* Scroll Depth Funnel & Section Dwell */}
        <section className="an-grid-2">
          <div className="an-panel">
            <div className="an-panel-head">
              <h2 className="an-panel-title">Scroll Depth Funnel</h2>
              <span className="an-panel-meta">% of visitors reaching</span>
            </div>
            <div className="an-list">
              {(data?.scrollFunnel || []).map((step) => (
                <div key={step.label} className="an-list-row">
                  <div className="an-list-meta">
                    <span className="an-list-name">Scrolled to {step.label}</span>
                    <span className="an-list-val">
                      {step.count} ({step.pct}%)
                    </span>
                  </div>
                  <div className="an-progress">
                    <span style={{ width: `${step.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="an-panel">
            <div className="an-panel-head">
              <h2 className="an-panel-title">Section Engagement &amp; Avg Time</h2>
              <span className="an-panel-meta">Reach / Dwell</span>
            </div>
            <div className="an-list">
              {(data?.sections || []).map((sec) => (
                <div key={sec.id} className="an-list-row">
                  <div className="an-list-meta">
                    <span className="an-list-name">{SECTION_LABELS[sec.id] || sec.id}</span>
                    <span className="an-list-val">
                      {sec.reachPct}% · avg {formatDuration(sec.avgTimeSec)}
                    </span>
                  </div>
                  <div className="an-progress an-progress--ink">
                    <span style={{ width: `${sec.reachPct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Breakdown Cards */}
        <section className="an-grid-3">
          {[
            { title: 'Top Cities', items: data?.cities || [] },
            { title: 'Top Countries', items: data?.countries || [] },
            { title: 'Traffic Sources / Refs', items: data?.referrers || [] },
            { title: 'Devices', items: data?.devices || [] },
            { title: 'Browsers', items: data?.browsers || [] },
            { title: 'Top Interactions / Clicks', items: data?.actions || [] },
          ].map((card) => {
            const maxVal = Math.max(1, ...card.items.map((i) => i.count))
            return (
              <div key={card.title} className="an-panel">
                <div className="an-panel-head">
                  <h2 className="an-panel-title">{card.title}</h2>
                  <span className="an-panel-meta">{card.items.length}</span>
                </div>
                {card.items.length === 0 ? (
                  <div className="an-empty">No data yet</div>
                ) : (
                  <div className="an-list">
                    {card.items.map((item) => (
                      <div key={item.name} className="an-list-row">
                        <div className="an-list-meta">
                          <span className="an-list-name" title={item.name}>
                            {item.name}
                          </span>
                          <span className="an-list-val">{item.count}</span>
                        </div>
                        <div className="an-progress an-progress--ink">
                          <span style={{ width: `${(item.count / maxVal) * 100}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </section>

        {/* Sessions Log Table */}
        <section className="an-table-panel" aria-label="Visitor sessions log">
          <div className="an-table-controls">
            <div>
              <h2 className="an-panel-title">Every Visitor Session ({pagination.total})</h2>
              <span className="an-panel-meta">Click any row for full timeline &amp; device telemetry</span>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', flex: 1, justifyContent: 'flex-end' }}>
              <input
                type="search"
                className="an-search"
                placeholder="Search city, country, IP, browser, source, ref…"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
              <div className="an-filter-pills">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'new', label: 'New' },
                  { id: 'returning', label: 'Returning' },
                  { id: 'engaged', label: 'Engaged' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`an-btn ${filter === f.id ? 'an-btn--active' : ''}`}
                    onClick={() => {
                      setFilter(f.id)
                      setPage(1)
                    }}
                  >
                    {f.label}
                  </button>
                ))}
                <button type="button" className="an-btn an-btn--danger" onClick={handleClearAll}>
                  Clear All
                </button>
              </div>
            </div>
          </div>

          <div className="an-table-wrap">
            {sessions.length === 0 ? (
              <div className="an-empty">
                No visitor sessions match your filters yet. Visit your homepage to generate real tracking data.
              </div>
            ) : (
              <table className="an-table">
                <thead>
                  <tr>
                    <th>Visitor</th>
                    <th>Location &amp; IP</th>
                    <th>Accessed At</th>
                    <th>Device / Browser</th>
                    <th>Source</th>
                    <th>Scroll</th>
                    <th>Time Spent</th>
                    <th>Actions</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((s) => (
                    <tr key={s.sessionId} onClick={() => setSelectedSession(s)}>
                      <td>
                        <div className="an-cell-stack">
                          <span
                            className={`an-badge ${
                              s.isBot
                                ? 'an-badge--bot'
                                : s.isReturning
                                  ? 'an-badge--return'
                                  : 'an-badge--new'
                            }`}
                          >
                            {s.isBot ? 'Bot' : s.isReturning ? `Return #${s.visitNumber || 2}` : 'New'}
                          </span>
                          <span className="an-cell-sub">{String(s.visitorId || '').slice(0, 12)}</span>
                        </div>
                      </td>
                      <td>
                        <div className="an-cell-stack">
                          <span className="an-cell-primary">{locationLabel(s.geo)}</span>
                          <span className="an-cell-sub">
                            {s.geo?.ip || '—'}
                            {s.geo?.isp ? ` · ${s.geo.isp}` : ''}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="an-cell-stack">
                          <span className="an-cell-primary">{formatDateTime(s.accessedAt)}</span>
                          <span className="an-cell-sub">
                            {timeAgo(s.accessedAt)}
                            {s.clientTimezone ? ` · ${s.clientTimezone}` : ''}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="an-cell-stack">
                          <span className="an-cell-primary">
                            {s.device?.deviceType || 'Desktop'} · {s.device?.os || 'Unknown'}
                          </span>
                          <span className="an-cell-sub">
                            {s.device?.browser || 'Unknown'} {s.device?.browserVersion || ''} ·{' '}
                            {s.screenWidth || 0}×{s.screenHeight || 0}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="an-cell-stack">
                          <span className="an-cell-primary">
                            {s.utmSource || s.refTag || s.referrerHost || 'Direct'}
                          </span>
                          {s.refTag && <span className="an-cell-sub">ref: {s.refTag}</span>}
                        </div>
                      </td>
                      <td>
                        <div className="an-scroll-cell">
                          <span className="an-cell-primary">
                            {s.maxScrollDepth || 0}% · {formatDuration(s.scrollTimeSec)}
                          </span>
                          <div className="an-progress">
                            <span style={{ width: `${Math.min(100, s.maxScrollDepth || 0)}%` }} />
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="an-cell-stack">
                          <span className="an-cell-primary">{formatDuration(s.durationSec)}</span>
                          <span className="an-cell-sub">Active: {formatDuration(s.activeTimeSec)}</span>
                        </div>
                      </td>
                      <td>
                        <span className="an-cell-primary">
                          {Array.isArray(s.events) ? s.events.length : 0}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="an-btn an-btn--danger"
                          style={{ padding: '4px 8px', fontSize: 11 }}
                          onClick={(e) => handleDeleteSession(s.sessionId, e)}
                          title="Delete session"
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="an-pagination">
            <span>
              Page {pagination.page} of {pagination.totalPages} · {pagination.total} sessions
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="an-btn"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                ← Prev
              </button>
              <button
                type="button"
                className="an-btn"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              >
                Next →
              </button>
            </div>
          </div>
        </section>

        <footer className="an-footer-note">
          <strong>Technical note:</strong> Standard web analytics collects approximate location (from IP headers),
          access time, timezone, device/browser/screen specs, referrer/UTM tags, scroll depth, active scroll time,
          section dwell time, and click events. Real personal names are never exposed automatically by browsers —
          to identify specific people you share your portfolio with, send custom links such as{' '}
          <code>?ref=CompanyOrPersonName</code>.
        </footer>
      </main>

      {/* Session Detail Drawer */}
      {selectedSession && (
        <div
          className="an-modal-backdrop"
          onClick={() => setSelectedSession(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Visitor session details"
        >
          <aside className="an-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="an-drawer-head">
              <div>
                <span className="an-kicker">
                  {selectedSession.isReturning
                    ? `Returning Visitor #${selectedSession.visitNumber || 2}`
                    : 'New Visitor'}
                </span>
                <h2 className="an-drawer-title">{locationLabel(selectedSession.geo)}</h2>
                <span className="an-cell-sub">{selectedSession.sessionId}</span>
              </div>
              <button
                type="button"
                className="an-btn"
                onClick={() => setSelectedSession(null)}
                aria-label="Close session detail drawer"
              >
                ✕ Close
              </button>
            </div>

            <div className="an-kv-grid">
              <div className="an-kv">
                <div className="an-kv-k">Accessed At</div>
                <div className="an-kv-v">{formatDateTime(selectedSession.accessedAt)}</div>
              </div>
              <div className="an-kv">
                <div className="an-kv-k">IP Address</div>
                <div className="an-kv-v">{selectedSession.geo?.ip || '—'}</div>
              </div>
              <div className="an-kv">
                <div className="an-kv-k">City / Region / Country</div>
                <div className="an-kv-v">
                  {[selectedSession.geo?.city, selectedSession.geo?.region, selectedSession.geo?.country]
                    .filter(Boolean)
                    .join(', ') || '—'}
                </div>
              </div>
              <div className="an-kv">
                <div className="an-kv-k">Timezone / ISP</div>
                <div className="an-kv-v">
                  {selectedSession.clientTimezone || selectedSession.geo?.timezone || '—'}
                  {selectedSession.geo?.isp ? ` · ${selectedSession.geo.isp}` : ''}
                </div>
              </div>
              <div className="an-kv">
                <div className="an-kv-k">Device &amp; OS</div>
                <div className="an-kv-v">
                  {selectedSession.device?.deviceType || 'Unknown'} · {selectedSession.device?.os || 'Unknown'}{' '}
                  {selectedSession.device?.osVersion || ''}
                </div>
              </div>
              <div className="an-kv">
                <div className="an-kv-k">Browser</div>
                <div className="an-kv-v">
                  {selectedSession.device?.browser || 'Unknown'} {selectedSession.device?.browserVersion || ''}
                </div>
              </div>
              <div className="an-kv">
                <div className="an-kv-k">Screen / Viewport</div>
                <div className="an-kv-v">
                  {selectedSession.screenWidth || 0}×{selectedSession.screenHeight || 0} (vp{' '}
                  {selectedSession.viewportWidth || 0}×{selectedSession.viewportHeight || 0})
                </div>
              </div>
              <div className="an-kv">
                <div className="an-kv-k">Language / Network</div>
                <div className="an-kv-v">
                  {selectedSession.language || '—'}
                  {selectedSession.connectionType ? ` · ${selectedSession.connectionType}` : ''}
                </div>
              </div>
              <div className="an-kv">
                <div className="an-kv-k">Referrer / Source</div>
                <div className="an-kv-v">
                  {selectedSession.referrer || selectedSession.referrerHost || 'Direct'}
                </div>
              </div>
              <div className="an-kv">
                <div className="an-kv-k">UTM / Ref Tag</div>
                <div className="an-kv-v">
                  {[
                    selectedSession.refTag && `ref=${selectedSession.refTag}`,
                    selectedSession.utmSource && `src=${selectedSession.utmSource}`,
                    selectedSession.utmMedium && `med=${selectedSession.utmMedium}`,
                    selectedSession.utmCampaign && `cmp=${selectedSession.utmCampaign}`,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'None'}
                </div>
              </div>
              <div className="an-kv">
                <div className="an-kv-k">Duration / Active</div>
                <div className="an-kv-v">
                  {formatDuration(selectedSession.durationSec)} total ·{' '}
                  {formatDuration(selectedSession.activeTimeSec)} active
                </div>
              </div>
              <div className="an-kv">
                <div className="an-kv-k">Scroll Depth / Time</div>
                <div className="an-kv-v">
                  {selectedSession.maxScrollDepth || 0}% · {formatDuration(selectedSession.scrollTimeSec)} scrolling ·{' '}
                  {(selectedSession.scrollDistancePx || 0).toLocaleString()} px
                </div>
              </div>
            </div>

            <div>
              <h3 className="an-panel-title" style={{ marginBottom: 10 }}>
                Section Dwell Time
              </h3>
              <div className="an-list">
                {Object.entries(selectedSession.sectionTimes || {}).length === 0 ? (
                  <span className="an-cell-sub">No section dwell recorded.</span>
                ) : (
                  Object.entries(selectedSession.sectionTimes || {}).map(([id, sec]) => (
                    <div key={id} className="an-list-row">
                      <div className="an-list-meta">
                        <span className="an-list-name">{SECTION_LABELS[id] || id}</span>
                        <span className="an-list-val">{formatDuration(sec)}</span>
                      </div>
                      <div className="an-progress an-progress--ink">
                        <span style={{ width: `${Math.min(100, (Number(sec) / 60) * 100)}%` }} />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div>
              <h3 className="an-panel-title" style={{ marginBottom: 10 }}>
                Interaction Timeline ({(selectedSession.events || []).length})
              </h3>
              {!selectedSession.events || selectedSession.events.length === 0 ? (
                <span className="an-cell-sub">No click or action events recorded.</span>
              ) : (
                <div className="an-timeline">
                  {selectedSession.events.map((ev, i) => (
                    <div key={`${ev.at}_${i}`} className="an-timeline-item">
                      <span className="an-timeline-time">+{formatDuration(ev.elapsedSec)}</span>
                      <div>
                        <strong>{ev.name}</strong>
                        {ev.label ? ` — ${ev.label}` : ''}
                        {ev.section ? (
                          <div className="an-cell-sub">Section: {SECTION_LABELS[ev.section] || ev.section}</div>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 'auto', paddingTop: 12 }}>
              <button
                type="button"
                className="an-btn an-btn--danger"
                onClick={(e) => handleDeleteSession(selectedSession.sessionId, e)}
              >
                Delete Session
              </button>
              <button type="button" className="an-btn" onClick={() => setSelectedSession(null)}>
                Done
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  )
}
