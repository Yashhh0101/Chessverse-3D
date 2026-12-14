import { Chess, DEFAULT_POSITION, type Color, type Move, type Square } from 'chess.js'

export type Coordinates = { from: string; to: string; promotion?: string }
export type Outcome = { winner: Color | null; reason: string }
type Clocks = Record<Color, number>
type Ply = { move: Move; before: Clocks; after: Clocks }

export const timeControls = ['1+0', '2+1', '3+0', '5+0', '10+0', '15+10', '30+0', 'unlimited'] as const
const opposite = (color: Color): Color => (color === 'w' ? 'b' : 'w')

/** Reject inconsistent positions before either chess.js or the UCI worker sees them. */
export function parsePosition(input: string): Chess {
  const fen = input.trim().replace(/\s+/g, ' ')
  const position = new Chess(fen)
  const [, , castle = '-', ep = '-'] = fen.split(' ')
  const pieces = position
    .board()
    .flat()
    .filter((p) => p !== null)
  for (const color of ['w', 'b'] as const) {
    const mine = pieces.filter((p) => p.color === color)
    const king = mine.find((p) => p.type === 'k')
    if (!king || (position.turn() !== color && position.isAttacked(king.square, position.turn()))) {
      throw new Error('The player who just moved cannot be in check.')
    }
    if (mine.length > 16 || mine.filter((p) => p.type === 'p').length > 8) {
      throw new Error('The position has too many pieces.')
    }
    const rank = color === 'w' ? '1' : '8'
    for (const side of ['K', 'Q']) {
      if (!castle.includes(color === 'w' ? side : side.toLowerCase())) continue
      const rook = position.get(((side === 'K' ? 'h' : 'a') + rank) as Square)
      if (king.square !== 'e' + rank || rook?.type !== 'r' || rook.color !== color) {
        throw new Error('Castling rights do not match the king and rook positions.')
      }
    }
  }
  if (ep !== '-') {
    const pawn = position.get((ep[0] + (position.turn() === 'w' ? '5' : '4')) as Square)
    if (position.get(ep as Square) || pawn?.type !== 'p' || pawn.color === position.turn()) {
      throw new Error('Invalid en passant target.')
    }
  }
  return position
}

function outcome(chess: Chess): Outcome | null {
  if (chess.isCheckmate()) return { winner: opposite(chess.turn()), reason: 'Checkmate' }
  if (chess.isStalemate()) return { winner: null, reason: 'Stalemate' }
  if (chess.isInsufficientMaterial()) return { winner: null, reason: 'Insufficient material' }
  if (chess.isThreefoldRepetition()) return { winner: null, reason: 'Threefold repetition' }
  if (chess.isDrawByFiftyMoves()) return { winner: null, reason: 'Fifty-move rule' }
  return null
}

/** One authoritative position for pass-and-play and computer games.
 * Clocks are turn-start balances minus elapsed monotonic time. Rendering, browser
 * timer throttling and the frequency of polling never change the time charged.
 */
export class LocalGame {
  readonly chess: Chess
  readonly time: string
  readonly startFen: string
  readonly #initial: number
  readonly #increment: number
  readonly #now: () => number
  #bank: Clocks
  #started: number
  #past: Ply[] = []
  #future: Ply[] = []
  #outcome: Outcome | null

  constructor(time: string, startFen = DEFAULT_POSITION, now = () => performance.now()) {
    if (!timeControls.some((control) => control === time)) throw new Error('Unknown time control.')
    this.chess = parsePosition(startFen)
    this.startFen = this.chess.fen()
    this.time = time
    const [minutes, increment] = time === 'unlimited' ? [0, 0] : time.split('+').map(Number)
    this.#initial = minutes * 60_000
    this.#increment = increment * 1000
    this.#bank = { w: this.#initial, b: this.#initial }
    this.#now = now
    this.#outcome = outcome(this.chess)
    this.#started = now()
  }

  get history() {
    return this.#past.map((p) => p.move.san)
  }
  get canUndo() {
    return this.#past.length > 0
  }
  get canRedo() {
    return this.#future.length > 0
  }
  get result(): Outcome | null {
    this.clocks()
    return this.#outcome
  }

  clocks(): Clocks {
    const balances = { ...this.#bank }
    if (!this.#initial || this.#outcome) return balances
    const active = this.chess.turn()
    balances[active] = Math.max(0, balances[active] - Math.max(0, this.#now() - this.#started))
    if (balances[active] === 0) {
      this.#bank = balances
      const other = opposite(active)
      const bareKing = !this.chess
        .board()
        .flat()
        .some((p) => p?.color === other && p.type !== 'k')
      this.#outcome = bareKing
        ? { winner: null, reason: 'Timeout with insufficient material' }
        : { winner: other, reason: 'Timeout' }
    }
    return { ...balances }
  }

  /** Illegal commands leave the board, running clock and redo branch untouched. */
  move({ from, to, promotion }: Coordinates): Move | null {
    const after = this.clocks()
    if (this.#outcome || !/^[a-h][1-8]$/.test(from) || !/^[a-h][1-8]$/.test(to)) return null
    const source = this.chess.get(from as Square)
    const promotes = source?.type === 'p' && /^[a-h][18]$/.test(to)
    if (promotes ? !promotion || !/^[qrbn]$/.test(promotion) : promotion !== undefined) return null
    let move: Move
    try {
      move = this.chess.move({ from, to, promotion })
    } catch {
      return null
    }
    after[move.color] += this.#increment
    this.#past.push({ move, before: this.#bank, after })
    this.#future = []
    this.#bank = after
    this.#outcome = outcome(this.chess)
    this.#started = this.#now()
    return move
  }

  undo(plies = 1): boolean {
    if (!this.canUndo || !Number.isSafeInteger(plies) || plies < 1) return false
    for (let i = 0; i < plies && this.canUndo; i++) {
      const entry = this.#past.pop()!
      this.chess.undo()
      this.#future.push(entry)
      this.#bank = entry.before
    }
    this.#outcome = outcome(this.chess)
    this.#started = this.#now()
    return true
  }

  redo(plies = 1): boolean {
    if (!this.canRedo || this.result || !Number.isSafeInteger(plies) || plies < 1) return false
    for (let i = 0; i < plies && this.canRedo; i++) {
      const entry = this.#future.pop()!
      this.chess.move(entry.move.san)
      this.#past.push(entry)
      this.#bank = entry.after
    }
    this.#outcome = outcome(this.chess)
    this.#started = this.#now()
    return true
  }

  restart(): void {
    this.chess.load(this.startFen)
    this.#past = []
    this.#future = []
    this.#bank = { w: this.#initial, b: this.#initial }
    this.#outcome = outcome(this.chess)
    this.#started = this.#now()
  }

  resign(color: Color): void {
    this.#bank = this.clocks()
    if (!this.#outcome) this.#outcome = { winner: opposite(color), reason: 'Resignation' }
  }

  pgn(): string {
    const result = this.result
    this.chess.setHeader('Event', 'CHESSVERSE 3D')
    this.chess.setHeader(
      'TimeControl',
      this.#initial ? this.#initial / 1000 + '+' + this.#increment / 1000 : '-',
    )
    this.chess.setHeader(
      'Result',
      !result ? '*' : result.winner === 'w' ? '1-0' : result.winner === 'b' ? '0-1' : '1/2-1/2',
    )
    return this.chess.pgn()
  }
}
