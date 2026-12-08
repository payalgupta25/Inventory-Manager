import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { dismissLowStockAlert, getLowStockAlerts } from '../api'
import Icon from '../components/Icon'

function quantity(value) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(Number(value))
}

export default function AlertsPage() {
  const [alerts, setAlerts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [savingKey, setSavingKey] = useState('')
  const [notice, setNotice] = useState('')

  const loadAlerts = useCallback(async () => {
    setError('')
    try {
      const result = await getLowStockAlerts()
      setAlerts(result.alerts)
      window.dispatchEvent(new CustomEvent('stockroom-alert-count', { detail: result }))
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadAlerts()
    const timer = window.setInterval(loadAlerts, 60_000)
    return () => window.clearInterval(timer)
  }, [loadAlerts])

  async function dismiss(alert) {
    const key = `${alert.itemId}:${alert.locationId}`
    setSavingKey(key)
    setError('')
    setNotice('')
    try {
      await dismissLowStockAlert(alert.itemId, alert.locationId)
      setAlerts((current) => current.filter((entry) => `${entry.itemId}:${entry.locationId}` !== key))
      window.dispatchEvent(new CustomEvent('stockroom-alert-count', { detail: Math.max(0, alerts.length - 1) }))
      setNotice(`${alert.itemName} at ${alert.locationName} was dismissed. It will appear again if the location recovers and later falls below its reorder point.`)
    } catch (requestError) {
      setError(requestError.message)
      await loadAlerts()
    } finally {
      setSavingKey('')
    }
  }

  return (
    <div className="page-stack alerts-page">
      <div className="page-heading-row">
        <div><span className="eyebrow">MANAGER ATTENTION</span><h1>Low stock alerts</h1><p>See which items need attention at each location.</p></div>
        <button className="button button-outline button-small" type="button" onClick={loadAlerts} disabled={loading}><Icon name="restore" size={15} />Refresh</button>
      </div>
      {notice && <div className="inline-alert success-message" role="status"><Icon name="check" size={16} />{notice}</div>}
      {error && <div className="inline-alert error-message" role="alert">{error}</div>}

      <section className="surface-card alerts-card" aria-live="polite">
        <div className="section-heading"><div><span className="eyebrow">CURRENTLY BELOW REORDER POINT</span><h2>{loading ? 'Checking stock…' : `${alerts.length} ${alerts.length === 1 ? 'alert' : 'alerts'}`}</h2></div><span className="alert-count-icon"><Icon name="bell" size={18} /></span></div>
        {loading ? <div className="table-loading compact"><span className="loading-orb" /><span>Checking each location…</span></div>
          : error ? <div className="quiet-empty">We couldn’t check the stock levels. Use Refresh to try again.</div>
          : alerts.length ? <div className="low-stock-alert-list">{alerts.map((alert) => {
            const key = `${alert.itemId}:${alert.locationId}`
            return <article className="low-stock-alert" key={key}>
              <span className="low-stock-alert-icon"><Icon name="alert" size={19} /></span>
              <div className="low-stock-alert-main"><div className="low-stock-alert-title"><strong>{alert.itemName}</strong><span>{alert.locationName}</span></div><small>SKU {alert.sku} · Reorder at {quantity(alert.reorderLevel)} {alert.unitOfMeasure}</small></div>
              <div className="low-stock-alert-quantity"><strong>{quantity(alert.quantity)}</strong><span>{alert.unitOfMeasure} left</span></div>
              <div className="low-stock-alert-actions"><Link className="text-arrow" to={`/dashboard/items/${alert.itemId}`}>View item<Icon name="arrow" size={14} /></Link><button className="button button-outline button-small" type="button" disabled={savingKey === key} onClick={() => dismiss(alert)}>{savingKey === key ? 'Dismissing…' : 'Dismiss'}</button></div>
            </article>
          })}</div>
            : <div className="alerts-empty"><span className="empty-icon"><Icon name="check" size={23} /></span><h3>Everything is above its reorder point</h3><p>When a location runs low, its alert will show up here.</p><Link className="text-arrow" to="/dashboard/items">Review items<Icon name="arrow" size={14} /></Link></div>}
      </section>
      <p className="alerts-footnote">Quantities are calculated from the stock movement record. Dismissing an alert does not change stock.</p>
    </div>
  )
}
