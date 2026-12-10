import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useOutletContext } from 'react-router'
import { getItemDetails, getItemStock, getItems, getLocations, getLowStockAlerts, recordMovement } from '../api'
import Icon from '../components/Icon'
import { useToast } from '../components/ToastContext'

const PAGE_SIZE = 20
const movementChoices = [
  { kind: 'RECEIPT', title: 'Receive', detail: 'A delivery or return came in.', icon: 'plus' },
  { kind: 'ISSUE', title: 'Use', detail: 'Stock was consumed or handed out.', icon: 'items' },
  { kind: 'TRANSFER', title: 'Move', detail: 'Send stock from one place to another.', icon: 'movement' },
  { kind: 'ADJUSTMENT', title: 'Adjust', detail: 'Correct a physical count. Manager only.', icon: 'check', managerOnly: true },
]

function RemotePicker({ label, placeholder, selected, onSelect, fetchPage, emptyText, excludeId }) {
  const rootRef = useRef(null)
  const searchRef = useRef(null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  const requestId = useRef(0)

  const loadPage = useCallback(async (requestedPage, append = false) => {
    const currentRequest = ++requestId.current
    setLoading(true)
    setError('')
    try {
      const result = await fetchPage({ search: query.trim(), page: requestedPage, pageSize: PAGE_SIZE })
      if (requestId.current !== currentRequest) return
      const nextResults = result.items ?? result.locations ?? []
      setResults((current) => append ? [...current, ...nextResults] : nextResults)
      setTotal(Number(result.total ?? nextResults.length))
      setPage(requestedPage)
    } catch (requestError) {
      if (requestId.current === currentRequest) setError(requestError.message || 'Could not search right now.')
    } finally {
      if (requestId.current === currentRequest) setLoading(false)
    }
  }, [fetchPage, query])

  useEffect(() => {
    requestId.current += 1
    if (selected || !open) {
      setResults([])
      return undefined
    }
    const timer = window.setTimeout(() => loadPage(1), query.trim() ? 220 : 0)
    return () => {
      window.clearTimeout(timer)
      requestId.current += 1
    }
  }, [query, selected, open, loadPage])

  useEffect(() => {
    if (!open || selected) return undefined
    const closeOnOutsideClick = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false)
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open, selected])

  useEffect(() => {
    if (open && !selected) searchRef.current?.focus()
  }, [open, selected])

  const visibleResults = results.filter((option) => option.id !== excludeId)
  const hasMore = page * PAGE_SIZE < total

  if (selected) return (
    <div className="remote-picker" ref={rootRef}>
      <span className="remote-picker-label">{label}</span>
      <div className="picker-selected">
        <span className="picker-selected-icon"><Icon name={selected.category ? 'package' : 'pin'} size={17} /></span>
        <span className="picker-selected-copy"><strong>{selected.name}</strong><small>{selected.sku ? `${selected.sku} · ` : ''}{selected.category?.name ? `${selected.category.name} · ` : ''}{selected.unitOfMeasure || 'Location selected'}</small></span>
        <button className="picker-change" type="button" onClick={() => { onSelect(null); setQuery(''); setOpen(true) }}>Change</button>
      </div>
    </div>
  )

  return (
    <div className="remote-picker" ref={rootRef}>
      <span className="remote-picker-label">{label}</span>
      <button className="remote-picker-trigger" type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((current) => !current)}><Icon name={label.toLowerCase().includes('item') ? 'package' : 'pin'} size={17} /><span>{placeholder}</span><Icon name="chevron" size={16} /></button>
      {open && <div className="remote-picker-menu">
        <div className="remote-picker-search"><Icon name="search" size={16} /><input ref={searchRef} type="search" autoComplete="off" value={query} placeholder={`Search ${label.toLowerCase()}…`} onChange={(event) => setQuery(event.target.value)} />{loading && <span className="picker-spinner" aria-label="Searching" />}</div>
        <div className="remote-picker-results" role="listbox" aria-label={`${label} options`}>
        {error ? <p className="picker-state picker-error" role="alert">{error}</p>
          : visibleResults.length || (hasMore && results.length) ? <>
            {visibleResults.map((option) => <button className="picker-option" type="button" role="option" aria-selected="false" key={option.id} onClick={() => { onSelect(option); setOpen(false); setQuery(''); setResults([]) }}>
              <span className="picker-option-icon"><Icon name={option.category ? 'package' : 'pin'} size={16} /></span><span><strong>{option.name}</strong><small>{option.sku ? `${option.sku} · ` : ''}{option.category?.name ? `${option.category.name} · ` : ''}{option.unitOfMeasure || 'Available location'}</small></span><Icon name="arrow" size={15} />
            </button>)}
            {hasMore && <button className="picker-load-more" type="button" disabled={loading} onClick={() => loadPage(page + 1, true)}>{loading ? 'Loading…' : `Show more (${Math.max(total - page * PAGE_SIZE, 0)} remaining)`}</button>}
          </>
          : loading ? <p className="picker-state">Searching the stockroom…</p>
            : <p className="picker-state">{emptyText}</p>}
        </div>
      </div>}
    </div>
  )
}

