# Glossary

This glossary defines terms used in the dashboard and the game brief. Planned features are marked as planned.

## People and roles

| Term | Meaning |
| --- | --- |
| Host | The person who runs the dashboard. The host does not play. Anyone who knows the room code can join as host and control the game. |
| TV | The shared screen. The TV creates a game or joins one by room code. It displays the room code. |
| Player | A person taking part in the game. |
| Faithful | A player whose goal is to remove the traitors. Roles are assigned when the host starts the game. |
| Traitor | A player who secretly works against the faithfuls. Roles are assigned when the host starts the game. |

## Game actions and states

| Term | Meaning |
| --- | --- |
| Alive | A player who is still in the game. |
| Kill | Remove a player from the game. Traitors choose the victim together at night. |
| Killed | The status of a player marked out through Kill. |
| Banish | Remove a player after a phone vote and a role reveal. |
| Banished | The status of a player marked out through Banish. |
| Round table | A timed discussion followed by a phone vote to choose someone to banish. |
| Defense | One minute for a tied player to speak before a revote. |
| Revote | A new vote restricted to the players tied in the previous vote. |
| Blindfold countdown | The 40 seconds after all traitors lock the same victim. The traitors put their blindfolds back on. |
| Start of day | The sound played to begin the day. |
| Night falls | The sound played to begin the night. |
| Mission | A five-minute phase for an activity. The host supplies the activity instructions. |
| Mission complete | The pause after a mission ends. The host starts the round table when everyone is ready. |
| Finale | The planned end of the game after a win check. |

## App and audio

| Term | Meaning |
| --- | --- |
| Dashboard | The host screen with game controls and player statuses. |
| Landing screen | The screen where a participant chooses Host, TV, or Player. A participant returns here after leaving a game. |
| Participant identity | The participant type (host, TV, or player), room, and player name used to join a game. |
| Rejoin | Join an existing room again with its code and, for players, the same name. A returning player keeps their secret role, vote, and status. |
| Leave | Return to the landing screen. Leaving does not delete the room or remove the player. |
| Sound effect | A bundled audio clip that the host can play from Sounds. |
| Loop | Repeat a sound effect until the host stops it. |
| Narration | A spoken game line. Player-specific narration is currently a placeholder tone. |
| Room code | The code displayed on the TV that lets the TV, host, and players join a game. The code expires 24 hours after the room is created. |
| Room expiry | The fixed time 24 hours after a room is created. Activity does not extend it. An expired room code cannot be used. |
| Realtime sync | The service that shares game state across devices. The app currently checks Supabase for updates every two seconds. |
| Web app | The site installed on a device's home screen. |
| End-to-end test | A test that uses a browser to exercise the app. |
