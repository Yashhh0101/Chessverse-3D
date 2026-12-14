import { execSync } from 'node:child_process'
import { once } from 'node:events'
import { resolve } from 'node:path'
import type { FullConfig } from '@playwright/test'

export default async function setup({ projects: [project] }: FullConfig) {
  execSync('npm run build', { stdio: 'inherit', windowsHide: true })
  // Keep the test server in this process for deterministic teardown on Windows.
  // Use production assets and room logic, with a separate archive and no MongoDB.
  const { createGameServer } = await import(new URL('../server/src/server.mjs', import.meta.url).href)
  const app = await createGameServer({ production: true, file: resolve(project.outputDir, 'rooms.jsonl') })
  const { port, hostname } = new URL(project.use.baseURL!)
  app.http.listen(Number(port), hostname)
  await once(app.http, 'listening')
  return async () => { await app.close() }
}
