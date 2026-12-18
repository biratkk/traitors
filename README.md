# The Traitors Dashboard

A shared-screen game for a Traitors-style party. The TV runs the game: it creates or joins a room, sets the number of traitors, starts the first mission, shows mission briefings and timers, and plays local sound cues. Players join on their phones to see their secret role, vote, and make night choices. The shared game has no separate host device. Bring your own accusations.

## Get started

Use Node.js 20.19 or later, or Node.js 22.12 or later. Vite 8 requires these versions.

```bash
npm install
npm run dev
```

Open the URL that Vite prints. Add Supabase configuration before starting a shared game. New games start with no players.

```bash
npm run build      # Build the app into dist/
npm run preview    # Serve the production build locally
npm run lint       # Run Oxlint
npm run typecheck  # Check TypeScript types
```

## Run the tests

The end-to-end tests exercise the shared TV and player views in Chromium and Firefox. The legacy dashboard tests use an isolated test build in Chromium. The shared-game browser tests run against an isolated PGlite database on localhost. The test server applies all migrations to that database, and the tests ignore hosted Supabase credentials. Install the browsers once, then run the suite.

```bash
npx playwright install chromium firefox
npm test
```

GitHub Actions runs typecheck, lint, the database SQL tests, and the browser tests on pushes and pull requests. The database job applies all migrations to a local PostgreSQL service, then runs each file in `supabase/tests/` inside its own transaction and rolls it back. The Vercel deployment is separate from the GitHub Actions workflow.

## Run a game

1. On the TV, choose TV. Create a game or rejoin an existing game with its room code. The TV displays the room code and stays the control screen. The TV does not show unrevealed roles.
2. Players choose Player and join with the room code and their names.
3. Open **Mission supplies** on the TV to prepare before play. Set the number of traitors and start the first mission. At least three players must join, and the traitor count must leave the faithful in the majority. Players can show or hide their assigned role on their phones.
4. Use the arrows next to the sound control to move through Setup, How to play, Scoring, Timing, and Challenge. The room timer keeps running as you change pages. Living players can skip it from their phones. When the mission ends, the TV gives the group 30 seconds to check its work before the round table begins. The group keeps score by hand. Mission supplies opens in its own dialog so the lobby does not scroll.
5. At the round table, players discuss and then vote on their phones. The vote waits for every living player. If the vote ties, the tied players get defense turns before a revote. Further ties repeat the process. An alive player can skip the discussion timer from their phone. When many players are still alive, the phone ballot shows eight targets at a time with Previous and Next.
6. The banished player stands and reads a private prompt on their phone. The TV shows their role when it is revealed.
7. During the night, everyone puts on a blindfold. Traitors choose the same victim on their phones and lock in. The night waits for every living traitor to agree and lock in. The TV plays cues and announces the morning result.
8. The next mission follows. Mission numbers increase, and the four briefings repeat in order.

The four missions are The Portrait Grid, The House Ledger, The Coded Letter, and The Courtyard Toss. Their notes are in `MISSIONS.md`. The Challenge page shows the mission material and any activity stopwatch. The same room and mission number produce the same material on rejoin, but activity stopwatches start over.

After a banishment or night kill, the app checks for a winner. The faithful win when no traitors remain. The traitors win when they equal or outnumber the faithful. The TV shows the finale.

## TV sound

Select **Test sound** on the TV before play. If the browser has not started audio yet, select **Enable sound** first. If you hear nothing, check the device volume, mute switch, and speaker output.

The TV makes its own cues for game phases and mission timers. It also plays quiet background sound at night. Mute stops both. No audio files are downloaded for the shared game. The legacy dashboard still uses its bundled clips.

A shared game still needs a network connection. The local cues do not make the game playable offline.

## Install on a tablet or TV device

Open the deployed site over HTTPS. In Firefox or Chrome on Android, open the browser menu and select "Install" or "Add to Home screen". On an iPad, open the site in Safari, tap Share, and select "Add to Home Screen".

Installation adds a home-screen icon. Test the full flow on the target devices before the game.

## Project files

| Path | Purpose |
| --- | --- |
| `src/Multiplayer.tsx` | Landing, TV and player join flow, in-tab participant identity, and server requests |
| `src/GameViews.tsx` | Shared TV and player screens |
| `src/tv/` | TV mission pages, material, local stopwatches, and synthesized sound cues |
| `src/App.tsx` | Legacy v1 host dashboard, used only by the isolated test build |
| `src/theme.css`, `src/gameTypes.ts`, and `src/playerColors.ts` | Shared theme tokens, game-state types, and player token colours |
| `src/App.css` and `src/multiplayer.css` | Layout and styles |
| `src/sounds.json` | Legacy soundboard labels and file paths |
| `public/sounds/` | Legacy bundled audio and source credits |
| `MISSIONS.md` | Research notes and source text for the four TV mission briefings |
| `supabase/migrations/` | Database migrations, applied in filename order |
| `supabase/tests/` | SQL tests run by CI in rollback transactions |
| `tests/` | End-to-end tests |
| `docs/GLOSSARY.md` | Game and application terms |
| `docs/GOAL.md` | Original game brief and planned flow |

The app uses React, Vite, TypeScript, and Lucide icons. The shared TV cues are synthesized in `src/tv/`. The legacy dashboard uses bundled sound effects from Mixkit; see `public/sounds/CREDITS.md` for the license link and credits.

## Current limits

Game state is stored in Supabase. Participant identity lasts only in the active tab. A reload or fresh visit returns to the landing screen. A disconnected phone can rejoin with the room code and, for players, the same name. A returning player keeps their role, vote, and status. Anyone who knows the room code can join as the TV and control the game. Anyone who knows a player's name and the room code can rejoin as that player and see their role and state. Use this only with people you trust.

Leave is available in every view. It returns you to the landing screen. It does not delete the room or remove the player.

A room expires 24 hours after it was created. Activity does not extend the expiry. The server rejects an expired room code on every read and action. Physical cleanup is not guaranteed, so expired rooms may remain in the database.

The app polls Supabase every two seconds. A timed phase advances after its deadline when a device requests state; it does not advance while every device is closed. The TV can use manual controls to override a wait.

The shared views are sized to fit one screen at 1920×1080, 1366×768, 1024×600, 844×390, 390×844, 360×740 and 320×568. Very short, very narrow or unusual viewport shapes are not guaranteed.

Votes wait for every living player. Nights wait for every living traitor to agree and lock in. Neither has a timeout.

The app does not record mission scores.

Personalized narration is not implemented. Banishment uses a written prompt, and the morning announcement is written text.

The shared game needs a network connection. There is no offline guarantee.

## Legacy dashboard

The v1 host dashboard in `src/App.tsx` is kept only for the isolated test build. It has local player controls, a soundboard, and bundled sound effects. `src/main.tsx` loads it only when `VITE_E2E_LEGACY=true` and the URL includes `?local-preview`. It is not part of the shared TV and player game.

![The legacy host dashboard with game controls and sample players](public/home.png)

## Version 2 development

Version 2 uses a dedicated Supabase project for shared game state. Copy `.env.example` to `.env.local` and set the project URL and publishable key. Never put a service-role key in a `VITE_` variable. Apply the SQL migrations in `supabase/migrations/` to the dedicated project in filename order. The app does not apply migrations at runtime.

An existing install must apply `supabase/migrations/20261206020000_tv_controlled_flow.sql` before deploying this version. Apply it in filename order with the other migrations so its rooms have the schema the TV flow expects. A fresh install applies all migrations in filename order.

The browser uses only the publishable key. Do not use an existing project with unrelated tables.
