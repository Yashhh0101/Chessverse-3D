import dotenv from 'dotenv'
import { createGameServer } from './server.mjs'

dotenv.config({ quiet: true })
const env = process.env
const host = env.HOST || '127.0.0.1'
const port = Number(env.PORT || 3001)
const graceMs = Number(env.GRACE_MS || 60_000)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT')
if (!Number.isInteger(graceMs) || graceMs < 1000 || graceMs > 600_000)
  throw new Error('Invalid GRACE_MS')

export const server = await createGameServer({
  production: env.NODE_ENV === 'production',
  origins: (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  graceMs,
  uri: env.MONGODB_URI,
})
server.http.listen(port, host, () => console.log('Chessverse listening at http://%s:%d', host, port))
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => server.close())
