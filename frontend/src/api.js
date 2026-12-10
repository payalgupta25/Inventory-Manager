const API_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api'
const TOKEN_KEY = 'stockroom-auth-token'

async function apiRequest(path, method, body, token) {
  const headers = {}

  if (body !== null) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`

  const options = { method, headers }
  if (body !== null) options.body = JSON.stringify(body)

  let response
  try {
    response = await fetch(API_URL + path, options)
  } catch {
    throw new Error('Cannot reach the server. Check that the backend is running.')
  }

  let result = {}
  try {
    result = await response.json()
  } catch {
    result = {}
  }

  if (!response.ok) {
    const error = new Error(result.error || 'The request could not be completed.')
    error.status = response.status
    throw error
  }

  return result
}

export function registerAccount(name, email, password) {
  return apiRequest('/auth/register', 'POST', { name, email, password }, null)
}

export function loginAccount(email, password) {
  return apiRequest('/auth/login', 'POST', { email, password }, null)
}

export function getCurrentUser(token) {
  return apiRequest('/auth/me', 'GET', null, token)
}

export function logoutAccount(token) {
  return apiRequest('/auth/logout', 'POST', null, token)
}

function inventoryRequest(path, method = 'GET', body = null) {
  return apiRequest(`/inventory${path}`, method, body, getToken())
}

export function getCategories() {
  return inventoryRequest('/categories')
}

export function createCategory(name) {
  return inventoryRequest('/categories', 'POST', { name })
}

export function getLocations(filters = {}) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value !== '' && value !== null && value !== undefined) query.set(key, String(value))
  }
  return inventoryRequest(`/locations${query.size ? `?${query}` : ''}`)
}

export function getLowStockAlerts() {
  return inventoryRequest('/alerts/low-stock')
}

export function getDashboardAnalytics() {
  return inventoryRequest('/dashboard/analytics')
}

export function getDashboardSummary() {
  return inventoryRequest('/dashboard/summary')
}

async function sendCsvImport(path, csv, batchId = null) {
  const headers = { 'Content-Type': 'text/csv; charset=utf-8' }
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  if (batchId) headers['Idempotency-Key'] = batchId
  let response
  try {
    response = await fetch(API_URL + `/inventory${path}`, { method: 'POST', headers, body: csv })
  } catch {
    throw new Error('Cannot reach the server. Your file was not confirmed; retry the same file with the same upload key.')
  }
  let result = {}
  try { result = await response.json() } catch { result = {} }
  if (!response.ok) {
    const error = new Error(result.error || 'The CSV could not be processed.')
    error.status = response.status
    throw error
  }
  return result
}

export function importItemsCsv(csv) {
  return sendCsvImport('/imports/items', csv)
}

export function importReceiptsCsv(csv, batchId) {
  return sendCsvImport('/imports/receipts', csv, batchId)
}

export async function downloadStockCsv() {
  const headers = {}
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  let response
  try {
    response = await fetch(API_URL + '/inventory/exports/stock.csv', { headers })
  } catch {
    throw new Error('Cannot reach the server. Check that the backend is running.')
  }
  if (!response.ok) {
    let result = {}
    try { result = await response.json() } catch { result = {} }
    const error = new Error(result.error || 'The stock export could not be downloaded.')
    error.status = response.status
    throw error
  }
  return response.blob()
}

export function dismissLowStockAlert(itemId, locationId) {
  return inventoryRequest(`/alerts/low-stock/${encodeURIComponent(itemId)}/${encodeURIComponent(locationId)}/dismiss`, 'POST', {})
}

export function createLocation(name) {
  return inventoryRequest('/locations', 'POST', { name })
}

export function getStaff() {
  return inventoryRequest('/staff')
}

export function setStaffLocations(userId, locationIds) {
  return inventoryRequest(`/staff/${encodeURIComponent(userId)}/locations`, 'PUT', { locationIds })
}

export function getItems(filters = {}) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value !== '' && value !== null && value !== undefined) query.set(key, String(value))
  }
  return inventoryRequest(`/items${query.size ? `?${query}` : ''}`)
}

export function createItem(item) {
  return inventoryRequest('/items', 'POST', item)
}

export function getItemDetails(itemId) {
  return inventoryRequest(`/items/${encodeURIComponent(itemId)}`)
}

export function updateItem(itemId, changes) {
  return inventoryRequest(`/items/${encodeURIComponent(itemId)}`, 'PATCH', changes)
}

export function archiveItem(itemId) {
  return inventoryRequest(`/items/${encodeURIComponent(itemId)}/archive`, 'POST', {})
}

export function restoreItem(itemId) {
  return inventoryRequest(`/items/${encodeURIComponent(itemId)}/restore`, 'POST', {})
}

export function getItemStock(itemId, locationIds = []) {
  const query = new URLSearchParams()
  for (const locationId of locationIds) query.append('locationId', locationId)
  return inventoryRequest(`/items/${encodeURIComponent(itemId)}/stock${query.size ? `?${query}` : ''}`)
}

export function setItemLocationReorderLevel(itemId, locationId, options) {
  return inventoryRequest(`/items/${encodeURIComponent(itemId)}/locations/${encodeURIComponent(locationId)}/reorder-level`, 'PUT', options)
}

export function getItemMovements(itemId, filters = {}) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value !== '' && value !== null && value !== undefined) query.set(key, String(value))
  }
  return inventoryRequest(`/items/${encodeURIComponent(itemId)}/movements${query.size ? `?${query}` : ''}`)
}

export function getItemHistory(itemId, filters = {}) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value !== '' && value !== null && value !== undefined) query.set(key, String(value))
  }
  return inventoryRequest(`/items/${encodeURIComponent(itemId)}/history${query.size ? `?${query}` : ''}`)
}

export function addItemNote(itemId, note) {
  return inventoryRequest(`/items/${encodeURIComponent(itemId)}/notes`, 'POST', { note })
}

export function recordMovement(movement) {
  return inventoryRequest('/movements', 'POST', movement)
}

export function getAssistantConversations() {
  return apiRequest('/assistant/conversations', 'GET', null, getToken())
}

export function createAssistantConversation() {
  return apiRequest('/assistant/conversations', 'POST', {}, getToken())
}

export function getAssistantConversation(conversationId) {
  return apiRequest(`/assistant/conversations/${encodeURIComponent(conversationId)}`, 'GET', null, getToken())
}

export function sendAssistantMessage(conversationId, content) {
  return apiRequest(`/assistant/conversations/${encodeURIComponent(conversationId)}/messages`, 'POST', { content }, getToken())
}

export function saveToken(token) {
  sessionStorage.setItem(TOKEN_KEY, token)
}

export function getToken() {
  return sessionStorage.getItem(TOKEN_KEY)
}

export function clearToken() {
  sessionStorage.removeItem(TOKEN_KEY)
}
