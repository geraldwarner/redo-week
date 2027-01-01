// Late-game simulator. Every snap, punt, kick and kickoff is drawn from real NFL plays
// that happened in a similar spot. Runs in Node and in the browser; the caller loads the data.

export type Play = { g: string; d: number; n: number; y: number; k: string; g1: number; to: string; dtd: number; fd: number; s: number | null; t: number; m: number }
type Packed = (number | null)[]
export type RawPool = {
  xp: number; two: number; onside: number
  plays: Packed[]; lead: Packed[]; neutral: Packed[]; short: Packed[]
  punts: [number, number, number][]; fgs: [number, number][]; kickoffs: number[]; games: string[]
}
export type Rng = () => number
/** lead = team 0's lead after the event. ball = yards from team 0's own goal line (0-100), so the page can draw the field. */
export type Event = { clock: number; text: string; source?: string; ball?: number; off?: 0 | 1; ot?: boolean; lead?: number }
export type Log = (e: Event) => void
/** lead is from the offense's point of view; yards is distance to the end zone; outs are timeouts. */
export type State = { off: 0 | 1; lead: number; yards: number; clock: number; outs: [number, number]; down?: number; togo?: number }
type Kind = 'chase' | 'lead' | 'neutral'

export function rng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const lead0 = (st: State) => (st.off === 0 ? st.lead : -st.lead)
const pick = <T>(xs: T[], r: Rng) => xs[Math.floor(r() * xs.length)]
const quality = (p: Play) => (p.dtd ? -200 : p.to ? -100 : p.g1)
const normal = (r: Rng) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r())

const PLAY_SECONDS = 6
const KNEEL_SECONDS = 42
const NEIGHBOURS = 120
const OT_SECONDS = 900
// How much an offense's form varies game to game. Fit on half the games in
// validation.json and checked on the other half (see validate.ts --fit).
export const FORM_SPREAD = 0.5

const unpack = (rows: Packed[], games: string[]): Play[] => rows.map(r => ({
  g: games[r[0]!], d: r[1]!, n: r[2]!, y: r[3]!, k: ['run', 'pass', 'no_play'][r[4]!], g1: r[5]!,
  to: ['', 'int', 'fum'][r[6]!], dtd: r[7]!, fd: r[8]!, s: r[9], t: r[10]!, m: r[11]!,
}))

export class Sim {
  spread = FORM_SPREAD
  /** Per-team offense strength in this matchup; below 1 is better than average. */
  strength: [number, number] = [1, 1]
  names = ['A', 'B']
  readonly raw: RawPool
  readonly short: Play[]
  private byDown: Record<Kind, Play[][]>
  private pace: Record<Kind, number[]>
  private cache = new Map<string, Play[]>()
  private puntCache = new Map<number, RawPool['punts']>()
  private fgCache = new Map<number, number>()

  constructor(raw: RawPool) {
    this.raw = raw
    const sets = { chase: unpack(raw.plays, raw.games), lead: unpack(raw.lead, raw.games), neutral: unpack(raw.neutral, raw.games) }
    this.short = unpack(raw.short, raw.games)
    const split = (ps: Play[]) => [1, 2, 3, 4].map(d => ps.filter(p => p.d === d))
    this.byDown = { chase: split(sets.chase), lead: split(sets.lead), neutral: split(sets.neutral) }
    const running = (ps: Play[]) => ps.filter(p => p.s !== null && p.s > 12 && p.s <= 50).map(p => p.s!)
    this.pace = {
      chase: running(sets.chase.filter(p => p.t <= 150 && p.m < 0)),
      lead: running(sets.lead),
      neutral: running(sets.neutral),
    }
  }

  private similar(kind: Kind, down: number, togo: number, yards: number, needTd: boolean) {
    const key = `${kind}|${down}|${togo}|${yards}|${needTd}`
    let hit = this.cache.get(key)
    if (!hit) {
      const near = yards <= 20 ? 1 : 0.15
      const mood = (p: Play) => (kind === 'chase' ? (p.m < -3 === needTd ? 0 : 2) + (p.t <= 150 ? 0 : 2) : 0)
      hit = this.byDown[kind][down - 1]
        .map(p => [Math.abs(p.n - togo) + near * Math.abs(p.y - yards) + mood(p), p] as const)
        .sort((a, b) => a[0] - b[0]).slice(0, NEIGHBOURS).map(x => x[1])
        .sort((a, b) => quality(a) - quality(b))
      this.cache.set(key, hit)
    }
    return hit
  }

  punt(from: number, r: Rng): { to: number; source?: string } {
    let hit = this.puntCache.get(from)
    if (!hit) this.puntCache.set(from, (hit = this.raw.punts.filter(p => Math.abs(p[0] - from) <= 4)))
    // No comparable punts means a pooch from close in: call it the 12.
    if (!hit.length) return { to: 88 }
    const p = pick(hit, r)
    return { to: p[1], source: this.raw.games[p[2]] }
  }

