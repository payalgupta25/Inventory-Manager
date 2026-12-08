import { useEffect, useState } from 'react'
import { Link, useOutletContext, useSearchParams } from 'react-router'
import { archiveItem, createCategory, createItem, getCategories, getItems, restoreItem, updateItem } from '../api'
import Icon from '../components/Icon'
import BulkInventoryModal from '../components/BulkInventoryModal'

const PAGE_SIZE = 12

function ItemForm({ item, categories, onClose, onSaved }) {
  const [form, setForm] = useState({
    sku: item?.sku ?? '',
    name: item?.name ?? '',
    categoryId: item?.categoryId ?? categories[0]?.id ?? '',
    unitOfMeasure: item?.unitOfMeasure ?? 'each',
    reorderLevel: item?.reorderLevel ?? '0',
    description: item?.description ?? '',
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!form.categoryId && categories[0]) setForm((current) => ({ ...current, categoryId: categories[0].id }))
  }, [categories, form.categoryId])

  function setField(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const payload = { ...form, reorderLevel: String(form.reorderLevel) }
      if (item) await updateItem(item.id, payload)
      else await createItem(payload)
      onSaved()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="form-modal" role="dialog" aria-modal="true" aria-labelledby="item-modal-title">
        <div className="modal-heading"><div><span className="eyebrow">ITEM DETAILS</span><h2 id="item-modal-title">{item ? 'Edit item' : 'Add an item'}</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="Close"><Icon name="close" /></button></div>
        <p className="modal-intro">A few details help everyone find the right thing and know when it needs replenishing.</p>
        {error && <div className="inline-alert error-message" role="alert">{error}</div>}
        <form className="editor-form" onSubmit={handleSubmit}>
          <div className="form-two-up">
            <label>Item name<input value={form.name} maxLength="120" onChange={(event) => setField('name', event.target.value)} placeholder="e.g. Packing tape" required /></label>
            <label>SKU<input value={form.sku} maxLength="64" onChange={(event) => setField('sku', event.target.value)} placeholder="e.g. PACK-004" required /></label>
          </div>
          <div className="form-two-up">
            <label>Category<select value={form.categoryId} onChange={(event) => setField('categoryId', event.target.value)} required><option value="" disabled>Choose a category</option>{categories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}</select></label>
            <label>Unit of measure<input value={form.unitOfMeasure} maxLength="24" onChange={(event) => setField('unitOfMeasure', event.target.value)} placeholder="each, box, kg…" required /></label>
          </div>
          <label>Let me know when stock reaches<input className="number-input" type="number" min="0" step="0.001" value={form.reorderLevel} onChange={(event) => setField('reorderLevel', event.target.value)} required /><span className="field-helper">This is the point where this item should appear in the reorder list.</span></label>
          <label>Description <span className="optional-label">Optional</span><textarea rows="3" maxLength="4000" value={form.description} onChange={(event) => setField('description', event.target.value)} placeholder="A short note to help staff identify it." /></label>
          <div className="modal-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button className="button button-green" type="submit" disabled={saving || !categories.length}>{saving ? 'Saving…' : item ? 'Save changes' : 'Add item'}</button></div>
          {!categories.length && <p className="field-helper">Create a category before adding an item.</p>}
        </form>
      </section>
    </div>
  )
}

function CategoryForm({ onClose, onSaved }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  async function handleSubmit(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      await createCategory(name)
      onSaved()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="form-modal form-modal-small" role="dialog" aria-modal="true" aria-labelledby="category-modal-title">
        <div className="modal-heading"><div><span className="eyebrow">KEEP THINGS EASY TO FIND</span><h2 id="category-modal-title">Add a category</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="Close"><Icon name="close" /></button></div>
        <p className="modal-intro">Use a short name staff will recognize, such as Packaging or Cleaning.</p>
        {error && <div className="inline-alert error-message" role="alert">{error}</div>}
        <form className="editor-form" onSubmit={handleSubmit}><label>Category name<input value={name} maxLength="60" onChange={(event) => setName(event.target.value)} autoFocus required /></label><div className="modal-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button className="button button-green" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Add category'}</button></div></form>
      </section>
    </div>
  )
}

