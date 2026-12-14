import { appendFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'
import mongoose from 'mongoose'

const fallback = fileURLToPath(new URL('../data/results.jsonl', import.meta.url))
const schema = new mongoose.Schema(
  {
    gameId: { type: String, required: true, unique: true },
    playedAt: Date,
    time: String,
    result: { winner: String, reason: String },
    clocks: { w: Number, b: Number },
    fen: String,
    pgn: String,
  },
  { versionKey: false, bufferCommands: false },
)

export async function openResults({ uri, file = fallback } = {}) {
  let connection
  let Game
  if (uri) {
    try {
      connection = mongoose.createConnection(uri, {
        serverSelectionTimeoutMS: 4000,
        socketTimeoutMS: 8000,
        maxPoolSize: 5,
      })
      await connection.asPromise()
      Game = connection.model('Game', schema)
      await Game.init()
    } catch {
      await connection?.destroy().catch(() => {})
      connection = undefined
      console.warn('MongoDB unavailable. Results will be written to the local archive.')
    }
  }
  let queue = Promise.resolve()
  const usingMongo = () => connection?.readyState === 1
  // Avoid blocking socket events or interleaving two simultaneous writes.
  async function save(game) {
    if (usingMongo()) {
      try {
        await Game.updateOne({ gameId: game.gameId }, { $setOnInsert: game }, { upsert: true })
        return
      } catch {
        console.warn('MongoDB write failed. Saving this result locally.')
      }
    }
    await mkdir(dirname(file), { recursive: true })
    await appendFile(file, JSON.stringify(game) + '\n', { mode: 0o600 })
  }

  return {
    get storage() {
      return usingMongo() ? 'mongo' : 'file'
    },
    record(game) {
      queue = queue
        .then(() => save(game))
        .catch(() => {
          console.error(
            'Could not persist result for game %s. Check database and disk permissions.',
            game.gameId,
          )
        })
    },
    async close() {
      await queue
      await connection?.destroy()
    },
  }
}
