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
    throw new Error(result.error || 'The request could not be completed.')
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

export function saveToken(token) {
  sessionStorage.setItem(TOKEN_KEY, token)
}

export function getToken() {
  return sessionStorage.getItem(TOKEN_KEY)
}

export function clearToken() {
  sessionStorage.removeItem(TOKEN_KEY)
}