export default function ItemsPage() {
  const { user } = useOutletContext()
  const manager = user.role === 'MANAGER'
  const [searchParams, setSearchParams] = useSearchParams()
  const [items, setItems] = useState([])
  const [categories, setCategories] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [sortBy, setSortBy] = useState('name')
  const [sortOrder, setSortOrder] = useState('asc')
  const [archived, setArchived] = useState(false)
  const [itemEditor, setItemEditor] = useState(null)
  const [showCategoryForm, setShowCategoryForm] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [showBulkTools, setShowBulkTools] = useState(false)

  async function loadCategories() {
    const result = await getCategories()
    setCategories(result.categories)
  }

  async function loadItems() {
    setLoading(true)
    setError('')
    try {
      const result = await getItems({ page, pageSize: PAGE_SIZE, search, categoryId, sortBy, sortOrder, archived: manager && archived ? 'true' : '' })
      setItems(result.items)
      setTotal(result.total)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  async function refreshAfterImport() {
    await Promise.all([loadItems(), loadCategories().catch((requestError) => setError(requestError.message))])
  }

  useEffect(() => { loadCategories().catch((requestError) => setError(requestError.message)) }, [])
  useEffect(() => {
    const timer = setTimeout(loadItems, search ? 250 : 0)
    return () => clearTimeout(timer)
  }, [page, search, categoryId, sortBy, sortOrder, archived, manager])

  useEffect(() => {
    if (searchParams.get('new') === '1') setItemEditor('new')
    if (searchParams.get('newCategory') === '1') setShowCategoryForm(true)
    if (searchParams.has('new') || searchParams.has('newCategory')) setSearchParams({}, { replace: true })
  }, [searchParams, setSearchParams])

  function closeItemForm() { setItemEditor(null) }
  async function savedItem() {
    setItemEditor(null)
    setNotice(itemEditor === 'new' ? 'Item added. It’s ready to receive stock.' : 'Item details updated.')
    await loadItems()
  }
  async function savedCategory() {
    setShowCategoryForm(false)
    await loadCategories()
    setNotice('Category added. You can now use it on items.')
  }

  async function toggleArchive(item) {
    setError('')
    setNotice('')
    try {
      if (item.archivedAt) await restoreItem(item.id)
      else await archiveItem(item.id)
      setNotice(item.archivedAt ? 'Item restored to the active list.' : 'Item archived. Its history is still available.')
      await loadItems()
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div className="page-stack">
      <div className="page-heading-row"><div><span className="eyebrow">THE SHARED CATALOG</span><h1>{manager ? 'Items' : 'Find an item'}</h1><p>{manager ? 'A clear list of what you keep, and the level that tells you when to replenish.' : 'Look up an item before you record what happened to it.'}</p></div><div className="heading-actions"><button className="button button-outline" type="button" onClick={() => setShowBulkTools(true)}><Icon name="upload" size={16} />{manager ? 'Bulk tools' : 'Import receipts'}</button>{manager && <><button className="button button-outline" type="button" onClick={() => setShowCategoryForm(true)}><Icon name="plus" size={16} />Category</button><button className="button button-green" type="button" onClick={() => setItemEditor('new')}><Icon name="plus" size={16} />Add item</button></>}</div></div>

      {notice && <div className="inline-alert success-message" role="status"><Icon name="check" size={17} />{notice}<button type="button" className="alert-close" onClick={() => setNotice('')} aria-label="Dismiss message"><Icon name="close" size={15} /></button></div>}
      {error && <div className="inline-alert error-message" role="alert">{error}</div>}

      <section className="surface-card item-list-card">
        <div className="item-toolbar">
          <label className="search-field"><Icon name="search" size={17} /><input aria-label="Search name or SKU" placeholder="Search by item name or SKU" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} /><kbd>⌕</kbd></label>
          <label className="toolbar-select"><span>Category</span><select value={categoryId} onChange={(event) => { setCategoryId(event.target.value); setPage(1) }}><option value="">All categories</option>{categories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}</select><Icon name="chevron" size={14} /></label>
          <label className="toolbar-select"><span>Sort by</span><select value={sortBy} onChange={(event) => setSortBy(event.target.value)}><option value="name">Name</option><option value="sku">SKU</option><option value="reorderLevel">Reorder level</option><option value="createdAt">Date added</option></select><Icon name="chevron" size={14} /></label>
          <button className={`sort-direction${sortOrder === 'desc' ? ' descending' : ''}`} type="button" onClick={() => setSortOrder((current) => current === 'asc' ? 'desc' : 'asc')} aria-label={`Sort ${sortOrder === 'asc' ? 'descending' : 'ascending'}`} title={`Sort ${sortOrder === 'asc' ? 'descending' : 'ascending'}`}>↕</button>
          {manager && <button className={`archive-filter${archived ? ' selected' : ''}`} type="button" onClick={() => { setArchived((current) => !current); setPage(1) }}>{archived ? 'Archived' : 'Active'}<Icon name="chevron" size={14} /></button>}
        </div>

        <div className="list-summary"><span>{loading ? 'Looking through the catalog…' : `${total} ${total === 1 ? 'item' : 'items'}${archived ? ' archived' : ''}`}</span><span>Stock stays tied to its movement history</span></div>

        {loading ? <div className="table-loading"><span className="loading-orb" /><span>Loading items…</span></div>
          : items.length === 0 ? (
            <div className="empty-state"><span className="empty-icon"><Icon name="items" size={24} /></span><h2>{search || categoryId ? 'No items match those filters' : archived ? 'Nothing archived yet' : 'Your catalog is ready for its first item'}</h2><p>{search || categoryId ? 'Try another name, SKU, or category.' : manager ? 'Add the items your team handles. Stock will be built from the movements you record.' : 'Ask your manager to add an item to the catalog.'}</p>{manager && !archived && !search && !categoryId && <button className="button button-green" onClick={() => setItemEditor('new')} type="button"><Icon name="plus" size={16} />Add your first item</button>}</div>
          ) : (
            <div className="items-table-wrap"><table className="items-table"><thead><tr><th>ITEM</th><th>CATEGORY</th><th>ON HAND</th><th>REORDER POINT</th><th>STATUS</th><th aria-label="Actions" /></tr></thead><tbody>{items.map((item) => {
              const isLow = Number(item.onHand) <= Number(item.reorderLevel)
              return (
              <tr key={item.id}>
                <td><Link className="item-name-cell" to={`/dashboard/items/${item.id}`}><span className="item-swatch"><Icon name="package" size={17} /></span><span><strong>{item.name}</strong><small>{item.sku}</small></span></Link></td>
                <td><span className="category-chip">{item.category.name}</span></td>
                <td><span className={`onhand-value${isLow && !item.archivedAt ? ' onhand-low' : ''}`}>{item.onHand} <small>{item.unitOfMeasure}</small></span></td>
                <td><span className="reorder-value">{item.reorderLevel} <small>{item.unitOfMeasure}</small></span></td>
                <td>{item.archivedAt ? <span className="status-pill status-muted">Archived</span> : isLow ? <span className="status-pill status-low"><span />At reorder</span> : <span className="status-pill status-active"><span />In range</span>}</td>
                <td><div className="row-actions"><Link className="row-open" to={`/dashboard/items/${item.id}`}>View stock<Icon name="arrow" size={14} /></Link>{manager && <><button type="button" className="icon-button row-edit" onClick={() => setItemEditor(item)} aria-label={`Edit ${item.name}`} title="Edit item">✎</button><button type="button" className="icon-button row-archive" onClick={() => toggleArchive(item)} aria-label={item.archivedAt ? `Restore ${item.name}` : `Archive ${item.name}`} title={item.archivedAt ? 'Restore item' : 'Archive item'}><Icon name={item.archivedAt ? 'restore' : 'archive'} size={16} /></button></>}</div></td>
              </tr>
              )
            })}</tbody></table></div>
          )}

        {!loading && total > PAGE_SIZE && <div className="pagination"><span>Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}</span><div><button className="button button-outline button-small" type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button><span className="page-indicator">{page} / {pageCount}</span><button className="button button-outline button-small" type="button" disabled={page >= pageCount} onClick={() => setPage((current) => current + 1)}>Next</button></div></div>}
      </section>

      {itemEditor && <ItemForm item={itemEditor === 'new' ? null : itemEditor} categories={categories} onClose={closeItemForm} onSaved={savedItem} />}
      {showCategoryForm && <CategoryForm onClose={() => setShowCategoryForm(false)} onSaved={savedCategory} />}
      {showBulkTools && <BulkInventoryModal manager={manager} onClose={() => setShowBulkTools(false)} onImported={refreshAfterImport} />}
    </div>
  )
}
