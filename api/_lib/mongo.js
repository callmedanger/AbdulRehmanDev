import { MongoClient } from 'mongodb'

const globalForMongo = globalThis

function sanitizeErrorText(err) {
  const parts = []
  if (err?.name) parts.push(err.name)
  if (err?.code != null) parts.push(`code=${err.code}`)
  let raw = String(err?.message || '')
  // Redact any connection strings or credentials before returning to authenticated admin
  raw = raw.replace(/mongodb(\+srv)?:\/\/[^\s]+/gi, '[REDACTED_URI]')
  raw = raw.replace(/\/\/[^:\s]+:[^@\s]+@/g, '//[REDACTED]@')
  if (raw) parts.push(raw.slice(0, 220))
  const causeMsg = String(err?.cause?.message || '').replace(/mongodb(\+srv)?:\/\/[^\s]+/gi, '[REDACTED_URI]')
  if (causeMsg) parts.push(`cause=${causeMsg.slice(0, 160)}`)
  return parts.join(' | ')
}

export function describeMongoError(err) {
  const msg = String(err?.message || '').toLowerCase()
  const detail = sanitizeErrorText(err)
  const suffix = detail ? ` [${detail}]` : ''
  if (!process.env.MONGODB_URI) return 'MONGODB_URI is missing.'
  if (/<db_password>|<password>/i.test(process.env.MONGODB_URI)) {
    return 'Replace <db_password> in MONGODB_URI with your real MongoDB Atlas password.'
  }
  if (!/^mongodb(\+srv)?:\/\//.test(process.env.MONGODB_URI.trim().replace(/^["']|["']$/g, ''))) {
    return 'MONGODB_URI must start with mongodb+srv:// or mongodb:// (no extra quotes).'
  }
  if (msg.includes('bad auth') || msg.includes('authentication failed') || err?.code === 8000) {
    return `MongoDB authentication failed — check username/password in MONGODB_URI (and URL-encode special characters).${suffix}`
  }
  if (
    msg.includes('timed out') ||
    msg.includes('server selection') ||
    msg.includes('etimedout') ||
    msg.includes('whitelist') ||
    msg.includes('ssl alert') ||
    msg.includes('tlsv1 alert internal error')
  ) {
    return `MongoDB Atlas connection rejected/timed out — verify 0.0.0.0/0 is Active in the SAME Atlas project as your cluster.${suffix}`
  }
  if (msg.includes('enotfound') || msg.includes('querysrv')) {
    return `MongoDB cluster hostname not found — copy the exact connection string from Atlas.${suffix}`
  }
  if (msg.includes('invalid scheme') || msg.includes('uri malformed') || msg.includes('unescaped')) {
    return `Invalid MONGODB_URI format — URL-encode special chars (@, #, :, /, ?) in the password.${suffix}`
  }
  return `Failed to connect to MongoDB Atlas.${suffix}`
}

/**
 * Returns a cached MongoDB database handle for Vercel serverless functions,
 * or null if MONGODB_URI is not configured yet.
 */
export async function getDb() {
  const rawUri = process.env.MONGODB_URI
  if (!rawUri) return null
  const uri = rawUri.trim().replace(/^["']|["']$/g, '')

  if (/<db_password>|<password>/i.test(uri)) {
    throw new Error('Replace <db_password> in MONGODB_URI')
  }

  const dbName = (process.env.MONGODB_DB || 'portfolio_analytics').trim()

  if (!globalForMongo.__portfolioMongoPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 5,
      serverSelectionTimeoutMS: 10000,
    })
    globalForMongo.__portfolioMongoPromise = client.connect().then(async (connected) => {
      const db = connected.db(dbName)
      try {
        const sessions = db.collection('sessions')
        const leads = db.collection('leads')
        await Promise.all([
          sessions.createIndex({ sessionId: 1 }, { unique: true }),
          sessions.createIndex({ accessedAt: -1 }),
          sessions.createIndex({ visitorId: 1, accessedAt: -1 }),
          sessions.createIndex({ lastSeenAt: -1 }),
          leads.createIndex({ leadId: 1 }, { unique: true }),
          leads.createIndex({ createdAt: -1 }),
          leads.createIndex({ visitorId: 1 }),
          leads.createIndex({ email: 1 }),
          leads.createIndex({ status: 1 }),
        ])
      } catch {
        // Index creation errors should not block tracking writes
      }
      return connected
    }).catch((err) => {
      globalForMongo.__portfolioMongoPromise = null
      throw err
    })
  }

  const client = await globalForMongo.__portfolioMongoPromise
  return client.db(dbName)
}
