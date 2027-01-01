# Redo Week

Five real NFL coaching decisions. You make the call, bet on how sure you are, and watch the
rest of the game play out with real plays. You're graded on the decision, not the result.
Then it's Redo Week: pick one game to play again.

    npm run serve        # then open http://localhost:4173 (serves the built page in docs/)
    npm run build-web    # rebuild docs/ after changing src/ or web/ (Node 24+, no install)
    npm run build-odds   # recompute win chances after changing the sim or a moment
    npm run validate     # sim vs. real results
    npm run play         # one moment in the terminal

Add `?run=12` to the address to pick the luck. Same run + same calls = same endings.

## How the odds work
- Each snap is drawn from the 120 most similar real plays (down, distance, field position,
  score need). Punts, kicks, kickoffs, onside kicks and two-point tries use real rates too.
- Team strength uses that season's earlier weeks only, pulled toward league average. In the
  first month of a season it isn't used at all.
- Each offense gets a random "form" for the day, since good drives run together.
- Win chances come from 40,000 simulated endings per choice. Choices within 2 points of each
  other count as a toss-up.

## Scoring
Right call: +1 safe, +2 sure, +3 all in. Wrong call: 0, -1, -3. Toss-up: +1 either way.
Each win is worth 1 more. A redo can change your record but not your decision points.

## Adding a moment
Add it to `src/moments.ts`, add its season and week to `GAMES` in `scripts/build-pool.ts` if
new, rebuild the pool, then run `build-odds` and `build-web`.

## Rebuilding the play data
Download `play_by_play_2006..2012.csv.gz` from the nflverse-data `pbp` release, save them as
`pbp_YYYY.csv.gz`, then run `node scripts/build-pool.ts <dir>`.

## Known limits
- Checked against real results, the sim is low on long late touchdown drives (12% vs. a real
  21% from 60+ yards) and low on overtime teams already inside the 40 (84% vs. 91%).
- The form setting is weakly pinned down by the data. No verdict flips between 0.3 and 0.8,
  but the size of the gap moves by several points.
- The team-strength adjustment has not been checked against results on its own.
- Overtime is sudden death, which was the regular-season rule through 2011.
- "Go down at the 1" ignores the small risk of a fumbled kneel.

## Credits
Play-by-play data from [nflverse](https://github.com/nflverse/nflverse-data), licensed
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); filtered and condensed here.
A fan project, not affiliated with or endorsed by the NFL or its teams.
