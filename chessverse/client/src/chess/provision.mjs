import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

// Pin the JS/WASM pair together. This single-threaded build does not need
// SharedArrayBuffer or cross-origin isolation and runs in an ordinary worker.
const root = resolve(import.meta.dirname, '../../..')
const upstream = resolve(root, 'node_modules/stockfish')
const output = resolve(root, 'client/public/engine')
mkdirSync(output, { recursive: true })
for (const ext of ['js', 'wasm']) {
  copyFileSync(
    resolve(upstream, 'src/stockfish-17.1-lite-single-03e3232.' + ext),
    resolve(output, 'stockfish.' + ext),
  )
}
copyFileSync(resolve(upstream, 'Copying.txt'), resolve(output, 'GPL-3.0.txt'))
copyFileSync(resolve(upstream, 'AUTHORS'), resolve(output, 'AUTHORS.txt'))
copyFileSync(resolve(root, 'node_modules/chess.js/LICENSE'), resolve(output, 'chess.js-LICENSE.txt'))
writeFileSync(
  resolve(output, 'NOTICE.txt'),
  [
    'Stockfish.js 17.1.0 (lite, single-threaded), © 2025 Chess.com, LLC and contributors.',
    'The unmodified engine runs in a dedicated web worker. See GPL-3.0.txt and AUTHORS.txt.',
    'Upstream source and build scripts: https://github.com/nmrugg/stockfish.js',
    'Chess rules by chess.js, © 2025 Jeff Hlywa. See chess.js-LICENSE.txt.',
    'All bundled dependency notices are in THIRD-PARTY.txt in this directory.',
  ].join('\n'),
)

// Ship dependency notices with the compiled assets, including self-hosted fonts.
const { readFileSync, readdirSync, existsSync } = await import('node:fs')
const lock = JSON.parse(readFileSync(resolve(root, 'package-lock.json'), 'utf8'))
const notices = []
for (const [path, pkg] of Object.entries(lock.packages)) {
  if (!path || pkg.dev || !existsSync(resolve(root, path))) continue
  const filename = readdirSync(resolve(root, path)).find((name) =>
    /^(license|copying)(\.md|\.txt)?$/i.test(name),
  )
  const content = filename ? readFileSync(resolve(root, path, filename), 'utf8') : ''
  notices.push(
    [path.split('node_modules/').at(-1) + ' ' + pkg.version, pkg.license, pkg.resolved, content].join(
      '\n',
    ),
  )
}
writeFileSync(resolve(output, 'THIRD-PARTY.txt'), notices.join('\n\n------------\n\n'))
