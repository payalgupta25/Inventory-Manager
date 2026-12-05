import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { getCurrentUser, login, logout, register } from '../controllers/authController.js'
import { authenticate } from '../middleware/authenticate.js'

const router = Router()

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please try again in 15 minutes.' },
})

const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many registration attempts. Please try again in 15 minutes.' },
})

router.post('/register', registerLimiter, register)
router.post('/login', loginLimiter, login)
router.get('/me', authenticate, getCurrentUser)
router.post('/logout', authenticate, logout)

export default router
