function safeDecode(val) {
  if (!val || typeof val !== 'string') return ''
  try {
    return decodeURIComponent(val)
  } catch {
    return val
  }
}

function isPrivateIp(ip) {
  if (!ip) return true
  const normalized = ip.replace('::ffff:', '')
  if (normalized === '127.0.0.1' || normalized === '::1' || normalized === 'localhost') return true
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(normalized)) return true
  return false
}

export function getClientIp(req) {
  const forwarded = req.headers?.['x-forwarded-for']
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim().replace('::ffff:', '')
  }
  const realIp = req.headers?.['x-real-ip']
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim().replace('::ffff:', '')
  }
  const remote = req.socket?.remoteAddress || ''
  return remote.replace('::ffff:', '')
}

export async function getGeoInfo(req) {
  const ip = getClientIp(req)
  const h = req.headers || {}

  const vercelCity = safeDecode(h['x-vercel-ip-city'])
  const vercelRegion = safeDecode(h['x-vercel-ip-country-region'])
  const vercelCountry = safeDecode(h['x-vercel-ip-country'])
  const vercelLat = Number(h['x-vercel-ip-latitude'])
  const vercelLon = Number(h['x-vercel-ip-longitude'])
  const vercelTz = safeDecode(h['x-vercel-ip-timezone'])

  let geo = {
    ip: ip || 'unknown',
    city: vercelCity || '',
    region: vercelRegion || '',
    country: vercelCountry || '',
    countryCode: vercelCountry || '',
    latitude: Number.isFinite(vercelLat) ? vercelLat : null,
    longitude: Number.isFinite(vercelLon) ? vercelLon : null,
    timezone: vercelTz || '',
    isp: '',
  }

  // Enrich country full name / city / ISP via ipwho.is when Vercel city header is absent and IP is public
  if ((!geo.city || !geo.isp) && ip && !isPrivateIp(ip)) {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 1600)
      const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
        signal: controller.signal,
      })
      clearTimeout(timer)
      if (res.ok) {
        const data = await res.json()
        if (data && data.success !== false) {
          geo = {
            ip,
            city: geo.city || data.city || '',
            region: geo.region || data.region || '',
            country: data.country || geo.country || '',
            countryCode: data.country_code || geo.countryCode || '',
            latitude: geo.latitude ?? (Number.isFinite(data.latitude) ? data.latitude : null),
            longitude: geo.longitude ?? (Number.isFinite(data.longitude) ? data.longitude : null),
            timezone: geo.timezone || data.timezone?.id || '',
            isp: data.connection?.isp || data.connection?.org || '',
          }
        }
      }
    } catch {
      // Non-fatal fallback
    }
  }

  // Map common ISO country code to full name if still only 2 letters
  if (geo.country && geo.country.length === 2 && typeof Intl !== 'undefined' && Intl.DisplayNames) {
    try {
      const dn = new Intl.DisplayNames(['en'], { type: 'region' })
      geo.country = dn.of(geo.country.toUpperCase()) || geo.country
    } catch {
      // Keep ISO code
    }
  }

  return geo
}

const BOT_PATTERN =
  /bot|crawler|spider|slurp|mediapartners|facebookexternalhit|twitterbot|linkedinbot|whatsapp|telegrambot|discordbot|headlesschrome|lighthouse|pingdom|uptime|vercel-screenshot|curl|wget|python-requests/i

export function parseUserAgent(uaString = '') {
  const ua = String(uaString || '')
  const isBot = BOT_PATTERN.test(ua)

  let deviceType = 'Desktop'
  if (isBot) deviceType = 'Bot'
  else if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) deviceType = 'Tablet'
  else if (/Mobile|iPhone|iPod|Android|BlackBerry|IEMobile|Opera Mini/i.test(ua)) deviceType = 'Mobile'

  let os = 'Unknown'
  let osVersion = ''
  if (/Windows NT 10\.0/i.test(ua)) {
    os = 'Windows'
    osVersion = '10/11'
  } else if (/Windows NT 6\.3/i.test(ua)) {
    os = 'Windows'
    osVersion = '8.1'
  } else if (/Windows/i.test(ua)) {
    os = 'Windows'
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
  } else if (/CrOS/i.test(ua)) {
    os = 'ChromeOS'
  } else if (/Linux/i.test(ua)) {
    os = 'Linux'
  }

  let browser = 'Unknown'
  let browserVersion = ''
  const edge = ua.match(/Edg(?:A|iOS)?\/([\d.]+)/i)
  const opera = ua.match(/(?:OPR|Opera)\/([\d.]+)/i)
  const samsung = ua.match(/SamsungBrowser\/([\d.]+)/i)
  const firefox = ua.match(/(?:Firefox|FxiOS)\/([\d.]+)/i)
  const chrome = ua.match(/(?:Chrome|CriOS)\/([\d.]+)/i)
  const safari = ua.match(/Version\/([\d.]+).*Safari/i)

  if (edge) {
    browser = 'Edge'
    browserVersion = edge[1]
  } else if (opera) {
    browser = 'Opera'
    browserVersion = opera[1]
  } else if (samsung) {
    browser = 'Samsung Internet'
    browserVersion = samsung[1]
  } else if (firefox) {
    browser = 'Firefox'
    browserVersion = firefox[1]
  } else if (chrome) {
    browser = 'Chrome'
    browserVersion = chrome[1]
  } else if (safari) {
    browser = 'Safari'
    browserVersion = safari[1]
  } else if (isBot) {
    browser = 'Bot'
  }

  return {
    browser,
    browserVersion: browserVersion.split('.')[0] || '',
    os,
    osVersion,
    deviceType,
    isBot,
    raw: ua.slice(0, 260),
  }
}
