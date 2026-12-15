<div align="center">
  <img src="chessverse/client/public/knight.svg" width="62" alt="">
  <h1>Chessverse 3D</h1>
  <p>Challenge Stockfish, share a board, or invite a friend to a private match.</p>
  <p>
    <a href="https://chessverse-3d-066o.onrender.com/"><strong>Play Chessverse 3D</strong></a>
    &nbsp; · &nbsp;
    <a href="https://chessverse-3d-066o.onrender.com/guide">How to play</a>
    &nbsp; · &nbsp;
    <a href="#run-locally">Run locally</a>
    &nbsp; · &nbsp;
    <a href="#deploy-on-render">Deploy on Render</a>
  </p>
</div>

[![Chessverse 3D home screen with the Royal Gold board and custom Staunton pieces](chessverse/docs/Home.png)](https://chessverse-3d-066o.onrender.com/)

Chessverse 3D is a browser-based chess game built with React, TypeScript and Three.js. Rotate the board to inspect a position, drag a piece to make a move, or type algebraic notation. Stockfish runs on your device. In online games, a Node.js server validates every move and keeps both clocks in sync.

**Live deployment** · [chessverse-3d-066o.onrender.com](https://chessverse-3d-066o.onrender.com/) · [Service health](https://chessverse-3d-066o.onrender.com/api/health)

> [!TIP]
> The demo runs on Render’s Free plan. After a period of inactivity, the first visit can take about a minute while the service starts.

## Choose a game

| Mode | How to start | What to expect |
| --- | --- | --- |
| [Play vs Computer](https://chessverse-3d-066o.onrender.com/new/computer) | Choose White or Black, a difficulty level and a clock. | Stockfish plays the other side. Pick Black to let the engine open. |
| [Local Multiplayer](https://chessverse-3d-066o.onrender.com/new/local) | Take turns on one device. | Enable **Rotate after each turn** to face the board toward the next player. |
| [Online Multiplayer](https://chessverse-3d-066o.onrender.com/new/online) | Create a private room or join with a six-character code. | Both players see the same position, clocks and move history. |

### Invite a friend

1. Open [Online Multiplayer](https://chessverse-3d-066o.onrender.com/new/online), choose a time control and select **Create Private Room**.
2. Use **Copy invite** or share the six-character code privately.
3. Your friend opens the link and selects **Join Game**. The host plays White, the guest plays Black, and White’s clock starts when the guest joins.
4. After the game, both players can select **Rematch** to swap colors and play again in the same room.

If your connection drops, refresh the room in the same tab. The default reconnect window is 60 seconds. The clock keeps running, so a timeout can end the game sooner. Confirming **Exit** during an active online match counts as resignation.

## Playing the game

![A match against Stockfish after 1. e4 d5, showing the board, clocks, move list and controls](chessverse/docs/Match.png)

| Action | Control |
| --- | --- |
| Move a piece | Click or tap the piece and its destination, or drag and drop it. |
| Enter a move | Type `e4`, `Nf3` or `g1f3` in **Enter move** and press Enter. |
| Castle | Move the king two squares toward its rook, or enter `O-O` or `O-O-O`. |
| Promote | Choose a queen, rook, bishop or knight when a pawn reaches the last rank. |
| Rotate and zoom | Drag an empty square to orbit. Scroll or pinch to zoom. |
| Pan or reset | Right-drag or Shift-drag to pan. Use **Reset camera** to restore the playing angle. |
| Change perspective | **Flip board** reverses the view without changing whose turn it is. |
| Revisit a move | **Undo**, **Redo** and **Restart** are available in computer and local games. |
| Save a game | **PGN** downloads the move history. **FEN** copies the current position. |

### Rules and clocks

Chess.js generates legal moves, including castling and en passant. The game detects check, checkmate, stalemate and insufficient material. It automatically declares a draw on threefold repetition or when the fifty-move threshold is reached.

| Bullet | Blitz | Rapid | Classical | Untimed |
| --- | --- | --- | --- | --- |
| `1+0`, `2+1` | `3+0`, `5+0` | `10+0`, `15+10` | `30+0` | Unlimited |

In `15+10`, each player starts with 15 minutes and gains 10 seconds after completing a move. Only the active player’s clock runs. Opening a menu does not pause it.

### Try a promotion in one move

Open [Local Multiplayer](https://chessverse-3d-066o.onrender.com/new/local), expand **Custom starting position**, paste this FEN and start the game.

```text
7k/P7/8/8/8/8/8/6K1 w - - 0 1
```

Move the pawn from **a7** to **a8** and choose **Knight**. The move list shows `a8=N`. With only a king and knight against a lone king, the game ends in a draw by insufficient material. Restart and choose **Queen** to explore a different ending.

### Board and sound

- **Board themes** include Royal Gold, Classic Wooden, Black Marble, Emerald Luxury and Frosted Silver.
- **Piece finishes** include Imperial, Rosewood and Platinum. The original Staunton models use separate body and trim meshes.
- **Graphics settings** control resolution, shadows, ambient light, camera angle and animation speed. Adaptive resolution lowers pixel density when rendering slows down.
- **Move feedback** includes legal destinations, last-move highlights, check warnings, capture animations and sound cues.
- **Audio settings** control master volume, sound effects and ambient music. Raise **Ambient music** under [Settings](https://chessverse-3d-066o.onrender.com/settings) → **Audio** to hear the piano score.

The browser remembers your preferences. Export PGN or copy FEN before closing a computer or local game. Refreshing the page clears that match.

## How it works

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Interface | React 19, TypeScript, Vite, Tailwind CSS | Menus, player panels, clocks and responsive layouts |
| Navigation and state | React Router, Zustand | Game setup routes and saved preferences |
| 3D scene | Three.js, React Three Fiber, Drei, WebGL 2 | GLB models, board materials, lighting, camera and pointer input |
| Presentation | Framer Motion, Lucide React, Howler.js | Dialog transitions, icons, sound effects and music |
| Chess | Chess.js, Stockfish.js 17.1, WebAssembly | Move validation, draw detection and engine search |
| Online play | Node.js, Express 5, Socket.IO | Private rooms, player sessions, server clocks and reconnects |
| Storage | Mongoose, MongoDB or JSON Lines | Completed online games, final positions and PGN |

### Stockfish difficulty

The [engine adapter](chessverse/client/src/chess/ai.ts) runs Stockfish 17.1 Lite in a Web Worker. It shortens the search budget when the clock runs low and checks the engine’s reply against the current legal moves.

| Level | Skill | Depth limit | Maximum search budget |
| --- | ---: | ---: | ---: |
| Beginner | 0 | 1 | 100 ms |
| Easy | 4 | 4 | 200 ms |
| Medium | 9 | 9 | 450 ms |
| Hard | 15 | 15 | 900 ms |
| Expert | 20 | 25 | 1,800 ms |

The five levels have no calibrated Elo ratings.

### Online move validation

```mermaid
sequenceDiagram
    participant W as White
    participant S as Room server
    participant B as Black
    W->>S: Create room with a time control
    S-->>W: Room code and private seat token
    B->>S: Join with room code
    S-->>B: Private seat token and position
    S-->>W: Opponent connected, start clock
    W->>S: Submit e2 to e4 with game ID and ply
    S->>S: Check seat, turn, deadline and legality
    alt Legal move
        S-->>W: Updated position, history and clocks
        S-->>B: Updated position, history and clocks
    else Illegal or stale move
        S-->>W: Reject move and keep current position
    end
```

The server owns the room state. Each private seat token stays in its player’s tab session. The invite contains only the room code. See the [server guide](chessverse/server/README.md) for event payloads, rate limits and reconnection behavior.

## Run locally

Use **Node.js 24**, npm, Git and a browser with WebGL 2 and WebAssembly enabled. MongoDB is optional.

```bash
git clone https://github.com/Yashhh0101/Chessverse-3D.git
cd Chessverse-3D/chessverse
npm ci
npm run dev
```

Open [the development app](http://127.0.0.1:5173). Vite serves the client on port `5173` and proxies `/api` and `/socket.io` to the Node server on port `3001`. Press **Ctrl+C** to stop both processes.

> [!IMPORTANT]
> Run npm commands from **`Chessverse-3D/chessverse/`**. This folder contains both [package.json](chessverse/package.json) and [package-lock.json](chessverse/package-lock.json).

On Windows, double-click [Play Chessverse.cmd](chessverse/Play%20Chessverse.cmd) inside the downloaded project. It installs missing dependencies, builds the client when needed and opens the game. In PowerShell, use `npm.cmd` in place of `npm` if script execution is restricted.

### Configuration

The defaults work for local play. To change them, copy [`.env.example`](chessverse/.env.example) to `chessverse/.env`. Keep credentials out of Git.

```dotenv
HOST=127.0.0.1
PORT=3001
GRACE_MS=60000
ALLOWED_ORIGINS=
MONGODB_URI=
```

| Variable | Purpose |
| --- | --- |
| `HOST` | Bind locally with `127.0.0.1` or use `0.0.0.0` on Render. |
| `PORT` | HTTP and Socket.IO port. Render supplies this value automatically. |
| `GRACE_MS` | Time allowed for a disconnected player to return, in milliseconds. |
| `ALLOWED_ORIGINS` | Optional comma-separated list of additional browser origins. Leave empty for same-origin play. |
| `MONGODB_URI` | Optional MongoDB connection string for completed online games. |

For local MongoDB, set `MONGODB_URI=mongodb://127.0.0.1:27017/chessverse` and restart the server. Check [local health](http://127.0.0.1:3001/api/health) for `"storage":"mongo"`. With no database connection, completed online games go to `server/data/results.jsonl`.

### Production build

Stop the development server first if it is using port `3001`. From the application folder, run the following commands.

```bash
npm ci --include=dev
npm run build
npm start
```

Open [the production build](http://127.0.0.1:3001). The build copies the Stockfish worker and WASM files, checks TypeScript and bundles the client into `client/dist/`. Express serves that directory and the multiplayer service from one origin.

## Deploy on Render

Create a **Web Service** in the [Render Dashboard](https://dashboard.render.com/) and connect the GitHub repository. The frontend and Socket.IO backend run together in one Node process.

| Render setting | Value |
| --- | --- |
| Branch | `main` |
| Root Directory | `chessverse` |
| Language | Node |
| Build Command | `npm ci --include=dev && npm run build` |
| Start Command | `npm start` |
| Health Check Path | `/api/health` |
| Instances | `1` |

Add these values under **Environment** and deploy.

```dotenv
HOST=0.0.0.0
NODE_ENV=production
NODE_VERSION=24.24.0
```

If `npm ci` cannot find a lockfile, check [Render’s Root Directory setting](https://render.com/docs/monorepo-support#setting-a-root-directory). Choose `chessverse` and keep the build and start commands relative to that folder.

**Storage and restarts**

Active rooms stay in server memory and end on restart. The demo uses file storage, which [Render Free](https://render.com/docs/free#local-files-lost-on-redeploy) clears on restarts, redeploys and spin-downs. Set `MONGODB_URI` in Render to retain completed online results across deployments. MongoDB stores game records separately from live room sessions.

## Testing

Run both suites from `chessverse/`.

```bash
npm test
npm run test:browser
```

| Suite | Coverage |
| --- | --- |
| [Local chess](chessverse/client/test/local.test.ts) | Piece movement, special moves, checkmate, draws, FEN, PGN, clocks and undo/redo |
| [Stockfish](chessverse/client/test/stockfish.test.ts) | Real WASM searches at all five levels, cancellation and invalid engine replies |
| [Room server](chessverse/server/test/online.test.mjs) | Two-client synchronization, illegal moves, reconnection, abandonment, timeouts and rematches |
| [Playwright](chessverse/e2e/game.spec.ts) | 3D clicks and drags, promotion, settings, engine replies, room recovery and mobile touch emulation |

The browser suite builds the app and starts a test server on port `3101`. It uses installed Chrome by default. For Playwright-managed Chromium, run `npx playwright install chromium` and set `PLAYWRIGHT_CHANNEL=chromium` in your shell before running the suite.

## Source guide

| Start here | What you can change |
| --- | --- |
| [App.tsx](chessverse/client/src/App.tsx) | Game modes, turn handling, promotion and results |
| [Chrome.tsx](chessverse/client/src/components/Chrome.tsx) · [Panels.tsx](chessverse/client/src/components/Panels.tsx) | Home screen, setup, settings, **About** and **How to Play** |
| [Match.tsx](chessverse/client/src/components/Match.tsx) | Player clocks, captured pieces, move history and exports |
| [Board.tsx](chessverse/client/src/three/Board.tsx) · [Camera.tsx](chessverse/client/src/three/Camera.tsx) | Rendering, selection, drag-and-drop and camera controls |
| [models.ts](chessverse/client/src/three/models.ts) · [surfaces.ts](chessverse/client/src/three/surfaces.ts) | Piece geometry, gold trim and procedural textures |
| [local.ts](chessverse/client/src/chess/local.ts) · [ai.ts](chessverse/client/src/chess/ai.ts) | Chess rules, clock logic and engine settings |
| [online.ts](chessverse/client/src/game/online.ts) · [room.mjs](chessverse/server/src/room.mjs) | Socket.IO client, server-side moves and room lifecycle |
| [results.mjs](chessverse/server/src/results.mjs) | MongoDB and file storage |
| [preferences.ts](chessverse/client/src/store/preferences.ts) · [audio.ts](chessverse/client/src/game/audio.ts) | Saved preferences, volume and music playback |

The project includes the generated models and audio. After changing their source, rebuild the assets from `chessverse/`.

```bash
node client/src/three/models/export.mjs
node client/src/game/audio/render.mjs
npm run build
```

## Credits

- [Stockfish.js](https://github.com/nmrugg/stockfish.js) supplies the chess engine. See the [engine notice](https://chessverse-3d-066o.onrender.com/engine/NOTICE.txt), [authors](https://chessverse-3d-066o.onrender.com/engine/AUTHORS.txt) and [GPLv3 license](https://chessverse-3d-066o.onrender.com/engine/GPL-3.0.txt).
- [Chess.js](https://github.com/jhlywa/chess.js) provides the rules and move notation. [Chess.js license](https://chessverse-3d-066o.onrender.com/engine/chess.js-LICENSE.txt).
- [Three.js](https://threejs.org/) and [React Three Fiber](https://github.com/pmndrs/react-three-fiber) render the board. Cinzel, Cormorant Garamond and Manrope are bundled through Fontsource. [Third-party notices](https://chessverse-3d-066o.onrender.com/engine/THIRD-PARTY.txt).
