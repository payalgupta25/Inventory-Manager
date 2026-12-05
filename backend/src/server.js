import 'dotenv/config'
import app from './app.js'
import { getJwtSecret } from './config/auth.js'

getJwtSecret()

const port = Number(process.env.PORT) || 3000
app.listen(port, () => {
  console.log(`API server listening at http://localhost:${port}`)
})
