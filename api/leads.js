import crypto from 'node:crypto'
import { extractBearerToken, isAuthConfigured, verifySessionToken } from './_lib/auth.js'
import { getGeoInfo, parseUserAgent } from './_lib/geo.js'
import { describeMongoError, getDb } from './_lib/mongo.js'

const VALID_STATUSES = ['new', 'contacted', 'qualified', 'closed']
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

function cleanStr(val, max = 300) {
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

function csvEscape(value) {
  const s = value == null ? '' : String(value)
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

function sanitizeReferrerHost(referrer) {
  if (!referrer) return 'Direct'
  try {
    return new URL(referrer).hostname.replace(/^www\./, '')
  } catch {
    return cleanStr(referrer, 120) || 'Direct'
  }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Analytics-Token')
  res.setHeader('Cache-Control', 'no-store')

  if (req.method === 'OPTIONS') {
    return res.status(204).end()
  }

  let dbError = null
  const db = await getDb().catch((err) => {
    dbError = err
    console.error('[leads] MongoDB error:', err?.message)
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

  const leadsCol = db.collection('leads')
  const sessionsCol = db.collection('sessions')

  // Public POST: Visitor voluntarily submits their contact / project details
  if (req.method === 'POST') {
    const body = parseBody(req) || {}

    // Honeypot spam trap
    if (body._hp && String(body._hp).trim()) {
      return res.status(200).json({ ok: true, leadId: 'ignored' })
    }

    const name = cleanStr(body.name, 120)
    const email = cleanStr(body.email, 180).toLowerCase()
    const phone = cleanStr(body.phone, 48)
    const company = cleanStr(body.company, 120)
    const projectType = cleanStr(body.projectType, 80) || 'General Inquiry'
    const budget = cleanStr(body.budget, 60)
    const message = cleanStr(body.message, 2000)
    const sourceForm = cleanStr(body.sourceForm, 48) || 'contact_form'
    const visitorId = cleanStr(body.visitorId, 80)
    const sessionId = cleanStr(body.sessionId, 80)

    if (!name || name.length < 2) {
      return res.status(400).json({ ok: false, error: 'Please enter your name.' })
    }
    if (!email || !EMAIL_RE.test(email)) {
      return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' })
    }

    // Soft duplicate check: same email + message within 30s
    const recentCutoff = new Date(Date.now() - 30 * 1000)
    const dup = await leadsCol.findOne({ email, message, createdAt: { $gte: recentCutoff } })
    if (dup) {
      return res.status(200).json({ ok: true, leadId: dup.leadId, duplicate: true })
    }

    const now = new Date()
    const leadId = `lead_${crypto.randomBytes(6).toString('hex')}`
    const [geo, linkedSession] = await Promise.all([
      getGeoInfo(req),
      sessionId
        ? sessionsCol.findOne({ sessionId }, { projection: { _id: 0 } }).catch(() => null)
        : visitorId
          ? sessionsCol.findOne({ visitorId }, { sort: { accessedAt: -1 }, projection: { _id: 0 } }).catch(() => null)
          : Promise.resolve(null),
    ])
    const ua = parseUserAgent(req.headers['user-agent'] || '')
    const referrer = cleanStr(body.referrer || linkedSession?.referrer, 400)

    const doc = {
      leadId,
      name,
      email,
      phone,
      company,
      projectType,
      budget,
      message,
      sourceForm,
      status: 'new',
      notes: '',
      createdAt: now,
      updatedAt: now,
      visitorId: visitorId || linkedSession?.visitorId || '',
      sessionId: sessionId || linkedSession?.sessionId || '',
      geo: linkedSession?.geo?.city ? linkedSession.geo : geo,
      device: linkedSession?.device || ua,
      referrer,
      referrerHost: sanitizeReferrerHost(referrer),
      utmSource: cleanStr(body.utmSource || linkedSession?.utmSource, 100),
      utmMedium: cleanStr(body.utmMedium || linkedSession?.utmMedium, 100),
      utmCampaign: cleanStr(body.utmCampaign || linkedSession?.utmCampaign, 100),
      refTag: cleanStr(body.refTag || linkedSession?.refTag, 100),
      telemetrySnapshot: {
        durationSec: Math.round(clampNum(body.durationSec ?? linkedSession?.durationSec, 0, 21600) * 10) / 10,
        activeTimeSec: Math.round(clampNum(body.activeTimeSec ?? linkedSession?.activeTimeSec, 0, 21600) * 10) / 10,
        maxScrollDepth: Math.round(clampNum(body.maxScrollDepth ?? linkedSession?.maxScrollDepth, 0, 100)),
        sectionsViewed: Array.isArray(body.sectionsViewed)
          ? body.sectionsViewed.slice(0, 12).map((s) => cleanStr(s, 32)).filter(Boolean)
          : Array.isArray(linkedSession?.sectionsViewed)
            ? linkedSession.sectionsViewed
            : [],
        entryPath: cleanStr(body.entryPath || linkedSession?.entryPath, 160) || '/',
        clientTimezone: cleanStr(body.timezone || linkedSession?.clientTimezone, 80),
      },
    }

    await leadsCol.insertOne(doc)

    // Link lead identity back to all sessions belonging to this visitorId
    const targetVisitorId = doc.visitorId
    const leadPatch = {
      leadId,
      leadName: name,
      leadEmail: email,
      leadCompany: company,
      leadPhone: phone,
    }
    if (targetVisitorId) {
      await sessionsCol.updateMany(
        { visitorId: targetVisitorId },
        { $set: leadPatch }
      ).catch(() => {})
    } else if (doc.sessionId) {
      await sessionsCol.updateOne(
        { sessionId: doc.sessionId },
        { $set: leadPatch }
      ).catch(() => {})
    }

    return res.status(201).json({ ok: true, leadId })
  }

  // Admin auth gate for GET / PATCH / DELETE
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

  if (req.method === 'GET') {
    const status = cleanStr(req.query?.status || 'all', 24).toLowerCase()
    const search = cleanStr(req.query?.search || '', 120).toLowerCase()
    const format = cleanStr(req.query?.format || 'json', 12).toLowerCase()

    const allLeads = await leadsCol
      .find({}, { projection: { _id: 0 } })
      .sort({ createdAt: -1 })
      .limit(1000)
      .toArray()

    const stats = {
      total: allLeads.length,
      newCount: 0,
      contactedCount: 0,
      qualifiedCount: 0,
      closedCount: 0,
    }
    for (const l of allLeads) {
      if (l.status === 'contacted') stats.contactedCount += 1
      else if (l.status === 'qualified') stats.qualifiedCount += 1
      else if (l.status === 'closed') stats.closedCount += 1
      else stats.newCount += 1
    }

    let filtered = allLeads
    if (VALID_STATUSES.includes(status)) {
      filtered = filtered.filter((l) => (l.status || 'new') === status)
    }
    if (search) {
      filtered = filtered.filter((l) => {
        const hay = [
          l.leadId,
          l.name,
          l.email,
          l.phone,
          l.company,
          l.projectType,
          l.budget,
          l.message,
          l.notes,
          l.geo?.city,
          l.geo?.country,
          l.referrerHost,
          l.utmSource,
          l.refTag,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        return hay.includes(search)
      })
    }

    if (format === 'csv') {
      const headers = [
        'Submitted At (UTC)',
        'Lead ID',
        'Status',
        'Name',
        'Email',
        'Phone',
        'Company',
        'Project Type',
        'Budget',
        'Message',
        'Source Form',
        'City',
        'Country',
        'IP',
        'Device',
        'Browser',
        'Referrer',
        'UTM Source',
        'Ref Tag',
        'Session Duration (s)',
        'Max Scroll (%)',
        'Notes',
      ]
      const rows = filtered.map((l) => [
        l.createdAt ? new Date(l.createdAt).toISOString() : '',
        l.leadId,
        l.status || 'new',
        l.name,
        l.email,
        l.phone || '',
        l.company || '',
        l.projectType || '',
        l.budget || '',
        l.message || '',
        l.sourceForm || '',
        l.geo?.city || '',
        l.geo?.country || '',
        l.geo?.ip || '',
        l.device?.deviceType || '',
        `${l.device?.browser || ''} ${l.device?.browserVersion || ''}`.trim(),
        l.referrerHost || 'Direct',
        l.utmSource || '',
        l.refTag || '',
        l.telemetrySnapshot?.durationSec || 0,
        l.telemetrySnapshot?.maxScrollDepth || 0,
        l.notes || '',
      ])
      const csv = [headers.map(csvEscape).join(','), ...rows.map((r) => r.map(csvEscape).join(','))].join('\n')
      res.setHeader('Content-Type', 'text/csv; charset=utf-8')
      res.setHeader('Content-Disposition', 'attachment; filename="portfolio-customer-leads.csv"')
      return res.status(200).send(csv)
    }

    return res.status(200).json({
      stats,
      leads: filtered,
    })
  }

  if (req.method === 'PATCH') {
    const body = parseBody(req) || {}
    const leadId = cleanStr(body.leadId, 80)
    if (!leadId) {
      return res.status(400).json({ error: 'Missing leadId' })
    }
    const update = { updatedAt: new Date() }
    if (body.status && VALID_STATUSES.includes(String(body.status).toLowerCase())) {
      update.status = String(body.status).toLowerCase()
    }
    if (body.notes !== undefined) {
      update.notes = cleanStr(body.notes, 2000)
    }
    const result = await leadsCol.updateOne({ leadId }, { $set: update })
    if (result.matchedCount === 0) {
      return res.status(404).json({ error: 'Lead not found' })
    }
    return res.status(200).json({ ok: true, leadId, ...update })
  }

  if (req.method === 'DELETE') {
    const body = parseBody(req) || {}
    if (body.all === true) {
      await leadsCol.deleteMany({})
      await sessionsCol.updateMany({}, { $unset: { leadId: '', leadName: '', leadEmail: '', leadCompany: '', leadPhone: '' } }).catch(() => {})
      return res.status(200).json({ ok: true, cleared: true })
    }
    const leadId = cleanStr(body.leadId, 80)
    if (leadId) {
      await leadsCol.deleteOne({ leadId })
      await sessionsCol.updateMany({ leadId }, { $unset: { leadId: '', leadName: '', leadEmail: '', leadCompany: '', leadPhone: '' } }).catch(() => {})
      return res.status(200).json({ ok: true, deleted: leadId })
    }
    return res.status(400).json({ error: 'Provide leadId or all: true' })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
