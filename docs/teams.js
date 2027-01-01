// Turns real season-to-date team rates into matchup adjustments.
                                          
                                                                 
                                                           

// Tries of league-average play mixed into each team's rate, so small samples don't dominate.
const PRIOR = { Success: 300, Short: 100 }

export const rate = (stats           , stat      , team        ) => stats[stat][team][0] / stats[stat][team][1]
const league = (stats           , stat      ) => {
  const all = Object.values(stats[stat])
  return all.reduce((a, t) => a + t[0], 0) / all.reduce((a, t) => a + t[1], 0)
}

/** Expected change in success rate for this offense against this defense. */
export function edge(stats           , kind                     , off        , def        ) {
  const one = (stat      , team        ) => {
    const n = stats[stat][team]?.[1] ?? 0
    return n === 0 ? 0 : (rate(stats, stat, team) - league(stats, stat)) * (n / (n + PRIOR[kind]))
  }
  return one(`off${kind}`, off) + one(`def${kind}`, def)
}

/** Sampling exponent that raises the share of successful plays by the matchup edge. */
export function strength(stats           , off        , def        ) {
  const fail = 1 - league(stats, 'offSuccess')
  return Math.log(fail) / Math.log(fail - edge(stats, 'Success', off, def))
}
