// Invoked by the Windows launcher. The CLI server itself never opens a browser.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import dotenv from 'dotenv'
dotenv.config({ quiet: true })

const port = Number(process.env.PORT || 3001)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT')
const url = 'http://127.0.0.1:' + port
async function alreadyRunning() {
  try {
    const response = await fetch(url, {signal: AbortSignal.timeout(1500), redirect:'error'})
    return response.ok && (await response.text()).includes('<title>Chessverse 3D</title>')
  } catch { return false }
}

if (!await alreadyRunning()) {
  const {server} = await import('../server/src/index.mjs')
  if (!server.http.listening) await once(server.http, 'listening')
  console.log('Keep this window open while playing. Press Ctrl+C to stop the server.')
}
console.log('Play at ' + url)
if (process.platform === 'win32' && !process.argv.includes('--no-browser')) {
  const browser = spawn('explorer.exe', [url], {windowsHide:true, detached:true, stdio:'ignore'})
  browser.on('error', () => console.log('Open ' + url + ' in your browser.'))
  browser.unref()
}
