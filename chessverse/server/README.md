# Chessverse room server

Run commands from the directory containing `package.json`. Use Node.js 22.18+.

```powershell
npm ci
Copy-Item .env.example .env
npm run dev
```

The copy step is for first setup. Keep any existing `.env`. Vite proxies `/api` and `/socket.io` to the Node server. Use `npm run build` followed by `npm start` to serve the compiled browser app and Socket.IO from a single origin. The default production URL is [http://127.0.0.1:3001](http://127.0.0.1:3001). The [health endpoint](http://127.0.0.1:3001/api/health) reports the selected storage backend.

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | HTTP bind address. Set to `0.0.0.0` for LAN or container access. |
| `PORT` | `3001` | HTTP and Socket.IO port. |
| `MONGODB_URI` | empty | MongoDB connection string including the database name. |
| `ALLOWED_ORIGINS` | empty | Additional browser origins, separated by commas, including scheme and port if nonstandard. |
| `GRACE_MS` | `60000` | Time allowed for reconnection, from 1000 through 600000 milliseconds. A game clock may expire sooner. |
| `NODE_ENV` | unset | Use `production` on a deployed server to disable extra local development origins. |

For a second device, share the server's reachable address with the other player. A loopback URL only works on the machine hosting the server. For a public deployment terminate TLS at a reverse proxy, preserve the original Host header, support WebSocket upgrades and forward HTTP polling. Serve the site and socket path on the same origin. Apply rate limits at the proxy as well. When all connections come from a single proxy, Node's address-based limits count them together.

## Result storage

To use MongoDB, start a local MongoDB service and set `MONGODB_URI=mongodb://127.0.0.1:27017/chessverse` in `.env`. For a managed instance, use its connection string with an application database and a database user allowed to read and write that database. Keep credentials out of version control. Restart Node and check that `GET /api/health` reports `"storage":"mongo"`.

Mongoose initializes the `games` collection with a unique index on `gameId`. Each completed online game records the date, time control, final clocks, result, PGN and final FEN. The server never stores session tokens in the archive. To inspect recent results on a local database, run

```sh
mongosh mongodb://127.0.0.1:27017/chessverse --eval "db.games.find({}, {playedAt:1,result:1,pgn:1}).sort({playedAt:-1}).limit(5)"
```

With no URI, a failed database connection or a failed write, the server appends results to `server/data/results.jsonl`. Use a persistent writable volume for this directory on a hosted instance. The health endpoint reports the active backend. The server logs individual write failures. After an initial database connection failure, restart the service when MongoDB is available. Existing JSONL records stay local.

Run one Node process per deployment. Live games and anonymous seat credentials stay in memory. Restarting the process ends active rooms. Completed results remain in the configured archive. A horizontally scaled deployment would need shared authoritative room state and session routing.

## Socket.IO contract

Clients use the default namespace and path. Send an object and an acknowledgement callback with each event. Successful requests return `{ok:true}`. Entry requests also return `token` and `state`. Errors return `{ok:false,error:string}`. Keep each private seat token in the player's session. Only the room code belongs in an invitation.

| Event | Payload | Effect |
| --- | --- | --- |
| `create` | `{time}` | Reserve White and receive a six-character code. |
| `join` | `{code}` | Take Black in an open room and start White's clock. |
| `resume` | `{code,token}` | Restore the seat and replace any previous socket for that seat. |
| `move` | `{gameId,ply,from,to,promotion?}` | Send coordinate squares and the current half-move count. Include one of `q`, `r`, `b`, `n` only for promotion. |
| `resign` | `{gameId}` | End an active game and stay connected for a rematch. |
| `rematch` | `{gameId}` | Vote for a new game after the current one finishes. Two votes swap colors and reset the game. |
| `leave` | `{}` | Release the seat permanently and concede if still playing. |

Accepted time controls are `1+0`, `2+1`, `3+0`, `5+0`, `10+0`, `15+10`, `30+0` and `unlimited`. Chess.js validates every move against the server position. The server checks the submitting seat, game ID, ply and deadline first. Clock balances use monotonic elapsed time. The active clock continues when either player disconnects.

Each player receives a personalized `state` on changes and every three seconds while playing.

```ts
type Color = 'w' | 'b'
type State = {
  code: string
  gameId: string
  you: Color
  time: string
  startFen: string
  fen: string
  history: string[] // SAN in order
  turn: Color
  clocks: Record<Color, number> // milliseconds, both zero for unlimited
  status: 'waiting' | 'playing' | 'finished'
  connected: Record<Color, boolean>
  rematch: Record<Color, boolean>
  result: null | { winner: Color | null, reason: string }
  graceMs: number | null
}
```

A disconnection permits a token-based resume. The remaining online player wins by abandonment when the grace period expires unless a result has already occurred. If both players remain offline at that point, the game ends without a winner. Disconnected waiting rooms expire after the same grace period. Finished rooms with both players offline expire after five minutes.

## Tests

Run `node --test server/test/*.test.mjs` from the project root. The tests start ephemeral HTTP servers and real Socket.IO clients on loopback. They write to temporary archives independent of your database. They cover seat ownership, reconnects, deadlines, increments, legal and rejected moves, rematches, disconnection, castling, en passant, promotion, repetition, checkmate and result persistence. Use the MongoDB inspection command above after completing a game to check a live database separately.
