export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60

export const JWT_ISSUER = 'inventory-stock-control-api'
export const JWT_AUDIENCE = 'inventory-stock-control-app'

export function getJwtSecret() {
  const secret = process.env.JWT_SECRET

  if (!secret || secret.length < 64) {
    throw new Error('JWT_SECRET must be set to a random value of at least 64 characters.')
  }

  return secret
}
