# Glossary

This glossary defines terms used in the shared TV and player game, the legacy dashboard, and the game brief.

## People and roles

| Term | Meaning |
| --- | --- |
| Host | The person who runs the game. In the shared game, the TV performs this role. The host does not play. The legacy test dashboard is a host screen. |
| TV | The shared screen and the game control screen. It creates or joins a room, sets the number of traitors, starts the game, shows briefings and timers, and plays local cues. The TV does not show unrevealed roles. |
| TV session | The control identity created when a device creates a room or rejoins as the TV. It can send game commands. Anyone who knows the room code can join as the TV. |
| Player | A person taking part in the game. Players join with the room code and their names. Each player gets a stable player token colour. |
| Player token | The small initial badge that identifies a player. The same muted colour follows the player across the TV player list and phone ballot. |
| Faithful | A player whose goal is to remove the traitors. Roles are assigned when the TV starts the game. |
| Traitor | A player who secretly works against the faithfuls. Roles are assigned when the TV starts the game. |

## Game actions and states

| Term | Meaning |
| --- | --- |
| Game start | The TV sets the traitor count and starts the first mission. It needs at least three players, and the traitor count must leave the faithful in the majority. |
| Alive | A player who is still in the game. |
| Kill | Remove a player from the game. Traitors choose the victim together at night. |
| Killed | The status of a player marked out through Kill. |
| Banish | Remove a player after a phone vote and a role reveal. |
| Banished | The status of a player marked out through Banish. |
| Round table | A timed discussion followed by a phone vote to choose someone to banish. An alive player can skip the discussion timer from their phone. |
| Defense | A speaking turn for a tied player before a revote. |
| Revote | A new vote restricted to the players tied in the previous vote. |
| Night | The phase when living traitors choose a victim on their phones. The night waits for all living traitors to agree and lock in, with no timeout. |
| Blindfold countdown | The time after all traitors lock the same victim. The traitors put their blindfolds back on. |
| Start of day | The legacy dashboard sound played to begin the day. |
| Night falls | The legacy dashboard sound played to begin the night. |
| Mission | A timed group activity. The TV shows its briefing, preparation checklist, sample material, and local timers. The group runs the activity and keeps score by hand. |
| Mission briefing | The TV explanation of a mission, drawn from one of the four entries in `MISSIONS.md` and split across the mission pages. Mission numbers increase, and the briefings repeat in order. |
| Mission page | One of five TV pages for a live mission: Setup, How to play, Scoring, Timing, and Challenge. Back and Next change the page on the TV only. They do not change the room schema or the game phase, and the room timer keeps running. |
| Mission material | The pattern, number order, letter set, or cup order generated on the TV for a mission. It is not stored or sent. |
| Mission stopwatch | A local TV timer for a mission stage. It is separate from the room timer and resets when the TV rejoins. |
| Mission complete | The phase after a mission. The TV shows the mission solutions and a 30-second score check, then the round table starts. |
| Automatic loop | The default game flow. Expired timed phases advance when a device polls. Votes wait for every living player, and nights wait for every living traitor to agree and lock in. Neither has a timeout. The TV can override a wait. |
| Manual control | A TV override for the automatic loop. It is not a separate mode or host role. |
| Skip | An alive player's phone action that ends the mission or round-table timer. |
| Win check | The check after a banishment or night kill. The faithful win when no traitors remain. The traitors win when they equal or outnumber the faithful. |
| Finale | The end screen after a win check. |

## App and audio

| Term | Meaning |
| --- | --- |
| Dashboard | The game control screen. The shared game uses the TV as its dashboard. The legacy v1 host screen is also called the dashboard. |
| Landing screen | The screen where a participant chooses TV or Player. A participant returns here after leaving a game. The legacy test build can also open the host dashboard. |
| Participant identity | The participant type (TV or player), room, and player name used to join a game. |
| Rejoin | Join an existing room again with its code and, for players, the same name. A returning player keeps their secret role, vote, and status. |
| Leave | Return to the landing screen. Leaving does not delete the room or remove the player. |
| TV cue | A short sound the TV makes for a game event, such as the start of a vote or the end of a challenge timer. |
| Night atmosphere | Quiet background sound on the TV during the night and blindfold phases. |
| Sound effect | A bundled audio clip used by the legacy dashboard's soundboard. |
| Loop | Repeat a legacy sound effect until it is stopped. |
| Mute | The TV control that stops cues and background sound. |
| Test sound | A visible TV control that plays a cue so you can check the volume before play. It does not verify the room's sound hardware. |
| Narration | A spoken game line. Personalized narration is not implemented. |
| Room code | The code displayed on the TV that lets a device join a game. The code expires 24 hours after the room is created. |
| Room expiry | The fixed time 24 hours after a room is created. Activity does not extend it. An expired room code cannot be used. |
| Realtime sync | The service that shares game state across devices. The app checks Supabase for updates every two seconds. |
| Offline use | The app has no offline guarantee. A shared game needs a network connection. The TV cues are local, but they do not make the game playable offline. |
| Supabase migration | A SQL file in `supabase/migrations/` that an operator applies in filename order. The app does not apply migrations at runtime. Existing installs must apply `20261206020000_tv_controlled_flow.sql` before deploying. |
| Legacy dashboard | The v1 host dashboard in `src/App.tsx`. It is available only in the isolated test build and is not part of the shared TV and player game. |
| Web app | The site installed on a device's home screen. |
| Database test | A SQL file in `supabase/tests/` run by CI inside a transaction that is rolled back. |
| End-to-end test | A test that uses a browser to exercise the app. |
