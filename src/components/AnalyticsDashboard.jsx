import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  clearLocalLeads,
  clearLocalSessions,
  deleteLocalLead,
  deleteLocalSession,
  getLocalAnalyticsData,
  getLocalLeads,
  updateLocalLead,
} from '../utils/analyticsTracker'
import {
  ActivityHeatmap,
  DonutBreakdown,
  RefLinkBuilder,
  TrendAreaChart,
} from './AnalyticsCharts'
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

function scoreColor(score) {
  if (score >= 70) return 'var(--ok)'
  if (score >= 40) return 'var(--warn)'
  return 'var(--ink-faint)'
}

function cleanPhoneForWa(phone) {
  return String(phone || '').replace(/[^\d]/g, '')
}

function DeltaPill({ value }) {
  if (value == null || Number.isNaN(value)) return null
  if (value === 0) return <span className="an-delta an-delta--flat">0%</span>
  const up = value > 0
  return (
    <span className={`an-delta ${up ? 'an-delta--up' : 'an-delta--down'}`}>
      {up ? '▲' : '▼'} {Math.abs(value)}%
    </span>
  )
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

  const [activeTab, setActiveTab] = useState('overview') // overview | live | sessions | visitors | leads
  const [range, setRange] = useState('7d')
  const [filter, setFilter] = useState('all')
  const [includeBots, setIncludeBots] = useState(false)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [autoRefresh, setAutoRefresh] = useState(true)

  const [trendMetric, setTrendMetric] = useState('sessions') // sessions | visitors | leads
  const [activityView, setActivityView] = useState('heatmap') // heatmap | hourly

  const [data, setData] = useState(null)
  const [leadsData, setLeadsData] = useState({
    stats: { total: 0, newCount: 0, contactedCount: 0, qualifiedCount: 0, closedCount: 0 },
    leads: [],
  })
  const [leadStatusFilter, setLeadStatusFilter] = useState('all')
  const [leadSearchInput, setLeadSearchInput] = useState('')
  const [leadSearch, setLeadSearch] = useState('')
  const [noteDrafts, setNoteDrafts] = useState({})
  const [copiedId, setCopiedId] = useState('')

  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [selectedSession, setSelectedSession] = useState(null)
  const [selectedVisitor, setSelectedVisitor] = useState(null)

  useEffect(() => {
    document.title = 'Analytics & CRM — Abdul Rehman Portfolio'
    document.documentElement.dataset.theme = colorMode
  }, [colorMode])

  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearch(searchInput)
      setPage(1)
    }, 220)
    return () => window.clearTimeout(t)
  }, [searchInput])

  useEffect(() => {
    const t = window.setTimeout(() => {
      setLeadSearch(leadSearchInput)
    }, 220)
    return () => window.clearTimeout(t)
  }, [leadSearchInput])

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

  const fetchLeads = useCallback(async () => {
    if (mode === 'local') {
      const local = getLocalLeads({ status: leadStatusFilter, search: leadSearch })
      setLeadsData(local)
      return
    }
    if (mode !== 'live') return
    try {
      const qs = new URLSearchParams({
        status: leadStatusFilter,
        search: leadSearch,
      })
      const res = await fetch(`/api/leads?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.ok) {
        const json = await res.json()
        setLeadsData(json)
      }
    } catch {
      // Non-fatal
    }
  }, [mode, leadStatusFilter, leadSearch, token])

  const fetchDashboard = useCallback(async () => {
    if (mode === 'local') {
      setLoading(true)
      const localData = getLocalAnalyticsData({ range, filter, search, page, limit: 25 })
      setData(localData)
      setLeadsData(getLocalLeads({ status: leadStatusFilter, search: leadSearch }))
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
      const [res] = await Promise.all([
        fetch(`/api/analytics?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetchLeads(),
      ])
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
  }, [mode, range, filter, includeBots, search, page, token, fetchLeads, leadStatusFilter, leadSearch])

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
    setSelectedVisitor(null)
    setMode('locked')
  }

  const handleCopy = async (text, key) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(key)
      window.setTimeout(() => setCopiedId(''), 1600)
    } catch {
      // Ignore
    }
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

  const handleLeadUpdate = async (leadId, patch) => {
    if (mode === 'local') {
      updateLocalLead(leadId, patch)
      fetchLeads()
      fetchDashboard()
      return
    }
    try {
      const res = await fetch('/api/leads', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ leadId, ...patch }),
      })
      if (res.ok) {
        fetchLeads()
      }
    } catch {
      setLoadError('Failed to update lead.')
    }
  }

  const handleLeadDelete = async (leadId) => {
    if (!window.confirm('Delete this customer inquiry permanently?')) return
    if (mode === 'local') {
      deleteLocalLead(leadId)
      fetchDashboard()
      return
    }
    try {
      const res = await fetch('/api/leads', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ leadId }),
      })
      if (res.ok) {
        fetchDashboard()
      }
    } catch {
      setLoadError('Failed to delete lead.')
    }
  }

  const handleClearAllLeads = async () => {
    if (!window.confirm('Clear ALL customer leads? This cannot be undone.')) return
    if (mode === 'local') {
      clearLocalLeads()
      fetchDashboard()
      return
    }
    try {
      const res = await fetch('/api/leads', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ all: true }),
      })
      if (res.ok) fetchDashboard()
    } catch {
      setLoadError('Failed to clear leads.')
    }
  }

  const handleExportCsv = async (target = 'sessions') => {
    const isLeads = target === 'leads'
    if (mode === 'local') {
      const list = isLeads ? leadsData.leads || [] : data?.sessions || []
      const headers = isLeads
        ? ['Submitted At', 'Lead ID', 'Status', 'Name', 'Email', 'Phone', 'Company', 'Project Type', 'Budget', 'Message', 'City', 'Country', 'Source', 'Notes']
        : ['Accessed At', 'Visitor ID', 'Lead Name', 'Lead Email', 'Engagement Score', 'City', 'Country', 'Device', 'OS', 'Browser', 'Referrer', 'Duration(s)', 'Scroll Time(s)', 'Max Scroll(%)', 'Actions']
      const rows = list.map((item) =>
        isLeads
          ? [item.createdAt, item.leadId, item.status, item.name, item.email, item.phone || '', item.company || '', item.projectType || '', item.budget || '', item.message || '', item.geo?.city || '', item.geo?.country || '', item.referrerHost || 'Direct', item.notes || '']
          : [item.accessedAt, item.visitorId, item.leadName || '', item.leadEmail || '', item.engagementScore || 0, item.geo?.city || '', item.geo?.country || '', item.device?.deviceType || '', item.device?.os || '', item.device?.browser || '', item.referrerHost || 'Direct', item.durationSec || 0, item.scrollTimeSec || 0, item.maxScrollDepth || 0, Array.isArray(item.events) ? item.events.length : 0]
      )
      const csv = [headers.join(','), ...rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))].join('\n')
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = isLeads ? 'portfolio-customer-leads-local.csv' : `portfolio-analytics-local-${range}.csv`
      a.click()
      URL.revokeObjectURL(url)
      return
    }

    try {
      const urlPath = isLeads
        ? `/api/leads?${new URLSearchParams({ status: leadStatusFilter, search: leadSearch, format: 'csv' })}`
        : `/api/analytics?${new URLSearchParams({ range, filter, includeBots: String(includeBots), search, format: 'csv' })}`
      const res = await fetch(urlPath, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) return
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = isLeads ? 'portfolio-customer-leads.csv' : `portfolio-analytics-${range}.csv`
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      setLoadError('CSV export failed.')
    }
  }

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
            <span className="an-kicker">Mr AR / Telemetry &amp; CRM</span>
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
            <h1 className="an-gate-title">Analytics &amp; CRM</h1>
            <p className="an-gate-desc">
              Enter your owner password to inspect live visitor traffic, heatmaps, engagement scores,
              campaign attribution, and captured customer leads.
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
                {authBusy ? 'Verifying…' : 'Unlock Command Center →'}
              </button>
            </form>

            {configMsg && (
              <div className="an-notice">
                <strong>Setup / Local Mode:</strong> {configMsg}
                <br />
                Add <code>MONGODB_URI</code> and <code>ANALYTICS_PASSWORD</code> in Vercel
                Environment Variables to collect real visitors and leads across all devices.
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
    engagementRate: 0,
    avgEngagementScore: 0,
    totalLeads: 0,
    newLeadsCount: 0,
    conversionRate: 0,
    deltas: null,
  }
  const deltas = summary.deltas || {}
  const sessions = data?.sessions || []
  const pagination = data?.pagination || { page: 1, total: 0, totalPages: 1 }
  const visitors = data?.visitors || []
  const liveSessions = data?.liveSessions || []
  const recentEvents = data?.recentEvents || []
  const campaigns = data?.campaigns || []
  const leadsList = leadsData?.leads || []
  const leadStats = leadsData?.stats || { total: 0, newCount: 0, contactedCount: 0, qualifiedCount: 0, closedCount: 0 }

  return (
    <div className="an-shell" data-theme={colorMode}>
      <div className="an-bg-grid" aria-hidden="true" />

      <header className="an-header">
        <div className="an-header-inner">
          <div className="an-brand-group">
            <a href="/" className="an-brand">
              <span>Mr AR</span>
              <span className="an-brand-slash">/</span>
              <span>Analytics Pro</span>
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
            <button
              type="button"
              className="an-btn"
              onClick={() => handleExportCsv(activeTab === 'leads' ? 'leads' : 'sessions')}
            >
              ↓ {activeTab === 'leads' ? 'Leads CSV' : 'CSV'}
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
            <strong>Local Preview Mode:</strong> Showing visits &amp; leads saved in this browser&apos;s{' '}
            <code>localStorage</code>. Submit the contact form on <code>/</code> or scroll around, then refresh here.
            When deployed on Vercel with <code>MONGODB_URI</code> and <code>ANALYTICS_PASSWORD</code>, every real visitor and lead across all devices is stored in MongoDB Atlas.
          </div>
        )}

        {loadError && <div className="an-error" style={{ marginBottom: 18 }}>{loadError}</div>}

        {/* Navigation Tabs */}
        <nav className="an-tabs" aria-label="Dashboard sections">
          <button
            type="button"
            className={`an-tab ${activeTab === 'overview' ? 'an-tab--active' : ''}`}
            onClick={() => setActiveTab('overview')}
          >
            Overview
          </button>
          <button
            type="button"
            className={`an-tab ${activeTab === 'live' ? 'an-tab--active' : ''}`}
            onClick={() => setActiveTab('live')}
          >
            <span className="an-tab-dot" aria-hidden="true" />
            Live Pulse ({summary.liveNow})
          </button>
          <button
            type="button"
            className={`an-tab ${activeTab === 'sessions' ? 'an-tab--active' : ''}`}
            onClick={() => setActiveTab('sessions')}
          >
            Sessions ({pagination.total})
          </button>
          <button
            type="button"
            className={`an-tab ${activeTab === 'visitors' ? 'an-tab--active' : ''}`}
            onClick={() => setActiveTab('visitors')}
          >
            Visitor Profiles ({visitors.length})
          </button>
          <button
            type="button"
            className={`an-tab ${activeTab === 'leads' ? 'an-tab--active' : ''}`}
            onClick={() => setActiveTab('leads')}
          >
            Customers / Leads
            <span className="an-tab-count">{leadStats.newCount || leadStats.total}</span>
          </button>
        </nav>

        {/* Range & Toolbar (shown on analytics tabs) */}
        {activeTab !== 'leads' && (
          <div className="an-toolbar">
            <div className="an-range-group" role="group" aria-label="Date range">
              {[
                { id: 'today', label: 'Today' },
                { id: '24h', label: '24h' },
                { id: '7d', label: '7 Days' },
                { id: '30d', label: '30 Days' },
                { id: '90d', label: '90 Days' },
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
        )}

        {/* ==================== OVERVIEW TAB ==================== */}
        {activeTab === 'overview' && (
          <>
            <section className="an-kpi-grid" aria-label="Summary metrics">
              <div className="an-kpi-card an-kpi-card--accent">
                <div className="an-kpi-top">
                  <span className="an-kpi-label">Unique Visitors</span>
                  <DeltaPill value={deltas.visitors} />
                </div>
                <strong className="an-kpi-value">{summary.totalVisitors.toLocaleString()}</strong>
                <span className="an-kpi-sub">{summary.returningRate}% returning share</span>
              </div>

              <div className="an-kpi-card">
                <div className="an-kpi-top">
                  <span className="an-kpi-label">Total Sessions</span>
                  <DeltaPill value={deltas.sessions} />
                </div>
                <strong className="an-kpi-value">{summary.totalSessions.toLocaleString()}</strong>
                <span className="an-kpi-sub">{summary.returningSessions} repeat visits</span>
              </div>

              <div className="an-kpi-card an-kpi-card--lead" style={{ cursor: 'pointer' }} onClick={() => setActiveTab('leads')}>
                <div className="an-kpi-top">
                  <span className="an-kpi-label">Customer Leads</span>
                  <DeltaPill value={deltas.leads} />
                </div>
                <strong className="an-kpi-value">{summary.totalLeads}</strong>
                <span className="an-kpi-sub">
                  {summary.conversionRate}% conv · {summary.newLeadsCount} new
                </span>
              </div>

              <div className="an-kpi-card" style={{ cursor: 'pointer' }} onClick={() => setActiveTab('live')}>
                <div className="an-kpi-top">
                  <span className="an-kpi-label">Live Right Now</span>
                </div>
                <strong className="an-kpi-value">{summary.liveNow}</strong>
                <span className="an-kpi-sub">Active in last 2 min</span>
              </div>

              <div className="an-kpi-card">
                <div className="an-kpi-top">
                  <span className="an-kpi-label">Engagement Rate</span>
                  <DeltaPill value={deltas.engagementRate} />
                </div>
                <strong className="an-kpi-value">{summary.engagementRate}%</strong>
                <span className="an-kpi-sub">Bounce rate: {summary.bounceRate}%</span>
              </div>

              <div className="an-kpi-card">
                <div className="an-kpi-top">
                  <span className="an-kpi-label">Avg Intent Score</span>
                </div>
                <strong className="an-kpi-value">{summary.avgEngagementScore}</strong>
                <span className="an-kpi-sub">Weighted 0–100 engagement index</span>
              </div>

              <div className="an-kpi-card">
                <div className="an-kpi-top">
                  <span className="an-kpi-label">Avg Session Time</span>
                  <DeltaPill value={deltas.avgDurationSec} />
                </div>
                <strong className="an-kpi-value">{formatDuration(summary.avgDurationSec)}</strong>
                <span className="an-kpi-sub">Active: {formatDuration(summary.avgActiveTimeSec)}</span>
              </div>

              <div className="an-kpi-card">
                <div className="an-kpi-top">
                  <span className="an-kpi-label">Avg Scroll Depth</span>
                  <DeltaPill value={deltas.avgScrollDepth} />
                </div>
                <strong className="an-kpi-value">{summary.avgScrollDepth}%</strong>
                <span className="an-kpi-sub">
                  Scroll time {formatDuration(summary.avgScrollTimeSec)} · {summary.totalEvents} clicks
                </span>
              </div>
            </section>

            {/* Trend Area Chart & Heatmap */}
            <section className="an-grid-2">
              <div className="an-panel">
                <div className="an-panel-head">
                  <h2 className="an-panel-title">Traffic Trend</h2>
                  <div className="an-mini-tabs">
                    {[
                      { id: 'sessions', label: 'Sessions' },
                      { id: 'visitors', label: 'Unique' },
                      { id: 'leads', label: 'Leads' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className={`an-mini-tab ${trendMetric === m.id ? 'an-mini-tab--active' : ''}`}
                        onClick={() => setTrendMetric(m.id)}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
                <TrendAreaChart data={data?.daily || []} metric={trendMetric} />
              </div>

              <div className="an-panel">
                <div className="an-panel-head">
                  <h2 className="an-panel-title">Peak Activity Window (UTC)</h2>
                  <div className="an-mini-tabs">
                    <button
                      type="button"
                      className={`an-mini-tab ${activityView === 'heatmap' ? 'an-mini-tab--active' : ''}`}
                      onClick={() => setActivityView('heatmap')}
                    >
                      Heatmap
                    </button>
                    <button
                      type="button"
                      className={`an-mini-tab ${activityView === 'hourly' ? 'an-mini-tab--active' : ''}`}
                      onClick={() => setActivityView('hourly')}
                    >
                      24h Bars
                    </button>
                  </div>
                </div>
                {activityView === 'heatmap' ? (
                  <ActivityHeatmap heatmap={data?.heatmap || []} />
                ) : (
                  <>
                    <div className="an-bar-chart">
                      {(data?.hourly || []).map((h) => (
                        <div
                          key={h.hour}
                          className="an-bar-col"
                          title={`${String(h.hour).padStart(2, '0')}:00 UTC — ${h.count} visits`}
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
                  </>
                )}
              </div>
            </section>

            {/* Funnel & Section Dwell */}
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

            {/* Donuts + Trackable Link Builder */}
            <section className="an-grid-3">
              <div className="an-panel">
                <div className="an-panel-head">
                  <h2 className="an-panel-title">Devices Share</h2>
                  <span className="an-panel-meta">Hardware</span>
                </div>
                <DonutBreakdown items={data?.devices || []} />
              </div>

              <div className="an-panel">
                <div className="an-panel-head">
                  <h2 className="an-panel-title">Visitor Theme Preference</h2>
                  <span className="an-panel-meta">OS setting</span>
                </div>
                <DonutBreakdown items={data?.colorSchemes || []} />
              </div>

              <RefLinkBuilder />
            </section>

            {/* Campaign & Source Attribution */}
            <section className="an-table-panel" style={{ marginBottom: 20 }}>
              <div className="an-table-controls">
                <div>
                  <h2 className="an-panel-title">Campaign &amp; Ref Tag Attribution</h2>
                  <span className="an-panel-meta">Which links, recruiters, and sources drive engaged visits &amp; leads</span>
                </div>
              </div>
              <div className="an-table-wrap">
                {campaigns.length === 0 ? (
                  <div className="an-empty">No campaign data recorded yet.</div>
                ) : (
                  <table className="an-table">
                    <thead>
                      <tr>
                        <th>Source</th>
                        <th>Medium / Campaign</th>
                        <th>Ref Tag</th>
                        <th>Sessions</th>
                        <th>Unique</th>
                        <th>Leads</th>
                        <th>Conv %</th>
                        <th>Avg Time</th>
                        <th>Avg Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {campaigns.map((c, idx) => (
                        <tr key={`${c.source}_${c.refTag}_${idx}`} style={{ cursor: 'default' }}>
                          <td><span className="an-cell-primary">{c.source}</span></td>
                          <td><span className="an-cell-sub">{c.medium} / {c.campaign}</span></td>
                          <td>{c.refTag ? <span className="an-badge an-badge--return">{c.refTag}</span> : '—'}</td>
                          <td>{c.sessions}</td>
                          <td>{c.visitors}</td>
                          <td><strong>{c.leads}</strong></td>
                          <td>{c.conversionPct}%</td>
                          <td>{formatDuration(c.avgDurationSec)}</td>
                          <td style={{ color: scoreColor(c.avgScore), fontWeight: 600 }}>{c.avgScore}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>

            {/* Breakdown Cards */}
            <section className="an-grid-3">
              {[
                { title: 'Top Cities', items: data?.cities || [] },
                { title: 'Top Countries', items: data?.countries || [] },
                { title: 'Traffic Sources / Refs', items: data?.referrers || [] },
                { title: 'Browsers', items: data?.browsers || [] },
                { title: 'Operating Systems', items: data?.os || [] },
                { title: 'Screen Resolutions', items: data?.screens || [] },
                { title: 'Languages', items: data?.languages || [] },
                { title: 'Entry Paths', items: data?.entryPaths || [] },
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
          </>
        )}

        {/* ==================== LIVE PULSE TAB ==================== */}
        {activeTab === 'live' && (
          <>
            <div className="an-panel-head">
              <h2 className="an-panel-title">Active Visitors Right Now ({liveSessions.length})</h2>
              <span className="an-panel-meta">Heartbeats received in the last 2 minutes</span>
            </div>
            {liveSessions.length === 0 ? (
              <div className="an-panel" style={{ marginBottom: 20 }}>
                <div className="an-empty">No active visitors on the site right now. Auto-refresh checks every 30s.</div>
              </div>
            ) : (
              <div className="an-live-grid">
                {liveSessions.map((ls) => (
                  <div key={ls.sessionId} className="an-live-card">
                    <div className="an-kpi-top">
                      <span className="an-badge an-badge--new">● Live</span>
                      <span className="an-cell-sub">{timeAgo(ls.lastSeenAt)}</span>
                    </div>
                    <strong>
                      {ls.leadName ? `${ls.leadName} (${ls.leadEmail})` : `${ls.city ? `${ls.city}, ` : ''}${ls.country}`}
                    </strong>
                    <span className="an-cell-sub">
                      {ls.deviceType} · {ls.browser} · {ls.source}
                    </span>
                    <div className="an-list-meta" style={{ marginTop: 4 }}>
                      <span className="an-cell-sub">Time: {formatDuration(ls.durationSec)}</span>
                      <span className="an-cell-sub">Scroll: {ls.maxScrollDepth}% · {ls.eventsCount} clicks</span>
                    </div>
                    <div className="an-progress">
                      <span style={{ width: `${Math.min(100, ls.maxScrollDepth)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}

            <section className="an-table-panel">
              <div className="an-table-controls">
                <div>
                  <h2 className="an-panel-title">Real-Time Event Feed ({recentEvents.length})</h2>
                  <span className="an-panel-meta">Latest clicks, project views, CV downloads, and inquiries</span>
                </div>
              </div>
              <div className="an-table-wrap">
                {recentEvents.length === 0 ? (
                  <div className="an-empty">No events recorded in this date range yet.</div>
                ) : (
                  <table className="an-table">
                    <thead>
                      <tr>
                        <th>When</th>
                        <th>Event</th>
                        <th>Detail</th>
                        <th>Visitor</th>
                        <th>Section</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentEvents.map((ev, idx) => (
                        <tr key={`${ev.sessionId}_${idx}`} style={{ cursor: 'default' }}>
                          <td>
                            <span className="an-cell-sub">{timeAgo(ev.at)}</span>
                          </td>
                          <td>
                            <span className={`an-badge ${ev.name === 'lead_submitted' ? 'an-badge--lead' : 'an-badge--return'}`}>
                              {ev.name}
                            </span>
                          </td>
                          <td>
                            <span className="an-cell-primary">{ev.label || '—'}</span>
                            {ev.detail && <div className="an-cell-sub">{ev.detail}</div>}
                          </td>
                          <td>
                            <span className="an-cell-primary">{ev.leadName || ev.city}</span>
                            <div className="an-cell-sub">{String(ev.visitorId || '').slice(0, 10)}</div>
                          </td>
                          <td><span className="an-cell-sub">{SECTION_LABELS[ev.section] || ev.section || '—'}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
          </>
        )}

        {/* ==================== SESSIONS TAB ==================== */}
        {activeTab === 'sessions' && (
          <section className="an-table-panel" aria-label="Visitor sessions log">
            <div className="an-table-controls">
              <div>
                <h2 className="an-panel-title">Every Visitor Session ({pagination.total})</h2>
                <span className="an-panel-meta">Click any row for full timeline, device telemetry &amp; lead identity</span>
              </div>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', flex: 1, justifyContent: 'flex-end' }}>
                <input
                  type="search"
                  className="an-search"
                  placeholder="Search name, email, city, IP, browser, source, ref…"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
                <div className="an-filter-pills">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'leads', label: 'Leads' },
                    { id: 'high_intent', label: 'High Intent' },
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
                  No visitor sessions match your filters yet.
                </div>
              ) : (
                <table className="an-table">
                  <thead>
                    <tr>
                      <th>Visitor / Identity</th>
                      <th>Score</th>
                      <th>Location &amp; IP</th>
                      <th>Accessed At</th>
                      <th>Device / Browser</th>
                      <th>Source</th>
                      <th>Scroll</th>
                      <th>Time Spent</th>
                      <th>Clicks</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {sessions.map((s) => (
                      <tr key={s.sessionId} onClick={() => setSelectedSession(s)}>
                        <td>
                          <div className="an-cell-stack">
                            <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                              {s.leadEmail ? (
                                <span className="an-badge an-badge--lead">Lead</span>
                              ) : (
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
                              )}
                            </div>
                            {s.leadName || s.leadEmail ? (
                              <>
                                <span className="an-cell-primary">{s.leadName || 'Identified'}</span>
                                <span className="an-cell-sub">{s.leadEmail}</span>
                              </>
                            ) : (
                              <span className="an-cell-sub">{String(s.visitorId || '').slice(0, 14)}</span>
                            )}
                          </div>
                        </td>
                        <td>
                          <div className="an-score-cell">
                            <span className="an-score-val" style={{ color: scoreColor(s.engagementScore || 0) }}>
                              {s.engagementScore || 0}/100
                            </span>
                            <div className="an-progress">
                              <span
                                style={{
                                  width: `${Math.min(100, s.engagementScore || 0)}%`,
                                  background: scoreColor(s.engagementScore || 0),
                                }}
                              />
                            </div>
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
                            <span className="an-cell-sub">{timeAgo(s.accessedAt)}</span>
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
                        <td>{Array.isArray(s.events) ? s.events.length : 0}</td>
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
        )}

        {/* ==================== VISITOR PROFILES TAB ==================== */}
        {activeTab === 'visitors' && (
          <section className="an-table-panel">
            <div className="an-table-controls">
              <div>
                <h2 className="an-panel-title">Visitor Profiles ({visitors.length})</h2>
                <span className="an-panel-meta">Grouped by unique browser/visitor ID — identified leads appear at the top</span>
              </div>
            </div>
            <div className="an-table-wrap">
              {visitors.length === 0 ? (
                <div className="an-empty">No visitor profiles yet.</div>
              ) : (
                <table className="an-table">
                  <thead>
                    <tr>
                      <th>Visitor / Customer</th>
                      <th>Visits</th>
                      <th>Max Score</th>
                      <th>Total Time</th>
                      <th>Max Scroll</th>
                      <th>Location</th>
                      <th>Device</th>
                      <th>Sources</th>
                      <th>Last Seen</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visitors.map((v) => (
                      <tr key={v.visitorId} onClick={() => setSelectedVisitor(v)}>
                        <td>
                          <div className="an-cell-stack">
                            {v.leadEmail ? (
                              <>
                                <span className="an-badge an-badge--lead">Identified</span>
                                <span className="an-cell-primary">{v.leadName || 'Customer'}</span>
                                <span className="an-cell-sub">{v.leadEmail}</span>
                              </>
                            ) : (
                              <>
                                <span className="an-cell-primary">Anonymous Visitor</span>
                                <span className="an-cell-sub">{String(v.visitorId || '').slice(0, 14)}</span>
                              </>
                            )}
                          </div>
                        </td>
                        <td><strong>{v.sessionsCount}</strong></td>
                        <td style={{ color: scoreColor(v.maxEngagementScore || 0), fontWeight: 600 }}>
                          {v.maxEngagementScore || 0}/100
                        </td>
                        <td>{formatDuration(v.totalDurationSec)}</td>
                        <td>{v.maxScrollDepth}%</td>
                        <td><span className="an-cell-sub">{locationLabel(v.geo)}</span></td>
                        <td>
                          <span className="an-cell-sub">
                            {v.device?.deviceType || 'Desktop'} · {v.device?.browser || 'Unknown'}
                          </span>
                        </td>
                        <td><span className="an-cell-sub">{(v.sources || []).join(', ') || 'Direct'}</span></td>
                        <td><span className="an-cell-sub">{timeAgo(v.lastSeenAt)}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        )}

        {/* ==================== CUSTOMERS / LEADS CRM TAB ==================== */}
        {activeTab === 'leads' && (
          <>
            <div className="an-privacy-callout">
              <strong>How Customer Details Are Captured:</strong> Web browsers block any website from silently reading a random visitor&apos;s personal email, name, or account ID. This CRM automatically captures <strong>verified customer names, emails, phones, companies, and project details</strong> whenever visitors submit your Contact / Inquiry Form on the portfolio — and automatically links their full browsing history (city, device, referrer, time spent, scroll depth, sections viewed). To track specific people you message directly, generate custom URLs with the <strong>Trackable Link Builder</strong> (<code>?ref=ClientName</code>).
            </div>

            <section className="an-lead-stats">
              <div className="an-kpi-card an-kpi-card--lead">
                <span className="an-kpi-label">Total Leads</span>
                <strong className="an-kpi-value">{leadStats.total}</strong>
                <span className="an-kpi-sub">{summary.conversionRate}% visitor conv</span>
              </div>
              <div className="an-kpi-card">
                <span className="an-kpi-label">New</span>
                <strong className="an-kpi-value">{leadStats.newCount}</strong>
                <span className="an-kpi-sub">Needs reply</span>
              </div>
              <div className="an-kpi-card">
                <span className="an-kpi-label">Contacted</span>
                <strong className="an-kpi-value">{leadStats.contactedCount}</strong>
                <span className="an-kpi-sub">In conversation</span>
              </div>
              <div className="an-kpi-card">
                <span className="an-kpi-label">Qualified</span>
                <strong className="an-kpi-value">{leadStats.qualifiedCount}</strong>
                <span className="an-kpi-sub">High-potential</span>
              </div>
              <div className="an-kpi-card">
                <span className="an-kpi-label">Closed</span>
                <strong className="an-kpi-value">{leadStats.closedCount}</strong>
                <span className="an-kpi-sub">Archived / won</span>
              </div>
            </section>

            <section className="an-table-panel">
              <div className="an-table-controls">
                <div>
                  <h2 className="an-panel-title">Customer Details Inbox ({leadsList.length})</h2>
                  <span className="an-panel-meta">Manage inquiries, update status, save notes, and reach out directly</span>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', flex: 1, justifyContent: 'flex-end' }}>
                  <input
                    type="search"
                    className="an-search"
                    placeholder="Search name, email, phone, company, message…"
                    value={leadSearchInput}
                    onChange={(e) => setLeadSearchInput(e.target.value)}
                  />
                  <div className="an-filter-pills">
                    {['all', 'new', 'contacted', 'qualified', 'closed'].map((st) => (
                      <button
                        key={st}
                        type="button"
                        className={`an-btn ${leadStatusFilter === st ? 'an-btn--active' : ''}`}
                        onClick={() => setLeadStatusFilter(st)}
                        style={{ textTransform: 'capitalize' }}
                      >
                        {st}
                      </button>
                    ))}
                    <button type="button" className="an-btn an-btn--danger" onClick={handleClearAllLeads}>
                      Clear
                    </button>
                  </div>
                </div>
              </div>

              {leadsList.length === 0 ? (
                <div className="an-empty">
                  No customer inquiries submitted yet. Once someone fills out the Contact / Project Inquiry form on your portfolio, their full name, email, phone, company, message, and browsing telemetry appear right here.
                </div>
              ) : (
                <div className="an-lead-card-list">
                  {leadsList.map((lead) => {
                    const waNum = cleanPhoneForWa(lead.phone)
                    const draftVal = noteDrafts[lead.leadId] !== undefined ? noteDrafts[lead.leadId] : lead.notes || ''
                    return (
                      <article key={lead.leadId} className="an-lead-card">
                        <div className="an-lead-card-head">
                          <div>
                            <h3 className="an-lead-name">{lead.name}</h3>
                            <div className="an-lead-email">{lead.email}</div>
                            <span className="an-cell-sub">
                              {lead.leadId} · {formatDateTime(lead.createdAt)} ({timeAgo(lead.createdAt)})
                            </span>
                          </div>
                          <select
                            className="an-status-select"
                            value={lead.status || 'new'}
                            onChange={(e) => handleLeadUpdate(lead.leadId, { status: e.target.value })}
                            aria-label={`Lead status for ${lead.name}`}
                          >
                            <option value="new">New</option>
                            <option value="contacted">Contacted</option>
                            <option value="qualified">Qualified</option>
                            <option value="closed">Closed</option>
                          </select>
                        </div>

                        <div className="an-lead-meta-row">
                          {lead.phone && <span className="an-meta-chip">📞 {lead.phone}</span>}
                          {lead.company && <span className="an-meta-chip">🏢 {lead.company}</span>}
                          {lead.projectType && <span className="an-meta-chip">💼 {lead.projectType}</span>}
                          {lead.budget && <span className="an-meta-chip">💰 {lead.budget}</span>}
                          <span className="an-meta-chip">📍 {locationLabel(lead.geo)}</span>
                          <span className="an-meta-chip">
                            🖥 {lead.device?.deviceType || 'Desktop'} · {lead.device?.browser || 'Unknown'}
                          </span>
                          <span className="an-meta-chip">
                            🔗 {lead.utmSource || lead.refTag || lead.referrerHost || 'Direct'}
                          </span>
                          {lead.telemetrySnapshot && (
                            <span className="an-meta-chip">
                              ⏱ {formatDuration(lead.telemetrySnapshot.durationSec)} · Scroll {lead.telemetrySnapshot.maxScrollDepth || 0}%
                            </span>
                          )}
                        </div>

                        {lead.message && <p className="an-lead-msg">{lead.message}</p>}

                        <div>
                          <textarea
                            className="an-notes-input"
                            rows={2}
                            placeholder="Add private follow-up notes…"
                            value={draftVal}
                            onChange={(e) =>
                              setNoteDrafts((prev) => ({ ...prev, [lead.leadId]: e.target.value }))
                            }
                          />
                        </div>

                        <div className="an-lead-actions">
                          <a
                            href={`mailto:${lead.email}?subject=${encodeURIComponent(`Re: ${lead.projectType || 'Your Inquiry'} — Abdul Rehman`)}`}
                            className="an-btn an-btn--primary"
                            style={{ padding: '6px 10px', fontSize: 12 }}
                          >
                            Email
                          </a>
                          {waNum && (
                            <a
                              href={`https://wa.me/${waNum}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="an-btn"
                              style={{ padding: '6px 10px', fontSize: 12 }}
                            >
                              WhatsApp ↗
                            </a>
                          )}
                          <button
                            type="button"
                            className="an-btn"
                            style={{ padding: '6px 10px', fontSize: 12 }}
                            onClick={() => handleCopy(lead.email, lead.leadId)}
                          >
                            {copiedId === lead.leadId ? '✓ Copied' : 'Copy Email'}
                          </button>
                          {draftVal !== (lead.notes || '') && (
                            <button
                              type="button"
                              className="an-btn"
                              style={{ padding: '6px 10px', fontSize: 12 }}
                              onClick={() => handleLeadUpdate(lead.leadId, { notes: draftVal })}
                            >
                              Save Note
                            </button>
                          )}
                          <button
                            type="button"
                            className="an-btn an-btn--danger"
                            style={{ padding: '6px 10px', fontSize: 12, marginLeft: 'auto' }}
                            onClick={() => handleLeadDelete(lead.leadId)}
                          >
                            Delete
                          </button>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </section>
          </>
        )}

        <footer className="an-footer-note">
          <strong>Privacy &amp; Technical Note:</strong> Browsers never expose a random visitor&apos;s personal email or real name automatically.
          This dashboard combines rich anonymous behavioral telemetry (location from IP headers, device/browser/OS, scroll depth, dwell time, UTM/ref tags, intent score)
          with a verified <strong>Customers / Leads CRM</strong> that captures full details whenever a visitor submits the Contact / Inquiry form.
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
                  {selectedSession.leadEmail
                    ? 'Identified Customer Session'
                    : selectedSession.isReturning
                      ? `Returning Visitor #${selectedSession.visitNumber || 2}`
                      : 'New Visitor'}
                </span>
                <h2 className="an-drawer-title">
                  {selectedSession.leadName || locationLabel(selectedSession.geo)}
                </h2>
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

            {selectedSession.leadEmail && (
              <div className="an-drawer-lead-box">
                <span className="an-badge an-badge--lead">Verified Lead Details</span>
                <strong style={{ fontSize: 16 }}>{selectedSession.leadName || 'Customer'}</strong>
                <span className="an-lead-email">{selectedSession.leadEmail}</span>
                {selectedSession.leadPhone && <span className="an-cell-sub">📞 {selectedSession.leadPhone}</span>}
                {selectedSession.leadCompany && <span className="an-cell-sub">🏢 {selectedSession.leadCompany}</span>}
                <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                  <a href={`mailto:${selectedSession.leadEmail}`} className="an-btn an-btn--primary" style={{ padding: '5px 10px', fontSize: 11.5 }}>
                    Email Customer
                  </a>
                  <button
                    type="button"
                    className="an-btn"
                    style={{ padding: '5px 10px', fontSize: 11.5 }}
                    onClick={() => {
                      setSelectedSession(null)
                      setActiveTab('leads')
                    }}
                  >
                    Open in CRM →
                  </button>
                </div>
              </div>
            )}

            <div className="an-kv-grid">
              <div className="an-kv">
                <div className="an-kv-k">Engagement Score</div>
                <div className="an-kv-v" style={{ color: scoreColor(selectedSession.engagementScore || 0), fontWeight: 700 }}>
                  {selectedSession.engagementScore || 0} / 100
                </div>
              </div>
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
                <div className="an-kv-k">Referrer / Entry</div>
                <div className="an-kv-v">
                  {selectedSession.referrerHost || 'Direct'} · {selectedSession.entryPath || '/'}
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

      {/* Visitor Profile Drawer */}
      {selectedVisitor && (
        <div
          className="an-modal-backdrop"
          onClick={() => setSelectedVisitor(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Visitor profile details"
        >
          <aside className="an-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="an-drawer-head">
              <div>
                <span className="an-kicker">
                  {selectedVisitor.leadEmail ? 'Identified Customer Profile' : 'Visitor Profile'}
                </span>
                <h2 className="an-drawer-title">
                  {selectedVisitor.leadName || locationLabel(selectedVisitor.geo)}
                </h2>
                <span className="an-cell-sub">{selectedVisitor.visitorId}</span>
              </div>
              <button type="button" className="an-btn" onClick={() => setSelectedVisitor(null)}>
                ✕ Close
              </button>
            </div>

            {selectedVisitor.leadEmail && (
              <div className="an-drawer-lead-box">
                <span className="an-badge an-badge--lead">Submitted Customer Info</span>
                <strong>{selectedVisitor.leadName}</strong>
                <span className="an-lead-email">{selectedVisitor.leadEmail}</span>
                {selectedVisitor.leadPhone && <span className="an-cell-sub">📞 {selectedVisitor.leadPhone}</span>}
                {selectedVisitor.leadCompany && <span className="an-cell-sub">🏢 {selectedVisitor.leadCompany}</span>}
              </div>
            )}

            <div className="an-kv-grid">
              <div className="an-kv">
                <div className="an-kv-k">Total Visits</div>
                <div className="an-kv-v">{selectedVisitor.sessionsCount}</div>
              </div>
              <div className="an-kv">
                <div className="an-kv-k">Max Intent Score</div>
                <div className="an-kv-v" style={{ color: scoreColor(selectedVisitor.maxEngagementScore || 0), fontWeight: 700 }}>
                  {selectedVisitor.maxEngagementScore || 0}/100
                </div>
              </div>
              <div className="an-kv">
                <div className="an-kv-k">Total Time Spent</div>
                <div className="an-kv-v">{formatDuration(selectedVisitor.totalDurationSec)}</div>
              </div>
              <div className="an-kv">
                <div className="an-kv-k">Max Scroll Depth</div>
                <div className="an-kv-v">{selectedVisitor.maxScrollDepth}%</div>
              </div>
              <div className="an-kv">
                <div className="an-kv-k">First Seen</div>
                <div className="an-kv-v">{formatDateTime(selectedVisitor.firstSeenAt)}</div>
              </div>
              <div className="an-kv">
                <div className="an-kv-k">Last Seen</div>
                <div className="an-kv-v">{formatDateTime(selectedVisitor.lastSeenAt)}</div>
              </div>
              <div className="an-kv">
                <div className="an-kv-k">Location / IP</div>
                <div className="an-kv-v">
                  {locationLabel(selectedVisitor.geo)} · {selectedVisitor.geo?.ip || '—'}
                </div>
              </div>
              <div className="an-kv">
                <div className="an-kv-k">Sources</div>
                <div className="an-kv-v">{(selectedVisitor.sources || []).join(', ') || 'Direct'}</div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 'auto' }}>
              <button
                type="button"
                className="an-btn"
                onClick={() => {
                  setSearchInput(selectedVisitor.visitorId)
                  setSelectedVisitor(null)
                  setActiveTab('sessions')
                }}
              >
                View All Sessions →
              </button>
              <button type="button" className="an-btn" onClick={() => setSelectedVisitor(null)}>
                Done
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  )
}
