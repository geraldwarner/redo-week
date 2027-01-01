// Box score for one game, added up from its plays.
import type { Row } from './csv.ts'

export const BOX_COLS = ['total_home_score', 'total_away_score', 'passing_yards', 'rushing_yards', 'receiving_yards', 'complete_pass', 'incomplete_pass', 'rush_attempt',
  'pass_attempt', 'two_point_attempt', 'first_down_rush', 'first_down_pass', 'first_down_penalty', 'third_down_converted', 'third_down_failed', 'pass_touchdown', 'rush_touchdown', 'penalty_yards', 'penalty_team',
  'lateral_receiving_yards', 'lateral_rushing_yards', 'lateral_receiver_player_name', 'lateral_rusher_player_name']
const has = (s: string) => s !== '' && s !== 'NA'
const num = (s: string) => (has(s) ? Number(s) : 0)
const who = (s: string) => s.replace(/\.(?=[A-Z])/g, '. ')

export type Side = { line: number[]; yards: number; pass: number; rush: number; firsts: number; third: [number, number]; lost: number; sacked: number; flags: [number, number]; passing: string[]; rushing: string[]; receiving: string[] }

/** Returns both sides, or null if the plays don't add up to the real final score. */
export function box(rows: Row[], us: string, them: string): [Side, Side] | null {
  const sides = [us, them].map((t): Side | null => {
    const home = rows[0].home_team === t, final = num(home ? rows[0].home_score : rows[0].away_score)
    const quarters = Math.max(...rows.map(r => num(r.qtr)))
    const line: number[] = []
    let sofar = 0
    for (let q = 1; q <= quarters; q++) {
      const end = Math.max(sofar, ...rows.filter(r => num(r.qtr) === q).map(r => num(home ? r.total_home_score : r.total_away_score)))
      line.push(end - sofar)
      sofar = end
    }
    if (sofar !== final) return null
    const plays = rows.filter(r => r.posteam === t && r.two_point_attempt !== '1' && r.play_type !== 'no_play')
    const sum = (k: string) => plays.reduce((a, r) => a + num(r[k]), 0)
    const sackLoss = plays.filter(r => r.sack === '1').reduce((a, r) => a - num(r.yards_gained), 0)
    const pass = sum('passing_yards') - sackLoss, rush = sum('rushing_yards') + sum('lateral_rushing_yards')
    const flags = rows.filter(r => r.penalty === '1' && r.penalty_team === t)
    const group = (key: string, keep: (r: Row) => boolean) => {
      const m = new Map<string, Row[]>()
      for (const r of plays) if (has(r[key]) && keep(r)) m.set(r[key], [...(m.get(r[key]) ?? []), r])
      return [...m]
    }
    const add = (rs: Row[], k: string) => rs.reduce((a, r) => a + num(r[k]), 0)
    const extras = (td: number, int = 0) => `${td ? `, ${td} TD` : ''}${int ? `, ${int} INT` : ''}`
    const passing = group('passer_player_name', r => r.sack !== '1' && (r.complete_pass === '1' || r.incomplete_pass === '1' || r.interception === '1'))
      .sort((a, b) => b[1].length - a[1].length).slice(0, 2).map(([n, rs]) => `${who(n)}: ${add(rs, 'complete_pass')}/${rs.length}, ${add(rs, 'passing_yards')} yds${extras(add(rs, 'pass_touchdown'), add(rs, 'interception'))}`)
    const ranked = (key: string, k: string, td: string, keep: (r: Row) => boolean, unit: string, n: number) => group(key, keep)
      .map(([p, rs]) => ({ p, c: rs.length, y: add(rs, k), t: rs.filter(r => r[td] === '1' && r.td_team === t).length })).sort((a, b) => b.y - a.y).slice(0, n)
      .map(x => `${who(x.p)}: ${x.c} ${unit}, ${x.y} yds${extras(x.t)}`)
    return {
      line: [...line, final], yards: pass + rush, pass, rush, firsts: sum('first_down_rush') + sum('first_down_pass') + sum('first_down_penalty') + rows.filter(r => r.posteam === t && r.play_type === 'no_play' && r.first_down_penalty === '1').length,
      third: [sum('third_down_converted'), sum('third_down_converted') + sum('third_down_failed')],
      lost: sum('interception') + plays.filter(r => r.fumble_lost === '1').length, sacked: sum('sack'),
      flags: [flags.length, add(flags, 'penalty_yards')], passing,
      rushing: ranked('rusher_player_name', 'rushing_yards', 'rush_touchdown', r => r.rush_attempt === '1', 'car', 2),
      receiving: ranked('receiver_player_name', 'receiving_yards', 'pass_touchdown', r => r.complete_pass === '1', 'rec', 3),
    }
  })
  return sides[0] && sides[1] ? [sides[0], sides[1]] : null
}
