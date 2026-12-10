import { useEffect, useRef, useState } from 'react'
import { Link, useOutletContext } from 'react-router'
import { getCategories, getDashboardAnalytics, getDashboardSummary, getItems, getLocations } from '../api'
import Icon from '../components/Icon'
import DashboardAnalytics from '../components/DashboardAnalytics'

function readCachedSummary(userKey) {
  if (!userKey) return null
  try {
    const cached = JSON.parse(sessionStorage.getItem(`stockroom-dashboard:${userKey}`) || 'null')
    return cached && Date.now() - cached.savedAt < 5 * 60 * 1000 ? cached.summary : null
  } catch {
    return null
  }
}

function AnimatedCount({ value }) {
  const isCount = typeof value === 'number' && Number.isFinite(value)
  if (value === null) return <span className="metric-loading" role="status" aria-label="Loading count"><i /><i /><i /></span>
  const [displayed, setDisplayed] = useState(isCount ? 0 : value)
  const previousValue = useRef(null)

  useEffect(() => {
    if (!isCount) {
      setDisplayed(value)
      previousValue.current = null
      return
    }

    const startValue = previousValue.current ?? 0
    previousValue.current = value
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reducedMotion || startValue === value) {
      setDisplayed(value)
      return
    }

    const duration = 700
    let frameId
    const startTime = performance.now()
    const animate = (now) => {
      const progress = Math.min((now - startTime) / duration, 1)
      const eased = 1 - (1 - progress) ** 3
      setDisplayed(Math.round(startValue + (value - startValue) * eased))
      if (progress < 1) frameId = requestAnimationFrame(animate)
    }
    frameId = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(frameId)
  }, [isCount, value])

  return <strong className="metric-value" aria-label={String(value)}>{isCount ? new Intl.NumberFormat().format(displayed) : displayed}</strong>
}

function MetricCard({ label, value, note, icon, tone = '', to }) {
  const content = <>
      <span className={`metric-icon ${tone}`}><Icon name={icon} size={18} /></span>
      <div><span className="metric-label">{label}</span><AnimatedCount value={value} /><span className="metric-note">{note}</span></div>
  </>
  return to ? <Link className="metric-card metric-card-link" to={to}>{content}</Link> : <article className="metric-card">{content}</article>
}

function SetupStep({ number, title, description, done, to, action }) {
  return (
    <div className={`setup-step${done ? ' complete' : ''}`}>
      <span className="setup-step-mark">{done ? <Icon name="check" size={15} /> : number}</span>
      <div className="setup-step-copy"><strong>{title}</strong><span>{description}</span></div>
      {!done && <Link className="setup-step-action" to={to}>{action}<Icon name="arrow" size={15} /></Link>}
    </div>
  )
}

