import { getGeoInfo, parseUserAgent } from './_lib/geo.js'
import { getDb } from './_lib/mongo.js'

const MAX_STRING = 300
const MAX_EVENTS = 120
const MAX_DURATION_SEC = 60 * 60 * 6 // 6 hours cap per session

function cleanStr(val, max = MAX_STRING) {
  if (val == null) return ''
  return String(val).trim().slice(0, max)
}

function clampNum(val, min = 0, max = 1000000) {
  const n = Number(val)
  if (!Number.isFinite(n)) return min
  return Math.max(min, Math.min(max, n))
}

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

function sanitizeSectionTimes(input) {
  const allowed = ['top', 'work', 'events', 'experience', 'process', 'stack', 'contact']
  const out = {}
  if (!input || typeof input !== 'object') return out
  for (const key of allowed) {
    if (input[key] != null) {
      out[key] = Math.round(clampNum(input[key], 0, MAX_DURATION_SEC) * 10) / 10
    }
  }
  return out
}

function sanitizeReferrerHost(referrer) {
  if (!referrer) return 'Direct'
  try {
    const u = new URL(referrer)
    return u.hostname.replace(/^www\./, '')
  } catch {
    return cleanStr(referrer, 120) || 'Direct'
  }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') {
    return res.status(204).end()
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const db = await getDb().catch((err) => {
    console.error('[analytics/track] MongoDB connection error:', err?.message)
    return 'ERROR'
  })

  if (db === null) {
    return res.status(503).json({ ok: false, configured: false, error: 'MONGODB_URI not configured' })
  }
  if (db === 'ERROR') {
    return res.status(500).json({ ok: false, error: 'Database connection failed' })
  }

  const payload = parseBody(req)
  if (!payload || typeof payload !== 'object') {
    return res.status(400).json({ ok: false, error: 'Invalid payload' })
  }

  const type = cleanStr(payload.type, 32)
  const sessionId = cleanStr(payload.sessionId, 80)
  const visitorId = cleanStr(payload.visitorId, 80)

  if (!sessionId || !visitorId) {
    return res.status(400).json({ ok: false, error: 'Missing sessionId or visitorId' })
  }

  const now = new Date()
  const sessions = db.collection('sessions')
  const leads = db.collection('leads')

  try {
    if (type === 'session_start') {
      const [geo, knownLead] = await Promise.all([
        getGeoInfo(req),
        leads.findOne(
          { visitorId },
          { sort: { createdAt: -1 }, projection: { _id: 0, leadId: 1, name: 1, email: 1, company: 1, phone: 1 } }
        ).catch(() => null),
      ])
      const ua = parseUserAgent(req.headers['user-agent'] || payload.userAgent || '')
      const referrer = cleanStr(payload.referrer, 400)
      const referrerHost = sanitizeReferrerHost(referrer)

      const doc = {
        sessionId,
        visitorId,
        accessedAt: now,
        lastSeenAt: now,
        clientTimeIso: cleanStr(payload.clientTimeIso, 60),
        clientTimezone: cleanStr(payload.timezone, 80) || geo.timezone || '',
        visitNumber: Math.round(clampNum(payload.visitNumber, 1, 99999)),
        isReturning: Boolean(payload.isReturning),
        entryUrl: cleanStr(payload.entryUrl, 400),
        entryPath: cleanStr(payload.entryPath, 160) || '/',
        referrer,
        referrerHost,
        utmSource: cleanStr(payload.utmSource, 100),
        utmMedium: cleanStr(payload.utmMedium, 100),
        utmCampaign: cleanStr(payload.utmCampaign, 100),
        utmTerm: cleanStr(payload.utmTerm, 100),
        utmContent: cleanStr(payload.utmContent, 100),
        refTag: cleanStr(payload.refTag, 100),
        language: cleanStr(payload.language, 40),
        colorScheme: cleanStr(payload.colorScheme, 16),
        connectionType: cleanStr(payload.connectionType, 32),
        touchSupport: Boolean(payload.touchSupport),
        hardwareConcurrency: Math.round(clampNum(payload.hardwareConcurrency, 0, 256)),
        deviceMemory: Math.round(clampNum(payload.deviceMemory, 0, 128) * 10) / 10,
        screenWidth: Math.round(clampNum(payload.screenWidth, 0, 10000)),
        screenHeight: Math.round(clampNum(payload.screenHeight, 0, 10000)),
        viewportWidth: Math.round(clampNum(payload.viewportWidth, 0, 10000)),
        viewportHeight: Math.round(clampNum(payload.viewportHeight, 0, 10000)),
        devicePixelRatio: Math.round(clampNum(payload.devicePixelRatio, 1, 8) * 100) / 100,
        geo,
        device: ua,
        isBot: ua.isBot,
        durationSec: 0,
        activeTimeSec: 0,
        scrollTimeSec: 0,
        maxScrollDepth: Math.round(clampNum(payload.maxScrollDepth, 0, 100)),
        scrollDistancePx: Math.round(clampNum(payload.scrollDistancePx, 0, 500000)),
        sectionsViewed: Array.isArray(payload.sectionsViewed)
          ? payload.sectionsViewed.slice(0, 12).map((s) => cleanStr(s, 32)).filter(Boolean)
          : ['top'],
        sectionTimes: sanitizeSectionTimes(payload.sectionTimes),
        events: [],
        ended: false,
        ...(knownLead
          ? {
              leadId: knownLead.leadId,
              leadName: knownLead.name,
              leadEmail: knownLead.email,
              leadCompany: knownLead.company || '',
              leadPhone: knownLead.phone || '',
            }
          : {}),
      }

      await sessions.updateOne(
        { sessionId },
        { $setOnInsert: doc },
        { upsert: true }
      )
      return res.status(200).json({ ok: true })
    }

    if (type === 'heartbeat' || type === 'session_end') {
      const durationSec = Math.round(clampNum(payload.durationSec, 0, MAX_DURATION_SEC) * 10) / 10
      const activeTimeSec = Math.round(clampNum(payload.activeTimeSec, 0, MAX_DURATION_SEC) * 10) / 10
      const scrollTimeSec = Math.round(clampNum(payload.scrollTimeSec, 0, MAX_DURATION_SEC) * 10) / 10
      const maxScrollDepth = Math.round(clampNum(payload.maxScrollDepth, 0, 100))
      const scrollDistancePx = Math.round(clampNum(payload.scrollDistancePx, 0, 500000))
      const sectionsViewed = Array.isArray(payload.sectionsViewed)
        ? payload.sectionsViewed.slice(0, 12).map((s) => cleanStr(s, 32)).filter(Boolean)
        : []
      const sectionTimes = sanitizeSectionTimes(payload.sectionTimes)

      const maxFields = {
        durationSec,
        activeTimeSec,
        scrollTimeSec,
        maxScrollDepth,
        scrollDistancePx,
      }
      for (const [k, v] of Object.entries(sectionTimes)) {
        maxFields[`sectionTimes.${k}`] = v
      }

      const update = {
        $set: {
          lastSeenAt: now,
          ...(type === 'session_end' ? { ended: true } : { ended: false }),
          ...(payload.exitPath ? { exitPath: cleanStr(payload.exitPath, 160) } : {}),
        },
        $max: maxFields,
      }
      if (sectionsViewed.length > 0) {
        update.$addToSet = { sectionsViewed: { $each: sectionsViewed } }
      }

      // If heartbeat arrives before session_start (race condition), ensure minimal record exists
      const resUpdate = await sessions.updateOne({ sessionId }, update)
      if (resUpdate.matchedCount === 0) {
        const geo = await getGeoInfo(req)
        const ua = parseUserAgent(req.headers['user-agent'] || '')
        await sessions.updateOne(
          { sessionId },
          {
            $setOnInsert: {
              sessionId,
              visitorId,
              accessedAt: now,
              geo,
              device: ua,
              isBot: ua.isBot,
              referrerHost: sanitizeReferrerHost(cleanStr(payload.referrer, 400)),
              entryPath: cleanStr(payload.entryPath, 160) || '/',
              visitNumber: Math.round(clampNum(payload.visitNumber, 1, 99999)),
              isReturning: Boolean(payload.isReturning),
              events: [],
            },
            ...update,
          },
          { upsert: true }
        )
      }
      return res.status(200).json({ ok: true })
    }

    if (type === 'event') {
      const eventName = cleanStr(payload.name, 64)
      if (!eventName) {
        return res.status(400).json({ ok: false, error: 'Missing event name' })
      }
      const eventObj = {
        name: eventName,
        label: cleanStr(payload.label, 140),
        detail: cleanStr(payload.detail, 240),
        section: cleanStr(payload.section, 40),
        at: now.toISOString(),
        elapsedSec: Math.round(clampNum(payload.elapsedSec, 0, MAX_DURATION_SEC) * 10) / 10,
      }

      await sessions.updateOne(
        { sessionId },
        {
          $set: { lastSeenAt: now },
          $max: {
            durationSec: Math.round(clampNum(payload.durationSec, 0, MAX_DURATION_SEC) * 10) / 10,
            activeTimeSec: Math.round(clampNum(payload.activeTimeSec, 0, MAX_DURATION_SEC) * 10) / 10,
            scrollTimeSec: Math.round(clampNum(payload.scrollTimeSec, 0, MAX_DURATION_SEC) * 10) / 10,
            maxScrollDepth: Math.round(clampNum(payload.maxScrollDepth, 0, 100)),
          },
          $push: {
            events: {
              $each: [eventObj],
              $slice: -MAX_EVENTS,
            },
          },
        }
      )
      return res.status(200).json({ ok: true })
    }

    return res.status(400).json({ ok: false, error: 'Unknown event type' })
  } catch (err) {
    console.error('[analytics/track] Write error:', err?.message)
    return res.status(500).json({ ok: false, error: 'Failed to store telemetry' })
  }
}
