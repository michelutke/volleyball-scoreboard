# Swiss Volley roster: what the API really delivers

Checked on 2026-11-29 against `api.volleyball.ch` with the club key of VBC Thun.

## Result

| Question | Answer |
|---|---|
| Is there a player endpoint? | Yes, `GET /indoor/teams/{teamId}` returns `players[]` and `staff[]`. |
| Player fields | `firstName`, `lastName`, `number`, `position`, `isCaptain`, `image`, `birthday`, `bodyHeight`, `nationality`. |
| Are shirt numbers filled? | No. 0 of 279 players in 23 teams have a `number`. |
| Are positions filled? | No. 0 of 279. `isCaptain` is never true either. |
| Are names filled? | Yes, for all own teams with players (4 of 23 teams have an empty list). |
| Opponent roster readable? | No. `403 No permission for this team` for every opponent tried (4 of 4). |
| Nomination per game? | No. The game objects carry teams, hall, referees and results only. `GET /indoor/games/{gameId}` does not exist (404). |

## What follows

- The API gives the names of the own team, nothing else. Numbers have to be stored in Scorely.
- The opponent is always entered by hand (number, name optional).
- Missing piece in the base: a number per player that survives the match. Today a number only
  lives inside a saved lineup. Proposal: a `team_players` table (team, Swiss Volley name, number,
  libero flag, captain flag), filled from the API names, numbers typed once per season, edited
  in the team settings and reused in every lineup. Names typed for an opponent could be kept
  per opponent team id in the same table, so the second match against them is prefilled.
- `birthday`, `bodyHeight` and `nationality` are personal data the lineup does not need. The
  roster parser must keep dropping them.
