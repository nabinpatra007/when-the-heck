# When the Heck?!

**Think Fast. Beat the Past.** A solo and two-player browser game where you match four historical years to four events and lock in before the buzzer. Each match lasts five rounds. Choose India for Indian trivia or Rest of the World for international trivia. Choose Random, Sports, Historical Events, Geography, or Science & Tech within either region. Friends inherit the host’s selections. Quick Clash pairs contestants searching for the same region and topic.

![The orange game-show poster, television mascot and three game modes](assets/game-preview.webp)

Download the TV question-mark logo as a [transparent PNG](assets/when-the-heck-logo.png) or [scalable SVG](client/public/question-tv.svg).

## Test on Android

[Download the signed device-test APK](https://github.com/nabinpatra007/when-the-heck/releases/download/android-v2.2/When-the-Heck-2.2.apk) from GitHub Releases. Version 2.2 runs natively on Android 8 and later, with offline solo play and online multiplayer rooms. [Phone installation instructions](android/README.md)

## Play on your computer

Install **Node.js 22.13 or later** (the current LTS is a good choice). Download the project from the green **Code → Download ZIP** button on GitHub and unzip it, or clone the repository with Git. Open a terminal in the folder that contains `package.json`. On Windows, opening that folder in File Explorer, typing `powershell` in the address bar and pressing Enter opens a terminal there.

```sh
npm install
npm run dev
```

Open **http://localhost:3000** in your browser. Keep the terminal open while playing. Press Ctrl+C to stop. Running the production version locally uses these commands after installation.

```sh
npm run build
npm start
```

- **Beat Your Buddy** lets you create a room, copy its invitation link or give a friend the six-character code. Both contestants press **I’m ready**. The game starts automatically. For a two-player test on one computer, open the invitation in a second browser or private window and use another nickname.
- **Quick Clash** pairs signed-in players by region and topic. If nobody joins in time, an anonymous replay or modeled practice rival fills the seat. Practice counts toward streaks and is excluded from human duel wins and rankings. A waiting player can cancel or explicitly switch to Single Player. Ordinary tabs in the same browser profile share a signed device cookie so they cannot match with each other. Private rooms allow two tabs to test together.
- **Single Player** gives one point per correctly matched year, up to 20 in five rounds. Guests can play all five rounds. For signed-in players, completed runs update the personal best for the selected region and topic.
- **Daily Challenge** deals one shared five-round set each UTC day, alternating regions. Guests can practice. Signed-in players have one attempt and appear on the daily leaderboard. The weekly leaderboard compares each player’s best daily or solo score for that region.
- **How to play** opens an untimed practice round with four example cards. Music starts off for a new browser. With Music enabled, the first interaction starts an original brass-and-mallet intro and each 40-second round has 30 seconds of funk backing followed by a 10-second suspense cue. Locking in ends your backing track and plays a rising chime for a correct answer or a descending buzzer for a wrong answer. Open Menu for your nickname, account records, theme, music and all-audio controls. Music mutes just the backing track. All audio mutes music and effects together. Leave run or Leave room appears here during a game. How to play is available from the home screen. The game respects your browser’s reduced-motion setting.

A localhost invitation works on the same computer. For a friend on your Wi-Fi, open the game using your computer’s local network IP and port before copying the invitation. For a friend elsewhere, use the public Railway URL.

## On the clock

A perfect solo round also shows a speed rating from 0 to 100, the percentage of the server's play window remaining at lock-in. The maximum solo score is still 20.

Optional solo Second Chance allows one re-lock before the original deadline. A re-lock costs one point, with a zero-point floor. Keeping the first answer costs nothing.

Hands separate candidate years by at least four years in rounds 1–3, two in round 4, and one in round 5 whenever the remaining pool permits.

In duels, every fully correct order earns **10 base points**. A locked answer with one or two matches earns **1 point per match**. Only a fully correct answer qualifies for a speed bonus. Zero matches or a timeout earn zero. The first correct lock and any correct lock within 100 ms receive the full speed bonus (default **3**). After 100 ms the bonus is `max(0, DUEL_SPEED_BONUS_MAX - ceil(delay_ms / 1000))`, measured from the first correct lock. At the default, a delay of 101 ms earns 12 points total, and a delay of 3 seconds earns 10. Round five doubles all awards, so two matches earn 4 and a perfect round earns 20–26 with the default bonus. The default match maximum is **78 points**, with four rounds at 13 and one at 26. A custom bonus changes the maximum to `6 × (10 + DUEL_SPEED_BONUS_MAX)`. The former classic curve and DUEL_SCORING setting have been retired.

A closed round can show the percentage of human plays that matched all four events. Each card must have at least 30 human plays. The percentage and displayed sample size use the exact set of four events, across statement orders, including the just-closed round. Guests count, timeouts count as misses and simulated rivals are excluded. These anonymous counters are for the reveal only.

Drag each year onto its event, or tap a year and tap the matching event. A year can be used once. Placing a year on an occupied event releases its previous year back to the bank. Assigned tiles turn dark. Tap an assigned event with no year selected to clear it. Use Undo or Reset to edit. Keyboard users can select a year with 1–4 and place it with A–D. Backspace undoes, Escape clears, and the Lock it in! button submits a complete set. Both contestants see the same events and year choices.

Each round opens after a three-second countdown and lasts up to 40 seconds. By default the server accepts one complete answer per round per player. The TV bezel drains once per second around the board, following the visible screen on phones. It turns burnt orange in the final ten seconds. Each submitted answer receives a private match-count stamp. System, Light, and Dark themes are available in Menu.

After a submission is accepted, a private color-coded match count pulses in the center of the screen, then settles above the board. Reduced-motion mode displays a still stamp. The full timeline and both players’ results appear once the round closes. Results display for five seconds. The reveal shows the actual years, how many years each player matched, time taken, points and a sourced fact. Server receipt time includes network latency. Ties go to the player with more correct rounds and then less total time taken on correct rounds. An exact tie is a draw.

Refresh in the same tab to reclaim your seat. A temporary connection loss starts a 30-second grace period while round clocks continue. An explicit departure forfeits immediately. A player still disconnected after the grace period forfeits an ongoing match. A completed result stands. After a forfeit the winner can reopen the lobby using the same code. After a normal match both players can request another game in the room.

## Put it on Railway

1. Sign in to Railway. Select **New Project → Deploy from GitHub repo**. If the repository is missing, configure Railway’s GitHub app and give it access to **nabinpatra007/when-the-heck**. Railway access is separate from Codex access.
2. Select the repository and the **main** branch. Leave the service root at the repository root. The included `railway.json` configures a single Railpack service, the build command `npm run build`, start command `npm start` and health check `/health`.
3. In the service’s **Settings → Networking**, generate a public domain. Railway supplies `PORT`. Let it detect the port or select the service’s listening port if prompted.
4. Under **Variables**, set `PUBLIC_ORIGIN` to your allowed HTTPS origins, canonical domain first. Deploy the change. Open the generated domain and try a solo round, then send a private room invitation to another device.
5. To update, push changes to the connected branch with automatic deployments enabled, or deploy the latest commit in Railway. A restart ends active rooms. Schedule updates between matches.

Railway manages TLS and proxies Socket.IO on the same origin as the page. Use one replica and disable sleeping for uninterrupted games. Hosting availability and pricing depend on your Railway account.

### Player accounts

On the home screen, open **Menu → Sign up** to create a username and password. Signing in on any device shows completed solo runs, personal bests by region and topic, completed duels and duel wins in the profile. The server records results when the fifth round closes. Guests can play solo and see their current run score. A signed-in account is required to save results, track current and longest daily play streaks, and join Quick Clash. Guests may host or join private duels by link and can claim their completed result after signing in. Completing a solo run or duel counts once per UTC day toward the streak. Earlier undated account results still count toward scores and totals.

For Railway, attach a **Volume** to the game service, mount it at `/data`, and apply the deployment. The app detects Railway’s volume mount path and stores `accounts.sqlite` there. Enable volume backups in Railway for recovery. A production service without persistent account storage continues to serve guest games. Local development uses `.local-data/accounts.sqlite`. To run on another host, set `ACCOUNT_DB_PATH` to a file on persistent storage. Run a single game service instance.

### Configuration

A local `.env` in the project root is loaded on startup. Copy `.env.example` to create one if needed. No keys or paid APIs are required.

| Variable | Default | Purpose |
| --- | --- | --- |
| PORT | 3000 | HTTP and Socket.IO listener on all interfaces. Railway supplies this automatically. |
| CANONICAL_REDIRECT | false | Redirect page requests to the first public origin when enabled. |
| PUBLIC_ORIGIN | Incoming request host | Comma-separated allowed origins, canonical first. Use https://whentheheck.online,https://when-the-heck-production.up.railway.app for both hosts. |
| GHOST_ENABLED | true | Allow a practice rival when Quick Clash cannot find a human. |
| GHOST_MIN_WAIT_MS / GHOST_MAX_WAIT_MS | 8000 / 20000 | Bounds of the random human-only search window. |
| GHOST_DISCLOSURE | after_match | Show the practice-rival notice on completion. Set to none to omit. |
| EVENTS_PATH | Railway volume/events.json or local public sample | Private server-side question file. |
| DUEL_SPEED_BONUS_MAX | 3 | Maximum speed bonus per normal duel round. Set to 0 for base-only scoring. |
| ANALYTICS_ENABLED | On in Railway, off locally | Enable daily aggregate counters. |
| ROUND_MS | 40000 | Official round duration in milliseconds. Integer from 1000 to 120000. Production rules use 40000. |
| CHROMIUM_PATH | Playwright-managed Chromium | Optional local browser executable for end-to-end tests. |

### Private question storage

Set `EVENTS_PATH` to an absolute private JSON path. Railway defaults to `/data/events.json` on a volume mounted at `/data`. The build validates the public sample. Startup validates the private file and regional inventory. The 40-card public sample supports local Random play. Tests supplement it with generated fixtures. Use `EVENTS_PATH=/absolute/path/events.json npm test` to exercise a private bank.

For the prepared Railway release, POST the reviewed private file as `application/octet-stream` to `/internal/provision-events` over HTTPS. Only the exact file matching the release SHA-256 is accepted and the server atomically installs it on the volume. Future custom files can be installed directly through private volume administration. Check `bankReady` at `/health` after installation. The game never serves the file.

Deploy between games. A deployment restarts the service and ends active matches. Completed account results remain on the mounted volume.

Each reveal opens a separate correction form. Its opaque reference expires within a day. Moderators can review the card_reports table on the private account volume.

ANALYTICS_ENABLED controls daily aggregate counters for visits, starts, completions, share clicks and sign-ups. Defaults to on in Railway and off locally. The metrics table contains only UTC day, event name and count. HTTP errors log a request ID and status.

## Files and edits

| Location | What it controls |
| --- | --- |
| client/src/Landing.tsx, client/src/style.css | Poster, mode cards, responsive layout and animations. Edit the color variables at the beginning of the stylesheet to change the palette. |
| client/src/main.tsx, client/src/Board.tsx | Tutorial, lobby, game board, scoreboards, results, socket subscriptions and navigation. |
| client/src/sound.ts | Music playback and synthesized arcade effects. The three original music recordings are in client/src/audio. |
| client/public, assets | Television mascot, favicon, font licenses, editable mascot vector and preview image. Fonts are served locally. |
| shared/game.ts | Public TypeScript types and runtime validation for inbound game commands. |
| server/src/main.ts | Express entry point, Vite dev middleware, production static files and health check. |
| server/src/rooms.ts | Room membership, matchmaking, lifecycle timers, reconnect tokens and filtered player snapshots. |
| server/src/engine.ts | Question selection, solo and multiplayer scoring, and tie-breaks. Change scoring here and update the corresponding tests. |
| server/data/events.json | Small public development sample from the original catalogue. |
| scripts/validate-events.mjs, tests | Catalog checks, rules tests, real Socket.IO client integration tests and Playwright browser tests. |

The web catalog includes **965 verified events**, including **451 tied to India**, spanning **the medieval era through the 2020s** and 17 editorial categories. Each record has a source link. To add an event, copy a record, give it a stable new ID, check the year and fact against the source, then run `npm run validate`. The full editorial workflow and source notes are in the event-bank guide. [Event-bank guide](server/data/README.md)

## Run the checks

```sh
npm run validate
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The browser tests launch a temporary production server on port 4317. On Linux CI, Playwright also offers `npx playwright install --with-deps chromium` for hosts missing browser libraries. The entire two-player match test exercises actual countdowns and result screens. The test runner resolves event years using its own fixture or an explicitly configured private bank, independently of both browsers.

## Troubleshooting and limits

- **The terminal cannot find npm**. Install Node.js, close and reopen the terminal, then run `node -v` and `npm -v`.
- **Port is busy**. Stop the previous game process or set a different `PORT` in `.env`.
- **A friend cannot connect**. Use the deployed HTTPS domain or a reachable LAN address in the invite. Check that `PUBLIC_ORIGIN` matches your browser’s origin exactly.
- **Room expired or full**. A room holds two players. Reload the original tab to reconnect with its private seat token. Use a fresh room after a service restart.
- **Nobody appears in Quick Clash**. A different browser profile must be actively searching at the same time. A ten-minute search expiry clears stale entries. Single Player is available immediately.
- **Production build cannot find Vite or TypeScript**. Install development dependencies for the build step. The finished Express process uses the production dependencies.
- **Single-server scope**. Rooms, queues and reconnect tokens live in memory. Idle lobby/final rooms expire after approximately one hour. Browser storage holds nickname, sound preference and a tab-scoped reconnect token. Nicknames can repeat. Separate profiles or devices can belong to the same human.
- **Deployment confidence**. Automated checks cover Chromium on desktop and a 360-pixel mobile viewport. Real-device Safari testing and load testing are separate release checks.

To scale beyond one server, centralize authoritative room state, queue pairing, reconnect ownership and deadline scheduling in a shared store with atomic updates. Add a Redis Socket.IO adapter for cross-instance delivery and configure sticky routing if retaining HTTP polling. PostgreSQL can hold event revisions, accounts and match history. The current client projection and scoring functions can continue to serve those features.
