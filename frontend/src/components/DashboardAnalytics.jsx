import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import Icon from './Icon'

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
  useEffect(() => {
    if (analytics.units.length && !analytics.units.includes(unit)) setUnit(analytics.units[0])
  }, [analytics.units, unit])

  const weeks = analytics.weeklyByUnit.find((entry) => entry.unitOfMeasure === unit)?.weeks || []
  const values = weeks.flatMap((week) => [Number(week.receipts), Number(week.issues)])
  const highest = Math.max(0, ...values)
  const max = highest === 0 ? 1 : Math.ceil(highest / 4) * 4
  const chart = { x: 48, y: 14, width: 690, height: 182 }
  const groupWidth = chart.width / Math.max(weeks.length, 1)
  const barWidth = Math.min(17, groupWidth * .22)
  const barGap = 4

  return (
    <section className="surface-card analytics-chart-card">
      <div className="analytics-panel-heading">
        <div><span className="eyebrow">MOVEMENT OVER TIME</span><h2>Receipts and issues</h2><p>Quantity recorded each week, grouped by unit.</p></div>
        <label className="analytics-unit-filter">Unit<select aria-label="Chart unit of measure" value={unit} onChange={(event) => setUnit(event.target.value)} disabled={!analytics.units.length}>{analytics.units.map((option) => <option key={option} value={option}>{option}</option>)}</select></label>
      </div>
      {analytics.units.length ? <>
        <div className="analytics-chart-legend"><span><i className="legend-receipts" />Received</span><span><i className="legend-issues" />Used</span><span className="chart-unit-note">Quantities shown in {unit}</span></div>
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

function StockBreakdown({ title, eyebrow, rows, empty }) {
  const grouped = useMemo(() => {
    const groups = new Map()
    rows.forEach((row) => {
      if (!groups.has(row.id)) groups.set(row.id, { id: row.id, name: row.name, units: [] })
      groups.get(row.id).units.push(row)
    })
    return [...groups.values()]
  }, [rows])

  return (
    <section className="surface-card stock-breakdown-card">
      <div className="analytics-panel-heading"><div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2></div><span className="count-badge">{grouped.length}</span></div>
      {grouped.length ? <div className="breakdown-list">{grouped.map((group) => <article className="breakdown-row" key={group.id}>
        <div className="breakdown-row-heading"><strong>{group.name}</strong><span>{group.units.reduce((total, entry) => total + entry.itemsWithStock, 0)} stocked item{group.units.reduce((total, entry) => total + entry.itemsWithStock, 0) === 1 ? '' : 's'}</span></div>
        <div className="breakdown-units">{group.units.map((entry) => <div className="breakdown-unit" key={entry.unitOfMeasure}><span>{entry.unitOfMeasure}</span><strong>{formatQuantity(entry.onHand)}</strong></div>)}</div>
      </article>)}</div> : <div className="quiet-empty">{empty}</div>}
    </section>
  )
}

export default function DashboardAnalytics({ analytics }) {
  return (
    <div className="analytics-section">
      <div className="analytics-section-heading"><div><span className="eyebrow">A CLEAR PICTURE OF STOCK</span><h2>Inventory analytics</h2><p>Quantities stay separated by unit, so the totals remain meaningful.</p></div><Link className="text-arrow" to="/dashboard/alerts">Review alerts<Icon name="arrow" size={14} /></Link></div>
      <WeeklyVolumeChart analytics={analytics} />
      <div className="stock-breakdown-grid">
        <StockBreakdown title="On hand by category" eyebrow="WHAT YOU HOLD" rows={analytics.categoryBreakdown} empty="No stock has been recorded for active items yet." />
        <StockBreakdown title="On hand by location" eyebrow="WHERE IT IS" rows={analytics.locationBreakdown} empty="No locations have on-hand stock yet." />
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