export default function MovementPage() {
  const toast = useToast()
  const { user } = useOutletContext()
  const manager = user.role === 'MANAGER'
  const route = useLocation()
  const [kind, setKind] = useState('RECEIPT')
  const [selectedItem, setSelectedItem] = useState(null)
  const [selectedLocation, setSelectedLocation] = useState(null)
  const [sourceLocation, setSourceLocation] = useState(null)
  const [destinationLocation, setDestinationLocation] = useState(null)
  const [quantity, setQuantity] = useState('')
  const [adjustmentDirection, setAdjustmentDirection] = useState('INCREASE')
  const [reason, setReason] = useState('')
  const [stock, setStock] = useState([])
  const [stockLoading, setStockLoading] = useState(false)
  const [stockError, setStockError] = useState('')
  const [itemCount, setItemCount] = useState(null)
  const [locationCount, setLocationCount] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(null)
  const [stockRefresh, setStockRefresh] = useState(0)

  const fetchItems = useCallback((filters) => getItems({ ...filters, sortBy: 'name', sortOrder: 'asc' }), [])
  const fetchLocations = useCallback((filters) => getLocations(filters), [])

  useEffect(() => {
    let live = true
    Promise.all([
      getItems({ page: 1, pageSize: 1 }),
      getLocations({ page: 1, pageSize: 2 }),
      route.state?.itemId ? getItemDetails(route.state.itemId) : Promise.resolve(null),
    ]).then(([itemsResult, locationsResult, selectedResult]) => {
      if (!live) return
      setItemCount(Number(itemsResult.total ?? itemsResult.items.length))
      setLocationCount(Number(locationsResult.total ?? locationsResult.locations.length))
      if (selectedResult?.item && !selectedResult.item.archivedAt) setSelectedItem(selectedResult.item)
    }).catch((requestError) => live && setError(requestError.message))
      .finally(() => live && setLoading(false))
    return () => { live = false }
  }, [route.state?.itemId])

  const relevantLocationIds = kind === 'TRANSFER'
    ? [sourceLocation?.id, destinationLocation?.id].filter(Boolean)
    : [selectedLocation?.id].filter(Boolean)
  const locationKey = relevantLocationIds.join('|')

  useEffect(() => {
    if (!selectedItem || !locationKey) {
      setStock([])
      setStockError('')
      return undefined
    }
    let live = true
    setStockLoading(true)
    setStockError('')
    getItemStock(selectedItem.id, locationKey.split('|'))
      .then((result) => live && setStock(result.stock))
      .catch((requestError) => {
        if (live) { setStock([]); setStockError(requestError.message) }
      })
      .finally(() => live && setStockLoading(false))
    return () => { live = false }
  }, [selectedItem?.id, locationKey, stockRefresh])

  const movementOptions = movementChoices.filter((choice) => !choice.managerOnly || manager)
  const activeLocationIds = kind === 'TRANSFER'
    ? [sourceLocation?.id, destinationLocation?.id].filter(Boolean)
    : [selectedLocation?.id].filter(Boolean)
  const chosenBalances = activeLocationIds.map((id) => ({
    location: [selectedLocation, sourceLocation, destinationLocation].find((entry) => entry?.id === id),
    balance: stock.find((entry) => entry.id === id),
  })).filter((entry) => entry.location)
  const sourceBalance = stock.find((entry) => entry.id === (kind === 'TRANSFER' ? sourceLocation?.id : selectedLocation?.id))
  const reducesStock = kind === 'ISSUE' || kind === 'TRANSFER' || (kind === 'ADJUSTMENT' && adjustmentDirection === 'DECREASE')
  const insufficientStock = reducesStock && sourceBalance && Number(quantity) > Number(sourceBalance.quantity)
  const canSubmit = selectedItem && !selectedItem.archivedAt && quantity && Number(quantity) > 0
    && (kind === 'TRANSFER' ? sourceLocation && destinationLocation && sourceLocation.id !== destinationLocation.id : selectedLocation)
    && (kind !== 'ADJUSTMENT' || reason.trim())

  async function handleSubmit(event) {
    event.preventDefault()
    if (!canSubmit || saving) return
    setSaving(true)
    setError('')
    setSuccess(null)
    const payload = { kind, itemId: selectedItem.id, quantity }
    if (kind === 'TRANSFER') Object.assign(payload, { sourceLocationId: sourceLocation.id, destinationLocationId: destinationLocation.id })
    else payload.locationId = selectedLocation.id
    if (kind === 'ADJUSTMENT') Object.assign(payload, { adjustmentDirection, reason: reason.trim() })

    try {
      const result = await recordMovement(payload)
      setQuantity('')
      setReason('')
      setSuccess(result.movement)
      toast('Stock movement recorded successfully.')
      setStockRefresh((current) => current + 1)
      if (manager) getLowStockAlerts().then((alertResult) => window.dispatchEvent(new CustomEvent('stockroom-alert-count', { detail: alertResult }))).catch(() => {})
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <div className="table-loading"><span className="loading-orb" /><span>Getting your stockroom ready…</span></div>

  if (itemCount === null || locationCount === null) return <div className="page-stack movement-page"><div className="page-heading-row"><div><span className="eyebrow">STOCK MOVEMENT</span><h1>Record a stock change</h1><p>We couldn’t load the item and location lists yet.</p></div></div>{error && <div className="inline-alert error-message" role="alert">{error}</div>}<button className="button button-outline" type="button" onClick={() => window.location.reload()}><Icon name="restore" size={15} />Try again</button></div>

  if (!itemCount || !locationCount) {
    const hasItems = itemCount > 0
    const hasLocations = locationCount > 0
    return <div className="page-stack movement-page"><div className="page-heading-row"><div><span className="eyebrow">STOCK MOVEMENT</span><h1>Record stock</h1><p>Choose what happened. Stockroom will keep the ledger and balances in sync.</p></div></div><section className="surface-card movement-empty-state"><span className="empty-icon"><Icon name="movement" size={24} /></span><h2>{!hasItems ? 'The catalog needs its first item' : 'No work location is assigned yet'}</h2><p>{manager ? 'Set up the missing part of your stockroom before recording the first movement.' : 'Ask your manager to add an item or assign you to a location.'}</p>{manager && <Link className="button button-green" to={!hasLocations ? '/dashboard/locations' : '/dashboard/items?new=1'}>{!hasLocations ? 'Add a location' : 'Add an item'}<Icon name="arrow" size={15} /></Link>}</section></div>
  }

  return (
    <div className="page-stack movement-page movement-workbench">
      <div className="page-heading-row movement-page-heading"><div><span className="eyebrow">STOCK MOVEMENT · {manager ? 'MANAGER WORKSPACE' : 'STAFF WORKSPACE'}</span><h1>Record a stock change</h1><p>Pick the action first. We’ll guide you through the few details needed and save one traceable entry.</p></div><Link className="movement-history-link" to={selectedItem ? `/dashboard/items/${selectedItem.id}` : '/dashboard/items'}><Icon name="clock" size={16} />{selectedItem ? 'Item history' : 'Browse catalog'}<Icon name="arrow" size={14} /></Link></div>

      {error && <div className="inline-alert error-message" role="alert">{error}</div>}
      {success && <div className="movement-success movement-success-wide" role="status"><span className="success-check"><Icon name="check" size={18} /></span><div><strong>Movement saved to the ledger.</strong><span>{formatSuccess(success, selectedItem)}</span></div><Link to={`/dashboard/items/${selectedItem.id}`} className="text-arrow">View history<Icon name="arrow" size={15} /></Link></div>}

      <section className="movement-operation-panel" aria-labelledby="operation-title">
        <div className="movement-panel-heading"><div><span className="eyebrow">STEP 1 · CHOOSE THE CHANGE</span><h2 id="operation-title">What happened to the stock?</h2></div><span className="server-record-note"><Icon name="check" size={14} />Saved by the server</span></div>
        <div className={`movement-choice-grid movement-choice-grid-${movementOptions.length}`} role="group" aria-label="Type of stock movement">
          {movementOptions.map((choice) => <button key={choice.kind} className={`movement-choice${kind === choice.kind ? ' selected' : ''}`} type="button" onClick={() => { setKind(choice.kind); setSuccess(null); setError('') }} aria-pressed={kind === choice.kind}>
            <span className="movement-choice-icon"><Icon name={choice.icon} size={18} /></span><span className="movement-choice-copy"><strong>{choice.title}</strong><small>{choice.detail}</small></span><span className="movement-choice-indicator">{kind === choice.kind ? <Icon name="check" size={15} /> : '→'}</span>
          </button>)}
        </div>
      </section>

      <form className="movement-workbench-grid" onSubmit={handleSubmit}>
        <section className="surface-card movement-entry-card">
          <div className="movement-panel-heading"><div><span className="eyebrow">STEP 2 · TELL US THE DETAILS</span><h2>{operationTitle(kind)}</h2><p>{operationDescription(kind)}</p></div><span className="movement-step-badge">02</span></div>

          <div className="movement-entry-fields">
            <RemotePicker label="Item" placeholder="Select an item" selected={selectedItem} onSelect={(item) => { setSelectedItem(item); setStock([]); setSuccess(null); setError('') }} fetchPage={fetchItems} emptyText="No active item matches that search." />

            {kind === 'TRANSFER' ? <div className="movement-route-fields">
              <RemotePicker label="From location" placeholder="Select source" selected={sourceLocation} onSelect={(place) => { setSourceLocation(place); if (place?.id === destinationLocation?.id) setDestinationLocation(null) }} fetchPage={fetchLocations} emptyText="No assigned location matches." />
              <span className="movement-route-arrow" aria-hidden="true"><Icon name="arrow" size={18} /></span>
              <RemotePicker label="To location" placeholder="Select destination" selected={destinationLocation} onSelect={setDestinationLocation} fetchPage={fetchLocations} emptyText="No assigned location matches." excludeId={sourceLocation?.id} />
            </div> : <RemotePicker label="Location" placeholder="Select a location" selected={selectedLocation} onSelect={setSelectedLocation} fetchPage={fetchLocations} emptyText="No assigned location matches." />}

            {kind === 'ADJUSTMENT' && <div className="adjustment-detail-panel"><div><span className="eyebrow">MANAGER COUNT CORRECTION</span><strong>Record the counted difference</strong><small>This records only the difference from the current balance.</small></div><label className="remote-picker-label" htmlFor="adjustment-direction">Count is<select id="adjustment-direction" value={adjustmentDirection} onChange={(event) => setAdjustmentDirection(event.target.value)}><option value="INCREASE">Higher than recorded</option><option value="DECREASE">Lower than recorded</option></select></label></div>}

            <div className="movement-quantity-section">
              <div><label className="remote-picker-label" htmlFor="movement-quantity">How many {selectedItem?.unitOfMeasure || 'units'}?</label><p>Use the unit shown on the selected item. Fractions are allowed up to three decimal places.</p></div>
              <div className="movement-quantity-control"><button type="button" aria-label="Decrease quantity" disabled={!quantity || Number(quantity) <= 0.001} onClick={() => setQuantity((current) => String(Math.max(0, Number((Number(current || 0) - 1).toFixed(3)))))}>-</button><input id="movement-quantity" type="number" min="0.001" step="0.001" inputMode="decimal" value={quantity} onChange={(event) => setQuantity(event.target.value)} placeholder="0" required /><span>{selectedItem?.unitOfMeasure || 'units'}</span><button type="button" aria-label="Increase quantity" onClick={() => setQuantity((current) => String(Number((Number(current || 0) + 1).toFixed(3))))}>+</button></div>
              {sourceBalance && <small className={`movement-availability${insufficientStock ? ' is-insufficient' : ''}`}><Icon name={insufficientStock ? 'alert' : 'check'} size={14} />{insufficientStock ? `Only ${formatQuantity(sourceBalance.quantity)} ${selectedItem.unitOfMeasure} are available here.` : `${formatQuantity(sourceBalance.quantity)} ${selectedItem?.unitOfMeasure} available at ${kind === 'TRANSFER' ? sourceLocation?.name : selectedLocation?.name}.`}</small>}
              {stockLoading && <small className="movement-availability"><span className="picker-spinner" />Checking the selected location’s current balance…</small>}
              {stockError && <small className="movement-stock-error">Could not load the balance preview. The server will still validate stock before saving.</small>}
            </div>

            {kind === 'ADJUSTMENT' && <label className="remote-picker reason-field" htmlFor="movement-reason"><span className="remote-picker-label">Why is the count different?</span><textarea id="movement-reason" value={reason} onChange={(event) => setReason(event.target.value)} maxLength="500" rows="3" placeholder="For example: physical shelf count after the weekly check" required /><small>This reason stays in the stock history.</small></label>}
          </div>

          <div className="movement-confirmation"><span className="confirmation-mark"><Icon name="check" size={16} /></span><p>{previewSentence(kind, quantity, selectedItem, selectedLocation, sourceLocation, destinationLocation, adjustmentDirection)}</p></div>
          <div className="movement-form-footer"><span><Icon name="clock" size={15} />This action creates a permanent stock movement.</span><button className="button button-green movement-confirm-button" type="submit" disabled={saving || !canSubmit || Boolean(insufficientStock) || stockLoading}>{saving ? 'Recording…' : confirmLabel(kind)}<Icon name="arrow" size={16} /></button></div>
          {insufficientStock && <p className="movement-server-reminder">The requested amount is above the displayed balance. Reduce it before continuing.</p>}
        </section>

        <aside className="movement-context-rail">
          <section className="surface-card movement-balance-card">
            <div className="movement-context-heading"><span className="movement-context-icon"><Icon name="package" size={17} /></span><div><span className="eyebrow">LIVE BALANCE PREVIEW</span><h2>{selectedItem?.name || 'Choose an item'}</h2></div></div>
            {selectedItem ? <><p className="movement-item-meta">SKU {selectedItem.sku} · {selectedItem.category?.name || 'Inventory item'}</p><div className="movement-balance-list">
              {chosenBalances.length ? chosenBalances.map(({ location: place, balance }) => <div className="movement-balance-row" key={place.id}><span><Icon name="pin" size={14} />{place.name}</span>{stockLoading ? <span className="balance-loading">Checking…</span> : balance ? <strong className={Number(balance.quantity) < Number(balance.reorderLevel) && Number(balance.reorderLevel) > 0 ? 'balance-low' : ''}>{formatQuantity(balance.quantity)} <small>{selectedItem.unitOfMeasure}</small><em>{Number(balance.reorderLevel) > 0 && Number(balance.quantity) < Number(balance.reorderLevel) ? 'Below reorder' : `Reorder at ${formatQuantity(balance.reorderLevel)}`}</em></strong> : <strong>— <small>{selectedItem.unitOfMeasure}</small></strong>}</div>) : <p className="movement-context-hint">Select a location to see its balance and reorder point.</p>}
            </div><div className="movement-reorder-note">Default reorder point: <strong>{formatQuantity(selectedItem.reorderLevel)} {selectedItem.unitOfMeasure}</strong></div></> : <div className="movement-context-hint">Search the catalog by item name or SKU. Results are fetched from the server as you type.</div>}
            {selectedItem && <Link to={`/dashboard/items/${selectedItem.id}`} className="movement-history-link movement-card-history"><Icon name="clock" size={15} />Open item history<Icon name="arrow" size={14} /></Link>}
          </section>
          <section className="movement-rule-card"><span className="movement-rule-icon"><Icon name="check" size={17} /></span><div><strong>{kind === 'TRANSFER' ? 'Both places update together.' : kind === 'ADJUSTMENT' ? 'A correction never hides the reason.' : 'Stock changes stay traceable.'}</strong><p>{kind === 'TRANSFER' ? 'One server-side transaction records the stock leaving and arriving.' : kind === 'ADJUSTMENT' ? 'Only managers can adjust, and the reason is saved with the movement.' : 'The server checks permissions and available stock before recording the change.'}</p></div></section>
        </aside>
      </form>
    </div>
  )
}

function operationTitle(kind) {
  return ({ RECEIPT: 'Record incoming stock', ISSUE: 'Record stock that was used', TRANSFER: 'Move stock to another place', ADJUSTMENT: 'Correct the recorded count' })[kind]
}

function operationDescription(kind) {
  return ({ RECEIPT: 'Add a delivery or return to one location.', ISSUE: 'Record what left a location during normal work.', TRANSFER: 'Choose the source and destination. The balances change together.', ADJUSTMENT: 'Enter the counted difference and explain why it changed.' })[kind]
}

function confirmLabel(kind) {
  return ({ RECEIPT: 'Record receipt', ISSUE: 'Record usage', TRANSFER: 'Confirm transfer', ADJUSTMENT: 'Save adjustment' })[kind]
}

function formatQuantity(value) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(Number(value))
}

function previewSentence(kind, quantity, item, location, source, destination, direction) {
  const amount = quantity || '—'
  const unit = item?.unitOfMeasure || 'units'
  const place = location?.name || 'the selected location'
  if (kind === 'RECEIPT') return `${amount} ${unit} will be added at ${place}.`
  if (kind === 'ISSUE') return `${amount} ${unit} will be recorded as used at ${place}.`
  if (kind === 'TRANSFER') return `${amount} ${unit} will leave ${source?.name || 'the source'} and arrive at ${destination?.name || 'the destination'} together.`
  return `${amount} ${unit} will ${direction === 'INCREASE' ? 'increase' : 'reduce'} the recorded count at ${place}.`
}

function formatSuccess(movement, item) {
  const unit = item?.unitOfMeasure || 'units'
  const quantity = formatQuantity(movement.quantity)
  if (movement.kind === 'TRANSFER') return `${quantity} ${unit} moved from ${movement.sourceLocation.name} to ${movement.destinationLocation.name}. Both balances were updated together.`
  const location = movement.location?.name || 'the location'
  return `${quantity} ${unit} ${movement.kind === 'RECEIPT' ? 'received' : movement.kind === 'ISSUE' ? 'recorded as used' : `${movement.adjustmentDirection === 'INCREASE' ? 'added' : 'reduced'} with a reason`} at ${location}.`
}
