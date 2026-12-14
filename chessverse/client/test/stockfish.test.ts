import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline'
import test from 'node:test'
import { Stockfish } from '../src/chess/ai.ts'
import { LocalGame } from '../src/chess/local.ts'

/** Bridge the package's real JS/WASM pair over UCI stdio. Only the worker
 * transport changes for the test. The engine and move adapter are unmodified.
 */
function nodeEngine(): Worker {
  const file = resolve(
    import.meta.dirname,
    '../../node_modules/stockfish/src/stockfish-17.1-lite-single-03e3232.js',
  )
  const processHandle = spawn(process.execPath, [file], { windowsHide: true })
  let stopped = false
  let diagnostics = ''
  const bridge = {
    onmessage: null,
    onerror: null,
    postMessage(line: string) {
      processHandle.stdin.write(line + '\n')
    },
    terminate() {
      stopped = true
      processHandle.kill()
    },
  } as unknown as Worker

  processHandle.stderr.setEncoding('utf-8').on('data', (line) => {
    diagnostics += line
  })
  const fail = () => {
    if (stopped) return
    if (diagnostics) console.error(diagnostics)
    bridge.onerror?.(new Event('error') as ErrorEvent)
  }
  processHandle.on('error', fail)
  processHandle.on('exit', fail)
  processHandle.stdin.on('error', fail)
  createInterface({ input: processHandle.stdout }).on('line', (data) =>
    bridge.onmessage?.(new MessageEvent('message', { data })),
  )
  return bridge
}

test(
  'Stockfish WASM returns legal moves at all five levels and both colors',
  { timeout: 30_000 },
  async (t) => {
    const engine = new Stockfish(nodeEngine)
    t.after(() => engine.dispose())
    const game = new LocalGame('unlimited')
    for (const level of [1, 2, 3, 4, 5] as const) {
      const fen = game.chess.fen()
      const reply = await engine.choose(game.chess, level)
      assert.equal(game.chess.fen(), fen, 'Search must not advance the match')
      assert.ok(game.move(reply), 'Expected a legal move at level ' + level)
    }
    assert.equal(game.history.length, 5)

    const puzzle = new LocalGame('unlimited', '7k/8/5KQ1/8/8/8/8/8 w - - 0 1')
    const mate = await engine.choose(puzzle.chess, 5, 4000)
    assert.ok(puzzle.move(mate))
    assert.deepEqual(puzzle.result, { winner: 'w', reason: 'Checkmate' })
    await assert.rejects(engine.choose(puzzle.chess, 5), /ended/)
  },
)

test('abort an active search, restart the engine and reject out-of-date replies', async (t) => {
  const engine = new Stockfish(nodeEngine)
  t.after(() => engine.dispose())
  const game = new LocalGame('unlimited')
  const pending = engine.choose(game.chess, 5)
  engine.cancel()
  await assert.rejects(pending, { name: 'AbortError' })
  const stale = engine.choose(game.chess, 1)
  game.move({ from: 'e2', to: 'e4' })
  await assert.rejects(stale, { name: 'AbortError' })
  assert.ok(game.move(await engine.choose(game.chess, 2)))
})

test('a malformed UCI bestmove cannot change the position', async () => {
  const game = new LocalGame('unlimited')
  const bridge = {
    postMessage(line: string) {
      if (line === 'uci')
        queueMicrotask(() => bridge.onmessage?.(new MessageEvent('message', { data: 'bestmove e2e7' })))
    },
    terminate() {},
  } as unknown as Worker
  const engine = new Stockfish(() => bridge)
  await assert.rejects(engine.choose(game.chess, 1), /illegal/)
  assert.equal(game.history.length, 0)
})
