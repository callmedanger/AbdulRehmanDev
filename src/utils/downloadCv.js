// Generates and downloads a clean, self-contained, print-ready CV summary HTML file
// directly from PORTFOLIO_CONFIG — works 100% offline/static with zero broken PDF links.

function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function downloadCvSummary(config) {
  const { profile, experience, projects, landingPages, events, education, skills } = config

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(profile.fullName)} — CV</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #141418; background: #fff; margin: 0; padding: 36px; line-height: 1.48; }
  .sheet { max-width: 820px; margin: 0 auto; }
  header { border-bottom: 2px solid #141418; padding-bottom: 14px; margin-bottom: 20px; }
  h1 { margin: 0; font-size: 30px; letter-spacing: 0.02em; text-transform: uppercase; }
  .role { margin: 4px 0 6px; color: #c92621; font-weight: 700; font-size: 13px; text-transform: uppercase; letter-spacing: 0.04em; }
  .meta { margin: 0; font-size: 12.5px; color: #444; }
  section { margin-bottom: 18px; }
  h2 { margin: 0 0 8px; font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: #c92621; border-bottom: 1px solid #ddd; padding-bottom: 4px; }
  .row { margin-bottom: 10px; font-size: 13px; }
  .row strong { color: #111; }
  .sub { color: #555; font-size: 12px; }
  .row p { margin: 3px 0 0; color: #2f2f35; }
  .skills { font-size: 12.5px; }
  a { color: #c92621; text-decoration: none; }
  .print-btn { position: fixed; top: 16px; right: 16px; padding: 8px 14px; background: #c92621; color: #fff; border: 0; border-radius: 4px; font-weight: 600; cursor: pointer; }
  @media print { .print-btn { display: none; } body { padding: 18px; } }
</style>
</head>
<body>
<button class="print-btn" onclick="window.print()">Print / Save PDF</button>
<div class="sheet">
  <header>
    <h1>${escapeHtml(profile.fullName)}</h1>
    <p class="role">${escapeHtml(profile.roleHeadline)}</p>
    <p class="meta">${escapeHtml(profile.location)} · ${escapeHtml(profile.email)} · <a href="${escapeHtml(profile.socials.linkedin)}">LinkedIn</a></p>
  </header>

  <section>
    <h2>Summary</h2>
    <p style="margin:0;font-size:13px;color:#2f2f35;">${escapeHtml(profile.bio)}</p>
  </section>

  <section>
    <h2>Experience</h2>
    ${experience
      .map(
        (e) => `<div class="row">
      <div><strong>${escapeHtml(e.role)}</strong> — ${escapeHtml(e.org)} <span class="sub">(${escapeHtml(e.meta)} · ${escapeHtml(e.period)})</span></div>
      <p>${escapeHtml(e.detail)}</p>
    </div>`
      )
      .join('')}
  </section>

  <section>
    <h2>Selected Projects</h2>
    ${projects
      .map(
        (p) => `<div class="row">
      <div><strong>${escapeHtml(p.title)}</strong> (${escapeHtml(p.role)}) — <span class="sub">${escapeHtml(p.category)} · ${escapeHtml(p.year)}</span></div>
      <p>${escapeHtml(p.subtitle)}. Result: ${escapeHtml(p.result)}.</p>
    </div>`
      )
      .join('')}
  </section>

  <section>
    <h2>Live Landing Pages</h2>
    ${landingPages
      .map(
        (lp) => `<div class="row"><strong>${escapeHtml(lp.title)}</strong> (${escapeHtml(lp.tag)}) — <a href="${escapeHtml(lp.url)}">${escapeHtml(lp.url)}</a>: ${escapeHtml(lp.summary)}</div>`
      )
      .join('')}
  </section>

  <section>
    <h2>Events &amp; Hackathons</h2>
    ${events
      .map(
        (ev) => `<div class="row"><strong>${escapeHtml(ev.title)}</strong> <span class="sub">— ${escapeHtml(ev.meta)}</span><p>${escapeHtml(ev.detail)}</p></div>`
      )
      .join('')}
  </section>

  <section>
    <h2>Education &amp; Certifications</h2>
    ${education
      .map(
        (ed) => `<div class="row"><strong>${escapeHtml(ed.title)}</strong> — ${escapeHtml(ed.org)} <span class="sub">(${escapeHtml(ed.period)})</span><p>${escapeHtml(ed.detail)}</p></div>`
      )
      .join('')}
  </section>

  <section>
    <h2>Technical Skills</h2>
    <p class="skills">${escapeHtml(skills.flatMap((g) => g.items).join(' · '))}</p>
  </section>
</div>
</body>
</html>`

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'Abdul-Rehman-Ilyas-CV.html'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
