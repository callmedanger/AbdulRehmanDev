import {
  createSessionToken,
  extractBearerToken,
  isAuthConfigured,
  verifyPassword,
  verifySessionToken,
} from './_lib/auth.js'
import { describeMongoError, getDb } from './_lib/mongo.js'

const SECTION_ORDER = ['top', 'work', 'events', 'experience', 'process', 'stack', 'contact']

function parseBody(req) {
  if (!req.body) return null
  if (typeof req.body === 'object') return req.body
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body)
    } catch {
      return null
    }
  }
  return null
}

function getRangeStart(range) {
  const now = Date.now()
  if (range === 'today') {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    return d
  }
  if (range === '24h') return new Date(now - 24 * 60 * 60 * 1000)
  if (range === '7d') return new Date(now - 7 * 24 * 60 * 60 * 1000)
  if (range === '30d') return new Date(now - 30 * 24 * 60 * 60 * 1000)
  if (range === '90d') return new Date(now - 90 * 24 * 60 * 60 * 1000)
  return null
}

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

function csvEscape(value) {
  const s = value == null ? '' : String(value)
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

function computeStats(allSessions) {
  const totalSessions = allSessions.length
  const uniqueVisitorsSet = new Set()
  const liveCutoff = Date.now() - 2 * 60 * 1000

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
  const hourlyBuckets = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }))
  const scrollFunnel = { p25: 0, p50: 0, p75: 0, p90: 0, p100: 0 }
  const sectionStats = Object.fromEntries(
    SECTION_ORDER.map((id) => [id, { id, viewers: 0, totalTimeSec: 0 }])
  )

  for (const s of allSessions) {
    uniqueVisitorsSet.add(s.visitorId)
    if (s.isReturning) returningSessions += 1

    const lastSeenMs = new Date(s.lastSeenAt || s.accessedAt).getTime()
    if (!s.ended && lastSeenMs >= liveCutoff) liveNow += 1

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

    const country = s.geo?.country || 'Unknown'
    const cityLabel = s.geo?.city
      ? `${s.geo.city}${s.geo.country ? `, ${s.geo.country}` : ''}`
      : country
    incrementMap(countries, country)
    incrementMap(cities, cityLabel)
    incrementMap(devices, s.device?.deviceType || 'Unknown')
    incrementMap(browsers, s.device?.browser || 'Unknown')
    incrementMap(osList, s.device?.os || 'Unknown')

    const source = s.utmSource || s.refTag || s.referrerHost || 'Direct'
    incrementMap(referrers, source)

    const accessed = new Date(s.accessedAt)
    if (!Number.isNaN(accessed.getTime())) {
      const dayKey = accessed.toISOString().slice(0, 10)
      if (!dailyMap.has(dayKey)) {
        dailyMap.set(dayKey, { date: dayKey, sessions: 0, visitors: new Set() })
      }
      const bucket = dailyMap.get(dayKey)
      bucket.sessions += 1
      bucket.visitors.add(s.visitorId)
      hourlyBuckets[accessed.getHours()].count += 1
    }

    const viewed = new Set(Array.isArray(s.sectionsViewed) ? s.sectionsViewed : [])
    const sTimes = s.sectionTimes || {}
    for (const id of SECTION_ORDER) {
      if (viewed.has(id) || (sTimes[id] && sTimes[id] > 0)) {
        sectionStats[id].viewers += 1
      }
      sectionStats[id].totalTimeSec += Number(sTimes[id]) || 0
    }

    for (const ev of evs) {
      const label = ev.label ? `${ev.name}: ${ev.label}` : ev.name
      incrementMap(actions, label)
    }
  }

  const daily = Array.from(dailyMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-30)
    .map((d) => ({
      date: d.date,
      sessions: d.sessions,
      visitors: d.visitors.size,
    }))

  const sections = SECTION_ORDER.map((id) => {
    const st = sectionStats[id]
    return {
      id,
      viewers: st.viewers,
      reachPct: totalSessions ? Math.round((st.viewers / totalSessions) * 100) : 0,
      avgTimeSec: st.viewers ? Math.round((st.totalTimeSec / st.viewers) * 10) / 10 : 0,
    }
  })

  return {
    summary: {
      totalVisitors: uniqueVisitorsSet.size,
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
    daily,
    hourly: hourlyBuckets,
    scrollFunnel: [
      { label: '25%', count: scrollFunnel.p25, pct: totalSessions ? Math.round((scrollFunnel.p25 / totalSessions) * 100) : 0 },
      { label: '50%', count: scrollFunnel.p50, pct: totalSessions ? Math.round((scrollFunnel.p50 / totalSessions) * 100) : 0 },
      { label: '75%', count: scrollFunnel.p75, pct: totalSessions ? Math.round((scrollFunnel.p75 / totalSessions) * 100) : 0 },
      { label: '90%', count: scrollFunnel.p90, pct: totalSessions ? Math.round((scrollFunnel.p90 / totalSessions) * 100) : 0 },
      { label: '100%', count: scrollFunnel.p100, pct: totalSessions ? Math.round((scrollFunnel.p100 / totalSessions) * 100) : 0 },
    ],
    sections,
    countries: topList(countries, 10),
    cities: topList(cities, 10),
    devices: topList(devices, 6),
    browsers: topList(browsers, 8),
    os: topList(osList, 8),
    referrers: topList(referrers, 10),
    actions: topList(actions, 12),
  }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Analytics-Token')
  res.setHeader('Cache-Control', 'no-store')

  if (req.method === 'OPTIONS') {
    return res.status(204).end()
  }

  // POST: Authenticate and issue signed session token
  if (req.method === 'POST') {
    const body = parseBody(req) || {}
    if (!isAuthConfigured()) {
      return res.status(503).json({
        configured: false,
        error: 'ANALYTICS_PASSWORD is not configured in environment variables.',
      })
    }
    if (body.action === 'verify') {
      const token = extractBearerToken(req)
      return res.status(verifySessionToken(token) ? 200 : 401).json({
        ok: verifySessionToken(token),
      })
    }
    if (!verifyPassword(body.password)) {
      return res.status(401).json({ ok: false, error: 'Incorrect password.' })
    }
    const token = createSessionToken()
    return res.status(200).json({ ok: true, token })
  }

  // Check DB configuration for GET/DELETE
  let dbError = null
  const db = await getDb().catch((err) => {
    dbError = err
    console.error('[analytics] MongoDB error:', err?.message)
    return 'ERROR'
  })

  if (db === null) {
    return res.status(503).json({
      configured: false,
      error: 'MONGODB_URI is not configured in environment variables.',
    })
  }
  if (db === 'ERROR') {
    return res.status(500).json({ error: describeMongoError(dbError) })
  }

  // Auth gate for GET & DELETE
  if (!isAuthConfigured()) {
    return res.status(503).json({
      configured: false,
      error: 'ANALYTICS_PASSWORD is not configured in environment variables.',
    })
  }
  const token = extractBearerToken(req)
  if (!verifySessionToken(token)) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  const sessionsCol = db.collection('sessions')

  if (req.method === 'DELETE') {
    const body = parseBody(req) || {}
    if (body.all === true) {
      await sessionsCol.deleteMany({})
      return res.status(200).json({ ok: true, cleared: true })
    }
    if (body.sessionId) {
      await sessionsCol.deleteOne({ sessionId: String(body.sessionId) })
      return res.status(200).json({ ok: true, deleted: body.sessionId })
    }
    return res.status(400).json({ error: 'Provide sessionId or all: true' })
  }

  if (req.method === 'GET') {
    const range = String(req.query?.range || '7d')
    const includeBots = req.query?.includeBots === 'true'
    const filterType = String(req.query?.filter || 'all')
    const search = String(req.query?.search || '').trim().toLowerCase()
    const format = String(req.query?.format || 'json')
    const page = Math.max(1, parseInt(String(req.query?.page || '1'), 10) || 1)
    const limit = Math.max(1, Math.min(100, parseInt(String(req.query?.limit || '30'), 10) || 30))

    const query = {}
    const start = getRangeStart(range)
    if (start) {
      query.accessedAt = { $gte: start }
    }
    if (!includeBots) {
      query.isBot = { $ne: true }
    }

    const allSessions = await sessionsCol
      .find(query, { projection: { _id: 0 } })
      .sort({ accessedAt: -1 })
      .limit(2000)
      .toArray()

    const stats = computeStats(allSessions)

    // Filter sessions table
    let filtered = allSessions
    if (filterType === 'returning') {
      filtered = filtered.filter((s) => s.isReturning)
    } else if (filterType === 'new') {
      filtered = filtered.filter((s) => !s.isReturning)
    } else if (filterType === 'engaged') {
      filtered = filtered.filter(
        (s) => (Number(s.maxScrollDepth) || 0) >= 60 || (Array.isArray(s.events) && s.events.length > 0)
      )
    } else if (filterType === 'bots') {
      filtered = filtered.filter((s) => s.isBot)
    }

    if (search) {
      filtered = filtered.filter((s) => {
        const hay = [
          s.visitorId,
          s.sessionId,
          s.geo?.city,
          s.geo?.region,
          s.geo?.country,
          s.geo?.ip,
          s.geo?.isp,
          s.clientTimezone,
          s.device?.browser,
          s.device?.os,
          s.device?.deviceType,
          s.referrerHost,
          s.utmSource,
          s.refTag,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        return hay.includes(search)
      })
    }

    if (format === 'csv') {
      const headers = [
        'Accessed At (UTC)',
        'Visitor ID',
        'Visit #',
        'Returning',
        'IP',
        'City',
        'Region',
        'Country',
        'Timezone',
        'ISP',
        'Device',
        'OS',
        'Browser',
        'Screen',
        'Referrer',
        'UTM Source',
        'Ref Tag',
        'Duration (s)',
        'Active Time (s)',
        'Scroll Time (s)',
        'Max Scroll (%)',
        'Scroll Distance (px)',
        'Sections Viewed',
        'Actions Count',
      ]
      const rows = filtered.map((s) => [
        s.accessedAt ? new Date(s.accessedAt).toISOString() : '',
        s.visitorId,
        s.visitNumber || 1,
        s.isReturning ? 'Yes' : 'No',
        s.geo?.ip || '',
        s.geo?.city || '',
        s.geo?.region || '',
        s.geo?.country || '',
        s.clientTimezone || s.geo?.timezone || '',
        s.geo?.isp || '',
        s.device?.deviceType || '',
        `${s.device?.os || ''} ${s.device?.osVersion || ''}`.trim(),
        `${s.device?.browser || ''} ${s.device?.browserVersion || ''}`.trim(),
        `${s.screenWidth || 0}x${s.screenHeight || 0}`,
        s.referrerHost || 'Direct',
        s.utmSource || '',
        s.refTag || '',
        s.durationSec || 0,
        s.activeTimeSec || 0,
        s.scrollTimeSec || 0,
        s.maxScrollDepth || 0,
        s.scrollDistancePx || 0,
        Array.isArray(s.sectionsViewed) ? s.sectionsViewed.join('|') : '',
        Array.isArray(s.events) ? s.events.length : 0,
      ])
      const csv = [headers.map(csvEscape).join(','), ...rows.map((r) => r.map(csvEscape).join(','))].join('\n')
      res.setHeader('Content-Type', 'text/csv; charset=utf-8')
      res.setHeader('Content-Disposition', `attachment; filename="portfolio-analytics-${range}.csv"`)
      return res.status(200).send(csv)
    }

    const totalFiltered = filtered.length
    const startIdx = (page - 1) * limit
    const paginated = filtered.slice(startIdx, startIdx + limit)

    return res.status(200).json({
      mode: 'mongodb',
      range,
      generatedAt: new Date().toISOString(),
      ...stats,
      sessions: paginated,
      pagination: {
        page,
        limit,
        total: totalFiltered,
        totalPages: Math.max(1, Math.ceil(totalFiltered / limit)),
      },
    })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