export default function OverviewPage() {
  const { user } = useOutletContext()
  const manager = user.role === 'MANAGER'
  const userKey = user.id || user.email
  const [data, setData] = useState(() => {
    const summary = manager ? readCachedSummary(userKey) : null
    return { items: summary?.metrics.activeItems ?? 0, locations: [], categories: [], summary, analytics: null }
  })
  const [loading, setLoading] = useState(true)
  const [summaryReady, setSummaryReady] = useState(false)
  const [analyticsVisible, setAnalyticsVisible] = useState(false)
  const [analyticsLoading, setAnalyticsLoading] = useState(false)
  const [error, setError] = useState('')
  const analyticsRef = useRef(null)

  useEffect(() => {
    let live = true
    if (manager) {
      getDashboardSummary()
        .then((summary) => {
          if (!live) return
          try {
            sessionStorage.setItem(`stockroom-dashboard:${userKey}`, JSON.stringify({ summary, savedAt: Date.now() }))
          } catch { /* Session storage may be unavailable; the live response still works. */ }
          setData((current) => ({ ...current, items: summary.metrics.activeItems, summary }))
        })
        .catch((requestError) => live && setError(requestError.message))
        .finally(() => {
          if (live) {
            setLoading(false)
            setSummaryReady(true)
          }
        })
    } else {
      Promise.all([getItems({ page: 1, pageSize: 1 }), getLocations(), getCategories()])
        .then(([itemResult, locationResult, categoryResult]) => {
          if (live) setData({ items: itemResult.total, locations: locationResult.locations, categories: categoryResult.categories, summary: null, analytics: null })
        })
        .catch((requestError) => live && setError(requestError.message))
        .finally(() => live && setLoading(false))
    }
    return () => { live = false }
  }, [manager, userKey])

  useEffect(() => {
    if (!manager || !analyticsRef.current || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setAnalyticsVisible(true)
        observer.disconnect()
      }
    }, { rootMargin: '0px 0px 100px 0px' })
    observer.observe(analyticsRef.current)
    return () => observer.disconnect()
  }, [manager])

  useEffect(() => {
    if (!manager || !summaryReady || !analyticsVisible || data.analytics) return
    let live = true
    setAnalyticsLoading(true)
    getDashboardAnalytics()
      .then((analytics) => live && setData((current) => ({ ...current, analytics })))
      .catch((requestError) => live && setError(requestError.message))
      .finally(() => live && setAnalyticsLoading(false))
    return () => { live = false }
  }, [manager, summaryReady, analyticsVisible, data.analytics])

  const categoryCount = manager ? data.summary?.metrics.categories ?? 0 : data.categories.length
  const locationCount = manager ? data.summary?.metrics.locations ?? 0 : data.locations.length
  const firstIncomplete = !categoryCount ? 'category' : !locationCount ? 'location' : !data.items ? 'item' : null
  const firstName = user.name.split(/\s+/)[0]

  return (
    <div className="page-stack">
      <section className="welcome-banner">
        <div className="welcome-banner-copy">
          <span className="eyebrow">{manager ? 'YOUR INVENTORY, IN ONE PLACE' : 'YOUR SHIFT, MADE CLEAR'}</span>
          <h1>{manager ? `Good to see you, ${firstName}.` : `Ready when you are, ${firstName}.`}</h1>
          <p>{manager
            ? 'See what needs attention, then keep stock moving with a clear record of every change.'
            : 'Choose your location, find an item, and record what happened in just a few steps.'}</p>
          <Link className="button button-light" to="/dashboard/move"><Icon name="movement" />Record stock<Icon name="arrow" size={16} /></Link>
        </div>
        <div className="welcome-illustration" aria-hidden="true">
          <span className="orbit orbit-one" /><span className="orbit orbit-two" />
          <div className="illustration-shelf"><i /><i /><i /></div>
          <div className="illustration-box illustration-box-a" /><div className="illustration-box illustration-box-b" />
          <span className="illustration-tag"><Icon name="check" size={14} /> All moves accounted for</span>
        </div>
      </section>

      {error && <div className="inline-alert error-message" role="alert">{error}</div>}

      {manager ? <section className="metric-grid manager-metric-grid" aria-label="Required inventory metrics">
        <MetricCard label="Active items" value={data.summary?.metrics.activeItems ?? (loading ? null : 'Unavailable')} note="Available in the catalog" icon="items" />
        <MetricCard label="Open stock alerts" value={data.summary?.metrics.lowStockItems ?? (loading ? null : 'Unavailable')} note="Item and location pairs needing attention" icon="alert" tone="metric-alert" to="/dashboard/alerts" />
        <MetricCard label="Movements today" value={data.summary?.metrics.movementsToday ?? (loading ? null : 'Unavailable')} note="Ledger entries recorded today" icon="movement" tone="metric-sage" />
        <MetricCard label="Items moved this week" value={data.summary?.metrics.distinctItemsMovedThisWeek ?? (loading ? null : 'Unavailable')} note="Distinct items with activity" icon="package" tone="metric-lime" />
      </section> : <section className="metric-grid" aria-label="Stockroom summary">
        <MetricCard label="Active items" value={loading ? null : data.items} note="In your item list" icon="items" />
        <MetricCard label="Your locations" value={loading ? null : data.locations.length} note="Places you’re assigned to" icon="pin" tone="metric-lime" />
        <MetricCard label="Categories" value={loading ? null : data.categories.length} note="A quick way to find items" icon="package" tone="metric-sage" />
      </section>}

      {manager && <div ref={analyticsRef}>
        {data.analytics
          ? <DashboardAnalytics analytics={data.analytics} summary={data.summary} />
          : analyticsVisible && analyticsLoading
            ? <section className="surface-card quiet-empty" aria-live="polite">Loading inventory analytics…</section>
            : null}
      </div>}

      <div className="overview-grid">
        <section className="surface-card setup-card">
          <div className="section-heading">
            <div><span className="eyebrow">A GOOD PLACE TO START</span><h2>{manager ? 'Get your stockroom ready' : 'Your next useful step'}</h2></div>
            {manager && <span className="progress-count">{data.summary ? `${[categoryCount, locationCount, data.items].filter(Boolean).length} of 3 ready` : loading ? 'Checking stockroom…' : 'Status unavailable'}</span>}
          </div>
          {manager ? (
            <div className="setup-list">
              <SetupStep number="01" title="Make a few categories" description="Keep item lists tidy with familiar names." done={Boolean(categoryCount)} to="/dashboard/items?newCategory=1" action="Add category" />
              <SetupStep number="02" title="Add your locations" description="A warehouse, a shop floor, or a site." done={Boolean(locationCount)} to="/dashboard/locations" action="Add location" />
              <SetupStep number="03" title="Add your first items" description="Give each item a SKU and reorder level." done={Boolean(data.items)} to="/dashboard/items?new=1" action="Add item" />
            </div>
          ) : (
            <div className="staff-next-step">
              <span className="staff-next-icon"><Icon name="movement" size={20} /></span>
              <div><strong>Record a change as it happens</strong><p>Stock arrived, stock was used, or it moved somewhere else. The app keeps the history for you.</p></div>
              <Link className="text-arrow" to="/dashboard/move">Start a movement<Icon name="arrow" size={15} /></Link>
            </div>
          )}
        </section>

        <section className="surface-card focus-card">
          <span className="eyebrow">A CLEAR RECORD</span>
          <div className="focus-number"><Icon name="clock" size={19} /><span>01</span></div>
          <h2>Every change leaves a trail.</h2>
          <p>Stock is worked out from receipts, issues, transfers, and adjustments—not from a number someone edits by hand.</p>
          <Link className="text-arrow" to="/dashboard/items">Explore your items<Icon name="arrow" size={15} /></Link>
        </section>
      </div>

      {manager && firstIncomplete && !loading && (
        <section className="manager-nudge" aria-live="polite">
          <span className="nudge-mark"><Icon name="arrow" size={18} /></span>
          <div><strong>{firstIncomplete === 'category' ? 'Start with categories' : firstIncomplete === 'location' ? 'Add the places your stock lives' : 'Put your first item on the shelf'}</strong><span>We’ll guide you through the basics before you record your first stock move.</span></div>
          <Link to={firstIncomplete === 'location' ? '/dashboard/locations' : '/dashboard/items'} className="button button-green">Continue setup</Link>
        </section>
      )}
    </div>
  )
}
