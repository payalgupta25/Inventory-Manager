import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { prisma } from '../config/prisma.js'
import {
  ACCESS_TOKEN_TTL_SECONDS,
  getJwtSecret,
  JWT_AUDIENCE,
  JWT_ISSUER,
} from '../config/auth.js'
import { isValidPassword, normalizeEmail, validateName } from '../utils/authValidation.js'
import { publicUserSelect } from '../utils/publicUser.js'

const BCRYPT_ROUNDS = 12

function validateCredentials(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Request body must be a JSON object.' }
  }

  const name = validateName(body.name)
  const email = normalizeEmail(body.email)
  const password = body.password

  if (!name) return { error: 'Name must be between 2 and 80 characters.' }
  if (!email) return { error: 'Enter a valid email address.' }
  if (!isValidPassword(password)) {
    return { error: 'Password must be at least 12 characters and no more than 72 UTF-8 bytes.' }
  }

  return { value: { name, email, password } }
}

function validateLogin(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Request body must be a JSON object.' }
  }

  const email = normalizeEmail(body.email)
  const password = body.password
  if (!email) return { error: 'Enter a valid email address.' }
  if (typeof password !== 'string' || password.length === 0 || Buffer.byteLength(password, 'utf8') > 72) {
    return { error: 'Enter a valid password.' }
  }

  return { value: { email, password } }
}

async function createAccessToken(userId) {
  const expiresAt = new Date(Date.now() + ACCESS_TOKEN_TTL_SECONDS * 1000)
  const session = await prisma.authSession.create({
    data: { userId, expiresAt },
    select: { id: true },
  })

  const token = jwt.sign(
    { sid: session.id },
    getJwtSecret(),
    {
      algorithm: 'HS256',
      subject: userId,
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    },
  )

  return { token, expiresIn: ACCESS_TOKEN_TTL_SECONDS }
}

export async function register(request, response) {
  const validation = validateCredentials(request.body)
  if (validation.error) return response.status(400).json({ error: validation.error })

  const { name, email, password } = validation.value
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS)

  try {
    const user = await prisma.user.create({
      data: { name, email, password: passwordHash },
      select: publicUserSelect,
    })

    return response.status(201).json({
      message: 'Registration successful. You can now log in.',
      user,
    })
  } catch (error) {
    if (error.code === 'P2002') {
      return response.status(409).json({ error: 'An account with this email already exists.' })
    }

    throw error
  }
}

export async function login(request, response) {
  const validation = validateLogin(request.body)
  if (validation.error) return response.status(400).json({ error: validation.error })

  const { email, password } = validation.value
  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      createdAt: true,
      updatedAt: true,
      password: true,
    },
  })

  if (!user) {
    return response.status(401).json({ error: 'Email or password is incorrect.' })
  }

  const passwordMatches = await bcrypt.compare(password, user.password)
  if (!passwordMatches) {
    return response.status(401).json({ error: 'Email or password is incorrect.' })
  }

  const access = await createAccessToken(user.id)
  const safeUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  }

  return response.status(200).json({
    message: 'Login successful.',
    token: access.token,
    tokenType: 'Bearer',
    expiresIn: access.expiresIn,
    user: safeUser,
  })
}

export function getCurrentUser(request, response) {
  return response.status(200).json({ user: request.user })
}

export async function logout(request, response) {
  await prisma.authSession.updateMany({
    where: { id: request.sessionId, revokedAt: null },
    data: { revokedAt: new Date() },
  })

  return response.status(200).json({ message: 'Logged out successfully. The access token is now revoked.' })
}