  fgChance(dist: number) {
    let p = this.fgCache.get(dist)
    if (p === undefined) {
      const near = this.raw.fgs.filter(f => Math.abs(f[0] - dist) <= 2)
      this.fgCache.set(dist, (p = near.length ? near.reduce((a, f) => a + f[1], 0) / near.length : 0))
    }
    return p
  }

  private burn(clock: number, secs: number) {
    const after = clock - secs
    return clock > 120 && after < 120 ? Math.min(120, clock - PLAY_SECONDS) : after
  }

  /** Plays the game out, including overtime. Returns 1 / 0 / 0.5 (tie) for team 0. */
  finish(start: State, r: Rng, log: Log = () => {}): number {
    const form = this.strength.map(k => k * Math.exp(-this.spread * normal(r)))
    const st: State = { ...start, outs: [...start.outs] }
    for (let guard = 0; guard < 60 && st.clock > 0; guard++) this.possession(st, st.lead > 0 ? 'lead' : 'chase', form, r, log)
    if (st.lead === 0) return this.overtime(form, r, log)
    return lead0(st) > 0 ? 1 : 0
  }

  /** Sudden death, as the regular season used through 2011: first score wins. */
  private overtime(form: number[], r: Rng, log: Log) {
    const off = (r() < 0.5 ? 0 : 1) as 0 | 1
    log({ clock: OT_SECONDS, ot: true, text: `OVERTIME, sudden death. ${this.names[off]} win the toss.` })
    return this.suddenDeath({ off, lead: 0, yards: pick(this.raw.kickoffs, r) || 80, clock: OT_SECONDS, outs: [2, 2] }, r, log, form)
  }

  suddenDeath(start: State, r: Rng, log: Log = () => {}, form = this.strength.map(k => k * Math.exp(-this.spread * normal(r)))) {
    const st: State = { ...start, outs: [...start.outs] }
    while (st.clock > 0 && st.lead === 0) this.possession(st, 'neutral', form, r, e => log({ ...e, ot: true }))
    return st.lead === 0 ? 0.5 : lead0(st) > 0 ? 1 : 0
  }

  private flip(st: State, yards: number) {
    st.off = (1 - st.off) as 0 | 1
    st.lead = -st.lead
    st.yards = Math.min(99, Math.max(1, yards))
  }

  kickoff(st: State, r: Rng, log: Log) {
    if (st.clock <= 0) return
    const start = pick(this.raw.kickoffs, r)
    if (start !== 80) st.clock -= PLAY_SECONDS
    this.flip(st, start)
    if (start === 0) {
      st.lead += 7
      log({ clock: st.clock, text: `${this.names[st.off]} take the kickoff back for a TOUCHDOWN!`, off: st.off, ball: st.off === 0 ? 100 : 0, lead: lead0(st) })
      this.kickoff(st, r, log)
    }
  }

  /** Touchdown plus the try. Goes for two when the chart says to this late. */
  touchdown(st: State, r: Rng, log: Log, say: (text: string) => void) {
    st.lead += 6
    const two = st.lead === -2 || st.lead === 1 || st.lead === 5
    const ok = r() < (two ? this.raw.two : this.raw.xp)
    if (ok) st.lead += two ? 2 : 1
    say(`${two ? 'Two-point try' : 'Extra point'} is ${ok ? 'good.' : 'NO GOOD!'}`)
    this.kickoff(st, r, log)
  }

  private canKneelOut(st: State, down: number) {
    let clock = st.clock, outs = st.outs[1 - st.off]
    for (let d = down; d <= 4 && clock > 0; d++) {
      if (d === 4) clock -= 4
      else if (outs > 0) { clock -= 3; outs-- }
      else clock = clock > 122 ? Math.max(120, clock - KNEEL_SECONDS) : clock - KNEEL_SECONDS
    }
    return clock <= 0
  }

