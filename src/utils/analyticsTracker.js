const VISITOR_KEY = 'ar_portfolio_vid'
const VISIT_COUNT_KEY = 'ar_portfolio_visits'
const LOCAL_SESSIONS_KEY = 'ar_portfolio_local_sessions'
const TRACK_ENDPOINT = '/api/track'
const SECTION_IDS = ['top', 'work', 'events', 'experience', 'process', 'stack', 'contact']

let trackerState = null

function randomId(prefix) {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
    }
  } catch {
    // Fallback below
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

function safeGetStorage(type, key) {
  try {
    const store = type === 'local' ? window.localStorage : window.sessionStorage
    return store.getItem(key)
  } catch {
    return null
  }
}

function safeSetStorage(type, key, value) {
  try {
    const store = type === 'local' ? window.localStorage : window.sessionStorage
    store.setItem(key, value)
  } catch {
    // Ignore storage errors
  }
}

function parseClientUa(uaString = '') {
  const ua = String(uaString || '')
  let deviceType = 'Desktop'
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) deviceType = 'Tablet'
  else if (/Mobile|iPhone|iPod|Android|BlackBerry|IEMobile|Opera Mini/i.test(ua)) deviceType = 'Mobile'

  let os = 'Unknown'
  let osVersion = ''
  if (/Windows NT 10\.0/i.test(ua)) {
    os = 'Windows'
    osVersion = '10/11'
  } else if (/Mac OS X ([\d_]+)/i.test(ua)) {
    const m = ua.match(/Mac OS X ([\d_]+)/i)
    os = 'macOS'
    osVersion = m ? m[1].replace(/_/g, '.') : ''
  } else if (/iPhone OS ([\d_]+)|iPad; CPU OS ([\d_]+)/i.test(ua)) {
    const m = ua.match(/OS ([\d_]+)/i)
    os = 'iOS'
    osVersion = m ? m[1].replace(/_/g, '.') : ''
  } else if (/Android ([\d.]+)/i.test(ua)) {
    const m = ua.match(/Android ([\d.]+)/i)
    os = 'Android'
    osVersion = m ? m[1] : ''
  } else if (/Linux/i.test(ua)) {
    os = 'Linux'
  }

  let browser = 'Unknown'
  let browserVersion = ''
  const edge = ua.match(/Edg(?:A|iOS)?\/([\d.]+)/i)
  const opera = ua.match(/(?:OPR|Opera)\/([\d.]+)/i)
  const firefox = ua.match(/(?:Firefox|FxiOS)\/([\d.]+)/i)
  const chrome = ua.match(/(?:Chrome|CriOS)\/([\d.]+)/i)
  const safari = ua.match(/Version\/([\d.]+).*Safari/i)

  if (edge) {
    browser = 'Edge'
    browserVersion = edge[1]
  } else if (opera) {
    browser = 'Opera'
    browserVersion = opera[1]
  } else if (firefox) {
    browser = 'Firefox'
    browserVersion = firefox[1]
  } else if (chrome) {
    browser = 'Chrome'
    browserVersion = chrome[1]
  } else if (safari) {
    browser = 'Safari'
    browserVersion = safari[1]
  }

  return {
    browser,
    browserVersion: browserVersion.split('.')[0] || '',
    os,
    osVersion,
    deviceType,
    isBot: false,
  }
}

function getReferrerHost(referrer) {
  if (!referrer) return 'Direct'
  try {
    return new URL(referrer).hostname.replace(/^www\./, '')
  } catch {
    return referrer.slice(0, 80) || 'Direct'
  }
}

