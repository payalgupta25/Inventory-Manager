import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import Icon from './Icon'

const EMPTY_USAGE_LOCATIONS = []

function formatQuantity(value) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(Number(value))
}

function formatWeek(value) {
  const [year, month, day] = value.split('-').map(Number)
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(year, month - 1, day))
}

function describeMovement(movement) {
  if (movement.kind === 'RECEIPT') return `Received at ${movement.location?.name}`
  if (movement.kind === 'ISSUE') return `Used at ${movement.location?.name}`
  if (movement.kind === 'TRANSFER') return `Moved from ${movement.sourceLocation?.name} to ${movement.destinationLocation?.name}`
  return `${movement.adjustmentDirection === 'INCREASE' ? 'Added' : 'Reduced'} at ${movement.location?.name}`
}

function WeeklyVolumeChart({ analytics }) {
  const [unit, setUnit] = useState('')
  const [period, setPeriod] = useState(8)
  useEffect(() => {
    if (analytics.units.length && !analytics.units.includes(unit)) setUnit(analytics.units[0])
  }, [analytics.units, unit])

  const allWeeks = analytics.weeklyByUnit.find((entry) => entry.unitOfMeasure === unit)?.weeks || []
  const weeks = allWeeks.slice(-period)
  const values = weeks.flatMap((week) => [Number(week.receipts), Number(week.issues)])
  const totals = weeks.reduce((result, week) => ({ receipts: result.receipts + Number(week.receipts), issues: result.issues + Number(week.issues) }), { receipts: 0, issues: 0 })
  const highest = Math.max(0, ...values)
  const max = highest === 0 ? 1 : Math.ceil(highest / 4) * 4
  const chart = { x: 48, y: 14, width: 690, height: 182 }
  const groupWidth = chart.width / Math.max(weeks.length, 1)
  const barWidth = Math.min(17, groupWidth * .22)
  const barGap = 4

  return (
    <section className="surface-card analytics-chart-card">
      <div className="analytics-panel-heading">
        <div><span className="eyebrow">MOVEMENT OVER TIME</span><h2>Receipts and issues</h2><p>Compare stock arriving and being used, without combining unlike units.</p></div>
        <div className="analytics-chart-controls">
          <div className="analytics-range-tabs" role="group" aria-label="Chart time range">
            {[4, 8].map((weeksShown) => <button type="button" key={weeksShown} className={period === weeksShown ? 'selected' : ''} aria-pressed={period === weeksShown} onClick={() => setPeriod(weeksShown)}>{weeksShown} weeks</button>)}
          </div>
          <label className="analytics-unit-filter">Unit<select aria-label="Chart unit of measure" value={unit} onChange={(event) => setUnit(event.target.value)} disabled={!analytics.units.length}>{analytics.units.map((option) => <option key={option} value={option}>{option}</option>)}</select></label>
        </div>
      </div>
      {analytics.units.length ? <>
        <div className="analytics-chart-legend"><span><i className="legend-receipts" />Received · {formatQuantity(totals.receipts)}</span><span><i className="legend-issues" />Used · {formatQuantity(totals.issues)}</span><span className="chart-unit-note">{period}-week total · {unit}</span></div>
        <svg className="weekly-volume-chart" viewBox="0 0 760 246" role="img" aria-label={`Receipts and issues by week for the last eight weeks, in ${unit}`}>
          {[0, 1, 2, 3, 4].map((tick) => {
            const y = chart.y + chart.height - (chart.height * tick / 4)
            return <g key={tick}><line x1={chart.x} x2={chart.x + chart.width} y1={y} y2={y} className="chart-gridline" /><text x={chart.x - 9} y={y + 3} textAnchor="end" className="chart-tick-label">{formatQuantity(max * tick / 4)}</text></g>
          })}
          {weeks.map((week, index) => {
            const center = chart.x + groupWidth * index + groupWidth / 2
            const receipt = Number(week.receipts)
            const issue = Number(week.issues)
            const receiptHeight = (receipt / max) * chart.height
            const issueHeight = (issue / max) * chart.height
            const firstX = center - barWidth - barGap / 2
            const secondX = center + barGap / 2
            const baseY = chart.y + chart.height
            return <g key={week.weekStart}>
              <rect x={firstX} y={baseY - receiptHeight} width={barWidth} height={Math.max(receiptHeight, 0)} rx="3" className="chart-bar chart-bar-receipt"><title>{`${formatWeek(week.weekStart)}: ${formatQuantity(receipt)} ${unit} received`}</title></rect>
              <rect x={secondX} y={baseY - issueHeight} width={barWidth} height={Math.max(issueHeight, 0)} rx="3" className="chart-bar chart-bar-issue"><title>{`${formatWeek(week.weekStart)}: ${formatQuantity(issue)} ${unit} used`}</title></rect>
              <text x={center} y={chart.y + chart.height + 22} textAnchor="middle" className="chart-week-label">{formatWeek(week.weekStart)}</text>
            </g>
          })}
        </svg>
        {!highest && <p className="analytics-chart-empty">No receipts or issues in these weeks yet. Recorded movements will appear here.</p>}
      </> : <div className="quiet-empty">Add an item with a unit of measure to start the trend chart.</div>}
    </section>
  )
}

