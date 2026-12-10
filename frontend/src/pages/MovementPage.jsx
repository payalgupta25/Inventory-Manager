import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useOutletContext } from 'react-router'
import { getItemStock, getItems, getLocations, getLowStockAlerts, recordMovement } from '../api'
import Icon from '../components/Icon'
import { useToast } from '../components/ToastContext'

const movementChoices = [
  { kind: 'RECEIPT', label: 'Stock arrived', short: 'Receive', detail: 'A delivery came in', icon: 'plus' },
  { kind: 'ISSUE', label: 'Stock was used', short: 'Use', detail: 'Items left this location', icon: 'items' },
  { kind: 'TRANSFER', label: 'Move between places', short: 'Move', detail: 'Send stock elsewhere', icon: 'movement' },
]

export default function MovementPage() {
  const toast = useToast()
  const { user } = useOutletContext()
  const manager = user.role === 'MANAGER'
  const location = useLocation()
  const [items, setItems] = useState([])
  const [locations, setLocations] = useState([])
  const [kind, setKind] = useState('RECEIPT')
  const [itemId, setItemId] = useState(location.state?.itemId ?? '')
  const [quantity, setQuantity] = useState('')
  const [locationId, setLocationId] = useState('')
  const [sourceLocationId, setSourceLocationId] = useState('')
  const [destinationLocationId, setDestinationLocationId] = useState('')
  const [adjustmentDirection, setAdjustmentDirection] = useState('INCREASE')
  const [reason, setReason] = useState('')
  const [stock, setStock] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(null)

  useEffect(() => {
    let live = true
    Promise.all([getItems({ page: 1, pageSize: 100 }), getLocations()])
      .then(([itemResult, locationResult]) => {
        if (!live) return
        setItems(itemResult.items.filter((item) => !item.archivedAt))
        setLocations(locationResult.locations)
      })
      .catch((requestError) => live && setError(requestError.message))
      .finally(() => live && setLoading(false))
    return () => { live = false }
  }, [])

  useEffect(() => {
    if (!locationId && locations[0] && kind !== 'TRANSFER') setLocationId(locations[0].id)
    if (!sourceLocationId && locations[0]) setSourceLocationId(locations[0].id)
    if (!destinationLocationId && locations.length > 1) setDestinationLocationId(locations[1].id)
  }, [locations, kind, locationId, sourceLocationId, destinationLocationId])

  useEffect(() => {
    if (!itemId) { setStock([]); return }
    let live = true
    getItemStock(itemId).then((result) => live && setStock(result.stock)).catch(() => live && setStock([]))
    return () => { live = false }
  }, [itemId])

  const selectedItem = items.find((item) => item.id === itemId)
  const sourceBalance = useMemo(() => stock.find((entry) => entry.id === (kind === 'TRANSFER' ? sourceLocationId : locationId))?.quantity, [stock, kind, sourceLocationId, locationId])
  const movementOptions = manager
    ? [...movementChoices, { kind: 'ADJUSTMENT', label: 'Correct a count', short: 'Adjust', detail: 'Record a counted difference', icon: 'check' }]
    : movementChoices

  async function handleSubmit(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setSuccess(null)
    const payload = { kind, itemId, quantity }
    if (kind === 'TRANSFER') Object.assign(payload, { sourceLocationId, destinationLocationId })
    else payload.locationId = locationId
    if (kind === 'ADJUSTMENT') Object.assign(payload, { adjustmentDirection, reason })

    try {
      const result = await recordMovement(payload)
      setQuantity('')
      setReason('')
      setSuccess(result)
      toast('Stock movement recorded successfully.')
      const updatedStock = await getItemStock(itemId)
      setStock(updatedStock.stock)
      if (manager) getLowStockAlerts().then((alertResult) => window.dispatchEvent(new CustomEvent('stockroom-alert-count', { detail: alertResult }))).catch(() => {})
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <div className="table-loading"><span className="loading-orb" /><span>Getting your stockroom ready…</span></div>

  if (!items.length || !locations.length) {
    return <div className="page-stack"><div className="page-heading-row"><div><span className="eyebrow">A QUICK STOCK UPDATE</span><h1>Record stock</h1><p>Tell us what changed. We’ll keep the record.</p></div></div><section className="surface-card empty-state"><span className="empty-icon"><Icon name="movement" size={24} /></span><h2>{!items.length ? 'No active items to move yet' : 'No location is available'}</h2><p>{manager ? 'Add at least one active item and a location before recording stock.' : 'Ask your manager to add items and assign you to a location.'}</p>{manager && <Link className="button button-green" to={!locations.length ? '/dashboard/locations' : '/dashboard/items'}>{!locations.length ? 'Add a location' : 'Add an item'}<Icon name="arrow" size={15} /></Link>}</section></div>
  }

  return (
    <div className="page-stack movement-page">
      <div className="page-heading-row"><div><span className="eyebrow">A QUICK STOCK UPDATE</span><h1>What happened to the stock?</h1><p>Choose the change. We’ll record who made it and update the location totals.</p></div></div>
      {error && <div className="inline-alert error-message" role="alert">{error}</div>}
      {success && <div className="movement-success" role="status"><span className="success-check"><Icon name="check" size={18} /></span><div><strong>Recorded and saved.</strong><span>{formatSuccess(success.movement, selectedItem, locations)}</span></div><Link to={`/dashboard/items/${itemId}`} className="text-arrow">See the history<Icon name="arrow" size={15} /></Link></div>}

      <div className="movement-layout">
        <section className="surface-card movement-form-card">
          <form onSubmit={handleSubmit}>
            <div className="movement-choice-grid" role="group" aria-label="Type of stock movement">
              {movementOptions.map((choice) => {
                const needsTwoLocations = choice.kind === 'TRANSFER' && locations.length < 2
                return <button key={choice.kind} className={`movement-choice${kind === choice.kind ? ' selected' : ''}`} type="button" disabled={needsTwoLocations} onClick={() => { setKind(choice.kind); setSuccess(null); setError('') }} aria-pressed={kind === choice.kind}><span className="movement-choice-icon"><Icon name={choice.icon} size={17} /></span><strong>{choice.short}</strong><small>{needsTwoLocations ? 'Add another location first' : choice.detail}</small></button>
              })}
            </div>

            <div className="form-section-title"><span>01</span><div><strong>Choose the item</strong><small>Pick the item that changed.</small></div></div>
            <label className="field-label">Item<select value={itemId} onChange={(event) => { setItemId(event.target.value); setSuccess(null) }} required><option value="" disabled>Select an item by name or SKU</option>{items.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.sku}</option>)}</select></label>

            <div className="form-section-title"><span>02</span><div><strong>{kind === 'TRANSFER' ? 'Where is it going?' : 'Where did it happen?'}</strong><small>{kind === 'TRANSFER' ? 'Both places update together.' : 'Choose the location for this change.'}</small></div></div>
            {kind === 'TRANSFER' ? <div className="form-two-up"><label className="field-label">From<select value={sourceLocationId} onChange={(event) => setSourceLocationId(event.target.value)} required><option value="" disabled>Choose source</option>{locations.map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}</select></label><label className="field-label">To<select value={destinationLocationId} onChange={(event) => setDestinationLocationId(event.target.value)} required><option value="" disabled>Choose destination</option>{locations.filter((place) => place.id !== sourceLocationId).map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}</select></label></div>
              : <label className="field-label">Location<select value={locationId} onChange={(event) => setLocationId(event.target.value)} required><option value="" disabled>Choose a location</option>{locations.map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}</select></label>}

            <div className="form-section-title"><span>03</span><div><strong>How much changed?</strong><small>Use the unit shown for the item.</small></div></div>
            <label className="field-label quantity-label">Quantity<div className="quantity-input-wrap"><input type="number" min="0.001" step="0.001" inputMode="decimal" value={quantity} onChange={(event) => setQuantity(event.target.value)} placeholder="0" required /><span>{selectedItem?.unitOfMeasure || 'units'}</span></div>{sourceBalance !== undefined && <small className="field-helper">Available here: {formatQuantity(sourceBalance)} {selectedItem?.unitOfMeasure}</small>}</label>

            {kind === 'ADJUSTMENT' && <><div className="form-section-title"><span>04</span><div><strong>Explain the correction</strong><small>Adjustments need a reason for the record.</small></div></div><div className="form-two-up"><label className="field-label">Direction<select value={adjustmentDirection} onChange={(event) => setAdjustmentDirection(event.target.value)}><option value="INCREASE">Add to recorded stock</option><option value="DECREASE">Reduce recorded stock</option></select></label><label className="field-label">Reason<input value={reason} onChange={(event) => setReason(event.target.value)} maxLength="500" placeholder="e.g. Shelf count correction" required /></label></div></>}

            <div className="movement-preview"><span className="preview-check"><Icon name="check" size={15} /></span><span>{previewSentence(kind, quantity, selectedItem, locations, locationId, sourceLocationId, destinationLocationId, adjustmentDirection)}</span></div>
            <div className="movement-submit-row"><span><Icon name="clock" size={15} /> This entry becomes part of the permanent record.</span><button className="button button-green" type="submit" disabled={saving || !selectedItem || (kind === 'TRANSFER' && sourceLocationId === destinationLocationId)}>{saving ? 'Saving movement…' : 'Confirm movement'}<Icon name="arrow" size={16} /></button></div>
          </form>
        </section>

        <aside className="movement-side-rail">
          <section className="surface-card current-stock-card"><span className="eyebrow">CURRENT STOCK</span><h2>{selectedItem?.name || 'Choose an item'}</h2><p>{selectedItem ? `Reorder point · ${formatQuantity(selectedItem.reorderLevel)} ${selectedItem.unitOfMeasure}` : 'Your location balances will appear here.'}</p>{stock.length ? <div className="current-stock-list">{stock.map((place) => <div key={place.id}><span>{place.name}</span><strong>{formatQuantity(place.quantity)} <small>{selectedItem?.unitOfMeasure}</small></strong></div>)}</div> : <div className="stock-awaiting">Select an item to see its current balance by location.</div>}<Link to={itemId ? `/dashboard/items/${itemId}` : '/dashboard/items'} className="text-arrow">Open item history<Icon name="arrow" size={15} /></Link></section>
          <section className="movement-tip"><span className="tip-mark">“</span><p>A transfer is one entry. The stock leaves one place and arrives at the other together.</p><span>THE STOCKROOM RULE</span></section>
        </aside>
      </div>
    </div>
  )
}

