import { useState } from 'react'
import { downloadStockCsv, getLowStockAlerts, importItemsCsv, importReceiptsCsv } from '../api'
import Icon from './Icon'
import { useToast } from './ToastContext'

const ITEM_TEMPLATE = [['sku', 'name', 'category', 'unit_of_measure', 'reorder_level', 'description']]
const RECEIPT_TEMPLATE = [['sku', 'location', 'quantity', 'unit_of_measure']]
const MAX_FILE_BYTES = 1024 * 1024

function newBatchId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16)
    return (char === 'x' ? random : (random & 0x3) | 0x8).toString(16)
  })
}

function downloadText(filename, content, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function escapeCell(value) {
  let text = String(value ?? '')
  if (/^[\s]*[=+@-]/.test(text) || /^[\t\r]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}

function downloadFailedRows(result, type) {
  const failed = result.results.filter((row) => row.status === 'failed')
  if (!failed.length) return
  const widestRow = Math.max(result.headers.length, ...failed.map((row) => row.values.length))
  const headers = [...result.headers]
  while (headers.length < widestRow) headers.push(`Extra column ${headers.length - result.headers.length + 1}`)
  const rows = [
    [...headers, 'import_error'],
    ...failed.map((row) => [...Array.from({ length: widestRow }, (_, index) => row.values[index] ?? ''), row.message]),
  ]
  const content = `\uFEFF${rows.map((row) => row.map(escapeCell).join(',')).join('\r\n')}\r\n`
  downloadText(`${type}-failed-rows.csv`, content)
}

function DownloadLink({ filename, rows, children }) {
  const content = `\uFEFF${rows.map((row) => row.map(escapeCell).join(',')).join('\r\n')}\r\n`
  return <button className="bulk-template-link" type="button" onClick={() => downloadText(filename, content)}><Icon name="download" size={14} />{children}</button>
}

function ImportReport({ result, type }) {
  if (!result) return null
  const { summary } = result
  return (
    <section className="bulk-report" aria-live="polite">
      <div className="bulk-report-heading"><div><span className="eyebrow">IMPORT REPORT</span><h3>{summary.failed ? 'Some rows need attention' : 'Import complete'}</h3></div>{summary.failed > 0 && <button className="button button-outline button-small" type="button" onClick={() => downloadFailedRows(result, type)}><Icon name="download" size={14} />Failed rows</button>}</div>
      <div className="bulk-report-counts"><span className="bulk-count-good">{summary.imported} imported</span>{summary.skipped > 0 && <span>{summary.skipped} already recorded</span>}{summary.failed > 0 && <span className="bulk-count-failed">{summary.failed} need correction</span>}</div>
      {result.categoriesCreated?.length > 0 && <p className="bulk-categories-created"><Icon name="check" size={14} /><span><strong>{result.categoriesCreated.length} new categor{result.categoriesCreated.length === 1 ? 'y' : 'ies'} added:</strong> {result.categoriesCreated.slice(0, 5).join(', ')}{result.categoriesCreated.length > 5 ? ` and ${result.categoriesCreated.length - 5} more` : ''}</span></p>}
      <div className="bulk-report-list" role="list" aria-label="Per-row import results">{result.results.map((row) => (
        <div className="bulk-report-row" role="listitem" key={`${row.row}-${row.status}`}>
          <span className={`bulk-row-status bulk-row-${row.status}`}>{row.status === 'imported' ? 'Done' : row.status === 'skipped' ? 'Saved' : 'Fix'}</span>
          <strong>Row {row.row}</strong><span>{row.message}</span>
        </div>
      ))}</div>
      {summary.failed > 0 && <p className="bulk-report-note">Download failed rows, correct the marked data, then select that file. Already recorded receipts are protected from duplicates.</p>}
      {!summary.failed && summary.skipped > 0 && <p className="bulk-report-note">Already recorded rows were safely skipped. No stock was added twice.</p>}
    </section>
  )
}

export default function BulkInventoryModal({ manager, onClose, onImported }) {
  const toast = useToast()
  const [tab, setTab] = useState(manager ? 'items' : 'receipts')
  const [file, setFile] = useState(null)
  const [batchId, setBatchId] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function chooseFile(event) {
    const selected = event.target.files?.[0]
    event.target.value = ''
    setError('')
    setResult(null)
    if (!selected) return
    if (!selected.name.toLowerCase().endsWith('.csv')) {
      setFile(null)
      setError('Choose a .csv file.')
      return
    }
    if (selected.size > MAX_FILE_BYTES) {
      setFile(null)
      setError('This file is larger than 1 MB. Split it into smaller CSV files.')
      return
    }
    try {
      const csv = await selected.text()
      if (!csv.trim()) throw new Error('The file is empty.')
      setFile({ name: selected.name, csv })
      setBatchId(tab === 'receipts' ? newBatchId() : '')
    } catch (readError) {
      setFile(null)
      setError(readError.message || 'The file could not be read.')
    }
  }

  async function submitImport(event) {
    event.preventDefault()
    if (!file || busy) return
    setBusy(true)
    setError('')
    try {
      const nextResult = tab === 'items'
        ? await importItemsCsv(file.csv)
        : await importReceiptsCsv(file.csv, batchId)
      setResult(nextResult)
      if (nextResult.summary.imported > 0) {
        const label = tab === 'items' ? 'item' : 'receipt'
        const noun = nextResult.summary.imported === 1 ? label : `${label}s`
        toast(`${nextResult.summary.imported} ${noun} imported successfully.`)
      } else if (nextResult.summary.failed === 0 && nextResult.summary.skipped > 0) {
        toast('Import checked. All submitted rows were already recorded.', 'info')
      }
      if (nextResult.summary.imported > 0) {
        onImported?.()
        if (receiptTab && manager) {
          getLowStockAlerts().then((alerts) => window.dispatchEvent(new CustomEvent('stockroom-alert-count', { detail: alerts }))).catch(() => {})
        }
      }
    } catch (requestError) {
      setError(requestError.message || 'The import could not be completed.')
    } finally {
      setBusy(false)
    }
  }

  async function exportStock() {
    setBusy(true)
    setError('')
    try {
      const blob = await downloadStockCsv()
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'stock-position.csv'
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast('Stock CSV downloaded.')
    } catch (requestError) {
      setError(requestError.message || 'The stock export could not be downloaded.')
    } finally {
      setBusy(false)
    }
  }

  const receiptTab = tab === 'receipts'
  const template = receiptTab ? RECEIPT_TEMPLATE : ITEM_TEMPLATE
  const templateName = receiptTab ? 'stock-receipts-template.csv' : 'items-template.csv'

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && !busy && onClose()}>
      <section className="form-modal bulk-inventory-modal" role="dialog" aria-modal="true" aria-labelledby="bulk-title">
        <div className="modal-heading"><div><span className="eyebrow">SAVE TIME, KEEP A CLEAR RECORD</span><h2 id="bulk-title">Bulk inventory tools</h2></div><button type="button" className="icon-button" onClick={onClose} disabled={busy} aria-label="Close"><Icon name="close" /></button></div>
        <p className="modal-intro">Use a simple CSV for setup or receiving. Every receipt still becomes a normal, traceable stock movement.</p>
        <div className="bulk-tabs" role="tablist" aria-label="Bulk inventory tools">
          {manager && <button type="button" role="tab" aria-selected={tab === 'items'} className={tab === 'items' ? 'active' : ''} onClick={() => { setTab('items'); setFile(null); setResult(null); setError('') }}>Import items</button>}
          <button type="button" role="tab" aria-selected={tab === 'receipts'} className={tab === 'receipts' ? 'active' : ''} onClick={() => { setTab('receipts'); setFile(null); setResult(null); setError('') }}>Import receipts</button>
          {manager && <button type="button" role="tab" aria-selected={tab === 'export'} className={tab === 'export' ? 'active' : ''} onClick={() => { setTab('export'); setFile(null); setResult(null); setError('') }}>Export stock</button>}
        </div>

        {tab === 'export' ? <section className="bulk-export-panel"><span className="bulk-feature-icon"><Icon name="download" size={20} /></span><div><h3>Current stock by location</h3><p>Download one row for every item at every location, including zero balances and archived items. This snapshot does not change stock.</p><button className="button button-green" type="button" onClick={exportStock} disabled={busy}><Icon name="download" size={15} />{busy ? 'Preparing…' : 'Download stock CSV'}</button></div></section> : <>
          <div className="bulk-import-guidance">
            {receiptTab ? <><strong>Receive stock in a batch</strong><p>Use the item SKU and location name exactly as shown in Stockroom. The unit is checked against the item to catch quantity mistakes. Staff can import receipts only for their assigned locations.</p><span>Required columns: <code>sku</code>, <code>location</code>, <code>quantity</code>, <code>unit_of_measure</code></span></>
              : <><strong>Bring your catalog in once</strong><p>New category names are created when their first valid item is imported, so check spelling. Existing SKUs are reported as errors; their details are never silently overwritten.</p><span>Required columns: <code>sku</code>, <code>name</code>, <code>category</code>, <code>unit_of_measure</code>, <code>reorder_level</code></span></>}
            <DownloadLink filename={templateName} rows={template}>Download blank template</DownloadLink>
          </div>
          <form className="bulk-upload-form" onSubmit={submitImport}>
            <label className="bulk-file-picker"><span className="bulk-feature-icon"><Icon name="items" size={20} /></span><span><strong>{file?.name ?? 'Choose a CSV file'}</strong><small>{file ? `${(new TextEncoder().encode(file.csv).length / 1024).toFixed(1)} KB · ready to import` : 'Up to 1 MB and 500 data rows'}</small></span><input type="file" accept=".csv,text/csv" onChange={chooseFile} disabled={busy} /></label>
            <button className="button button-green" type="submit" disabled={!file || busy}><Icon name="upload" size={15} />{busy ? 'Working through rows…' : receiptTab && batchId ? 'Import receipts' : 'Import items'}</button>
          </form>
        </>}
        {error && <div className="inline-alert error-message" role="alert">{error}</div>}
        {result && <ImportReport result={result} type={receiptTab ? 'receipts' : 'items'} />}
      </section>
    </div>
  )
}