  /** One possession; leaves st ready for the next one. */
  private possession(st: State, kind: Kind, form: number[], r: Rng, log: Log) {
    let down = st.down ?? 1, togo = st.togo ?? Math.min(10, st.yards)
    st.down = st.togo = undefined
    const off = st.off, me = this.names[off], ot = kind === 'neutral'
    const say = (text: string, clock = st.clock, source?: string) => log({ clock, text, source, off, ball: off === 0 ? 100 - st.yards : st.yards, lead: lead0(st) })
    say(`${me} ball, ${spot(st.yards)}.`)
    while (st.clock > 0) {
      if (kind === 'lead' && this.canKneelOut(st, down)) { st.clock = 0; say(`${me} kneel it out.`, 0); return }
      const needTd = kind === 'chase' && st.lead < -3
      const dist = st.yards + 17
      const lastGasp = kind === 'chase' && (st.clock <= 8 || (st.clock <= 25 && st.outs[off] === 0))
      // In sudden death any score wins, so coaches kick early rather than risk a turnover.
      const takeIt = ot && ((down >= 2 && st.yards <= 20) || (down === 3 && st.yards <= 30))
      if (!needTd && dist <= (kind === 'chase' ? 58 : 53) && (lastGasp || takeIt || down === 4)) {
        const good = r() < this.fgChance(dist)
        if (good) st.lead += 3
        say(`${me} try a ${dist}-yard field goal... ${good ? 'GOOD!' : 'NO GOOD!'}`)
        st.clock -= 4
        if (!good) return this.flip(st, 100 - Math.min(80, st.yards + 7))
        return ot ? undefined : this.kickoff(st, r, log)
      }
      if (down === 4 && kind !== 'chase') {
        const p = this.punt(st.yards, r)
        say(`${me} punt.`, st.clock, p.source)
        st.clock -= 8
        if (p.to > 0) return this.flip(st, p.to)
        this.flip(st, 1)
        if (ot) st.lead += 6
        log({ clock: st.clock, text: `${this.names[st.off]} run it back for a TOUCHDOWN!`, off: st.off, ball: st.off === 0 ? 100 : 0, lead: lead0(st) })
        if (ot) return
        return this.touchdown(st, r, log, text => log({ clock: st.clock, text, lead: lead0(st) }))
      }

      // Options are sorted worst to best; a team in good form lands higher up the list.
      const options = this.similar(kind, down, togo, st.yards, needTd)
      const p = options[Math.min(options.length - 1, Math.floor(r() ** form[off] * options.length))]
      const before = st.clock
      // Near the goal line, scale gains to the distance left: a 3-yard TD is a TD from the 4 too.
      const raw = p.k !== 'no_play' && p.g1 > 0 && st.yards <= 20 ? Math.round((p.g1 * st.yards) / p.y) : p.g1
      const gain = Math.min(raw, st.yards)
      const td = !p.to && p.k !== 'no_play' && gain >= st.yards

      // Unknown clock: incompletions and flags stop it, anything else runs at the usual pace.
      // Chase plays from before the two-minute drill keep their result but not their slower pace.
      const stopped = p.k === 'no_play' || (p.k === 'pass' && p.g1 === 0)
      let secs = p.s === null ? (stopped ? PLAY_SECONDS : pick(this.pace[kind], r))
        : kind === 'chase' && p.t > 150 && p.s > 12 ? pick(this.pace.chase, r) : p.s
      const saver = kind === 'chase' ? off : 1 - off // who wants the clock stopped
      if (td || p.to) secs = PLAY_SECONDS
      else if (!ot && secs > 12 && st.outs[saver] > 0 && (kind === 'lead' || st.clock <= 120)) { secs = PLAY_SECONDS; st.outs[saver]-- }
      st.clock = Math.max(0, ot ? st.clock - secs : this.burn(st.clock, Math.max(0, secs)))
      const line = describe(p, down, togo, gain, td)

      if (p.dtd) {
        this.flip(st, 1)
        if (ot) st.lead += 6
        log({ clock: before, text: `${line} Returned for a TOUCHDOWN!`, source: p.g, off: st.off, ball: st.off === 0 ? 100 : 0, lead: lead0(st) })
        if (ot) return
        return this.touchdown(st, r, log, text => log({ clock: st.clock, text, lead: lead0(st) }))
      }
      if (td) {
        st.yards = 0
        if (ot) st.lead += 6
        say(line, before, p.g)
        if (ot) return
        return this.touchdown(st, r, log, text => say(text))
      }
      if (p.to) {
        st.yards -= p.to === 'int' ? Math.min(15, st.yards - 1) : Math.max(0, Math.min(gain, st.yards - 1))
        say(line, before, p.g)
        return this.flip(st, 100 - st.yards)
      }
      const moved = Math.max(-(99 - st.yards), p.k === 'no_play' ? Math.min(p.g1, st.yards - 1) : gain)
      st.yards -= moved
      togo -= moved
      say(line, before, p.g)
      if (p.fd || togo <= 0) { down = 1; togo = Math.min(10, st.yards) }
      else if (p.k !== 'no_play' && ++down > 4) { say('Turnover on downs.'); return this.flip(st, 100 - st.yards) }
    }
  }
}

export const spot = (y: number) => (y > 50 ? `own ${100 - y}` : y === 50 ? 'midfield' : `opponent ${y}`)

export function describe(p: Play, down: number, togo: number, gain: number, td: boolean) {
  const at = `${['1st', '2nd', '3rd', '4th'][down - 1]} & ${togo}: `
  if (p.to === 'int') return at + 'INTERCEPTED!'
  if (p.to === 'fum') return at + 'FUMBLE, defense recovers!'
  if (p.k === 'no_play') return at + (p.g1 === 0 ? 'flag, replay the down' : `flag, ${Math.abs(p.g1)} yards ${p.g1 < 0 ? 'against the offense' : 'against the defense'}`)
  if (td) return at + `${gain}-yard ${p.k} for a TOUCHDOWN!`
  if (gain === 0) return at + (p.k === 'pass' ? 'pass goes nowhere' : 'run, stuffed')
  return at + (gain < 0 ? `${p.k} loses ${-gain}` : `${p.k} for ${gain}`)
}