function StockPulse({ analytics, summary }) {
  const activeItems = summary?.metrics.activeItems ?? 0
  const locations = summary?.metrics.locations ?? 0
  const possiblePairs = activeItems * locations
  const stockedPairs = analytics.locationBreakdown.reduce((total, row) => total + Number(row.itemsWithStock), 0)
  const locationsWithStock = new Set(analytics.locationBreakdown.map((row) => row.id)).size
  const coverage = possiblePairs ? Math.min(100, Math.round((stockedPairs / possiblePairs) * 100)) : 0
  return (
    <div className="stock-pulse-grid" aria-label="Stock coverage overview">
      <article className="stock-pulse-card"><span>Stock coverage</span><strong>{coverage}%</strong><small>of item and location pairs have stock</small><div className="coverage-track"><i style={{ width: `${coverage}%` }} /></div></article>
      <article className="stock-pulse-card"><span>Stocked item-place pairs</span><strong>{formatQuantity(stockedPairs)} <small>/ {formatQuantity(possiblePairs)}</small></strong><small>active items with stock at a location</small></article>
      <article className="stock-pulse-card"><span>Locations holding stock</span><strong>{locationsWithStock} <small>/ {locations}</small></strong><small>locations with at least one stocked item</small></article>
      <article className="stock-pulse-card"><span>Units tracked</span><strong>{analytics.units.length}</strong><small>shown separately in each breakdown</small></article>
    </div>
  )
}

function StockDistribution({ analytics }) {
  const [dimension, setDimension] = useState('location')
  const rows = useMemo(() => dimension === 'location' ? analytics.locationBreakdown : analytics.categoryBreakdown, [dimension, analytics.locationBreakdown, analytics.categoryBreakdown])
  const units = useMemo(() => [...new Set(rows.map((row) => row.unitOfMeasure))].sort((a, b) => a.localeCompare(b)), [rows])
  const [unit, setUnit] = useState('')
  useEffect(() => {
    if (units.length && !units.includes(unit)) setUnit(units[0])
  }, [unit, units])
  const visibleRows = rows.filter((row) => row.unitOfMeasure === unit).sort((a, b) => Number(b.onHand) - Number(a.onHand))
  const largest = Math.max(0, ...visibleRows.map((row) => Number(row.onHand)))
  const total = visibleRows.reduce((sum, row) => sum + Number(row.onHand), 0)

  return (
    <section className="surface-card distribution-card">
      <div className="analytics-panel-heading"><div><span className="eyebrow">WHERE STOCK IS CONCENTRATED</span><h2>Stock distribution</h2><p>Compare locations or categories, one unit at a time.</p></div>
        <label className="analytics-unit-filter">Unit<select aria-label="Distribution unit of measure" value={unit} onChange={(event) => setUnit(event.target.value)} disabled={!units.length}>{units.map((option) => <option key={option} value={option}>{option}</option>)}</select></label>
      </div>
      <div className="analytics-dimension-tabs" role="tablist" aria-label="Stock distribution grouping">
        {[['location', 'By location'], ['category', 'By category']].map(([value, label]) => <button type="button" role="tab" aria-selected={dimension === value} className={dimension === value ? 'selected' : ''} key={value} onClick={() => setDimension(value)}>{label}</button>)}
      </div>
      {visibleRows.length ? <>
        <div className="distribution-total"><span>Total tracked</span><strong>{formatQuantity(total)} {unit}</strong></div>
        <div className="distribution-list">{visibleRows.map((row) => {
          const share = total ? Math.round((Number(row.onHand) / total) * 100) : 0
          const width = largest ? Math.max(3, (Number(row.onHand) / largest) * 100) : 0
          return <article className="distribution-row" key={row.id}>
            <div className="distribution-row-heading"><strong>{row.name}</strong><span>{formatQuantity(row.onHand)} {unit} · {row.itemsWithStock} item{row.itemsWithStock === 1 ? '' : 's'}</span></div>
            <div className="distribution-bar-line"><div className="distribution-track"><i style={{ width: `${width}%` }} /></div><span>{share}%</span></div>
          </article>
        })}</div>
      </> : <div className="quiet-empty">No stock is recorded for this {dimension} yet.</div>}
    </section>
  )
}