function readLocalSessions() {
  try {
    const raw = safeGetStorage('local', LOCAL_SESSIONS_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeLocalSessions(list) {
  safeSetStorage('local', LOCAL_SESSIONS_KEY, JSON.stringify(list.slice(0, 300)))
}

function upsertLocalSession(payload) {
  const list = readLocalSessions()
  const idx = list.findIndex((s) => s.sessionId === payload.sessionId)
  const nowIso = new Date().toISOString()

  if (payload.type === 'session_start') {
    if (idx === -1) {
      const tz = payload.timezone || ''
      const cityGuess = tz.includes('/') ? tz.split('/').pop().replace(/_/g, ' ') : ''
      list.unshift({
        sessionId: payload.sessionId,
        visitorId: payload.visitorId,
        accessedAt: nowIso,
        lastSeenAt: nowIso,
        clientTimeIso: payload.clientTimeIso || nowIso,
        clientTimezone: tz,
        visitNumber: payload.visitNumber || 1,
        isReturning: Boolean(payload.isReturning),
        entryUrl: payload.entryUrl || '',
        entryPath: payload.entryPath || '/',
        referrer: payload.referrer || '',
        referrerHost: getReferrerHost(payload.referrer),
        utmSource: payload.utmSource || '',
        utmMedium: payload.utmMedium || '',
        utmCampaign: payload.utmCampaign || '',
        refTag: payload.refTag || '',
        language: payload.language || '',
        colorScheme: payload.colorScheme || '',
        connectionType: payload.connectionType || '',
        touchSupport: Boolean(payload.touchSupport),
        screenWidth: payload.screenWidth || 0,
        screenHeight: payload.screenHeight || 0,
        viewportWidth: payload.viewportWidth || 0,
        viewportHeight: payload.viewportHeight || 0,
        devicePixelRatio: payload.devicePixelRatio || 1,
        geo: {
          ip: 'local',
          city: cityGuess || 'Local Preview',
          region: '',
          country: 'Local Device',
          countryCode: '',
          timezone: tz,
          isp: 'Local Storage Fallback',
        },
        device: parseClientUa(navigator.userAgent),
        isBot: false,
        durationSec: 0,
        activeTimeSec: 0,
        scrollTimeSec: 0,
        maxScrollDepth: payload.maxScrollDepth || 0,
        scrollDistancePx: payload.scrollDistancePx || 0,
        sectionsViewed: payload.sectionsViewed || ['top'],
        sectionTimes: payload.sectionTimes || {},
        events: [],
        ended: false,
      })
      writeLocalSessions(list)
    }
    return
  }

  if (idx === -1) return
  const current = list[idx]

  if (payload.type === 'heartbeat' || payload.type === 'session_end') {
    current.lastSeenAt = nowIso
    if (payload.type === 'session_end') current.ended = true
    current.durationSec = Math.max(current.durationSec || 0, payload.durationSec || 0)
    current.activeTimeSec = Math.max(current.activeTimeSec || 0, payload.activeTimeSec || 0)
    current.scrollTimeSec = Math.max(current.scrollTimeSec || 0, payload.scrollTimeSec || 0)
    current.maxScrollDepth = Math.max(current.maxScrollDepth || 0, payload.maxScrollDepth || 0)
    current.scrollDistancePx = Math.max(current.scrollDistancePx || 0, payload.scrollDistancePx || 0)
    if (Array.isArray(payload.sectionsViewed)) {
      const merged = new Set([...(current.sectionsViewed || []), ...payload.sectionsViewed])
      current.sectionsViewed = Array.from(merged)
    }
    if (payload.sectionTimes) {
      current.sectionTimes = { ...(current.sectionTimes || {}) }
      for (const [k, v] of Object.entries(payload.sectionTimes)) {
        current.sectionTimes[k] = Math.max(current.sectionTimes[k] || 0, v || 0)
      }
    }
    writeLocalSessions(list)
    return
  }

  if (payload.type === 'event') {
    current.lastSeenAt = nowIso
    current.durationSec = Math.max(current.durationSec || 0, payload.durationSec || 0)
    current.activeTimeSec = Math.max(current.activeTimeSec || 0, payload.activeTimeSec || 0)
    current.scrollTimeSec = Math.max(current.scrollTimeSec || 0, payload.scrollTimeSec || 0)
    current.maxScrollDepth = Math.max(current.maxScrollDepth || 0, payload.maxScrollDepth || 0)
    const evs = Array.isArray(current.events) ? current.events : []
    evs.push({
      name: payload.name,
      label: payload.label || '',
      detail: payload.detail || '',
      section: payload.section || '',
      at: nowIso,
      elapsedSec: payload.elapsedSec || 0,
    })
    current.events = evs.slice(-100)
    writeLocalSessions(list)
  }
}

async function sendTelemetry(payload, useBeacon = false) {
  if (!trackerState) return
  if (trackerState.localOnly) {
    upsertLocalSession(payload)
    return
  }

  const body = JSON.stringify(payload)

  if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    try {
      const blob = new Blob([body], { type: 'text/plain;charset=UTF-8' })
      const ok = navigator.sendBeacon(TRACK_ENDPOINT, blob)
      if (ok) return
    } catch {
      // Fall back to fetch
    }
  }

  try {
    const res = await fetch(TRACK_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    })
    if (!res.ok) {
      trackerState.localOnly = true
      upsertLocalSession(payload)
    }
  } catch {
    trackerState.localOnly = true
    upsertLocalSession(payload)
  }
}

function getScrollDepthPct() {
  const doc = document.documentElement
  const scrollTop = window.scrollY || doc.scrollTop || 0
  const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight)
  return Math.max(0, Math.min(100, Math.round((scrollTop / maxScroll) * 100)))
}

