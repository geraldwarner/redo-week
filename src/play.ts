// Quick terminal check of one moment: node src/play.ts manning go 12
import { rng } from './engine.ts'
import { load } from './load.ts'
import { MOMENTS, playOut, table } from './moments.ts'

const [id, choice, seed = '1'] = process.argv.slice(2)
const m = MOMENTS.find(x => x.id === id)
if (!m || !m.options.some(o => o.id === choice)) {
  console.log('usage: node src/play.ts <moment> <choice> [dice]\n' + MOMENTS.map(x => `  ${x.id}: ${x.options.map(o => o.id).join(' | ')}`).join('\n'))
  process.exit(1)
}
const { result, events } = playOut(table(load('pool.json'), load('teams.json'), m), m, choice, rng(Number(seed)))
for (const e of events) console.log(`${e.ot ? 'OT ' : ''}${Math.floor(e.clock / 60)}:${String(Math.floor(e.clock % 60)).padStart(2, '0')}  ${e.text}`)
console.log(result === 1 ? 'WIN' : result === 0 ? 'LOSS' : 'TIE')
