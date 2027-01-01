import { rng, type Event, type RawPool } from '../src/engine.ts'
import { MOMENTS, playOut, scouting, table, type Moment } from '../src/moments.ts'
import type { TeamStats } from '../src/teams.ts'

type Odds = Record<string, { odds: Record<string, number>; convert: number | null }>
type Call = { choice: string; bet: number; points: number; kind: 'right' | 'toss' | 'wrong'; result: number; redone?: boolean }

const app = document.getElementById('app')!
const BETS = [{ win: 1, lose: 0, label: 'Safe' }, { win: 2, lose: -1, label: 'Sure' }, { win: 3, lose: -3, label: 'All in' }]
// Options within two points are closer than the data can tell apart.
const TOSS_UP = 0.02

let pool: RawPool, teams: Record<string, TeamStats>, odds: Odds
let run = 0
let calls: Call[] = []

const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const pct = (x: number) => `${Math.round(x * 100)}%`
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`)
const clockText = (e: Event) => `${Math.floor(Math.max(0, e.clock) / 60)}:${String(Math.floor(Math.max(0, e.clock) % 60)).padStart(2, '0')}`
const optionOf = (m: Moment, id: string) => m.options.find(o => o.id === id)!
const letter = (r: number) => (r === 1 ? 'W' : r === 0 ? 'L' : 'T')
const today = () => { const d = new Date(); return Math.max(1, Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2026, 11, 30)) / 864e5)) }

function show(html: string) { app.innerHTML = html; window.scrollTo(0, 0) }
const on = (sel: string, fn: (el: HTMLElement) => void) =>
  app.querySelectorAll<HTMLElement>(sel).forEach(el => el.addEventListener('click', () => fn(el)))

const scoreboard = (m: Moment) => `
  <div class="board"><div class="bug"><div>${m.us}<b id="us">${m.score[0]}</b></div>
    <div class="mid"><div id="clock">${m.clock}</div><span id="down">${m.down}</span></div>
    <div>${m.them}<b id="them">${m.score[1]}</b></div></div>
  <div class="field" aria-hidden="true"><div class="zone"></div>
    <div class="yards"><div class="ball" id="ball" style="left:${m.ball}%"></div><div class="dir" id="dir">${m.us} drive this way →</div></div>
    <div class="zone"></div></div></div>`

/** The spot you're in, big enough to read at a glance. */
function situation(m: Moment) {
  const lead = m.score[0] - m.score[1]
  const where = m.ball < 50 ? `your own ${m.ball}` : m.ball === 50 ? 'midfield' : `the ${m.them} ${100 - m.ball}`
  const [down, place] = m.togo || /&/.test(m.down) ? [m.down, `at ${where}`] : ['You scored', 'Kick it or go for 2?']
  const ot = m.clock.startsWith('OT ')
  return `<section class="spot"><h2>${down}</h2><p class="place">${place}</p>
    <dl><div><dt>${ot ? 'Left in OT' : 'Left in the 4th'}</dt><dd>${m.clock.replace('OT ', '')}</dd></div>
      <div><dt>Score</dt><dd>${lead ? `${lead > 0 ? 'Up' : 'Down'} ${Math.abs(lead)}` : 'Tied'}</dd></div>
      <div><dt>Timeouts</dt><dd>${m.outs[0]}<small> you</small> ${m.outs[1]}<small> them</small></dd></div></dl></section>`
}

function home() {
  show(`<h1>Redo Week</h1>
    <p>Five real NFL moments. You are the coach. Everything before your call really happened, and everything after it is played out with real plays.</p>
    <ul class="steps">
      <li><strong>Make the call.</strong> You're graded on the decision, so you can be right and still lose.</li>
      <li><strong>Bet on yourself.</strong> Safe, sure or all in.</li>
      <li><strong>Then it's Redo Week.</strong> Pick one game to play again, for a better record.</li>
    </ul>
    <button class="go" id="start">Start coaching</button>
    <p class="soft">Run #${run}. Friends on the same run get the same luck. Takes about 5 minutes.</p>`)
  on('#start', () => { calls = []; decide(0) })
}

