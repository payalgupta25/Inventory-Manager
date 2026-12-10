import { useEffect, useMemo, useState } from 'react'
import { Link, useOutletContext, useParams } from 'react-router'
import { addItemNote, getItemDetails, getItemHistory, getItemMovements, getItemStock, getLowStockAlerts, setItemLocationReorderLevel } from '../api'
import Icon from '../components/Icon'
import { useToast } from '../components/ToastContext'

function formatQuantity(value) {
  const number = Number(value)
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(number)
}

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

function movementLabel(movement) {
  if (movement.kind === 'RECEIPT') return `Received at ${movement.location?.name ?? 'a location'}`
  if (movement.kind === 'ISSUE') return `Used at ${movement.location?.name ?? 'a location'}`
  if (movement.kind === 'TRANSFER') return `Moved from ${movement.sourceLocation?.name ?? 'a location'} to ${movement.destinationLocation?.name ?? 'a location'}`
  return `${movement.adjustmentDirection === 'INCREASE' ? 'Added' : 'Reduced'} at ${movement.location?.name ?? 'a location'}`
}

export default function ItemDetailPage() {
  const toast = useToast()
  const { itemId } = useParams()
  const { user } = useOutletContext()
  const manager = user.role === 'MANAGER'
  const [item, setItem] = useState(null)
  const [stock, setStock] = useState([])
  const [thresholdDrafts, setThresholdDrafts] = useState({})
  const [tab, setTab] = useState('movements')
  const [events, setEvents] = useState([])
  const [eventPage, setEventPage] = useState(1)
  const [eventTotal, setEventTotal] = useState(0)
  const [note, setNote] = useState('')
  const [loading, setLoading] = useState(true)
  const [savingNote, setSavingNote] = useState(false)
  const [savingThreshold, setSavingThreshold] = useState('')
  const [error, setError] = useState('')
  const pageSize = 25

  async function loadItem() {
    setLoading(true)
    setError('')
    try {
      const [itemResult, stockResult] = await Promise.all([getItemDetails(itemId), getItemStock(itemId)])
      setItem(itemResult.item)
      setStock(stockResult.stock)
      setThresholdDrafts(Object.fromEntries(stockResult.stock.map((place) => [place.id, place.reorderLevel])))
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadItem() }, [itemId])
  useEffect(() => {
    if (!item) return undefined
    let live = true
    const load = async () => {
      try {
        const result = tab === 'movements'
          ? await getItemMovements(itemId, { page: eventPage, pageSize })
          : await getItemHistory(itemId, { page: eventPage, pageSize })
        if (!live) return
        setEvents(tab === 'movements' ? result.movements : result.events)
        setEventTotal(result.total)
      } catch (requestError) {
        if (live) setError(requestError.message)
      }
    }
    load()
    return () => { live = false }
  }, [itemId, tab, eventPage, item?.id])
  useEffect(() => { setEventPage(1) }, [tab])

  const totalOnHand = useMemo(() => {
    const thousandths = stock.reduce((total, location) => total + Math.round(Number(location.quantity) * 1000), 0)
    return formatQuantity(thousandths / 1000)
  }, [stock])

  async function submitNote(event) {
    event.preventDefault()
    setSavingNote(true)
    setError('')
    try {
      const result = await addItemNote(itemId, note)
      setNote('')
      toast('Note added to the item timeline.')
      if (tab === 'history' && eventPage === 1 && result.event) {
        setEvents((current) => [result.event, ...current.filter((event) => event.id !== result.event.id)].slice(0, pageSize))
        setEventTotal((current) => current + 1)
      } else if (result.event) {
        setEvents([result.event])
        setEventTotal(1)
      }
      setTab('history')
      setEventPage(1)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSavingNote(false)
    }
  }

  async function saveThreshold(event, place, useDefault = false) {
    event?.preventDefault()
    setSavingThreshold(place.id)
    setError('')
    try {
      const result = await setItemLocationReorderLevel(itemId, place.id, useDefault
        ? { useDefault: true }
        : { reorderLevel: thresholdDrafts[place.id] })
      setStock((current) => current.map((entry) => entry.id === place.id
        ? { ...entry, reorderLevel: result.reorderLevel, usesDefaultReorderLevel: result.usesDefaultReorderLevel, quantity: result.quantity }
        : entry))
      setThresholdDrafts((current) => ({ ...current, [place.id]: result.reorderLevel }))
      toast(`Reorder point for ${place.name} saved.`)
      getLowStockAlerts().then((alertResult) => window.dispatchEvent(new CustomEvent('stockroom-alert-count', { detail: alertResult }))).catch(() => {})
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSavingThreshold('')
    }
  }

  function changeHistoryTab(nextTab) {
    if (nextTab === tab) return
    setEvents([])
    setEventTotal(0)
    setEventPage(1)
    setTab(nextTab)
  }

  if (loading) return <div className="table-loading"><span className="loading-orb" /><span>Opening item history…</span></div>
  if (!item) return <div className="inline-alert error-message" role="alert">{error || 'This item could not be found.'}<Link to="/dashboard/items">Back to items</Link></div>

  return (
    <div className="page-stack">
      <Link className="back-to-list" to="/dashboard/items">← Back to items</Link>
      <section className="item-detail-hero">
        <div className="item-detail-copy"><span className="eyebrow">{item.category.name.toUpperCase()} · SKU {item.sku}</span><h1>{item.name}</h1><p>{item.description || 'No description added yet.'}</p><div className="item-detail-tags"><span className="unit-tag">Measured in <strong>{item.unitOfMeasure}</strong></span><span className={item.archivedAt ? 'status-pill status-muted' : 'status-pill status-active'}>{item.archivedAt ? 'Archived' : 'Active'}</span></div></div>
        <div className="item-onhand-summary"><span>ON HAND {manager ? 'ACROSS LOCATIONS' : 'AT YOUR LOCATIONS'}</span><strong>{totalOnHand}</strong><small>{item.unitOfMeasure} total</small>{!item.archivedAt && <Link className="button button-light" to="/dashboard/move" state={{ itemId: item.id }}>Record stock<Icon name="arrow" size={15} /></Link>}</div>
      </section>

      {error && <div className="inline-alert error-message" role="alert">{error}</div>}

      <section className="stock-by-location surface-card">
        <div className="section-heading"><div><span className="eyebrow">WHERE IT IS</span><h2>Stock by location</h2></div><span className="stock-summary-note">Default reorder point: <strong>{formatQuantity(item.reorderLevel)} {item.unitOfMeasure}</strong></span></div>
        {stock.length ? <div className="location-stock-grid">{stock.map((location) => {
          const isLow = Number(location.reorderLevel) > 0 && Number(location.quantity) < Number(location.reorderLevel)
          return <article className={`location-stock-card${isLow ? ' location-stock-low' : ''}`} key={location.id}>
            <span className="location-stock-icon"><Icon name={isLow ? 'alert' : 'pin'} size={16} /></span><span className="location-stock-name">{location.name}</span>
            {isLow && <span className="location-low-tag">Low</span>}
            <strong>{formatQuantity(location.quantity)}</strong><small>{item.unitOfMeasure}</small>
            <div className="location-threshold-summary">Reorder at <strong>{formatQuantity(location.reorderLevel)}</strong>{location.usesDefaultReorderLevel && <span>· default</span>}</div>
            {manager && !item.archivedAt && <form className="location-threshold-form" onSubmit={(event) => saveThreshold(event, location)}>
              <label htmlFor={`reorder-${location.id}`}>Reorder point</label>
              <div><input id={`reorder-${location.id}`} type="number" min="0" step="0.001" required value={thresholdDrafts[location.id] ?? location.reorderLevel} onChange={(event) => setThresholdDrafts((current) => ({ ...current, [location.id]: event.target.value }))} /><button className="button button-outline button-small" type="submit" disabled={savingThreshold === location.id}>{savingThreshold === location.id ? 'Saving…' : 'Save'}</button></div>
              {!location.usesDefaultReorderLevel && <button className="threshold-reset" type="button" disabled={savingThreshold === location.id} onClick={() => saveThreshold(null, location, true)}>Use item default ({formatQuantity(item.reorderLevel)})</button>}
            </form>}
          </article>
        })}</div>
          : <div className="quiet-empty">No locations are assigned to your account yet. Ask your manager to assign one.</div>}
      </section>

      <section className="surface-card history-card">
        <div className="history-header"><div><span className="eyebrow">A RECORD YOU CAN TRUST</span><h2>Item history</h2><p>Movements and notes stay in the record for everyone who needs them.</p></div><div className="history-tabs" role="tablist" aria-label="Item history"><button type="button" role="tab" aria-selected={tab === 'movements'} className={tab === 'movements' ? 'selected' : ''} onClick={() => changeHistoryTab('movements')}>Stock movements</button><button type="button" role="tab" aria-selected={tab === 'history'} className={tab === 'history' ? 'selected' : ''} onClick={() => changeHistoryTab('history')}>Changes & notes</button></div></div>
        {tab === 'movements' ? (
          events.length ? <div className="timeline">{events.map((movement) => <article className="timeline-entry" key={movement.id}><span className={`timeline-dot movement-${movement.kind.toLowerCase()}`}><Icon name={movement.kind === 'RECEIPT' ? 'plus' : movement.kind === 'TRANSFER' ? 'movement' : 'items'} size={15} /></span><div className="timeline-entry-main"><div className="timeline-entry-title"><strong>{movementLabel(movement)}</strong><span className={`movement-tag movement-tag-${movement.kind.toLowerCase()}`}>{movement.kind.toLowerCase()}</span></div><p>{movement.recordedBy?.name ?? 'A team member'} recorded {formatQuantity(movement.quantity)} {item.unitOfMeasure}{movement.reason ? ` · ${movement.reason}` : ''}</p><time>{formatDate(movement.createdAt)}</time></div></article>)}</div>
            : <div className="quiet-empty">No stock movements yet. When someone records one, it will appear here.</div>
        ) : (
          events.length ? <div className="timeline">{events.map((event) => <article className="timeline-entry" key={event.id}><span className={`timeline-dot ${event.kind === 'NOTE' ? 'timeline-note' : 'timeline-change'}`}><Icon name={event.kind === 'NOTE' ? 'items' : 'check'} size={15} /></span><div className="timeline-entry-main"><div className="timeline-entry-title"><strong>{event.kind === 'CREATED' ? 'Item added to the catalog' : event.kind === 'NOTE' ? 'A note was added' : `${event.fieldName || 'Item details'} updated`}</strong></div>{event.kind === 'NOTE' ? <p className="timeline-note-copy">{event.note}</p> : event.kind === 'FIELD_CHANGE' ? <p>{event.oldValue ?? '—'} <span className="change-arrow">→</span> {event.newValue ?? '—'}</p> : null}<p className="timeline-byline">{event.actor?.name ?? 'A team member'} · {formatDate(event.createdAt)}</p></div></article>)}</div>
            : <div className="quiet-empty">The item timeline is empty.</div>
        )}
        {eventTotal > pageSize && <div className="pagination"><span>{eventTotal} recorded {tab === 'movements' ? 'movements' : 'events'}</span><div><button type="button" className="button button-outline button-small" disabled={eventPage <= 1} onClick={() => setEventPage((page) => page - 1)}>Newer</button><span className="page-indicator">{eventPage} / {Math.ceil(eventTotal / pageSize)}</span><button type="button" className="button button-outline button-small" disabled={eventPage >= Math.ceil(eventTotal / pageSize)} onClick={() => setEventPage((page) => page + 1)}>Older</button></div></div>}
      </section>

      <form className="note-composer surface-card" onSubmit={submitNote}><span className="note-composer-icon"><Icon name="items" size={18} /></span><div className="note-composer-field"><label htmlFor="item-note">Leave a note for the next person</label><textarea id="item-note" value={note} onChange={(event) => setNote(event.target.value)} rows="2" maxLength="2000" placeholder="For example: This item is stored on the upper shelf." /></div><button className="button button-green" type="submit" disabled={savingNote || !note.trim()}>{savingNote ? 'Adding…' : 'Add note'}</button></form>
    </div>
  )
}
