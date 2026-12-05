import 'dotenv/config'
import bcrypt from 'bcrypt'
import { prisma } from '../src/config/prisma.js'
import { isValidPassword, normalizeEmail, validateName } from '../src/utils/authValidation.js'

const BCRYPT_ROUNDS = 12

async function seedManager() {
  const name = validateName(process.env.INITIAL_MANAGER_NAME)
  const email = normalizeEmail(process.env.INITIAL_MANAGER_EMAIL)
  const password = process.env.INITIAL_MANAGER_PASSWORD

  if (!name || !email || !isValidPassword(password)) {
    throw new Error(
      'Set INITIAL_MANAGER_NAME, INITIAL_MANAGER_EMAIL, and a 12-72 byte INITIAL_MANAGER_PASSWORD before seeding.',
    )
  }

  const existingUser = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  })

  if (existingUser) {
    throw new Error('An account with this email already exists. The seed does not modify existing users.')
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS)
  const manager = await prisma.user.create({
    data: {
      name,
      email,
      password: passwordHash,
      role: 'MANAGER',
    },
    select: { id: true, name: true, email: true, role: true },
  })

  console.log(`Created manager account for ${manager.email}.`)
}

try {
  await seedManager()
} catch (error) {
  console.error('Manager seed failed:', error.message)
  process.exitCode = 1
} finally {
  await prisma.$disconnect()
}
