export function authorizeRole(requiredRole) {
  return (request, response, next) => {
    if (!request.user) {
      return response.status(401).json({ error: 'Authentication is required.' })
    }

    if (request.user.role !== requiredRole) {
      return response.status(403).json({ error: 'You do not have permission to do this.' })
    }

    return next()
  }
}