function buildMetricsSnapshot() {
  if (!trackerState) return {}
  const now = performance.now()
  const durationSec = Math.round(((now - trackerState.startPerf) / 1000) * 10) / 10
  return {
    durationSec,
    activeTimeSec: Math.round(trackerState.activeTimeSec * 10) / 10,
    scrollTimeSec: Math.round(trackerState.scrollTimeSec * 10) / 10,
    maxScrollDepth: trackerState.maxScrollDepth,
    scrollDistancePx: Math.round(trackerState.scrollDistancePx),
    sectionsViewed: Array.from(trackerState.sectionsViewed),
    sectionTimes: Object.fromEntries(
      Object.entries(trackerState.sectionTimes).map(([k, v]) => [k, Math.round(v * 10) / 10])
    ),
    exitPath: window.location.pathname + window.location.hash,
  }
}

export function trackEvent(name, label = '', detail = '') {
  if (!trackerState || !name) return
  const snap = buildMetricsSnapshot()
  sendTelemetry({
    type: 'event',
    sessionId: trackerState.sessionId,
    visitorId: trackerState.visitorId,
    name,
    label,
    detail,
    section: trackerState.currentSection || 'top',
    elapsedSec: snap.durationSec,
    durationSec: snap.durationSec,
    activeTimeSec: snap.activeTimeSec,
    scrollTimeSec: snap.scrollTimeSec,
    maxScrollDepth: snap.maxScrollDepth,
  })
}

