import crypto from 'node:crypto'

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours

function getSecret() {
  return process.env.ANALYTICS_SECRET || process.env.ANALYTICS_PASSWORD || ''
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest()
}

export function isAuthConfigured() {
  return Boolean(process.env.ANALYTICS_PASSWORD)
}

export function verifyPassword(inputPassword) {
  const expected = process.env.ANALYTICS_PASSWORD
  if (!expected || typeof inputPassword !== 'string') return false
  const a = sha256(inputPassword)
  const b = sha256(expected)
  return crypto.timingSafeEqual(a, b)
}

export function createSessionToken() {
  const secret = getSecret()
  if (!secret) throw new Error('ANALYTICS_PASSWORD is not configured')
  const payload = Buffer.from(
    JSON.stringify({
      sub: 'analytics_admin',
      iat: Date.now(),
      exp: Date.now() + TOKEN_TTL_MS,
    })
  ).toString('base64url')
  const signature = crypto.createHmac('sha256', secret).update(payload).digest('base64url')
  return `${payload}.${signature}`
}

export function verifySessionToken(token) {
  const secret = getSecret()
  if (!secret || !token || typeof token !== 'string') return false
  const parts = token.split('.')
  if (parts.length !== 2) return false
  const [payload, signature] = parts
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url')
  const a = Buffer.from(signature)
  const b = Buffer.from(expectedSig)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    return Boolean(parsed && parsed.exp && Date.now() < parsed.exp)
  } catch {
    return false
  }
}

export function extractBearerToken(req) {
  const auth = req.headers?.authorization || req.headers?.Authorization || ''
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim()
  }
  const custom = req.headers?.['x-analytics-token']
  if (typeof custom === 'string' && custom.trim()) {
    return custom.trim()
  }
  return ''
}
