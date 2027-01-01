// Precomputes each choice's win chance so the page doesn't have to.
import { writeFileSync } from 'node:fs'
import { rng } from '../src/engine.ts'
import { load } from '../src/load.ts'
import { MOMENTS, table } from '../src/moments.ts'

const N = 40000
const pool = load('pool.json'), teams = load('teams.json')
const out: Record<string, { odds: Record<string, number>; convert: number | null }> = {}
for (const m of MOMENTS) {
  const win = (real: boolean, spread = 0.5) => {
    const sim = table(pool, teams, m, real)
    sim.spread = spread
    return Object.fromEntries(m.options.map(o => {
      const r = rng(1)
      let w = 0
      for (let i = 0; i < N; i++) w += m.play(sim, o.id, r, () => {})
      return [o.id, Number((w / N).toFixed(4))]
    }))
  }
  const sim = table(pool, teams, m)
  out[m.id] = { odds: win(true), convert: m.togo ? sim.convert : null }
  console.log(m.id.padEnd(9), 'real teams', out[m.id].odds, 'average', win(false), 'form 0.3', win(true, 0.3), 'form 0.8', win(true, 0.8),
    m.togo ? `convert ${sim.convert.toFixed(3)} of ${sim.made.length + sim.missed.length}` : '')
}
writeFileSync(new URL('../data/odds.json', import.meta.url), JSON.stringify(out, null, 1))
