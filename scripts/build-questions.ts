// Builds the questions for Find the Play and One Redo from real one-score losses.
// Usage: node scripts/build-questions.ts <dir with pbp_YYYY.csv.gz, 2006-2012 and 2018-2025>
import { readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Sim, rng, type Rng } from '../src/engine.ts'
import { load } from '../src/load.ts'
import { BOX_COLS, box } from './box.ts'
import { readRows, type Row } from './csv.ts'
import { WORD_COLS, say } from './words.ts'

const dir = process.argv[2]
if (!dir) throw new Error('usage: node scripts/build-questions.ts <dir with pbp_YYYY.csv.gz>')
const COLS = [...new Set(['game_id', 'season_type', 'home_team', 'away_team', 'home_score', 'away_score', 'result', 'posteam', 'fixed_drive', 'qtr', 'time',
  'game_seconds_remaining', 'down', 'ydstogo', 'yardline_100', 'play_type', 'yards_gained', 'score_differential', 'wp', 'wpa', 'vegas_wpa',
  'interception', 'fumble_lost', 'touchdown', 'td_team', 'field_goal_result', 'fourth_down_failed', 'penalty', 'sack', 'first_down',
  'posteam_timeouts_remaining', 'defteam_timeouts_remaining', 'desc', ...WORD_COLS, ...BOX_COLS])]
const num = (s: string) => (s === '' || s === 'NA' ? 0 : Number(s))
const NAMES: Record<string, string> = { ARI: 'Cardinals', ATL: 'Falcons', BAL: 'Ravens', BUF: 'Bills', CAR: 'Panthers', CHI: 'Bears', CIN: 'Bengals', CLE: 'Browns', DAL: 'Cowboys', DEN: 'Broncos', DET: 'Lions', GB: 'Packers', HOU: 'Texans', IND: 'Colts', JAX: 'Jaguars', KC: 'Chiefs', LA: 'Rams', LAC: 'Chargers', LV: 'Raiders', MIA: 'Dolphins', MIN: 'Vikings', NE: 'Patriots', NO: 'Saints', NYG: 'Giants', NYJ: 'Jets', PHI: 'Eagles', PIT: 'Steelers', SEA: 'Seahawks', SF: '49ers', TB: 'Buccaneers', TEN: 'Titans', WAS: 'Washington' }
const name = (t: string) => { if (!NAMES[t]) throw new Error(`unknown team ${t}`); return NAMES[t] }

