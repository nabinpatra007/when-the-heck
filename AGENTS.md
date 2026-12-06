# Working on When the Heck?!

Use Node 22.12 or later from the repository root. Install with npm. For local development use npm run dev. The Express process also runs Vite middleware. Production uses a single Express/Socket.IO service serving dist/client. Keep server-only content and client assets in their existing directories.

## Rules and boundaries

- Update public shapes and runtime command schemas together in shared/game.ts. Use explicit types and named helpers for nontrivial state changes. Keep ownership and time validation on the server.
- Keep each player’s initial card order identical. Use opaque per-round UUIDs, unique years and verified cards. Exclude used events for the duration of a match.
- Show the four candidate years in ascending order separately from the shuffled statements. Keep the bank, correct year-to-event mapping and rival submissions private until the round closes. Fallback routes and browser bundles must never serve the bank. The interactive tutorial has its own fixed example.
- Preserve the 3-second countdown, 40-second play window, 5-second reveal, four normal rounds and one double-points final. Timers and player identity belong to the server. Socket reconnects cannot restart a round.
- In solo, award one point per matched year with a maximum of 20; track completed-run bests per category on the device. In multiplayer, the first correct answer earns 10. Apply the 100 ms tie window, rounded-up delay penalty, one-point floor and bonus multiplier in server/src/engine.ts. Incorrect and absent entries earn zero. Use total score, correct count and cumulative correct time to determine the winner.
- Keep events in place while players drag or tap to match years. Provide keyboard and touch controls, live status, reduced motion and a persistent sound switch. Preserve the screen-printed 1970s palette, original CRT mascot, hard shadows and high-contrast type.
- Use the [round-writing skill](.agents/skills/write-trivia-rounds/SKILL.md) when proposing or reviewing year-matching questions.
- The source workflow for verified and pending events lives in server/data/README.md. Changes to records must retain a reliable source that supports the specific date and reveal fact.
- Never commit session tokens, credentials, build output or dependency directories.

## Before delivery

Run npm run validate, npm run typecheck, npm run lint, npm test and npm run build. Install Playwright Chromium and run npm run test:e2e against the production build. Update README.md if changing commands, configuration, scoring or the event inventory. Preserve Railway’s single-service deployment and /health route.
