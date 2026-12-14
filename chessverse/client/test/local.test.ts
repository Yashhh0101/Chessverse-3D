import assert from 'node:assert/strict'
import test from 'node:test'
import { Chess, DEFAULT_POSITION } from 'chess.js'
import { LocalGame, parsePosition, timeControls } from '../src/chess/local.ts'

function play(game: LocalGame, moves: string) {
  for (const uci of moves.split(' ')) {
    const move = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    assert.ok(move, 'Expected a legal move: ' + uci)
    assert.notEqual(move.color, game.chess.turn())
  }
}

test('all six piece types, alternating turns, bad moves and SAN history', () => {
  const game = new LocalGame('unlimited')
  for (const [from, to] of [
    ['e7', 'e5'],
    ['e2', 'e5'],
    ['e1', 'f1'],
    ['a1', 'a5'],
    ['z4', 'z5'],
  ]) {
    assert.equal(game.move({ from, to }), null)
  }
  assert.equal(game.move({ from: 'e2', to: 'e4', promotion: 'q' }), null)
  assert.equal(game.chess.fen(), DEFAULT_POSITION)
  play(game, 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3 f8c5 d1e2 d7d6 e1d2 c8g4 h1e1')
  assert.deepEqual(game.history, [
    'e4',
    'e5',
    'Nf3',
    'Nc6',
    'Bc4',
    'Nf6',
    'd3',
    'Bc5',
    'Qe2',
    'd6',
    'Kd2',
    'Bg4',
    'Re1',
  ])
  assert.equal(game.chess.turn(), 'b')
})

test('castling on either flank moves both pieces and forbids passing through check', () => {
  const start = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'
  const game = new LocalGame('unlimited', start)
  play(game, 'e1g1 e8c8')
  assert.deepEqual(game.history, ['O-O', 'O-O-O'])
  assert.equal(game.chess.get('f1')?.type, 'r')
  assert.equal(game.chess.get('d8')?.type, 'r')
  game.restart()
  play(game, 'e1c1 e8g8')
  assert.deepEqual(game.history, ['O-O-O', 'O-O'])
  const attacked = new LocalGame('unlimited', start.replace('r3k2r', 'r3kr1r'))
  assert.equal(attacked.move({ from: 'e1', to: 'g1' }), null)
})

test('en passant removes the passed pawn and expires after one turn', () => {
  const game = new LocalGame('unlimited')
  play(game, 'e2e4 a7a5 e4e5 d7d5 e5d6')
  assert.equal(game.chess.get('d5'), undefined)
  assert.equal(game.chess.get('d6')?.type, 'p')
  assert.equal(game.history.at(-1), 'exd6')
  game.undo()
  play(game, 'g1f3 b8c6')
  assert.equal(game.move({ from: 'e5', to: 'd6' }), null)
})

test('promotion requires a valid explicit choice, supports all four pieces and PGN with setup', () => {
  const fen = '7k/P7/8/8/8/8/8/6K1 w - - 0 1'
  const game = new LocalGame('unlimited', fen)
  const advance = { from: 'a7', to: 'a8' }
  assert.equal(game.move(advance), null)
  assert.equal(game.move({ ...advance, promotion: 'k' }), null)
  for (const promotion of ['q', 'r', 'b', 'n']) {
    assert.ok(game.move({ ...advance, promotion }))
    assert.equal(game.chess.get('a8')?.type, promotion)
    const replay = new Chess()
    replay.loadPgn(game.pgn())
    assert.equal(replay.fen(), game.chess.fen())
    game.restart()
    assert.equal(game.chess.fen(), fen)
  }
})

test('check and checkmate end the game, freeze clocks and export correct results', () => {
  let t = 0
  const game = new LocalGame('5+0', DEFAULT_POSITION, () => t)
  play(game, 'f2f3 e7e5 g2g4 d8h4')
  assert.equal(game.chess.isCheck(), true)
  assert.deepEqual(game.result, { winner: 'b', reason: 'Checkmate' })
  assert.equal(game.move({ from: 'g4', to: 'g5' }), null)
  assert.match(game.pgn(), /Qh4# 0-1$/)
  t = 400_000
  assert.deepEqual(game.clocks(), { w: 300_000, b: 300_000 })
  assert.ok(game.undo())
  assert.equal(game.result, null)
  assert.ok(game.redo())
  assert.deepEqual(game.result, { winner: 'b', reason: 'Checkmate' })
  game.restart()
  assert.equal(game.chess.fen(), DEFAULT_POSITION)
  assert.equal(game.result, null)
  assert.deepEqual(game.history, [])
  assert.ok(!game.canUndo && !game.canRedo)
})

test('draws by stalemate, insufficient material, fifty moves and repetition', () => {
  assert.equal(new LocalGame('unlimited', '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').result?.reason, 'Stalemate')
  assert.equal(
    new LocalGame('unlimited', '7k/8/8/8/8/8/8/6K1 w - - 0 1').result?.reason,
    'Insufficient material',
  )
  const fifty = new LocalGame('unlimited', '7k/8/8/8/8/8/8/R5K1 w - - 99 51')
  play(fifty, 'a1a2')
  assert.equal(fifty.result?.reason, 'Fifty-move rule')
  const repeat = new LocalGame('unlimited')
  play(repeat, 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8')
  assert.deepEqual(repeat.result, { winner: null, reason: 'Threefold repetition' })
  assert.match(repeat.pgn(), /1\/2-1\/2$/)
  repeat.undo(2)
  assert.equal(repeat.result, null)
  repeat.redo(2)
  assert.deepEqual(repeat.result, { winner: null, reason: 'Threefold repetition' })
})

test('all controls, increment, real elapsed time, undo and redo clock snapshots', () => {
  let t = 0
  for (const control of timeControls) {
    const initial = control === 'unlimited' ? 0 : parseInt(control) * 60_000
    const game = new LocalGame(control, DEFAULT_POSITION, () => t)
    assert.deepEqual(game.clocks(), { w: initial, b: initial })
  }
  const game = new LocalGame('2+1', DEFAULT_POSITION, () => t)
  t = 2_500
  assert.deepEqual(game.clocks(), { w: 117_500, b: 120_000 })
  assert.equal(game.move({ from: 'b1', to: 'b4' }), null)
  t = 3_000
  play(game, 'e2e4')
  t = 7_000
  assert.deepEqual(game.clocks(), { w: 118_000, b: 116_000 })
  play(game, 'c7c5')
  assert.deepEqual(game.clocks(), { w: 118_000, b: 117_000 })
  assert.ok(game.undo(2))
  assert.deepEqual(game.clocks(), { w: 120_000, b: 120_000 })
  assert.ok(game.redo(2))
  assert.deepEqual(game.clocks(), { w: 118_000, b: 117_000 })
  game.undo()
  play(game, 'e7e5')
  assert.ok(!game.canRedo)
  game.restart()
  assert.deepEqual(game.clocks(), { w: 120_000, b: 120_000 })
})

test('timeout at the move boundary, bare king draw and resignation', () => {
  let t = 0
  const game = new LocalGame('1+0', DEFAULT_POSITION, () => t)
  const endgame = new LocalGame('1+0', '7k/8/8/8/8/8/8/R5K1 w - - 0 1', () => t)
  t = 60_000
  assert.equal(game.move({ from: 'd2', to: 'd4' }), null)
  assert.deepEqual(game.result, { winner: 'b', reason: 'Timeout' })
  assert.deepEqual(endgame.result, { winner: null, reason: 'Timeout with insufficient material' })
  game.restart()
  t += 2_000
  game.resign('b')
  t += 70_000
  assert.deepEqual(game.result, { winner: 'w', reason: 'Resignation' })
  assert.deepEqual(game.clocks(), { w: 58_000, b: 60_000 })
})

test('reject bogus setup positions and unsupported time controls', () => {
  assert.throws(() => new LocalGame('0+0'))
  assert.throws(() => parsePosition('bad FEN'))
  assert.throws(() => parsePosition('7k/8/8/8/8/8/8/4K3 w K - 0 1'))
  assert.throws(() => parsePosition('7k/8/8/8/8/8/8/4K3 w - e6 0 1'))
  assert.throws(() => parsePosition('7k/6K1/8/8/8/8/8/8 w - - 0 1'))
})
