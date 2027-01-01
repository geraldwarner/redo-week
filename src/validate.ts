// Does the sim agree with what really happened? Runs it from real 1st & 10s and
// compares win rates. --fit refits the form setting on the other half of the games.
import { Sim, rng } from './engine.ts'
import { load } from './load.ts'

type S = { t: number; y: number; m?: number; to?: number; dto?: number; w: number; g: string }
const data: Record<'chase' | 'lead' | 'ot', S[]> = load('validation.json')
const sim = new Sim(load('pool.json'))
const half = (g: string) => [...g].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 2
const score = (xs: S[], ot = false, reps = 200) => {
  const r = rng(1)
  return xs.map(s => {
    const from = { off: 0 as const, lead: s.m ?? 0, yards: s.y, clock: s.t, outs: [s.to ?? 2, s.dto ?? 2] as [number, number] }
    let w = 0
    for (let i = 0; i < reps; i++) w += ot ? sim.suddenDeath(from, r) : sim.finish(from, r)
    return { ...s, p: w / reps }
  })
}
if (process.argv.includes('--fit')) {
  const train = data.chase.filter(s => half(s.g) === 0 && s.m! < 0)
  for (const spread of [0, 0.3, 0.5, 0.7, 0.9]) {
    sim.spread = spread
    const xs = score(train, false, 1000)
    const loss = xs.reduce((a, x) => { const p = Math.min(0.99, Math.max(0.01, x.p)); return a - x.w * Math.log(p) - (1 - x.w) * Math.log(1 - p) }, 0) / xs.length
    console.log(`spread ${spread}  log loss ${loss.toFixed(4)}`)
  }
  process.exit()
}
function row(name: string, xs: ReturnType<typeof score>) {
  const n = xs.length, real = xs.reduce((a, x) => a + x.w, 0) / n, p = xs.reduce((a, x) => a + x.p, 0) / n
  const games = new Set(xs.map(x => x.g)).size
  const se = Math.sqrt((real * (1 - real)) / games)
  console.log(`${name.padEnd(34)} plays ${String(n).padStart(4)}  games ${String(games).padStart(4)}  real ${(real * 100).toFixed(1).padStart(5)}%  sim ${(p * 100).toFixed(1).padStart(5)}%  (real ±${(se * 196).toFixed(1)})`)
}
const chase = score(data.chase.filter(s => half(s.g) === 1)) // games the form setting was NOT fit on
row('down 4-8 (needs a TD), all', chase.filter(s => s.m! <= -4))
row('  starting 60+ yards away', chase.filter(s => s.m! <= -4 && s.y >= 60))
row('  starting 35-59 yards away', chase.filter(s => s.m! <= -4 && s.y >= 35 && s.y < 60))
row('  starting inside the 35', chase.filter(s => s.m! <= -4 && s.y < 35))
row('down 1-3 (FG is enough)', chase.filter(s => s.m! < 0 && s.m! >= -3))
row('tied', chase.filter(s => s.m === 0))
row('leading 1-8, 1:40 to 4:00 left', score(data.lead))
const ot = score(data.ot, true)
row('overtime, all', ot)
row('  starting 60+ yards away', ot.filter(s => s.y >= 60))
row('  starting inside the 40', ot.filter(s => s.y < 40))
