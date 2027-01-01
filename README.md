# Find the Play

A real close NFL loss, six plays. Which one dropped their chance to win the most? Your picks feed a Ball Knowledge rating, and you can challenge a friend to the same round.

Two earlier modes, One Redo and Coaching Calls, are off the home page but still open from shared
links (`?mode=redo&round=1`, `?mode=calls`).

Play it: https://geraldwarner.github.io/redo-week/

    npm run serve        # then open http://localhost:4173 (serves the built page in docs/)
    npm run build-web    # rebuild docs/ after changing src/ or web/ (Node 24+, no install)
    npm run build-odds   # recompute win chances after changing the sim or a moment
    npm run validate     # sim vs. real results
    npm run play         # one moment in the terminal

Challenge links carry the mode, the round and your picks: `?mode=redo&round=3&vs=0212100112`.

## Ball Knowledge
Each pick scores +1/+2/+3 if right and 0/-1/-3 if wrong, for just a guess/pretty sure/bet the house. A round of five
is 39 + 4 x points, held to 0-99. The overall rating averages your last 10 rounds, kept in your
browser. A round counts once, and how the sim plays out never matters.

## Where the questions come from
`scripts/build-questions.ts` picks from 2,001 one-score losses (2006-2012 and 2018-2025).

- **Find the Play:** the answer must cost at least 5 points of win chance and 1.3x the runner-up,
  and nflverse's two win-chance models must agree on it. Games where a flag wiped out a
  touchdown or turnover are skipped, since the numbers only see the yardage.
- **One Redo:** the answer must lead by 7+ points in this sim and also be the top pick in
  nflverse's model.
- Both sets are balanced so lazy picks ("always the last play", "always the closest") stay near
  guessing.

## How the sim works
- Each snap is drawn from the 120 most similar real plays (down, distance, field position,
  score need). Punts, kicks, kickoffs, onside kicks and two-point tries use real rates too.
- Team strength uses that season's earlier weeks only, pulled toward league average. In the
  first month of a season it isn't used at all.
- Each offense gets a random "form" for the day, since good drives run together.
- Win chances come from 40,000 simulated endings per choice. Choices within 2 points of each
  other count as a toss-up.

## Coaching Calls scoring
Right call: +1 safe, +2 sure, +3 all in. Wrong call: 0, -1, -3. Toss-up: +1 either way.
A redo can change your record but not your decision points.

## Adding a moment
Add it to `src/moments.ts`, add its season and week to `GAMES` in `scripts/build-pool.ts` if
new, rebuild the pool, then run `build-odds` and `build-web`.

## Rebuilding the play data
Download `play_by_play_2006..2012.csv.gz` from the nflverse-data `pbp` release, save them as
`pbp_YYYY.csv.gz`, then run `node scripts/build-pool.ts <dir>`. For the questions, add 2018-2025 to the same folder
and run `node scripts/build-questions.ts <dir>`.

## Known limits
- Checked against real results, the sim is low on long late touchdown drives (12% vs. a real
  21% from 60+ yards) and low on overtime teams already inside the 40 (84% vs. 91%).
- The form setting is weakly pinned down by the data. No verdict flips between 0.3 and 0.8,
  but the size of the gap moves by several points.
- The team-strength adjustment has not been checked against results on its own.
- Overtime is sudden death, the regular-season rule through 2011, even for newer games.
- The sim draws on 2006-2012 plays and league-average teams in One Redo.
- "Go down at the 1" ignores the small risk of a fumbled kneel.

## Credits
Play-by-play data from [nflverse](https://github.com/nflverse/nflverse-data), licensed
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); filtered and condensed here.
A fan project, not affiliated with or endorsed by the NFL or its teams.
