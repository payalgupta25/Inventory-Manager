import jwt from 'jsonwebtoken'
import { prisma } from '../config/prisma.js'
import { getJwtSecret, JWT_AUDIENCE, JWT_ISSUER } from '../config/auth.js'
import { publicUserSelect } from '../utils/publicUser.js'

export async function authenticate(request, response, next) {
  const authorization = request.get('authorization')
  if (!authorization || authorization.slice(0, 7).toLowerCase() !== 'bearer ') {
    return response.status(401).json({ error: 'A valid Bearer token is required.' })
  }

  const token = authorization.slice(7).trim()
  if (!token) {
    return response.status(401).json({ error: 'A valid Bearer token is required.' })
  }

  try {
    const payload = jwt.verify(token, getJwtSecret(), {
      algorithms: ['HS256'],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    })

    if (
      typeof payload !== 'object'
      || payload === null
      || typeof payload.sub !== 'string'
      || typeof payload.sid !== 'string'
    ) {
      return response.status(401).json({ error: 'The access token is invalid or expired.' })
    }

    const session = await prisma.authSession.findUnique({
      where: { id: payload.sid },
      select: {
        id: true,
        userId: true,
        expiresAt: true,
        revokedAt: true,
        user: { select: publicUserSelect },
      },
    })

    if (!session || session.userId !== payload.sub || session.revokedAt || session.expiresAt <= new Date()) {
      return response.status(401).json({ error: 'The access token is invalid or expired.' })
    }

    request.sessionId = session.id
    request.user = session.user
    return next()
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return response.status(401).json({ error: 'The access token is invalid or expired.' })
    }

    return next(error)
  }
}