export function initAnalyticsTracker() {
  if (typeof window === 'undefined') return () => {}
  // Never track the owner's analytics dashboard route
  if (/^\/analytics(\/|$)/i.test(window.location.pathname)) return () => {}
  if (trackerState) return () => {}

  let visitorId = safeGetStorage('local', VISITOR_KEY)
  const prevVisits = parseInt(safeGetStorage('local', VISIT_COUNT_KEY) || '0', 10) || 0
  const isReturning = Boolean(visitorId && prevVisits > 0)
  if (!visitorId) {
    visitorId = randomId('v')
    safeSetStorage('local', VISITOR_KEY, visitorId)
  }
  const visitNumber = prevVisits + 1
  safeSetStorage('local', VISIT_COUNT_KEY, String(visitNumber))

  const sessionId = randomId('s')
  const nowPerf = performance.now()
  const params = new URLSearchParams(window.location.search)

  trackerState = {
    sessionId,
    visitorId,
    visitNumber,
    isReturning,
    startPerf: nowPerf,
    lastTickPerf: nowPerf,
    lastActivityPerf: nowPerf,
    lastScrollPerf: 0,
    lastScrollY: window.scrollY || 0,
    activeTimeSec: 0,
    scrollTimeSec: 0,
    maxScrollDepth: getScrollDepthPct(),
    scrollDistancePx: 0,
    sectionsViewed: new Set(['top']),
    sectionTimes: { top: 0 },
    visibleSections: new Set(['top']),
    currentSection: 'top',
    localOnly: false,
    dirty: false,
  }

  let tz
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''
  } catch {
    tz = ''
  }

  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection

  sendTelemetry({
    type: 'session_start',
    sessionId,
    visitorId,
    visitNumber,
    isReturning,
    clientTimeIso: new Date().toISOString(),
    timezone: tz,
    entryUrl: window.location.href,
    entryPath: window.location.pathname + window.location.search,
    referrer: document.referrer || '',
    utmSource: params.get('utm_source') || '',
    utmMedium: params.get('utm_medium') || '',
    utmCampaign: params.get('utm_campaign') || '',
    refTag: params.get('ref') || params.get('from') || '',
    language: navigator.language || '',
    colorScheme: window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
    connectionType: connection?.effectiveType || '',
    touchSupport: 'ontouchstart' in window || navigator.maxTouchPoints > 0,
    screenWidth: window.screen?.width || 0,
    screenHeight: window.screen?.height || 0,
    viewportWidth: window.innerWidth || 0,
    viewportHeight: window.innerHeight || 0,
    devicePixelRatio: window.devicePixelRatio || 1,
    maxScrollDepth: trackerState.maxScrollDepth,
    scrollDistancePx: 0,
    sectionsViewed: ['top'],
    sectionTimes: { top: 0 },
  })

  const onActivity = () => {
    if (!trackerState) return
    trackerState.lastActivityPerf = performance.now()
  }

  const onScroll = () => {
    if (!trackerState) return
    const now = performance.now()
    const currentY = window.scrollY || document.documentElement.scrollTop || 0
    const delta = Math.abs(currentY - trackerState.lastScrollY)
    if (delta > 0 && delta < 5000) {
      trackerState.scrollDistancePx += delta
    }
    trackerState.lastScrollY = currentY

    const depth = getScrollDepthPct()
    if (depth > trackerState.maxScrollDepth) {
      trackerState.maxScrollDepth = depth
    }
    trackerState.lastScrollPerf = now
    trackerState.lastActivityPerf = now
    trackerState.dirty = true
  }

  // Track which sections are visible & accumulate dwell time
  const sectionRatios = new Map()
  let observer = null
  if (typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(
      (entries) => {
        if (!trackerState) return
        for (const entry of entries) {
          const id = entry.target.id
          if (!id) continue
          if (entry.isIntersecting) {
            trackerState.visibleSections.add(id)
            trackerState.sectionsViewed.add(id)
            sectionRatios.set(id, entry.intersectionRatio)
            trackerState.dirty = true
          } else {
            trackerState.visibleSections.delete(id)
            sectionRatios.delete(id)
          }
        }
        let bestId = trackerState.currentSection
        let bestRatio = -1
        for (const [id, ratio] of sectionRatios.entries()) {
          if (ratio > bestRatio) {
            bestRatio = ratio
            bestId = id
          }
        }
        if (bestId) trackerState.currentSection = bestId
      },
      { threshold: [0.15, 0.35, 0.6] }
    )

    SECTION_IDS.forEach((id) => {
      const el = document.getElementById(id)
      if (el) observer.observe(el)
    })
  }

  // 1-second timer to accurately measure activeTimeSec, scrollTimeSec, and per-section dwell
  const tickTimer = window.setInterval(() => {
    if (!trackerState) return
    const now = performance.now()
    const dt = Math.min(2, Math.max(0, (now - trackerState.lastTickPerf) / 1000))
    trackerState.lastTickPerf = now

    if (document.visibilityState === 'visible') {
      const idleMs = now - trackerState.lastActivityPerf
      if (idleMs < 60000) {
        trackerState.activeTimeSec += dt
        trackerState.dirty = true
      }
      // Count active scrolling time if scrolled within the last 1.5 seconds
      if (trackerState.lastScrollPerf > 0 && now - trackerState.lastScrollPerf < 1500) {
        trackerState.scrollTimeSec += dt
        trackerState.dirty = true
      }
      // Add dwell time to the dominant visible section
      if (trackerState.currentSection && idleMs < 60000) {
        const key = trackerState.currentSection
        trackerState.sectionTimes[key] = (trackerState.sectionTimes[key] || 0) + dt
      }
    }
  }, 1000)

  const flush = (type, useBeacon = false) => {
    if (!trackerState) return
    const snap = buildMetricsSnapshot()
    sendTelemetry(
      {
        type,
        sessionId: trackerState.sessionId,
        visitorId: trackerState.visitorId,
        visitNumber: trackerState.visitNumber,
        isReturning: trackerState.isReturning,
        referrer: document.referrer || '',
        entryPath: window.location.pathname,
        ...snap,
      },
      useBeacon
    )
    trackerState.dirty = false
  }

  // Periodic heartbeat every 15 seconds while tab is open
  const heartbeatTimer = window.setInterval(() => {
    if (!trackerState || !trackerState.dirty) return
    if (document.visibilityState === 'visible') {
      flush('heartbeat', false)
    }
  }, 15000)

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      flush('session_end', true)
    }
  }

  const onPageHide = () => {
    flush('session_end', true)
  }

  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('mousemove', onActivity, { passive: true })
  window.addEventListener('keydown', onActivity, { passive: true })
  window.addEventListener('pointerdown', onActivity, { passive: true })
  window.addEventListener('touchstart', onActivity, { passive: true })
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('pagehide', onPageHide)

  return () => {
    window.clearInterval(tickTimer)
    window.clearInterval(heartbeatTimer)
    window.removeEventListener('scroll', onScroll)
    window.removeEventListener('mousemove', onActivity)
    window.removeEventListener('keydown', onActivity)
    window.removeEventListener('pointerdown', onActivity)
    window.removeEventListener('touchstart', onActivity)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    window.removeEventListener('pagehide', onPageHide)
    observer?.disconnect()
    flush('session_end', true)
    trackerState = null
  }
}

