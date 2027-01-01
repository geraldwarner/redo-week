// Distils nflverse play-by-play CSVs into the small pools the sim samples from.
// Usage: node scripts/build-pool.ts <dir with pbp_YYYY.csv.gz>
import { createReadStream, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { createGunzip } from 'node:zlib'

const dir = process.argv[2]
if (!dir) throw new Error('usage: node scripts/build-pool.ts <dir with pbp_YYYY.csv.gz>')

type Row = Record<string, string>
const COLS = ['game_id', 'home_team', 'season_type', 'posteam', 'qtr', 'down', 'ydstogo', 'yardline_100', 'half_seconds_remaining',
  'game_seconds_remaining', 'play_type', 'yards_gained', 'interception', 'fumble_lost', 'touchdown', 'td_team',
  'penalty', 'penalty_team', 'penalty_yards', 'first_down_penalty', 'score_differential', 'kick_distance',
  'field_goal_result', 'extra_point_result', 'two_point_conv_result', 'posteam_timeouts_remaining', 'defteam_timeouts_remaining',
  'timeout', 'result', 'epa', 'qb_kneel', 'qb_spike', 'pass', 'success', 'first_down', 'defteam', 'week']

function parse(line: string): string[] {
  const out: string[] = []
  let cur = '', quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"') { if (quoted && line[i + 1] === '"') { cur += c; i++ } else quoted = !quoted }
    else if (c === ',' && !quoted) { out.push(cur); cur = '' }
    else cur += c
  }
  out.push(cur)
  return out
}

const num = (s: string) => Number(s || 0)
const isSnap = (r: Row) => r.down !== '' && r.down !== 'NA' && ['run', 'pass', 'no_play', 'punt', 'field_goal', 'qb_kneel', 'qb_spike'].includes(r.play_type)

const plays: any[] = [], short: any[] = [], lead: any[] = [], neutral: any[] = [], otStates: any[] = [], leadStates: any[] = [], punts: any[] = [], fgs: any[] = [], kickoffs: any[] = [], states: any[] = []
// Team form going into each game being coached: that regular season, earlier weeks only.
const GAMES = [[2009, 10], [2011, 10], [2008, 2], [2010, 13]]
type Tally = [hits: number, tries: number]
const teams: Record<string, Record<string, Record<string, Tally>>> = {}
const tally = (key: string, stat: string, team: string, hit: boolean) => {
  const t = (((teams[key] ??= {})[stat] ??= {})[team] ??= [0, 0])
  t[0] += hit ? 1 : 0
  t[1]++
}
let twoMade = 0, twoAll = 0, onsideGot = 0, onsideAll = 0, seen = 0
let xpMade = 0, xpAll = 0

