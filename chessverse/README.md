# Chessverse 3D

Play against Stockfish, take turns on one device, or invite a second player to a private room. The board is a real WebGL scene. The app serves the models, fonts, music and engine from the same origin as the game.

![The Royal Gold board on the Chessverse home screen](docs/Home.png)

## Play on Windows

1. Extract the full archive. Use Node.js 24 with npm, or Node.js 22.18 or later in the 22.x line.
2. Double-click **Play Chessverse.cmd**. The launcher installs the locked dependencies on first run, starts the server and opens [Chessverse](http://127.0.0.1:3001). The first installation requires internet access.
3. Keep the terminal open during play. Press Ctrl+C in that window to stop a server you started. If an existing Chessverse server is already running, the launcher opens that game.

Use a modern browser with WebGL 2, WebAssembly, and hardware acceleration enabled. The bundled production client runs through the Node server. Opening the HTML directly from the filesystem will skip the server, routing and worker setup.

## Install and develop

Run all commands from the folder containing `package.json`. The commands below use PowerShell. On macOS or Linux use `npm` in place of `npm.cmd` and `cp` in place of `Copy-Item`.

```powershell
npm.cmd ci
Copy-Item .env.example .env
npm.cmd run dev
```

Create the optional `.env` only on first setup. Keep existing configuration if you already have one. The Vite app runs at [127.0.0.1:5173](http://127.0.0.1:5173) and proxies the Socket.IO and API paths to the room service on port 3001. Stop the development processes before starting a separate production instance on that port.

### Production

```powershell
npm.cmd ci
npm.cmd run build
$env:NODE_ENV = 'production'
npm.cmd start
```

The build type-checks the React app, provisions the single-threaded Stockfish worker and its matching WASM file, and creates `client/dist`. Express serves the app and the authoritative room service together at [127.0.0.1:3001](http://127.0.0.1:3001). Check [the health endpoint](http://127.0.0.1:3001/api/health) for the result storage mode. Rebuild after editing the client. On a separate host, keep the project structure and run the server from the root.

## How to play

![A live match against Stockfish after 1. e4 d5](docs/Match.png)

| Action | Control |
| --- | --- |
| Start a computer game | **Play Now** → choose difficulty, color and clock → **Start Game** |
| Share a physical board | **Game Modes** → **Local Multiplayer**. Optionally rotate the board after each move. |
| Play online | **Game Modes** → **Online Multiplayer** → **Create Private Room**. Send the code or **Copy invite** link to your friend. |
| Make a move | Select the piece and destination, drag it, or type SAN such as `Nf3` or coordinates such as `g1f3` and press Enter. |
| Promote | Move to the last rank and choose a piece, or type a complete move such as `a7a8q`. |
| Orbit, pan and zoom | Drag empty space. Right-drag or Shift-drag to pan. Scroll or pinch to zoom. Use **Reset camera** to return. |
| Save a position or game | **FEN** copies the current position. **PGN** downloads the move history. Use **Review board** after the result to export it. |
| Load a position | Open **Custom starting position** in computer or local setup, then paste FEN. Online games start from the standard position. |
| Tune graphics and audio | The gear opens settings. The swatches on the home screen also change the board. Preferences persist in this browser. |

A clock such as 15+10 gives each player 15 minutes and adds 10 seconds after each move. Clocks run during menus. Online clocks start when the guest joins. Threefold repetition and the fifty-move rule resolve automatically. Computer undo normally reverses the human move and the reply. Online games have no takebacks and need both votes for a rematch. Rematches swap online colors.

Computer difficulty controls Stockfish skill, search depth and time budget. All five levels use the real engine and every returned move is checked against legal moves. The levels have no assigned Elo ratings. Stockfish runs in a browser worker. The original score starts at zero volume. Turn up **Ambient music** under **Audio** to hear it.

## Online hosting and sessions

The default bind address accepts connections on one computer. To try two players there, use two distinct browser sessions and join via the invite URL. Keep the host tab open.

For a trusted LAN, set `HOST=0.0.0.0` in `.env`, start the production server, then open the game using the host machine’s reachable LAN address on **both** devices. An example is `http://192.168.1.20:3001`. Open the host page at this address before copying the invite. A link containing `127.0.0.1` refers to the recipient’s own computer.

For internet play, deploy the Node service on a reachable server. Use HTTPS, a reverse proxy that preserves the Host header and both Socket.IO transports, and one server process. The frontend and socket endpoint share one origin. Configure `ALLOWED_ORIGINS` only if additional browser origins are needed. The default rate limits apply per socket and per connecting IP address.

The room creator gets White. The code admits a guest as Black. Each seat receives a private token stored in the current tab’s session storage. Refreshing the same room URL in that tab resumes the game. Each action is validated against the seat, room, current game and move number. Clocks keep running through disconnects. The default reconnect window is 60 seconds. The first expired deadline decides timeout or abandonment. Leaving an active online game resigns it.

**Operational limits.** Active rooms and seat credentials live in one Node process. A restart ends those sessions. Completed online games are archived. Local games and computer positions live in the open page, so export PGN or FEN before closing or refreshing. The app includes no public deployment or hosted database account.

## Database and configuration

No database is required for the initial game. The default archive is `server/data/results.jsonl`. The Node service creates it on the first completed online game.

To use MongoDB, start a local MongoDB service or create an application database with a MongoDB provider. Give the application account read/write access to that database. Supply the URI in the root `.env`. A local configuration looks like this.

```dotenv
HOST=127.0.0.1
PORT=3001
MONGODB_URI=mongodb://127.0.0.1:27017/chessverse
ALLOWED_ORIGINS=
GRACE_MS=60000
```

Keep secrets out of version control. Restart the server and verify that `/api/health` reports `"storage":"mongo"`. Mongoose initializes the games collection and its unique game ID index. A completed online game stores the result, timestamp, final clocks, FEN, and PGN. With no URI or a database failure, the service writes to the local archive. Use persistent disk for that directory. See [the server guide](server/README.md) for reconnect behavior, origin configuration, MongoDB inspection and the event contract.

## Tests

```powershell
npm.cmd test
npm.cmd run test:browser
```

The Node suite covers all six piece types, castling, en passant, promotion, draw rules, checkmate, illegal moves, timers, history, real Stockfish WASM, cancellation and live Socket.IO integration. Tests use temporary files and isolated ports.

The Playwright suite builds a production copy, starts a private server on port 3101, and uses installed Chrome. It covers settings persistence, audio assets, local controls, export, promotion, engine replies, two independent online seats, reconnection, rematches, 3D picking and dragging, and phone-sized touch emulation. It checks browser errors and failed asset requests. To use an installed Edge browser instead, set `$env:PLAYWRIGHT_CHANNEL = 'msedge'`. For managed Chromium, run `npx.cmd playwright install chromium` and set `$env:PLAYWRIGHT_CHANNEL = 'chromium'`. Screenshots of failed tests go to `test-results`.

For a manual database check, complete a private game with MongoDB configured, then inspect the most recent document using the query in the server guide. For hardware checks, try a long game at each quality setting and resize or rotate the display during play. Low and Medium omit planar reflections. High and Ultra use a mirrored surface for polished boards. Adaptive resolution lowers pixel density during slow frames.

## Code and assets

| Folder | Purpose |
| --- | --- |
| `client/src/chess` | Chess.js state, clocks, validation, Stockfish adapter and provisioning |
| `client/src/three` | React Three Fiber scene, camera, procedural materials, mesh definitions and GLB export |
| `client/src/game` | Socket.IO client, Howler mixer and original audio synthesis |
| `client/src/components`, `store`, `styles` | React controls, Zustand preferences, responsive styling and dialogs |
| `client/public` | Original Staunton GLB, logo, sound sprite and optional music |
| `server/src` | Express and Socket.IO entry point, rooms, clocks and result persistence |
| `client/test`, `server/test`, `e2e` | Node integration tests and browser scenarios |

The models and music are included. Regenerate them after editing their source with the following commands.

```powershell
node client/src/three/models/export.mjs
node client/src/game/audio/render.mjs
npm.cmd run build
```

The worker uses the pinned single-threaded lite build of [Stockfish.js](https://github.com/nmrugg/stockfish.js) 17.1.0. The build copies its GPLv3 license, authors, Chess.js license and dependency notices to `client/dist/engine`. See `NOTICE.txt` and `THIRD-PARTY.txt` there. Cinzel, Cormorant Garamond and Manrope are bundled through Fontsource.