function decide(i: number, redo = false) {
  const m = MOMENTS[i], report = scouting(m, teams)
  let choice = '', bet = redo ? 0 : -1
  show(`<div class="bar"><span>${redo ? 'Redo Week' : `Moment ${i + 1} of ${MOMENTS.length}`}</span><span>${m.date}</span></div>
    <p class="coach">You are<strong>${m.coach}</strong>${m.us} head coach</p>
    ${scoreboard(m)}
    ${situation(m)}
    <h3>${m.title}</h3>
    <p>${m.setup}</p>
    ${report ? `<table class="stats"><tbody>${report.map(r => `<tr><td>${r.label}</td><td>${pct(r.value)}</td></tr>`).join('')}</tbody></table>` : ''}
    ${m.options.map(o => `<button class="opt" data-opt="${o.id}" aria-pressed="false"><strong>${o.label}</strong><span>${o.hint}</span></button>`).join('')}
    ${redo ? '' : `<p><strong>How sure are you?</strong></p><div class="bets">${BETS.map((b, k) =>
      `<button class="opt" data-bet="${k}" aria-pressed="false"><strong>${b.label}</strong><span>${signed(b.win)} / ${b.lose}</span></button>`).join('')}</div>`}
    <button class="go" id="snap" disabled>Snap it</button>`)
  const refresh = () => {
    app.querySelectorAll('[data-opt]').forEach(el => el.setAttribute('aria-pressed', String((el as HTMLElement).dataset.opt === choice)))
    app.querySelectorAll('[data-bet]').forEach(el => el.setAttribute('aria-pressed', String(Number((el as HTMLElement).dataset.bet) === bet)))
    ;(app.querySelector('#snap') as HTMLButtonElement).disabled = !choice || bet < 0
  }
  on('[data-opt]', el => { choice = el.dataset.opt!; refresh() })
  on('[data-bet]', el => { bet = Number(el.dataset.bet); refresh() })
  on('#snap', () => playback(i, choice, bet, redo))
}

function judge(m: Moment, choice: string, bet: number): Pick<Call, 'points' | 'kind'> {
  const o = odds[m.id].odds, [a, b] = Object.values(o)
  if (Math.abs(a - b) <= TOSS_UP) return { kind: 'toss', points: 1 }
  return o[choice] === Math.max(a, b) ? { kind: 'right', points: BETS[bet].win } : { kind: 'wrong', points: BETS[bet].lose }
}

function playback(i: number, choice: string, bet: number, redo: boolean) {
  const m = MOMENTS[i]
  // The run number fixes the luck. A redo gets fresh luck, but the same for everyone.
  const seed = Math.imul(run, 7919) + i * 101 + (redo ? 53 : 0)
  const { result, events } = playOut(table(pool, teams, m), m, choice, rng(seed))
  show(`<div class="bar"><span>You chose: ${optionOf(m, choice).label}</span><span>${redo ? 'Redo' : ''}</span></div>
    ${scoreboard(m)}<ol class="log" id="log" aria-live="polite"></ol><button class="plain" id="skip">Skip to the end</button>`)
  const $ = (id: string) => document.getElementById(id)!
  const log = $('log'), score = [...m.score]
  let n = 0, timer = 0
  const step = () => {
    if (n >= events.length) return finish()
    const e = events[n++]
    if (e.lead !== undefined) {
      const change = e.lead - (score[0] - score[1])
      if (change > 0) score[0] += change
      else score[1] -= change
    }
    $('us').textContent = String(score[0])
    $('them').textContent = String(score[1])
    $('clock').textContent = (e.ot ? 'OT ' : '') + clockText(e)
    $('down').textContent = e.off === undefined ? '' : `${e.off ? m.them : m.us} ball`
    if (e.ball !== undefined) $('ball').style.left = `${Math.min(100, Math.max(0, e.ball))}%`
    if (e.off !== undefined) $('dir').textContent = e.off ? `← ${m.them} drive this way` : `${m.us} drive this way →`
    log.insertAdjacentHTML('beforeend', `<li><time>${clockText(e)}</time><div${/[A-Z]{4,}/.test(e.text) ? ' class="hot"' : ''}>${esc(e.text)}${e.source ? `<small>Real play from ${source(e.source)}</small>` : ''}</div></li>`)
  }
  const tick = () => {
    step()
    if (!$('skip')) return
    $('skip').scrollIntoView({ block: 'end', behavior: 'smooth' })
    timer = window.setTimeout(tick, 1100)
  }
  const finish = () => {
    clearTimeout(timer)
    $('skip').remove()
    if (redo) calls[i] = { ...calls[i], result, redone: true }
    else calls[i] = { choice, bet, result, ...judge(m, choice, bet) }
    log.insertAdjacentHTML('afterend', `<p class="big result ${letter(result)}">${result === 1 ? 'You win' : result === 0 ? 'You lose' : 'A tie'}</p>
      <p class="soft">Final: ${m.us} ${score[0]}, ${m.them} ${score[1]}</p>
      ${redo ? '' : review(m, calls[i])}
      <button class="go" id="next">${redo ? 'See your season' : i + 1 < MOMENTS.length ? 'Next moment' : 'On to Redo Week'}</button>`)
    on('#next', () => (redo ? final() : i + 1 < MOMENTS.length ? decide(i + 1) : redoWeek()))
    app.querySelector('.result')!.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }
  on('#skip', () => { clearTimeout(timer); while (n < events.length) step(); finish() })
  tick()
}

/** "2009_10_NE_IND" -> "NE at IND, 2009 week 10" */
function source(g: string) {
  const [year, week, away, home] = g.split('_')
  return `${away} at ${home}, ${year} week ${Number(week)}`
}