for (const file of readdirSync(dir).filter(f => /^pbp_\d+\.csv\.gz$/.test(f)).sort()) {
  const rl = createInterface({ input: createReadStream(join(dir, file)).pipe(createGunzip()), crlfDelay: Infinity })
  let idx: number[] | null = null
  const rows: Row[] = []
  for await (const line of rl) {
    const cells = parse(line)
    if (!idx) {
      idx = COLS.map(c => cells.indexOf(c))
      const missing = COLS.filter((_, i) => idx![i] < 0)
      if (missing.length) throw new Error(`${file} lacks columns: ${missing}`)
      continue
    }
    rows.push(Object.fromEntries(COLS.map((c, i) => [c, cells[idx![i]]])))
  }

  const season = Number(file.match(/\d{4}/)![0])
  for (const [year, week] of GAMES) if (year === season) for (const r of rows) {
    const key = `${year}-${week}`
    if (r.season_type !== 'REG' || num(r.week) >= week || !['run', 'pass'].includes(r.play_type) || !isSnap(r)) continue
    tally(key, 'offSuccess', r.posteam, num(r.success) === 1)
    tally(key, 'defSuccess', r.defteam, num(r.success) === 1)
    if (num(r.down) >= 3 && num(r.ydstogo) <= 3) {
      tally(key, 'offShort', r.posteam, num(r.first_down) === 1)
      tally(key, 'defShort', r.defteam, num(r.first_down) === 1)
    }
  }

  rows.forEach((r, i) => {
    let j = i + 1, timeout = false
    while (j < rows.length && rows[j].game_id === r.game_id && !isSnap(rows[j])) { if (rows[j].timeout === '1') timeout = true; j++ }
    const next = rows[j]?.game_id === r.game_id ? rows[j] : undefined
    const t = num(r.game_seconds_remaining), diff = num(r.score_differential)

    if (r.extra_point_result) { xpAll++; if (r.extra_point_result === 'good') xpMade++ }
    if (r.two_point_conv_result) { twoAll++; if (r.two_point_conv_result === 'success') twoMade++ }
    // Expected onside kicks: short, late, by a trailing team (posteam is the receiver).
    if (r.play_type === 'kickoff' && r.qtr === '4' && t <= 300 && diff > 0 && num(r.kick_distance) > 0 && num(r.kick_distance) <= 20 && next) {
      onsideAll++
      if (next.posteam !== r.posteam) onsideGot++
    }
    if (r.play_type === 'field_goal' && r.kick_distance) fgs.push([num(r.kick_distance), r.field_goal_result === 'made' ? 1 : 0])
    if (r.play_type === 'kickoff' && num(r.kick_distance) > 45 && next && r.qtr !== '5')
      kickoffs.push(r.touchdown === '1' ? 0 : next.posteam === r.posteam ? num(next.yardline_100) : num(next.yardline_100))
    if (r.play_type === 'punt' && r.penalty !== '1' && next) {
      const from = num(r.yardline_100)
      // `to` = receiving team's distance to the end zone; 0 = returned for a TD.
      if (r.touchdown === '1') { if (r.td_team !== r.posteam) punts.push([from, 0, r.game_id]) }
      else if (next.posteam !== r.posteam) punts.push([from, num(next.yardline_100), r.game_id])
    }

    const scrimmage = ['run', 'pass'].includes(r.play_type) || (r.play_type === 'no_play' && r.penalty === '1')
    if (!scrimmage || !isSnap(r) || r.qb_kneel === '1' || r.qb_spike === '1') return
    const flag = r.play_type === 'no_play'
    // Where the ball really ended up, so penalties tacked onto the play count too.
    const kept = next && next.posteam === r.posteam && r.touchdown !== '1' && num(next.qtr) === num(r.qtr)
    const moved = kept ? num(r.yardline_100) - num(next.yardline_100) : null
    const play = {
      g: r.game_id, d: num(r.down), n: num(r.ydstogo), y: num(r.yardline_100), k: r.play_type,
      g1: moved ?? (flag ? num(r.penalty_yards) * (r.penalty_team === r.posteam ? -1 : 1) : num(r.yards_gained)),
      to: r.interception === '1' ? 'int' : r.fumble_lost === '1' ? 'fum' : '',
      dtd: r.touchdown === '1' && r.td_team !== r.posteam ? 1 : 0,
      fd: r.first_down_penalty === '1' ? 1 : 0,
      // Seconds to the next snap; null when a timeout or the two-minute warning distorts it.
      s: next && next.qtr === r.qtr && !timeout && !(t > 120 && num(next.game_seconds_remaining) <= 120) ? t - num(next.game_seconds_remaining) : null,
      t, m: diff,
    }
    if (r.qtr === '4' && t <= 300 && diff <= 0 && diff >= -8) {
      plays.push(play)
      if (play.d === 1 && play.n === 10 && t >= 45 && t <= 150) {
        const margin = num(r.result) * (r.home_team === r.posteam ? 1 : -1)
        states.push({ t, y: play.y, m: diff, to: num(r.posteam_timeouts_remaining), dto: num(r.defteam_timeouts_remaining), w: margin > 0 ? 1 : margin === 0 ? 0.5 : 0, g: r.game_id })
      }
    }
    const margin = num(r.result) * (r.home_team === r.posteam ? 1 : -1)
    const won = margin > 0 ? 1 : margin === 0 ? 0.5 : 0
    const fresh = play.d === 1 && play.n === 10
    if (r.qtr === '4' && t <= 300 && diff >= 1 && diff <= 8) {
      lead.push(play)
      if (fresh && t >= 100 && t <= 240) leadStates.push({ t, y: play.y, m: diff, to: num(r.posteam_timeouts_remaining), dto: num(r.defteam_timeouts_remaining), w: won, g: r.game_id })
    }
    // Ordinary football for overtime: every OT snap plus 1 in 12 from close games, quarters 1-3.
    const ot = r.qtr === '5' && r.season_type === 'REG' && season <= 2011
    if (ot || (num(r.qtr) <= 3 && Math.abs(diff) <= 8 && num(r.half_seconds_remaining) > 120 && seen++ % 12 === 0)) neutral.push(play)
    if (ot && fresh) otStates.push({ t, y: play.y, w: won, g: r.game_id })
    if (play.d >= 3 && play.n <= 4 && play.y >= 20 && Math.abs(diff) <= 16 && num(r.qtr) <= 4) short.push(play)
  })
  console.log(file, rows.length)
}

// Arrays instead of objects, and game ids by index, to keep the download small.
const games: string[] = [], index = new Map<string, number>()
const gameIndex = (g: string) => { if (!index.has(g)) { index.set(g, games.length); games.push(g) } return index.get(g)! }
const KINDS = ['run', 'pass', 'no_play'], LOST = ['', 'int', 'fum']
const pack = (ps: any[]) => ps.map(p => [gameIndex(p.g), p.d, p.n, p.y, KINDS.indexOf(p.k), p.g1, LOST.indexOf(p.to), p.dtd, p.fd, p.s, p.t, p.m])
const write = (name: string, x: unknown) => writeFileSync(new URL(`../data/${name}`, import.meta.url), JSON.stringify(x))
const two = twoMade / twoAll, onside = onsideGot / onsideAll, xp = xpMade / xpAll
write('pool.json', {
  xp, two, onside, plays: pack(plays), lead: pack(lead), neutral: pack(neutral), short: pack(short),
  punts: punts.map(p => [p[0], p[1], gameIndex(p[2])]), fgs, kickoffs, games,
})
write('teams.json', teams)
write('validation.json', { chase: states, lead: leadStates, ot: otStates })
console.log({ plays: plays.length, lead: lead.length, neutral: neutral.length, short: short.length, leadStates: leadStates.length, otStates: otStates.length, xp, two, twoAll, onside, onsideAll })
