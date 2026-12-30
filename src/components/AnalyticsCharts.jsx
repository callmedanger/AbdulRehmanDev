import { useMemo, useState } from 'react'

export function TrendAreaChart({ data = [], metric = 'sessions' }) {
  const [hoverIdx, setHoverIdx] = useState(null)

  const chart = useMemo(() => {
    const w = 680
    const h = 190
    const padL = 34
    const padR = 14
    const padT = 16
    const padB = 26
    const plotW = w - padL - padR
    const plotH = h - padT - padB
    const values = data.map((d) => Number(d[metric]) || 0)
    const maxVal = Math.max(1, ...values)
    const yTicks = [0, Math.round(maxVal / 2), maxVal]

    const points = data.map((d, idx) => {
      const x = data.length === 1 ? padL + plotW / 2 : padL + (idx / (data.length - 1)) * plotW
      const val = Number(d[metric]) || 0
      const y = padT + plotH - (val / maxVal) * plotH
      return { x, y, val, date: d.date, sessions: d.sessions, visitors: d.visitors, leads: d.leads || 0 }
    })

    const linePath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ')

    const areaPath =
      points.length > 0
        ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
        : ''

    return { w, h, padL, padR, padT, padB, plotW, plotH, maxVal, yTicks, points, linePath, areaPath }
  }, [data, metric])

  if (!data || data.length === 0) {
    return <div className="an-empty">No traffic recorded in this range yet.</div>
  }

  const active = hoverIdx != null ? chart.points[hoverIdx] : null
  const labelColor = metric === 'leads' ? 'var(--ok)' : metric === 'visitors' ? 'var(--ink)' : 'var(--accent)'

  return (
    <div className="an-chart-wrap" onMouseLeave={() => setHoverIdx(null)}>
      <svg
        viewBox={`0 0 ${chart.w} ${chart.h}`}
        className="an-svg-chart"
        role="img"
        aria-label={`Daily ${metric} trend chart`}
      >
        <defs>
          <linearGradient id={`an-grad-${metric}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={labelColor} stopOpacity="0.32" />
            <stop offset="100%" stopColor={labelColor} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {chart.yTicks.map((tick) => {
          const y = chart.padT + chart.plotH - (tick / chart.maxVal) * chart.plotH
          return (
            <g key={tick}>
              <line
                x1={chart.padL}
                x2={chart.w - chart.padR}
                y1={y}
                y2={y}
                className="an-grid-line"
              />
              <text x={chart.padL - 8} y={y + 4} textAnchor="end" className="an-axis-text">
                {tick}
              </text>
            </g>
          )
        })}

        {chart.areaPath && (
          <path d={chart.areaPath} fill={`url(#an-grad-${metric})`} />
        )}
        {chart.linePath && (
          <path d={chart.linePath} fill="none" stroke={labelColor} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
        )}

        {active && (
          <line
            x1={active.x}
            x2={active.x}
            y1={chart.padT}
            y2={chart.padT + chart.plotH}
            className="an-crosshair"
          />
        )}

        {chart.points.map((p, idx) => (
          <g key={p.date}>
            <circle
              cx={p.x}
              cy={p.y}
              r={hoverIdx === idx ? 5 : chart.points.length <= 16 ? 3 : 0}
              fill={labelColor}
              stroke="var(--surface)"
              strokeWidth="2"
            />
            <rect
              x={p.x - Math.max(8, chart.plotW / Math.max(1, chart.points.length * 2))}
              y={chart.padT}
              width={Math.max(16, chart.plotW / Math.max(1, chart.points.length))}
              height={chart.plotH}
              fill="transparent"
              onMouseEnter={() => setHoverIdx(idx)}
            />
          </g>
        ))}

        <text x={chart.padL} y={chart.h - 6} className="an-axis-text">
          {data[0]?.date}
        </text>
        {data.length > 2 && (
          <text x={chart.padL + chart.plotW / 2} y={chart.h - 6} textAnchor="middle" className="an-axis-text">
            {data[Math.floor(data.length / 2)]?.date}
          </text>
        )}
        {data.length > 1 && (
          <text x={chart.w - chart.padR} y={chart.h - 6} textAnchor="end" className="an-axis-text">
            {data[data.length - 1]?.date}
          </text>
        )}
      </svg>

      {active && (
        <div
          className="an-chart-tooltip"
          style={{
            left: `${Math.min(78, Math.max(8, (active.x / chart.w) * 100))}%`,
          }}
        >
          <strong>{active.date}</strong>
          <span>{active.sessions} sessions</span>
          <span>{active.visitors} unique</span>
          <span>{active.leads} leads</span>
        </div>
      )}
    </div>
  )
}