/** Official play text with jersey numbers, tacklers and replay notes taken out. */
function tidy(desc: string) {
  let s = desc.replace(/^.*?play was REVERSED\.\s*/s, '')
  s = s.replace(/\([^()]*\)/g, ' ').replace(/,? ?Center-[^,]*, Holder-\d+-[A-Z][\w.'-]*(?: [A-Z][\w'-]+)?/g, '').replace(/,? ?Center-\d+-[A-Z][\w.'-]*/g, '')
  s = s.replace(/\b(?:[A-Z]{2,3}-)?#?\d{1,2}-(?=[A-Z])/g, '').replace(/\[[^\]]*\]/g, ' ')
  s = s.split(/(?<=[.!?]) +(?=[A-Z])/).filter(x => !/eligible|Replay|challenged|in at QB|injured|declined/i.test(x)).join(' ')
  return s.replace(/\s+/g, ' ').replace(/ ([.,])/g, '$1').replace(/^[ .,]+/, '').trim()
}

const games = new Map<string, Row[]>()
for (const f of readdirSync(dir).filter(f => /^pbp_\d+\.csv\.gz$/.test(f)).sort())
  for (const r of await readRows(join(dir, f), COLS)) {
    if (r.season_type !== 'REG' || num(r.result) === 0 || Math.abs(num(r.result)) > 8) continue
    games.has(r.game_id) ? games.get(r.game_id)!.push(r) : games.set(r.game_id, [r])
  }
console.log('one-score losses', games.size)
function info(rows: Row[]) {
  const r = rows[0], away = num(r.result) > 0, us = away ? r.away_team : r.home_team, them = away ? r.home_team : r.away_team
  const [year, week] = r.game_id.split('_')
  return { code: us, us: name(us), them: name(them), at: away, when: `Week ${Number(week)}, ${year}`, score: away ? [num(r.away_score), num(r.home_score)] : [num(r.home_score), num(r.away_score)] }
}
const shuffle = <T>(xs: T[], r: Rng) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
type Rules<T> = Record<string, (o: T[]) => T>
const top = <T>(o: T[], f: (x: T) => number) => o.reduce((a, b) => (f(b) > f(a) ? b : a))
const scores = <T>(rules: Rules<T>, qs: { o: T[]; best: T }[]) =>
  Object.fromEntries(Object.entries(rules).map(([k, f]) => [k, `${Math.round((100 * qs.filter(q => f(q.o) === q.best).length) / qs.length)}%`]))
/** Keeps questions only while every lazy rule stays near guessing. */
function balance<T>(qs: { o: T[]; best: T }[], rules: Rules<T>, cap: number, allow: (q: { o: T[]; best: T }) => boolean = () => true, keep: (q: { o: T[]; best: T }) => void = () => {}) {
  const hits = Object.values(rules).map(() => 0), out: typeof qs = []
  const ranked = qs.map(q => ({ q, h: Object.values(rules).map(f => f(q.o) === q.best) })).sort((a, b) => a.h.filter(Boolean).length - b.h.filter(Boolean).length)
  for (const { q, h } of ranked) {
    if (!allow(q) || h.some((v, i) => v && (hits[i] + 1) / (Math.max(out.length, 15) + 1) > cap)) continue
    h.forEach((v, i) => (hits[i] += Number(v)))
    out.push(q)
    keep(q)
  }
  return out
}

// ---- Find the Play: which real play cost the losing team the most win chance?
type P = { i: number; kind: 'give' | 'td' | 'miss' | 'fg' | 'stop' | 'sack' | 'big' | 'conv'; cost: number; vegas: number; before: number; m: number; r: Row; g: string }
const playQs: { o: P[]; best: P }[] = []
for (const [g, rows] of games) {
  const { code: us } = info(rows)
  // A flag that wipes out a touchdown or turnover only shows up as its yardage, so skip those games.
  if (rows.some(r => /no play/i.test(r.desc) && /touchdown|intercepted|recovered by/i.test(r.desc)) || rows.some(r => /nullified/i.test(r.desc))) continue
  let most = 0
  const all: P[] = []
  rows.forEach((r, i) => {
    if (!r.posteam || r.wpa === '' || r.wpa === 'NA' || r.wp === '' || r.wp === 'NA') return
    const ours = r.posteam === us, sign = ours ? -1 : 1, cost = sign * num(r.wpa), yards = num(r.yards_gained)
    most = Math.max(most, cost)
    const kind: P['kind'] | null = r.play_type === 'no_play' ? null
      : r.interception === '1' || r.fumble_lost === '1' ? (ours ? 'give' : null)
      : r.touchdown === '1' ? (r.td_team && r.td_team !== us ? 'td' : null)
      : /missed|blocked/.test(r.field_goal_result) ? (ours ? 'miss' : null)
      : r.field_goal_result === 'made' ? (ours ? null : 'fg')
      : r.fourth_down_failed === '1' ? (ours ? 'stop' : null)
      : r.sack === '1' ? (ours ? 'sack' : null)
      : ours || !['run', 'pass'].includes(r.play_type) ? null
      : yards >= 20 ? 'big' : num(r.down) >= 3 && r.first_down === '1' && yards >= 8 ? 'conv' : null
    if (kind && cost > 0) all.push({ i, kind, cost, vegas: sign * num(r.vegas_wpa), before: ours ? num(r.wp) : 1 - num(r.wp), m: num(r.score_differential) * (ours ? 1 : -1), r, g })
  })
  const o = all.sort((a, b) => b.cost - a.cost).slice(0, 6), best = o[0]
  if (o.length < 6 || most > best.cost + 1e-9 || best.cost - o[1].cost < 0.05 || best.cost < 1.3 * o[1].cost) continue
  if (top(o, p => p.vegas) !== best) continue // a second win-chance model has to agree
  if (o.some(p => { const d = tidy(p.r.desc); return d.length < 15 || d.length > 230 })) continue
  playQs.push({ o: o.sort((a, b) => a.i - b.i), best })
}
const playRules: Rules<P> = {
  latest: o => top(o, p => p.i), 'second latest': o => o[4],
  'latest turnover': o => top(o, p => (p.kind === 'give' ? 1e6 : 0) + p.i), 'first turnover': o => top(o, p => (p.kind === 'give' ? 1e6 : 0) - p.i),
  'latest TD': o => top(o, p => (p.kind === 'td' ? 1e6 : 0) + p.i), 'latest TD or turnover': o => top(o, p => (/give|td/.test(p.kind) ? 1e6 : 0) + p.i),
  'latest within a score': o => top(o, p => (Math.abs(p.m) <= 8 ? 1e6 : 0) + p.i), 'closest score': o => top(o, p => -Math.abs(p.m) * 1e4 + p.i),
}
const plays = balance(playQs, playRules, 0.24)
console.log('\nFind the Play: clear answers', playQs.length, 'kept', plays.length, '| guess 17%\n', scores(playRules, plays))

// ---- One Redo: three teams that needed a touchdown and failed. Who had the best shot?
type Spot = { g: string; y: number; t: number; d: number; n: number; m: number; to: number; dto: number; wp: number; p: number; end: string }
const sim = new Sim(load('pool.json'))
const chance = (s: Omit<Spot, 'p'>, n: number, seed: number) => {
  const r = rng(seed)
  let w = 0
  for (let i = 0; i < n; i++) w += sim.finish({ off: 0, lead: s.m, yards: s.y, clock: s.t, outs: [s.to, s.dto], down: s.d, togo: Math.min(s.n, s.y) }, r)
  return w / n
}
const spots: Spot[] = []
for (const [g, rows] of games) {
  const { code: us } = info(rows)
  const mine = rows.filter(r => r.posteam === us && r.qtr === '4' && r.down !== '' && r.down !== 'NA' && ['run', 'pass', 'no_play', 'qb_spike', 'field_goal', 'punt'].includes(r.play_type) &&
    num(r.game_seconds_remaining) >= 3 && num(r.game_seconds_remaining) <= 120 && num(r.score_differential) >= -8 && num(r.score_differential) <= -4)
  for (const drive of new Set(mine.map(r => r.fixed_drive))) {
    const snaps = mine.filter(r => r.fixed_drive === drive)
    const whole = rows.filter(r => r.fixed_drive === drive && r.posteam === us && r.down !== '' && r.down !== 'NA')
    if (whole.some(r => r.touchdown === '1' && r.td_team === us)) continue
    const end = tidy(whole.at(-1)!.desc)
    for (const r of snaps) {
      if (num(r.yardline_100) > 50) continue
      const s = { g, y: num(r.yardline_100), t: num(r.game_seconds_remaining), d: num(r.down), n: num(r.ydstogo), m: num(r.score_differential), to: num(r.posteam_timeouts_remaining), dto: num(r.defteam_timeouts_remaining), wp: num(r.wp), end }
      const p = chance(s, 2000, 1)
      if (p >= 0.08 && end.length > 10 && end.length < 230) spots.push({ ...s, p })
    }
  }
}
const least = (o: Spot[], f: (s: Spot) => number) => top(o, s => -f(s))
const not4 = (o: Spot[]) => { const f = o.filter(s => s.d < 4); return f.length ? f : o }
const spotRules: Rules<Spot> = {
  closest: o => least(o, s => s.y), 'most time': o => top(o, s => s.t), 'closest, not 4th': o => least(not4(o), s => s.y), 'most time, not 4th': o => top(not4(o), s => s.t),
  'most timeouts': o => top(o, s => s.to * 100 - s.y), 'earliest down': o => least(o, s => s.d * 100 + s.y), 'smallest deficit': o => top(o, s => s.m * 100 - s.y), 'middle spot': o => [...o].sort((a, b) => a.y - b.y)[1],
}
const r = rng(77), draw = () => spots[Math.floor(r() * spots.length)]
const spotQs: { o: Spot[]; best: Spot }[] = []
for (let i = 0; i < 400000 && spotQs.length < 20000; i++) {
  const o = [draw(), draw(), draw()]
  if (new Set(o.map(s => s.g)).size < 3) continue
  const s = [...o].sort((a, b) => b.p - a.p)
  if (s[0].p - s[1].p < 0.08 || top(o, x => x.wp) !== s[0]) continue // nflverse's own model has to agree
  spotQs.push({ o, best: s[0] })
}
const used = new Map<string, number>()
const redos = balance(spotQs, spotRules, 0.38, q => q.o.every(s => (used.get(s.g) ?? 0) < 3), q => q.o.forEach(s => used.set(s.g, (used.get(s.g) ?? 0) + 1)))
for (const q of redos) for (const s of q.o) s.p = chance(s, 20000, 5)
const firm = redos.filter(q => { const s = [...q.o].sort((a, b) => b.p - a.p); return s[0] === q.best && s[0].p - s[1].p >= 0.07 })
console.log('\nOne Redo: spots', spots.length, 'kept', firm.length, '| guess 33%\n', scores(spotRules, firm))

// ---- Rounds of five, no game twice in a round.
function rounds<T extends { g: string }>(qs: { o: T[]; best: T }[], seed: number) {
  let left = shuffle(qs, rng(seed))
  const out: (typeof qs)[] = []
  while (left.length >= 5) {
    const seen = new Set<string>(), round: typeof qs = []
    for (const q of left) if (round.length < 5 && !q.o.some(x => seen.has(x.g))) { round.push(q); q.o.forEach(x => seen.add(x.g)) }
    if (round.length < 5) break
    out.push(round)
    left = left.filter(q => !round.includes(q))
  }
  return out
}
const two = (x: number) => Math.round(x * 100) / 100
const unclear: string[] = []
const playRounds = rounds(plays, 11)
const playOut = playRounds.map(round => round.map(q => {
  const rows = games.get(q.best.g)!, { code, us, them, at, when, score } = info(rows)
  const other = rows[0].home_team === code ? rows[0].away_team : rows[0].home_team
  return { us, them, at, when, score, best: q.o.indexOf(q.best), o: q.o.map(p => {
    const { text, plain } = say(p.r, code, other, name, tidy(p.r.desc))
    if (!plain) unclear.push(text)
    // Where the other team took over, in yards from the end zone they attack.
    const next = rows.slice(p.i + 1).find(r => r.down !== '' && r.down !== 'NA')
    const spot = next && next.posteam === other && (next.qtr === p.r.qtr || (p.r.qtr !== '2' && p.r.qtr !== '4')) ? num(next.yardline_100) : null
    const before = two(p.before), after = two(Math.max(0, p.before - p.cost))
    return {
      q: num(p.r.qtr), t: p.r.time.replace(/^0/, ''), m: p.m, kind: p.kind, pick: p.r.interception === '1', text, before, after, cost: two(before - after),
      // The spot before the snap: who had it, yards to that team's end zone, down and distance.
      ours: p.r.posteam === code, spot, y: num(p.r.yardline_100), d: num(p.r.down), n: num(p.r.ydstogo),
      end: num(p.r.yardline_100) - num(p.r.yards_gained),
      back: p.kind === 'give' && p.r.touchdown === '1' && p.r.td_team !== p.r.posteam,
    }
  }) }
}))
const redoOut = rounds(firm, 12).map(round => round.map(q => ({
  best: q.o.indexOf(q.best),
  o: q.o.map(s => { const { us, them, at, when, score } = info(games.get(s.g)!); return { us, them, at, when, score, y: s.y, t: s.t, d: s.d, n: s.n, m: s.m, to: s.to, dto: s.dto, p: two(s.p), end: s.end } }),
})))
console.log('\nrounds', { plays: playOut.length, redo: redoOut.length })
writeFileSync(new URL('../data/plays.json', import.meta.url), JSON.stringify(playOut))
writeFileSync(new URL('../data/redo.json', import.meta.url), JSON.stringify(redoOut))
const boxes = playRounds.map(round => round.map(q => {
  const rows = games.get(q.best.g)!, { code } = info(rows)
  return box(rows, code, rows[0].home_team === code ? rows[0].away_team : rows[0].home_team)
}))
console.log('box scores that do not add up', boxes.flat().filter(b => !b).length, '| plays using official text', unclear.length, 'of', playOut.flat().length * 6)
writeFileSync(new URL('../data/box.json', import.meta.url), JSON.stringify(boxes))
if (process.argv.includes('--show')) console.log(unclear.slice(0, 25).join('\n'))
