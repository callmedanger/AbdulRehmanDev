import {
  createSessionToken,
  extractBearerToken,
  isAuthConfigured,
  verifyPassword,
  verifySessionToken,
} from './_lib/auth.js'
import { describeMongoError, getDb } from './_lib/mongo.js'

const SECTION_ORDER = ['top', 'work', 'events', 'experience', 'process', 'stack', 'contact']
const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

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

function getRangeWindow(range) {
  const now = Date.now()
  if (range === 'today') {
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    const span = Math.max(3600 * 1000, now - start.getTime())
    const prevStart = new Date(start.getTime() - 24 * 60 * 60 * 1000)
    const prevEnd = new Date(prevStart.getTime() + span)
    return { start, prevStart, prevEnd }
  }
  const durations = {
    '24h': 24 * 60 * 60 * 1000,
    '7d': 7 * 24 * 60 * 60 * 1000,
    '30d': 30 * 24 * 60 * 60 * 1000,
    '90d': 90 * 24 * 60 * 60 * 1000,
  }
  const ms = durations[range]
  if (!ms) return { start: null, prevStart: null, prevEnd: null }
  const start = new Date(now - ms)
  const prevStart = new Date(now - ms * 2)
  const prevEnd = start
  return { start, prevStart, prevEnd }
}