export function ActivityHeatmap({ heatmap = [] }) {
  const maxCell = useMemo(() => {
    let m = 0
    for (const row of heatmap) {
      for (const c of row.hours || []) {
        if (c > m) m = c
      }
    }
    return Math.max(1, m)
  }, [heatmap])

  if (!heatmap || heatmap.length === 0) {
    return <div className="an-empty">No activity distribution yet.</div>
  }

  return (
    <div className="an-heatmap-wrap">
      <div className="an-heatmap-grid">
        <div className="an-heatmap-corner" />
        {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => (
          <div key={h} className="an-heatmap-h-label" style={{ gridColumn: `${h + 2} / span 3` }}>
            {String(h).padStart(2, '0')}h
          </div>
        ))}
        {heatmap.map((row) => (
          <div key={row.label} className="an-heatmap-row">
            <span className="an-heatmap-day">{row.label}</span>
            {(row.hours || []).map((count, hr) => {
              const intensity = count === 0 ? 0 : Math.min(1, 0.22 + (count / maxCell) * 0.78)
              return (
                <div
                  key={`${row.label}_${hr}`}
                  className="an-heatmap-cell"
                  title={`${row.label} ${String(hr).padStart(2, '0')}:00 UTC — ${count} visit${count === 1 ? '' : 's'}`}
                  style={{
                    backgroundColor: count === 0 ? 'var(--line)' : `rgba(229, 50, 45, ${intensity.toFixed(2)})`,
                  }}
                />
              )
            })}
          </div>
        ))}
      </div>
      <div className="an-heatmap-legend">
        <span>Quiet</span>
        <div className="an-heatmap-scale">
          {[0, 0.28, 0.52, 0.76, 1].map((v) => (
            <span
              key={v}
              style={{
                backgroundColor: v === 0 ? 'var(--line)' : `rgba(229, 50, 45, ${v})`,
              }}
            />
          ))}
        </div>
        <span>Peak</span>
      </div>
    </div>
  )
}

const DONUT_COLORS = ['#e5322d', '#f4f0e8', '#22c55e', '#f59e0b', '#60a5fa', '#a78bfa']

export function DonutBreakdown({ items = [] }) {
  const total = items.reduce((s, i) => s + (Number(i.count) || 0), 0)
  if (!items.length || total === 0) {
    return <div className="an-empty">No data yet</div>
  }

  const radius = 38
  const circumference = 2 * Math.PI * radius
  const slices = []
  let offset = 0
  items.slice(0, 6).forEach((item, idx) => {
    const pct = item.count / total
    const dash = pct * circumference
    slices.push({
      name: item.name,
      count: item.count,
      pct: Math.round(pct * 100),
      dash,
      offset,
      color: DONUT_COLORS[idx % DONUT_COLORS.length],
    })
    offset += dash
  })

  return (
    <div className="an-donut-layout">
      <svg viewBox="0 0 100 100" className="an-donut-svg" role="img" aria-label="Breakdown chart">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="var(--line)" strokeWidth="14" />
        {slices.map((sl) => (
          <circle
            key={sl.name}
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke={sl.color}
            strokeWidth="14"
            strokeDasharray={`${sl.dash} ${circumference - sl.dash}`}
            strokeDashoffset={-sl.offset}
            transform="rotate(-90 50 50)"
          >
            <title>{`${sl.name}: ${sl.count} (${sl.pct}%)`}</title>
          </circle>
        ))}
        <text x="50" y="48" textAnchor="middle" className="an-donut-total">
          {total}
        </text>
        <text x="50" y="61" textAnchor="middle" className="an-donut-sub">
          total
        </text>
      </svg>

      <div className="an-donut-legend">
        {slices.map((sl) => (
          <div key={sl.name} className="an-donut-legend-row">
            <span className="an-donut-swatch" style={{ backgroundColor: sl.color }} />
            <span className="an-list-name" title={sl.name}>{sl.name}</span>
            <span className="an-list-val">{sl.pct}% ({sl.count})</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function RefLinkBuilder() {
  const [label, setLabel] = useState('')
  const [source, setSource] = useState('linkedin')
  const [copied, setCopied] = useState(false)

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://abdul-rehman-dev-sandy.vercel.app'
  const cleanRef = label.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48)
  const generated = useMemo(() => {
    const params = new URLSearchParams()
    if (cleanRef) params.set('ref', cleanRef)
    if (source.trim()) params.set('utm_source', source.trim().toLowerCase())
    const qs = params.toString()
    return qs ? `${origin}/?${qs}` : `${origin}/`
  }, [origin, cleanRef, source])

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(generated)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="an-panel">
      <div className="an-panel-head">
        <h2 className="an-panel-title">Trackable Link Builder</h2>
        <span className="an-panel-meta">Identify who opens your link</span>
      </div>
      <p className="an-helper-copy">
        Send a custom URL to each client, recruiter, or campaign. When they open it, their session is tagged automatically in Analytics.
      </p>
      <div className="an-link-builder-grid">
        <input
          type="text"
          className="an-search"
          placeholder="Recipient / Campaign (e.g. AcmeRecruiter)"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <select
          className="an-search"
          value={source}
          onChange={(e) => setSource(e.target.value)}
          aria-label="Traffic source"
        >
          <option value="linkedin">LinkedIn</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="email">Cold Email</option>
          <option value="upwork">Upwork / Fiverr</option>
          <option value="github">GitHub</option>
          <option value="cv">CV / Resume</option>
        </select>
      </div>
      <div className="an-link-output">
        <code className="an-link-code" title={generated}>{generated}</code>
        <button type="button" className="an-btn an-btn--primary" onClick={copyLink}>
          {copied ? '✓ Copied' : 'Copy Link'}
        </button>
      </div>
    </div>
  )
}
