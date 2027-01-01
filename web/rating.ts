// Ball Knowledge: Find the Play rounds, out of 100. The two hidden modes still use bets.
export type Mode = 'redo' | 'plays' | 'calls'
export type Pick = { choice: number; bet: number; points: number }

export const BETS = [{ win: 1, lose: 0, label: 'Just a guess' }, { win: 2, lose: -1, label: 'Pretty sure' }, { win: 3, lose: -3, label: 'Bet the house' }]
export const TITLES: [number, string][] = [[90, 'Hall of Famer'], [80, 'Head Coach'], [65, 'Coordinator'], [50, 'Film Room'], [30, 'Armchair QB'], [0, 'Couch Coach']]
export const titleOf = (score: number) => TITLES.find(([min]) => score >= min)![1]

/** Find the Play: 20 for the biggest drop, 10 for the second biggest. */
export function playPoints(costs: number[], best: number, choice: number) {
  if (choice === best) return 20
  return costs[choice] === Math.max(...costs.filter((_, i) => i !== best)) ? 10 : 0
}
/** Find the Play adds up to 100. The betting modes run -3 to +3 a question, scaled to 0-99. */
export function scoreOf(mode: Mode, points: number[]) {
  const sum = points.reduce((a, b) => a + b, 0)
  return mode === 'plays' ? sum : Math.max(0, Math.min(99, 39 + 4 * sum))
}

const KEY = 'redo-week', RECENT = 10
// v 2 = scored out of 100. Older rounds still count as played, but not toward the rating.
type Saved = { key: string; score: number; v?: number }[]
// Kept in memory too, so private browsing still works for one visit.
let memory: Saved | null = null
function read(): Saved {
  if (memory) return memory
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    memory = Array.isArray(raw) ? raw.filter(r => typeof r?.key === 'string' && Number.isFinite(r?.score)) : []
  } catch { memory = [] }
  return memory!
}
export function save(key: string, score: number) {
  memory = [...read(), { key, score, v: 2 }]
  try { localStorage.setItem(KEY, JSON.stringify(memory)) } catch { /* storage blocked */ }
}
export const seenBefore = (key: string) => read().some(r => r.key === key)
export function career() {
  const last = read().filter(r => r.v === 2 && r.key.startsWith('plays-')).slice(-RECENT)
  return last.length ? { rating: Math.round(last.reduce((a, r) => a + r.score, 0) / last.length), rounds: last.length } : null
}
export function nextRound(mode: Mode, total: number) {
  for (let i = 1; i <= total; i++) if (!seenBefore(`${mode}-${i}`)) return i
  return 1 + Math.floor(Math.random() * total)
}

/** Picks travel in the link as choice and bet digits, e.g. "0212100112". Find the Play has no bets, so its second digit is always 0. */
export const encode = (picks: Pick[]) => picks.map(p => `${p.choice}${p.bet}`).join('')
export function decode(code: string, choices: number): Pick[] | null {
  if (!/^\d{10}$/.test(code)) return null
  const picks = [0, 1, 2, 3, 4].map(i => ({ choice: Number(code[i * 2]), bet: Number(code[i * 2 + 1]), points: 0 }))
  return picks.every(p => p.choice < choices && p.bet < BETS.length) ? picks : null
}
