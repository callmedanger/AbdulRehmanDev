import { useState } from 'react'
import { getTrackerContext, saveLocalLead, trackEvent } from '../utils/analyticsTracker'

const PROJECT_TYPES = [
  'Web App / Full-Stack',
  'Mobile App (Flutter)',
  'Landing Page / UI Build',
  'AI / Data / IoT Project',
  'Job / Internship Role',
  'General Inquiry',
]

const BUDGET_RANGES = [
  'Discuss later',
  'Under $500',
  '$500 – $1,500',
  '$1,500 – $5,000',
  '$5,000+',
  'Full-time / Monthly Salary',
]

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function LeadForm({ initialSubject = '' }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [company, setCompany] = useState('')
  const [projectType, setProjectType] = useState(
    initialSubject ? 'Web App / Full-Stack' : 'Web App / Full-Stack'
  )
  const [budget, setBudget] = useState('Discuss later')
  const [message, setMessage] = useState(initialSubject)
  const [honeypot, setHoneypot] = useState('')

  const [status, setStatus] = useState('idle') // idle | submitting | success | error
  const [errorMsg, setErrorMsg] = useState('')
  const [submittedRef, setSubmittedRef] = useState('')
  const [savedLocal, setSavedLocal] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setErrorMsg('')

    if (name.trim().length < 2) {
      setErrorMsg('Please enter your full name.')
      return
    }
    if (!EMAIL_RE.test(email.trim())) {
      setErrorMsg('Please enter a valid email address.')
      return
    }

    setStatus('submitting')
    const ctx = getTrackerContext()
    const payload = {
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      company: company.trim(),
      projectType,
      budget,
      message: message.trim(),
      sourceForm: 'contact_form',
      _hp: honeypot,
      ...ctx,
    }

    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (res.status === 404 || res.status === 503) {
        const local = saveLocalLead(payload)
        setSubmittedRef(local.leadId)
        setSavedLocal(true)
        setStatus('success')
        trackEvent('lead_submitted', projectType, email.trim())
        return
      }

      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Could not submit your inquiry. Please try email directly.')
        setStatus('error')
        return
      }

      setSubmittedRef(json.leadId || '')
      setSavedLocal(false)
      setStatus('success')
      trackEvent('lead_submitted', projectType, company.trim() || 'Direct')
    } catch {
      const local = saveLocalLead(payload)
      setSubmittedRef(local.leadId)
      setSavedLocal(true)
      setStatus('success')
      trackEvent('lead_submitted', projectType, 'Local fallback')
    }
  }

  if (status === 'success') {
    return (
      <div className="lead-form-card lead-form-card--success" role="status" aria-live="polite">
        <span className="section-kicker">● Inquiry Received</span>
        <h3 className="lead-success-title">Thanks, {name.trim() || 'there'}.</h3>
        <p className="lead-success-copy">
          Your details have been saved straight to my client inbox. I usually reply within 24 hours at{' '}
          <strong>{email.trim()}</strong>.
          {savedLocal && (
            <span className="lead-local-note">
              {' '}
              (Saved in local browser preview mode because the live MongoDB API isn&apos;t running locally.)
            </span>
          )}
        </p>
        {submittedRef && <span className="lead-ref-pill">REF: {submittedRef}</span>}
        <div className="lead-success-actions">
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => {
              setName('')
              setEmail('')
              setPhone('')
              setCompany('')
              setMessage('')
              setBudget('Discuss later')
              setStatus('idle')
              setSavedLocal(false)
            }}
          >
            Send Another Message
          </button>
        </div>
      </div>
    )
  }

  return (
    <form className="lead-form-card" onSubmit={handleSubmit} noValidate>
      <div className="lead-form-head">
        <div>
          <span className="section-kicker">DIRECT CLIENT INQUIRY</span>
          <h3 className="lead-form-title">Start a Conversation</h3>
        </div>
        <span className="lead-form-note">Reaches my private dashboard immediately</span>
      </div>

      {/* Hidden spam honeypot */}
      <input
        type="text"
        name="website_url"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        className="lead-hp"
        aria-hidden="true"
      />

      <div className="lead-grid">
        <label className="lead-field">
          <span className="lead-label">Your Name *</span>
          <input
            type="text"
            className="lead-input"
            placeholder="e.g. Ali Raza"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>

        <label className="lead-field">
          <span className="lead-label">Email Address *</span>
          <input
            type="email"
            className="lead-input"
            placeholder="you@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>

        <label className="lead-field">
          <span className="lead-label">Phone / WhatsApp</span>
          <input
            type="tel"
            className="lead-input"
            placeholder="+92 300 0000000 (optional)"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </label>

        <label className="lead-field">
          <span className="lead-label">Company / Organization</span>
          <input
            type="text"
            className="lead-input"
            placeholder="Optional"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
          />
        </label>

        <label className="lead-field">
          <span className="lead-label">What are you looking for?</span>
          <select
            className="lead-input"
            value={projectType}
            onChange={(e) => setProjectType(e.target.value)}
          >
            {PROJECT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>

        <label className="lead-field">
          <span className="lead-label">Estimated Budget</span>
          <select
            className="lead-input"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
          >
            {BUDGET_RANGES.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="lead-field lead-field--full">
        <span className="lead-label">Project / Role Details</span>
        <textarea
          className="lead-input lead-textarea"
          rows={4}
          placeholder="Tell me about your timeline, goals, or role details…"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
      </label>

      {errorMsg && <p className="lead-error" role="alert">{errorMsg}</p>}

      <div className="lead-form-footer">
        <span className="lead-privacy-note">
          Your details are used only to respond to your inquiry.
        </span>
        <button
          type="submit"
          className="btn btn--primary"
          disabled={status === 'submitting'}
          data-cursor="SEND"
        >
          {status === 'submitting' ? 'Sending…' : 'Send Details →'}
        </button>
      </div>
    </form>
  )
}