function UsageByLocation({ analytics }) {
  const [locationId, setLocationId] = useState('')
  const hasUsageData = Array.isArray(analytics.usageByLocation)
  const usageByLocation = hasUsageData ? analytics.usageByLocation : EMPTY_USAGE_LOCATIONS
  useEffect(() => {
    if (usageByLocation.length && !usageByLocation.some((entry) => entry.id === locationId)) setLocationId(usageByLocation[0].id)
  }, [usageByLocation, locationId])
  const location = usageByLocation.find((entry) => entry.id === locationId)
  return (
    <section className="surface-card usage-insights-card">
      <div className="analytics-panel-heading"><div><span className="eyebrow">DEMAND SIGNAL · LAST 30 DAYS</span><h2>Most used items</h2><p>Items recorded as used at the selected location.</p></div>
        <label className="analytics-unit-filter">Location<select aria-label="Usage location" value={locationId} onChange={(event) => setLocationId(event.target.value)} disabled={!usageByLocation.length}>{usageByLocation.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label>
      </div>
      {!hasUsageData ? <div className="quiet-empty">Demand analytics need the latest backend deployment. Refresh once it is live.</div> : location?.items?.length ? <div className="usage-item-list">{location.items.map((item, index) => <article className="usage-item-row" key={item.id}>
        <span className="usage-rank">{String(index + 1).padStart(2, '0')}</span><div className="usage-item-copy"><strong>{item.name}</strong><span>{item.sku} · {item.entries} use record{item.entries === 1 ? '' : 's'}</span></div><strong className="usage-quantity">{formatQuantity(item.quantity)} <small>{item.unitOfMeasure}</small></strong>
      </article>)}</div> : <div className="quiet-empty">No usage records in the last 30 days for this location.</div>}
    </section>
  )
}

export default function DashboardAnalytics({ analytics, summary }) {
  return (
    <div className="analytics-section">
      <div className="analytics-section-heading"><div><span className="eyebrow">A CLEAR PICTURE OF STOCK</span><h2>Inventory analytics</h2><p>Quantities stay separated by unit, so the totals remain meaningful.</p></div><Link className="text-arrow" to="/dashboard/alerts">Review alerts<Icon name="arrow" size={14} /></Link></div>
      <StockPulse analytics={analytics} summary={summary} />
      <WeeklyVolumeChart analytics={analytics} />
      <div className="stock-breakdown-grid">
        <StockDistribution analytics={analytics} />
        <UsageByLocation analytics={analytics} />
      </div>
      <section className="surface-card recent-movements-card">
        <div className="analytics-panel-heading"><div><span className="eyebrow">LATEST LEDGER ENTRIES</span><h2>Recent stock activity</h2></div><Link className="text-arrow" to="/dashboard/items">Browse items<Icon name="arrow" size={14} /></Link></div>
        {analytics.recentMovements.length ? <div className="recent-movement-list">{analytics.recentMovements.map((movement) => <article className="recent-movement-row" key={movement.id}>
          <span className={`timeline-dot movement-${movement.kind.toLowerCase()}`}><Icon name={movement.kind === 'RECEIPT' ? 'plus' : movement.kind === 'TRANSFER' ? 'movement' : 'items'} size={14} /></span>
          <div className="recent-movement-copy"><strong>{movement.item.name}</strong><span>{describeMovement(movement)}</span></div>
          <div className="recent-movement-value"><strong>{formatQuantity(movement.quantity)} {movement.item.unitOfMeasure}</strong><span>{movement.recordedBy.name} · {new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(movement.createdAt))}</span></div>
        </article>)}</div> : <div className="quiet-empty">Stock movements will appear here as your team records them.</div>}
      </section>
    </div>
  )
}
