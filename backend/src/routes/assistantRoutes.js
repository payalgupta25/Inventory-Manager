import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { authenticate } from '../middleware/authenticate.js'
import {
  createAssistantConversation,
  getAssistantConversation,
  listAssistantConversations,
  sendAssistantMessage,
} from '../controllers/assistantController.js'

const router = Router()

const assistantMessageLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 15,
  keyGenerator: (request) => request.user.id,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'You’ve asked several questions in a short time. Please wait a few minutes and try again.' },
})

router.use(authenticate)
router.get('/conversations', listAssistantConversations)
router.post('/conversations', createAssistantConversation)
router.get('/conversations/:conversationId', getAssistantConversation)
router.post('/conversations/:conversationId/messages', assistantMessageLimiter, sendAssistantMessage)

export default router
