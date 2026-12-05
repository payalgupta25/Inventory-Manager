const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function normalizeEmail(value) {
  if (typeof value !== 'string') return null

  const email = value.trim().toLowerCase()
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) return null

  return email
}

export function validateName(value) {
  if (typeof value !== 'string') return null

  const name = value.trim()
  if (name.length < 2 || name.length > 80 || /[\x00-\x1f\x7f]/.test(name)) {
    return null
  }

  return name
}

export function isValidPassword(value) {
  if (typeof value !== 'string') return false
  if (value.length < 12) return false
  if (Buffer.byteLength(value, 'utf8') > 72) return false

  return true
}
