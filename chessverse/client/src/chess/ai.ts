import type { Chess } from 'chess.js'
import type { Coordinates } from './local'

export type Difficulty = 1 | 2 | 3 | 4 | 5
const levels = {
  1: { skill: 0, depth: 1, ms: 100 },
  2: { skill: 4, depth: 4, ms: 200 },
  3: { skill: 9, depth: 9, ms: 450 },
  4: { skill: 15, depth: 15, ms: 900 },
  5: { skill: 20, depth: 25, ms: 1800 },
} as const

type EngineWorker = Pick<Worker, 'onmessage' | 'onerror' | 'postMessage' | 'terminate'>
type WorkerFactory = () => EngineWorker

/** UCI adapter. Reuse the worker while playing. Terminate on cancellation so a
 * late, untagged bestmove from an old search cannot enter another position.
 */
export class Stockfish {
  readonly #createWorker: WorkerFactory
  #worker: EngineWorker | null = null
  #abort?: (error: Error) => void

  constructor(createWorker: WorkerFactory = () => new Worker('/engine/stockfish.js')) {
    this.#createWorker = createWorker
  }

  async choose(chess: Chess, level: Difficulty, remainingMs?: number): Promise<Coordinates> {
    this.cancel()
    if (chess.isGameOver()) throw new Error('The game has ended.')
    const config = levels[level]
    if (!config) throw new Error('Invalid difficulty level.')
    const budget =
      remainingMs && remainingMs > 0
        ? Math.max(10, Math.min(config.ms, Math.floor(remainingMs / 18)))
        : config.ms
    const current = chess.fen()
    const legal = chess.moves({ verbose: true })
    const history = chess.history({ verbose: true })
    // Retain repetition context, including games that started from custom FEN.
    const position =
      'position fen ' +
      (history.length ? history[0].before + ' moves ' + history.map((m) => m.lan).join(' ') : current)
    const fresh = this.#worker === null
    const worker = (this.#worker ??= this.#createWorker())
    return new Promise<Coordinates>((resolve, reject) => {
      const timer = setTimeout(() => fail(new Error('Stockfish did not respond in time.')), 30_000)
      const reset = () => {
        clearTimeout(timer)
        worker.onmessage = null
        worker.onerror = null
        this.#abort = undefined
      }
      const fail = (error: Error) => {
        reset()
        worker.terminate()
        this.#worker = null
        reject(error)
      }
      this.#abort = fail
      const send = (line: string) => worker.postMessage(line)
      const prepare = () => {
        if (fresh) send('setoption name Hash value 16')
        send('setoption name Skill Level value ' + config.skill)
        if (fresh || !history.length) send('ucinewgame')
        send('isready')
      }
      worker.onerror = (event) => {
        event.preventDefault()
        fail(new Error('Stockfish could not load. Check the engine files and retry.'))
      }
      worker.onmessage = (event) => {
        for (const line of String(event.data).trim().split(/\r?\n/)) {
          if (line === 'uciok') prepare()
          if (line === 'readyok') {
            send(position)
            send('go depth ' + config.depth + ' movetime ' + budget)
          }
          if (!line.startsWith('bestmove ')) continue
          if (chess.fen() !== current) return fail(new DOMException('Position changed', 'AbortError'))
          const uci = line.split(/\s+/)[1]
          const move = legal.find((m) => m.lan === uci)
          if (!move) return fail(new Error('Stockfish returned an illegal move.'))
          reset()
          resolve({ from: move.from, to: move.to, promotion: move.promotion })
          return
        }
      }
      if (fresh) send('uci')
      else prepare()
    })
  }

  cancel(): void {
    this.#abort?.(new DOMException('Search cancelled', 'AbortError'))
  }

  dispose(): void {
    this.cancel()
    this.#worker?.terminate()
    this.#worker = null
  }
}
