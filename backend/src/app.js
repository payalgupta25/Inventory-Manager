import 'dotenv/config'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import authRoutes from './routes/authRoutes.js'
import inventoryRoutes from './routes/inventoryRoutes.js'
import assistantRoutes from './routes/assistantRoutes.js'

const app = express()
const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173'

app.disable('x-powered-by')
// Render sits behind a trusted proxy; use its forwarded client IP for rate limits.
app.set('trust proxy', 1)
app.use(helmet())
app.use(cors({ origin: frontendUrl }))
app.use(express.json({ limit: '10kb' }))

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok', message: 'Backend is running' })
})

app.use('/api/auth', authRoutes)
app.use('/api/inventory', inventoryRoutes)
app.use('/api/assistant', assistantRoutes)

app.use((_request, response) => {
  response.status(404).json({ error: 'Route not found.' })
})

app.use((error, _request, response, _next) => {
  if (error.type === 'entity.parse.failed') {
    return response.status(400).json({ error: 'Request body must contain valid JSON.' })
  }

  if (error.type === 'entity.too.large') {
    return response.status(413).json({ error: 'Request body is too large.' })
  }

  console.error('Request failed:', error.name, error.errorCode ?? error.code ?? 'NO_CODE', error.message)
  return response.status(500).json({ error: 'An unexpected server error occurred.' })
})

export default app