function pctDelta(current, previous) {
  if (previous == null || Number.isNaN(previous)) return null
  if (previous === 0) return current > 0 ? 100 : 0
  return Math.round(((current - previous) / previous) * 100)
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

function computeEngagementScore(session) {
  const active = Number(session.activeTimeSec) || 0
  const scroll = Number(session.maxScrollDepth) || 0
  const sections = Array.isArray(session.sectionsViewed) ? session.sectionsViewed.length : 0
  const events = Array.isArray(session.events) ? session.events.length : 0
  const hasLead = Boolean(session.leadEmail || session.leadId)
  const isReturning = Boolean(session.isReturning)

  const timePts = Math.min(30, Math.round((active / 120) * 30))
  const scrollPts = Math.min(25, Math.round((scroll / 100) * 25))
  const sectionPts = Math.min(15, Math.round((sections / SECTION_ORDER.length) * 15))
  const eventPts = Math.min(20, events * 5)
  const bonus = (isReturning ? 5 : 0) + (hasLead ? 20 : 0)

  return Math.min(100, timePts + scrollPts + sectionPts + eventPts + bonus)
}

function computeStats(allSessions, allLeadsInRange, prevSessions = null, prevLeadsCount = null) {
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
  let totalEngagementScore = 0
  let bounceCount = 0

  const countries = new Map()
  const cities = new Map()
  const devices = new Map()
  const browsers = new Map()
  const osList = new Map()
  const screens = new Map()
  const languages = new Map()
  const colorSchemes = new Map()
  const entryPaths = new Map()
  const referrers = new Map()
  const actions = new Map()
  const dailyMap = new Map()
  const campaignMap = new Map()
  const visitorMap = new Map()
  const hourlyBuckets = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }))
  const heatmap = Array.from({ length: 7 }, (_, day) => ({
    day,
    label: DAY_LABELS[day],
    hours: Array(24).fill(0),
  }))
  const scrollFunnel = { p25: 0, p50: 0, p75: 0, p90: 0, p100: 0 }
  const sectionStats = Object.fromEntries(
    SECTION_ORDER.map((id) => [id, { id, viewers: 0, totalTimeSec: 0 }])
  )
  const liveSessions = []
  const recentEvents = []

  // Map leads by visitorId for enrichment
  const leadByVisitor = new Map()
  const leadsByDay = new Map()
  for (const l of allLeadsInRange) {
    if (l.visitorId && !leadByVisitor.has(l.visitorId)) {
      leadByVisitor.set(l.visitorId, l)
    }
    if (l.createdAt) {
      const dk = new Date(l.createdAt).toISOString().slice(0, 10)
      leadsByDay.set(dk, (leadsByDay.get(dk) || 0) + 1)
    }
  }

  for (const s of allSessions) {
    uniqueVisitorsSet.add(s.visitorId)
    if (s.isReturning) returningSessions += 1

    const linkedLead = leadByVisitor.get(s.visitorId)
    if (!s.leadEmail && linkedLead) {
      s.leadId = linkedLead.leadId
      s.leadName = linkedLead.name
      s.leadEmail = linkedLead.email
      s.leadCompany = linkedLead.company || ''
      s.leadPhone = linkedLead.phone || ''
    }

    const score = computeEngagementScore(s)
    s.engagementScore = score
    totalEngagementScore += score

    const lastSeenMs = new Date(s.lastSeenAt || s.accessedAt).getTime()
    if (!s.ended && lastSeenMs >= liveCutoff) {
      liveNow += 1
      liveSessions.push({
        sessionId: s.sessionId,
        visitorId: s.visitorId,
        leadName: s.leadName || '',
        leadEmail: s.leadEmail || '',
        city: s.geo?.city || '',
        country: s.geo?.country || 'Unknown',
        deviceType: s.device?.deviceType || 'Desktop',
        browser: s.device?.browser || 'Unknown',
        source: s.utmSource || s.refTag || s.referrerHost || 'Direct',
        maxScrollDepth: Number(s.maxScrollDepth) || 0,
        durationSec: Number(s.durationSec) || 0,
        sectionsViewed: Array.isArray(s.sectionsViewed) ? s.sectionsViewed : ['top'],
        lastSeenAt: s.lastSeenAt || s.accessedAt,
        accessedAt: s.accessedAt,
        eventsCount: Array.isArray(s.events) ? s.events.length : 0,
      })
    }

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
    if (s.screenWidth && s.screenHeight) {
      incrementMap(screens, `${s.screenWidth}×${s.screenHeight}`)
    }
    if (s.language) incrementMap(languages, s.language)
    if (s.colorScheme) incrementMap(colorSchemes, s.colorScheme === 'dark' ? 'Dark Mode' : 'Light Mode')
    incrementMap(entryPaths, s.entryPath || '/')

    const source = s.utmSource || s.refTag || s.referrerHost || 'Direct'
    incrementMap(referrers, source)

    // Campaign / Source attribution table
    const campKey = `${source}|||${s.utmMedium || ''}|||${s.utmCampaign || ''}|||${s.refTag || ''}`
    if (!campaignMap.has(campKey)) {
      campaignMap.set(campKey, {
        source,
        medium: s.utmMedium || '—',
        campaign: s.utmCampaign || '—',
        refTag: s.refTag || '',
        sessions: 0,
        visitors: new Set(),
        leads: new Set(),
        totalDuration: 0,
        totalScore: 0,
      })
    }
    const camp = campaignMap.get(campKey)
    camp.sessions += 1
    camp.visitors.add(s.visitorId)
    camp.totalDuration += dur
    camp.totalScore += score
    if (s.leadId || s.leadEmail) camp.leads.add(s.leadId || s.leadEmail)

    // Aggregate per-visitor profile
    if (!visitorMap.has(s.visitorId)) {
      visitorMap.set(s.visitorId, {
        visitorId: s.visitorId,
        sessionsCount: 0,
        totalDurationSec: 0,
        totalActiveTimeSec: 0,
        maxScrollDepth: 0,
        totalEvents: 0,
        maxEngagementScore: 0,
        firstSeenAt: s.accessedAt,
        lastSeenAt: s.lastSeenAt || s.accessedAt,
        geo: s.geo || {},
        device: s.device || {},
        sources: new Set(),
        leadId: s.leadId || '',
        leadName: s.leadName || '',
        leadEmail: s.leadEmail || '',
        leadCompany: s.leadCompany || '',
        leadPhone: s.leadPhone || '',
        sessionIds: [],
      })
    }
    const vp = visitorMap.get(s.visitorId)
    vp.sessionsCount += 1
    vp.totalDurationSec += dur
    vp.totalActiveTimeSec += active
    vp.maxScrollDepth = Math.max(vp.maxScrollDepth, scrollD)
    vp.totalEvents += evs.length
    vp.maxEngagementScore = Math.max(vp.maxEngagementScore, score)
    if (new Date(s.accessedAt).getTime() < new Date(vp.firstSeenAt).getTime()) vp.firstSeenAt = s.accessedAt
    if (new Date(s.lastSeenAt || s.accessedAt).getTime() > new Date(vp.lastSeenAt).getTime()) {
      vp.lastSeenAt = s.lastSeenAt || s.accessedAt
      if (s.geo?.city) vp.geo = s.geo
      if (s.device?.browser) vp.device = s.device
    }
    vp.sources.add(source)
    if (!vp.leadEmail && s.leadEmail) {
      vp.leadId = s.leadId || ''
      vp.leadName = s.leadName || ''
      vp.leadEmail = s.leadEmail
      vp.leadCompany = s.leadCompany || ''
      vp.leadPhone = s.leadPhone || ''
    }
    if (vp.sessionIds.length < 15) vp.sessionIds.push(s.sessionId)

    const accessed = new Date(s.accessedAt)
    if (!Number.isNaN(accessed.getTime())) {
      const dayKey = accessed.toISOString().slice(0, 10)
      if (!dailyMap.has(dayKey)) {
        dailyMap.set(dayKey, { date: dayKey, sessions: 0, visitors: new Set(), leads: 0 })
      }
      const bucket = dailyMap.get(dayKey)
      bucket.sessions += 1
      bucket.visitors.add(s.visitorId)
      hourlyBuckets[accessed.getUTCHours()].count += 1
      heatmap[accessed.getUTCDay()].hours[accessed.getUTCHours()] += 1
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
      recentEvents.push({
        at: ev.at || s.lastSeenAt || s.accessedAt,
        name: ev.name,
        label: ev.label || '',
        detail: ev.detail || '',
        section: ev.section || '',
        sessionId: s.sessionId,
        visitorId: s.visitorId,
        leadName: s.leadName || '',
        city: s.geo?.city || s.geo?.country || 'Unknown',
      })
    }
  }

  for (const [dk, lCount] of leadsByDay.entries()) {
    if (!dailyMap.has(dk)) {
      dailyMap.set(dk, { date: dk, sessions: 0, visitors: new Set(), leads: lCount })
    } else {
      dailyMap.get(dk).leads = lCount
    }
  }

  const daily = Array.from(dailyMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-45)
    .map((d) => ({
      date: d.date,
      sessions: d.sessions,
      visitors: d.visitors.size,
      leads: d.leads || 0,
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

  const campaigns = Array.from(campaignMap.values())
    .sort((a, b) => b.sessions - a.sessions)
    .slice(0, 20)
    .map((c) => ({
      source: c.source,
      medium: c.medium,
      campaign: c.campaign,
      refTag: c.refTag,
      sessions: c.sessions,
      visitors: c.visitors.size,
      leads: c.leads.size,
      avgDurationSec: c.sessions ? Math.round((c.totalDuration / c.sessions) * 10) / 10 : 0,
      avgScore: c.sessions ? Math.round(c.totalScore / c.sessions) : 0,
      conversionPct: c.visitors.size ? Math.round((c.leads.size / c.visitors.size) * 1000) / 10 : 0,
    }))

  const visitors = Array.from(visitorMap.values())
    .sort((a, b) => {
      if (Boolean(b.leadEmail) !== Boolean(a.leadEmail)) return b.leadEmail ? 1 : -1
      return new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime()
    })
    .slice(0, 250)
    .map((v) => ({
      ...v,
      sources: Array.from(v.sources),
      totalDurationSec: Math.round(v.totalDurationSec * 10) / 10,
      totalActiveTimeSec: Math.round(v.totalActiveTimeSec * 10) / 10,
    }))

  recentEvents.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())

  const totalVisitors = uniqueVisitorsSet.size
  const bounceRate = totalSessions ? Math.round((bounceCount / totalSessions) * 100) : 0
  const engagementRate = totalSessions ? 100 - bounceRate : 0
  const avgDurationSec = totalSessions ? Math.round((totalDuration / totalSessions) * 10) / 10 : 0
  const avgScrollDepth = totalSessions ? Math.round(totalScrollDepth / totalSessions) : 0
  const avgEngagementScore = totalSessions ? Math.round(totalEngagementScore / totalSessions) : 0
  const totalLeads = allLeadsInRange.length
  const newLeadsCount = allLeadsInRange.filter((l) => (l.status || 'new') === 'new').length
  const conversionRate = totalVisitors ? Math.round((totalLeads / totalVisitors) * 1000) / 10 : 0

  let deltas = null
  if (Array.isArray(prevSessions)) {
    const prevVisitorsSet = new Set(prevSessions.map((s) => s.visitorId))
    const prevTotalSessions = prevSessions.length
    const prevTotalDur = prevSessions.reduce((sum, s) => sum + (Number(s.durationSec) || 0), 0)
    const prevBounces = prevSessions.filter(
      (s) => (Number(s.durationSec) || 0) < 10 && (Number(s.maxScrollDepth) || 0) < 20 && !(Array.isArray(s.events) && s.events.length > 0)
    ).length
    const prevEngRate = prevTotalSessions ? 100 - Math.round((prevBounces / prevTotalSessions) * 100) : 0
    const prevAvgDur = prevTotalSessions ? prevTotalDur / prevTotalSessions : 0
    const prevAvgScroll = prevTotalSessions
      ? prevSessions.reduce((sum, s) => sum + (Number(s.maxScrollDepth) || 0), 0) / prevTotalSessions
      : 0

    deltas = {
      visitors: pctDelta(totalVisitors, prevVisitorsSet.size),
      sessions: pctDelta(totalSessions, prevTotalSessions),
      avgDurationSec: pctDelta(avgDurationSec, prevAvgDur),
      engagementRate: pctDelta(engagementRate, prevEngRate),
      avgScrollDepth: pctDelta(avgScrollDepth, prevAvgScroll),
      leads: prevLeadsCount != null ? pctDelta(totalLeads, prevLeadsCount) : null,
    }
  }

  return {
    summary: {
      totalVisitors,
      totalSessions,
      returningSessions,
      returningRate: totalSessions ? Math.round((returningSessions / totalSessions) * 100) : 0,
      liveNow,
      avgDurationSec,
      avgActiveTimeSec: totalSessions ? Math.round((totalActiveTime / totalSessions) * 10) / 10 : 0,
      avgScrollTimeSec: totalSessions ? Math.round((totalScrollTime / totalSessions) * 10) / 10 : 0,
      avgScrollDepth,
      avgScrollDistancePx: totalSessions ? Math.round(totalScrollDistance / totalSessions) : 0,
      totalEvents,
      bounceRate,
      engagementRate,
      avgEngagementScore,
      totalLeads,
      newLeadsCount,
      conversionRate,
      deltas,
    },
    daily,
    hourly: hourlyBuckets,
    heatmap,
    scrollFunnel: [
      { label: '25%', count: scrollFunnel.p25, pct: totalSessions ? Math.round((scrollFunnel.p25 / totalSessions) * 100) : 0 },
      { label: '50%', count: scrollFunnel.p50, pct: totalSessions ? Math.round((scrollFunnel.p50 / totalSessions) * 100) : 0 },
      { label: '75%', count: scrollFunnel.p75, pct: totalSessions ? Math.round((scrollFunnel.p75 / totalSessions) * 100) : 0 },
      { label: '90%', count: scrollFunnel.p90, pct: totalSessions ? Math.round((scrollFunnel.p90 / totalSessions) * 100) : 0 },
      { label: '100%', count: scrollFunnel.p100, pct: totalSessions ? Math.round((scrollFunnel.p100 / totalSessions) * 100) : 0 },
    ],
    sections,
    campaigns,
    visitors,
    liveSessions: liveSessions.slice(0, 50),
    recentEvents: recentEvents.slice(0, 60),
    countries: topList(countries, 10),
    cities: topList(cities, 10),
    devices: topList(devices, 6),
    browsers: topList(browsers, 8),
    os: topList(osList, 8),
    screens: topList(screens, 8),
    languages: topList(languages, 8),
    colorSchemes: topList(colorSchemes, 4),
    entryPaths: topList(entryPaths, 8),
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
  const leadsCol = db.collection('leads')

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

    const { start, prevStart, prevEnd } = getRangeWindow(range)
    const query = {}
    const leadQuery = {}
    if (start) {
      query.accessedAt = { $gte: start }
      leadQuery.createdAt = { $gte: start }
    }
    if (!includeBots) {
      query.isBot = { $ne: true }
    }

    const prevQuery = prevStart
      ? {
          accessedAt: { $gte: prevStart, $lt: prevEnd },
          ...(includeBots ? {} : { isBot: { $ne: true } }),
        }
      : null
    const prevLeadQuery = prevStart ? { createdAt: { $gte: prevStart, $lt: prevEnd } } : null

    const [allSessions, allLeadsInRange, prevSessions, prevLeadsCount] = await Promise.all([
      sessionsCol.find(query, { projection: { _id: 0 } }).sort({ accessedAt: -1 }).limit(3000).toArray(),
      leadsCol.find(leadQuery, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(1000).toArray().catch(() => []),
      prevQuery
        ? sessionsCol
            .find(prevQuery, { projection: { _id: 0, visitorId: 1, durationSec: 1, maxScrollDepth: 1, events: 1 } })
            .limit(3000)
            .toArray()
        : Promise.resolve(null),
      prevLeadQuery ? leadsCol.countDocuments(prevLeadQuery).catch(() => 0) : Promise.resolve(null),
    ])

    const stats = computeStats(allSessions, allLeadsInRange, prevSessions, prevLeadsCount)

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
    } else if (filterType === 'leads') {
      filtered = filtered.filter((s) => Boolean(s.leadEmail || s.leadId))
    } else if (filterType === 'high_intent') {
      filtered = filtered.filter((s) => (Number(s.engagementScore) || 0) >= 55 || Boolean(s.leadEmail))
    } else if (filterType === 'bots') {
      filtered = filtered.filter((s) => s.isBot)
    }

    if (search) {
      filtered = filtered.filter((s) => {
        const hay = [
          s.visitorId,
          s.sessionId,
          s.leadName,
          s.leadEmail,
          s.leadCompany,
          s.leadPhone,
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
          s.utmMedium,
          s.utmCampaign,
          s.refTag,
          s.entryPath,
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
        'Session ID',
        'Lead Name',
        'Lead Email',
        'Lead Phone',
        'Lead Company',
        'Engagement Score',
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
        'Entry Path',
        'Referrer',
        'UTM Source',
        'UTM Medium',
        'UTM Campaign',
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
        s.sessionId,
        s.leadName || '',
        s.leadEmail || '',
        s.leadPhone || '',
        s.leadCompany || '',
        s.engagementScore || 0,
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
        s.entryPath || '/',
        s.referrerHost || 'Direct',
        s.utmSource || '',
        s.utmMedium || '',
        s.utmCampaign || '',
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
