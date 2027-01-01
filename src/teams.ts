// Turns real season-to-date team rates into matchup adjustments.
type Tally = [hits: number, tries: number]
type Stat = 'offSuccess' | 'defSuccess' | 'offShort' | 'defShort'
export type TeamStats = Record<Stat, Record<string, Tally>>

// Tries of league-average play mixed into each team's rate, so small samples don't dominate.
const PRIOR = { Success: 300, Short: 100 }

export const rate = (stats: TeamStats, stat: Stat, team: string) => stats[stat][team][0] / stats[stat][team][1]
const league = (stats: TeamStats, stat: Stat) => {
  const all = Object.values(stats[stat])
  return all.reduce((a, t) => a + t[0], 0) / all.reduce((a, t) => a + t[1], 0)
}

/** Expected change in success rate for this offense against this defense. */
export function edge(stats: TeamStats, kind: 'Success' | 'Short', off: string, def: string) {
  const one = (stat: Stat, team: string) => {
    const n = stats[stat][team]?.[1] ?? 0
    return n === 0 ? 0 : (rate(stats, stat, team) - league(stats, stat)) * (n / (n + PRIOR[kind]))
  }
  return one(`off${kind}`, off) + one(`def${kind}`, def)
}

/** Sampling exponent that raises the share of successful plays by the matchup edge. */
export function strength(stats: TeamStats, off: string, def: string) {
  const fail = 1 - league(stats, 'offSuccess')
  return Math.log(fail) / Math.log(fail - edge(stats, 'Success', off, def))
}