function review(m: Moment, c: Call) {
  const { odds: o, convert } = odds[m.id], best = Math.max(...Object.values(o))
  const head = c.kind === 'toss' ? 'Toss-up. Either call is fine.' : c.kind === 'right' ? (c.result === 1 ? 'Right call.' : 'Right call, wrong ending.') : c.result === 1 ? 'Wrong call. You got away with it.' : 'Wrong call.'
  return `<div class="verdict"><div class="big">${head} ${signed(c.points)}</div>
    <div class="odds">${m.options.map(x => `<div class="row"><span>${x.label}${x.id === c.choice ? ' (you)' : ''}</span><b>${pct(o[x.id])} to win</b></div>
      <div class="meter"><i class="${o[x.id] === best && c.kind !== 'toss' ? 'best' : ''}" style="width:${o[x.id] * 100}%"></i></div>`).join('')}</div>
    <p>${m.why}</p>${convert ? `<p class="soft">Chance of getting the first down: ${pct(convert)}.</p>` : ''}</div>
    <p><strong>What really happened:</strong> ${m.coach} chose “${optionOf(m, m.real.choice).label.toLowerCase()}”. ${m.real.story}</p>`
}

const wins = () => calls.filter(c => c.result === 1).length
const record = () => {
  const t = calls.filter(c => c.result === 0.5).length
  return `${wins()}-${calls.length - wins() - t}${t ? `-${t}` : ''}`
}

function redoWeek() {
  const open = MOMENTS.map((m, i) => ({ m, i })).filter(({ i }) => calls[i].result !== 1)
  if (!open.length) return final()
  show(`<h1>Redo Week</h1>
    <p>You're ${record()}. Pick one game to play again. You can change your call, and the new result counts. Your decision points don't change.</p>
    ${open.map(({ m, i }) => `<button class="opt" data-i="${i}"><strong>${m.title}</strong><span>${m.us} vs. ${m.them}. You chose “${optionOf(m, calls[i].choice).label.toLowerCase()}” and ${calls[i].result ? 'tied' : 'lost'}.</span></button>`).join('')}`)
  on('[data-i]', el => decide(Number(el.dataset.i), true))
}

function final() {
  const w = wins(), points = calls.reduce((a, c) => a + c.points, 0) + w
  const finish = ['Missed the playoffs', 'Missed the playoffs', 'Missed the playoffs', 'Wild card', 'Division champs', 'First-round bye'][w]
  const beat = MOMENTS.filter((m, i) => odds[m.id].odds[calls[i].choice] - odds[m.id].odds[m.real.choice] > TOSS_UP).map(m => m.coach)
  const link = `${location.origin}${location.pathname}?run=${run}`
  const text = `Redo Week #${run}: ${record()}, ${points} pts\n${calls.map(c => ({ right: '🟩', toss: '🟨', wrong: '🟥' })[c.kind]).join('')}\n${calls.map(c => ({ W: '🏆', L: '❌', T: '➖' })[letter(c.result)]).join('')}\n${finish}`
  show(`<div class="card"><div class="soft">Redo Week #${run}</div><div class="big rec">${record()}</div>
      <div class="big" style="font-size:1.8rem">${finish}</div>
      <div class="grid">${calls.map(c => `<div class="${c.kind}">${letter(c.result)}${c.redone ? '*' : ''}</div>`).join('')}</div>
      <div>${points} points <span class="soft">(${points - w} for decisions, ${w} for wins)</span></div>
      <div class="soft">Green: right call. Yellow: toss-up. Red: wrong call.${calls.some(c => c.redone) ? ' * redone.' : ''}</div></div>
    <p>${beat.length ? `You made a better call than ${beat.join(' and ')}.` : 'You never made a better call than the real coach.'}</p>
    <button class="go" id="share">Share with a friend</button>
    <button class="plain" id="again">Play again with new luck</button>
    <p class="soft">The odds come from 40,000 simulated endings per choice, using real plays from 2006 to 2012. They're good to a few points, not exact.</p>`)
  on('#again', () => { run = 1000 + Math.floor(Math.random() * 9000); home() })
  on('#share', async el => {
    try {
      if (navigator.share) await navigator.share({ text, url: link })
      else { await navigator.clipboard.writeText(`${text}\n${link}`); el.textContent = 'Copied. Paste it to a friend.' }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') el.textContent = "Couldn't share from this browser"
    }
  })
}

async function start() {
  const asked = Number(new URLSearchParams(location.search).get('run'))
  run = Number.isInteger(asked) && asked > 0 && asked < 1e6 ? asked : today()
  const get = async (f: string) => {
    const res = await fetch(`data/${f}.json`)
    if (!res.ok) throw new Error(`${f}: ${res.status}`)
    return res.json()
  }
  try {
    ;[pool, teams, odds] = await Promise.all([get('pool'), get('teams'), get('odds')])
  } catch {
    show('<h2>The playbook didn’t load</h2><p>Check your connection, then reload the page.</p>')
    return
  }
  home()
}
start()