function formatQuantity(value) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(Number(value))
}

function previewSentence(kind, quantity, item, locations, locationId, sourceId, destinationId, direction) {
  const amount = quantity || '—'
  const unit = item?.unitOfMeasure || 'units'
  const source = locations.find((entry) => entry.id === sourceId)?.name || 'the selected source'
  const destination = locations.find((entry) => entry.id === destinationId)?.name || 'the selected destination'
  const place = locations.find((entry) => entry.id === locationId)?.name || 'the selected location'
  if (kind === 'RECEIPT') return `${amount} ${unit} will be added at ${place}.`
  if (kind === 'ISSUE') return `${amount} ${unit} will be recorded as used at ${place}.`
  if (kind === 'TRANSFER') return `${amount} ${unit} will leave ${source} and arrive at ${destination} together.`
  return `${amount} ${unit} will ${direction === 'INCREASE' ? 'increase' : 'decrease'} the count at ${place}.`
}

function formatSuccess(movement, item, locations) {
  const unit = item?.unitOfMeasure || 'units'
  const quantity = formatQuantity(movement.quantity)
  if (movement.kind === 'TRANSFER') {
    const from = movement.sourceLocation.name
    const to = movement.destinationLocation.name
    return `${quantity} ${unit} moved from ${from} to ${to}. Both balances were updated together.`
  }
  const location = movement.location?.name || 'the location'
  return `${quantity} ${unit} ${movement.kind === 'RECEIPT' ? 'received' : movement.kind === 'ISSUE' ? 'recorded as used' : `${movement.adjustmentDirection === 'INCREASE' ? 'added' : 'reduced'} with a reason`} at ${location}.`
}