/* ---------- Local Preview Mode Helpers (used when /api/analytics is not configured) ---------- */

function incrementMap(map, key) {
  const k = key && String(key).trim() ? String(key).trim() : 'Unknown'
  map.set(k, (map.get(k) || 0) + 1)
}

function topList(map, limit = 10) {
  return Array.from(map.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }))
}

export function getLocalAnalyticsData({ range = '7d', filter = 'all', search = '', page = 1, limit = 30 } = {}) {
  const raw = readLocalSessions()
  const now = Date.now()
  let startMs = 0
  if (range === 'today') {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    startMs = d.getTime()
  } else if (range === '24h') startMs = now - 24 * 3600 * 1000
  else if (range === '7d') startMs = now - 7 * 24 * 3600 * 1000
  else if (range === '30d') startMs = now - 30 * 24 * 3600 * 1000
  else if (range === '90d') startMs = now - 90 * 24 * 3600 * 1000

  const allSessions = startMs
    ? raw.filter((s) => new Date(s.accessedAt).getTime() >= startMs)
    : raw

  const totalSessions = allSessions.length
  const uniqueVisitors = new Set()
  const liveCutoff = now - 2 * 60 * 1000

  let returningSessions = 0
  let liveNow = 0
  let totalDuration = 0
  let totalActiveTime = 0
  let totalScrollTime = 0
  let totalScrollDepth = 0
  let totalScrollDistance = 0
  let totalEvents = 0
  let bounceCount = 0

  const countries = new Map()
  const cities = new Map()
  const devices = new Map()
  const browsers = new Map()
  const osList = new Map()
  const referrers = new Map()
  const actions = new Map()
  const dailyMap = new Map()
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }))
  const scrollFunnel = { p25: 0, p50: 0, p75: 0, p90: 0, p100: 0 }
  const sectionStats = Object.fromEntries(
    SECTION_IDS.map((id) => [id, { id, viewers: 0, totalTimeSec: 0 }])
  )

  for (const s of allSessions) {
    uniqueVisitors.add(s.visitorId)
    if (s.isReturning) returningSessions += 1
    if (!s.ended && new Date(s.lastSeenAt || s.accessedAt).getTime() >= liveCutoff) liveNow += 1

    const dur = Number(s.durationSec) || 0
    const active = Number(s.activeTimeSec) || 0
    const scrollT = Number(s.scrollTimeSec) || 0
    const scrollD = Number(s.maxScrollDepth) || 0
    const scrollPx = Number(s.scrollDistancePx) || 0
    const evs = Array.isArray(s.events) ? s.events : []

    totalDuration += dur
    totalActiveTime += active
    totalScrollTime += scrollT
    totalScrollDepth += scrollD
    totalScrollDistance += scrollPx
    totalEvents += evs.length

    if (dur < 10 && scrollD < 20 && evs.length === 0) bounceCount += 1
    if (scrollD >= 25) scrollFunnel.p25 += 1
    if (scrollD >= 50) scrollFunnel.p50 += 1
    if (scrollD >= 75) scrollFunnel.p75 += 1
    if (scrollD >= 90) scrollFunnel.p90 += 1
    if (scrollD >= 98) scrollFunnel.p100 += 1

    incrementMap(countries, s.geo?.country || 'Local Device')
    incrementMap(cities, s.geo?.city || 'Local Preview')
    incrementMap(devices, s.device?.deviceType || 'Desktop')
    incrementMap(browsers, s.device?.browser || 'Unknown')
    incrementMap(osList, s.device?.os || 'Unknown')
    incrementMap(referrers, s.utmSource || s.refTag || s.referrerHost || 'Direct')

    const accessed = new Date(s.accessedAt)
    if (!Number.isNaN(accessed.getTime())) {
      const dayKey = accessed.toISOString().slice(0, 10)
      if (!dailyMap.has(dayKey)) dailyMap.set(dayKey, { date: dayKey, sessions: 0, visitors: new Set() })
      const b = dailyMap.get(dayKey)
      b.sessions += 1
      b.visitors.add(s.visitorId)
      hourly[accessed.getHours()].count += 1
    }

    const viewed = new Set(Array.isArray(s.sectionsViewed) ? s.sectionsViewed : [])
    const sTimes = s.sectionTimes || {}
    for (const id of SECTION_IDS) {
      if (viewed.has(id) || (sTimes[id] && sTimes[id] > 0)) sectionStats[id].viewers += 1
      sectionStats[id].totalTimeSec += Number(sTimes[id]) || 0
    }
    for (const ev of evs) {
      incrementMap(actions, ev.label ? `${ev.name}: ${ev.label}` : ev.name)
    }
  }

  let filtered = allSessions
  if (filter === 'returning') filtered = filtered.filter((s) => s.isReturning)
  else if (filter === 'new') filtered = filtered.filter((s) => !s.isReturning)
  else if (filter === 'engaged') {
    filtered = filtered.filter(
      (s) => (Number(s.maxScrollDepth) || 0) >= 60 || (Array.isArray(s.events) && s.events.length > 0)
    )
  }

  const q = search.trim().toLowerCase()
  if (q) {
    filtered = filtered.filter((s) =>
      [s.visitorId, s.geo?.city, s.geo?.country, s.device?.browser, s.device?.os, s.referrerHost, s.refTag]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    )
  }

  const startIdx = (page - 1) * limit
  return {
    mode: 'local',
    range,
    generatedAt: new Date().toISOString(),
    summary: {
      totalVisitors: uniqueVisitors.size,
      totalSessions,
      returningSessions,
      returningRate: totalSessions ? Math.round((returningSessions / totalSessions) * 100) : 0,
      liveNow,
      avgDurationSec: totalSessions ? Math.round((totalDuration / totalSessions) * 10) / 10 : 0,
      avgActiveTimeSec: totalSessions ? Math.round((totalActiveTime / totalSessions) * 10) / 10 : 0,
      avgScrollTimeSec: totalSessions ? Math.round((totalScrollTime / totalSessions) * 10) / 10 : 0,
      avgScrollDepth: totalSessions ? Math.round(totalScrollDepth / totalSessions) : 0,
      avgScrollDistancePx: totalSessions ? Math.round(totalScrollDistance / totalSessions) : 0,
      totalEvents,
      bounceRate: totalSessions ? Math.round((bounceCount / totalSessions) * 100) : 0,
    },
    daily: Array.from(dailyMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-30)
      .map((d) => ({ date: d.date, sessions: d.sessions, visitors: d.visitors.size })),
    hourly,
    scrollFunnel: [
      { label: '25%', count: scrollFunnel.p25, pct: totalSessions ? Math.round((scrollFunnel.p25 / totalSessions) * 100) : 0 },
      { label: '50%', count: scrollFunnel.p50, pct: totalSessions ? Math.round((scrollFunnel.p50 / totalSessions) * 100) : 0 },
      { label: '75%', count: scrollFunnel.p75, pct: totalSessions ? Math.round((scrollFunnel.p75 / totalSessions) * 100) : 0 },
      { label: '90%', count: scrollFunnel.p90, pct: totalSessions ? Math.round((scrollFunnel.p90 / totalSessions) * 100) : 0 },
      { label: '100%', count: scrollFunnel.p100, pct: totalSessions ? Math.round((scrollFunnel.p100 / totalSessions) * 100) : 0 },
    ],
    sections: SECTION_IDS.map((id) => {
      const st = sectionStats[id]
      return {
        id,
        viewers: st.viewers,
        reachPct: totalSessions ? Math.round((st.viewers / totalSessions) * 100) : 0,
        avgTimeSec: st.viewers ? Math.round((st.totalTimeSec / st.viewers) * 10) / 10 : 0,
      }
    }),
    countries: topList(countries, 10),
    cities: topList(cities, 10),
    devices: topList(devices, 6),
    browsers: topList(browsers, 8),
    os: topList(osList, 8),
    referrers: topList(referrers, 10),
    actions: topList(actions, 12),
    sessions: filtered.slice(startIdx, startIdx + limit),
    pagination: {
      page,
      limit,
      total: filtered.length,
      totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
    },
  }
}

export function deleteLocalSession(sessionId) {
  const next = readLocalSessions().filter((s) => s.sessionId !== sessionId)
  writeLocalSessions(next)
}

export function clearLocalSessions() {
  writeLocalSessions([])
}
