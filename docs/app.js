import { Sim, rng, spot,                          } from './engine.js?v=7a36239dae'
import { MOMENTS, playOut, scouting, table,             } from './moments.js?v=7a36239dae'
                                                
import { BETS, TITLES, career, decode, encode, playPoints, save, scoreOf, seenBefore, nextRound, titleOf,                               } from './rating.js?v=7a36239dae'

                                                                                            
                                                                            
                                                                                                                                                                                                                                    
                                                                                                                                                                                                                                                                     
                                                                                                                             
                                        

                                                                                    
                                                                                                                               

// Filled in by build-web.ts, so a phone never pairs new code with old cached data.
const VERSION = '7a36239dae'
const app = document.getElementById('app') 
// Options within two points are closer than the data can tell apart.
const TOSS_UP = 0.02

let pool                     , plays                       , redos                       , boxes                              
let teams                           , odds      
let run = 0
let calls         = []
/** A friend's picks from a challenge link, if this round came from one. */
let rival                 = null

const esc = (s        ) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const pct = (x        ) => `${Math.round(x * 100)}%`
const signed = (n        ) => (n > 0 ? `+${n}` : `${n}`)
const clockText = (e       ) => `${Math.floor(Math.max(0, e.clock) / 60)}:${String(Math.floor(Math.max(0, e.clock) % 60)).padStart(2, '0')}`
const optionOf = (m        , id        ) => m.options.find(o => o.id === id) 
const letter = (r        ) => (r === 1 ? 'W' : r === 0 ? 'L' : 'T')
const today = () => { const d = new Date(); return Math.max(1, Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2026, 11, 30)) / 864e5)) }

function show(html        ) { app.innerHTML = html; window.scrollTo(0, 0) }
const on = (sel        , fn                           ) =>
  app.querySelectorAll             (sel).forEach(el => el.addEventListener('click', () => fn(el)))

                                                                                                             
const scoreboard = (m       ) => `
  <div class="board"><div class="bug"><div>${m.us}<b id="us">${m.score[0]}</b></div>
    <div class="mid"><div id="clock">${m.clock}</div><span id="down">${m.down}</span></div>
    <div>${m.them}<b id="them">${m.score[1]}</b></div></div>
  <div class="field" aria-hidden="true"><div class="zone"></div>
    <div class="yards"><div class="ball" id="ball" style="left:${m.ball}%"></div><div class="dir" id="dir">${m.us} drive this way →</div></div>
    <div class="zone"></div></div></div>`

/** The spot you're in, big enough to read at a glance. */
function situation(m        ) {
  const lead = m.score[0] - m.score[1]
  const where = m.ball < 50 ? `your own ${m.ball}` : m.ball === 50 ? 'midfield' : `the ${m.them} ${100 - m.ball}`
  const [down, place] = m.togo || /&/.test(m.down) ? [m.down, `at ${where}`] : ['You scored', 'Kick it or go for 2?']
  const ot = m.clock.startsWith('OT ')
  return `<section class="spot"><h2>${down}</h2><p class="place">${place}</p>
    <dl><div><dt>${ot ? 'Left in OT' : 'Left in the 4th'}</dt><dd>${m.clock.replace('OT ', '')}</dd></div>
      <div><dt>Score</dt><dd>${lead ? `${lead > 0 ? 'Up' : 'Down'} ${Math.abs(lead)}` : 'Tied'}</dd></div>
      <div><dt>Timeouts</dt><dd>${m.outs[0]}<small> you</small> ${m.outs[1]}<small> them</small></dd></div></dl></section>`
}

// Only Find the Play is on the home page. The other two still open from links people already shared.
const MODES                                               = {
  redo: { name: 'One Redo', line: 'Three teams needed a touchdown and lost. Give one of them another shot.' },
  plays: { name: 'Find the Play', line: 'A real close loss. Find the play that dropped their chance to win the most.' },
  calls: { name: 'Coaching Calls', line: 'Five famous decisions. You are the coach.' },
}

function home() {
  rival = null
  history.replaceState(null, '', location.pathname)
  const me = career()
  show(`<h1>Find the Play</h1>
    <p class="lead">${MODES.plays.line}</p>
    <p>Six plays, one answer, five real games a round. Find out who actually knows ball.</p>
    ${me ? `<section class="rating"><div class="big num">${me.rating}</div><div><div class="big">${titleOf(me.rating)}</div><span class="soft">Ball Knowledge, last ${me.rounds === 1 ? 'round' : `${me.rounds} rounds`}</span></div></section>` : ''}
    <button class="go" id="play">${me ? 'Play the next round' : 'Play'}</button>
    <p class="soft">${me ? '' : 'Finish a round to get your Ball Knowledge rating. '}The right play is worth 20 points. The second-biggest drop gets you 10. Five games, 100 points.</p>`)
  on('#play', () => void open('plays'))
}

/** Loads what a mode needs, then starts it. */
async function open(mode      , round         ) {
  show('<p class="loading">Loading real games…</p>')
  try {
    if (mode === 'plays') plays ??= await get('plays')
    else pool ??= await get('pool')
    if (mode === 'redo') redos ??= await get('redo')
    if (mode === 'calls') [teams, odds] = await Promise.all([get('teams'), get('odds')])
  } catch {
    show('<h2>The games didn’t load</h2><p>Check your connection, then reload the page.</p>')
    return
  }
  if (mode === 'calls') {
    run = round ?? today()
    calls = []
    rival = rival && rival.map((g, i) => ({ ...g, points: judge(MOMENTS[i], MOMENTS[i].options[g.choice].id, g.bet).points }))
    return callsIntro()
  }
  const all                       = mode === 'plays' ? plays  : redos 
  const known = round !== undefined && round <= all.length
  const n = known ? round : nextRound(mode, all.length)
  // A friend's picks only mean something on the round they played.
  rival = known && rival ? rival.map((g, i) => ({ ...g, points: mode === 'plays' ? pointsFor(plays [n - 1][i], g.choice) : BETS[g.bet][g.choice === all[n - 1][i].best ? 'win' : 'lose'] })) : null
  quiz(mode, n)
}

function callsIntro() {
  show(`${bar('Coaching Calls', `Run #${run}`)}<h2>Coaching Calls</h2>
    <p>Everything before your call really happened. Everything after it is played out with real plays.</p>
    <ul class="steps">
      <li><strong>Make the call.</strong> You're graded on the decision, so you can be right and still lose.</li>
      <li><strong>Bet on yourself.</strong> Just a guess, pretty sure or bet the house.</li>
      <li><strong>Then it's Redo Week.</strong> Pick one game to play again, for a better record.</li>
    </ul>
    ${rivalNote()}<button class="go" id="start">Start coaching</button>`)
  on('#start', () => decide(0))
}

const bar = (left        , right        ) => `<div class="bar"><button class="link" data-home>‹ Home</button><span>${left}</span><span>${right}</span></div>`
const pointsFor = (q       , choice        ) => playPoints(q.o.map(p => p.cost), q.best, choice)
const rivalNote = (mode       = 'calls') => (rival ? `<p class="note">A friend scored ${scoreOf(mode, rival.map(g => g.points))} here. Their picks show up after yours.</p>` : '')
const betRow = () => `<p><strong>How sure are you?</strong></p><div class="bets">${BETS.map((b, k) =>
  `<button class="opt" data-bet="${k}" aria-pressed="false"><strong>${b.label}</strong><span>${signed(b.win)} / ${b.lose}</span></button>`).join('')}</div>`

/** Find the Play and One Redo share everything but the question and the reveal. */
function quiz(mode                  , round        ) {
  const picks          = [], total = 5
  const ask = (i        ) => {
    let choice = -1, bet = mode === 'plays' ? 0 : -1
    const q = mode === 'plays' ? plays [round - 1][i] : redos [round - 1][i]
    show(`${bar(`${MODES[mode].name} #${round}`, `${i + 1} of ${total}`)}
      ${i ? '' : rivalNote(mode)}${mode === 'plays' ? playQuestion(q         ) : redoQuestion(q         )}
      ${mode === 'plays' ? '' : betRow()}<button class="go" id="snap" disabled>Lock it in</button>`)
    const refresh = () => {
      app.querySelectorAll             ('[data-opt]').forEach(el => el.setAttribute('aria-pressed', String(Number(el.dataset.opt) === choice)))
      app.querySelectorAll             ('[data-bet]').forEach(el => el.setAttribute('aria-pressed', String(Number(el.dataset.bet) === bet)))
      ;(app.querySelector('#snap')                     ).disabled = choice < 0 || bet < 0
    }
    on('[data-opt]', el => { choice = Number(el.dataset.opt); refresh() })
    on('[data-bet]', el => { bet = Number(el.dataset.bet); refresh() })
    on('#snap', () => {
      const right = choice === q.best, points = mode === 'plays' ? pointsFor(q         , choice) : right ? BETS[bet].win : BETS[bet].lose
      picks.push({ choice, bet, points })
      const verdict = right ? 'You know ball' : mode === 'plays' && points ? 'So close' : bet === 2 ? 'Confidently wrong' : 'Not the one'
      const head = `<div class="big result ${right ? 'W' : mode === 'plays' && points ? 'C' : 'L'}">${verdict} ${signed(points)}</div>`
      const next = () => {
        app.insertAdjacentHTML('beforeend', `<button class="go" id="next">${i + 1 < total ? 'Next' : 'See your rating'}</button>`)
        on('#next', () => (i + 1 < total ? ask(i + 1) : done()))
      }
      if (mode === 'plays') {
        show(`${bar(`${MODES[mode].name} #${round}`, `${i + 1} of ${total}`)}${head}${playReveal(q         , choice, rival?.[i]?.choice)}`)
        on('#box', () => void showBox(q         , round - 1, i))
        next()
      } else redoReveal(q         , choice, round * 5 + i, `${bar(`${MODES[mode].name} #${round}`, `${i + 1} of ${total}`)}`, head, rival?.[i]?.choice, next)
    })
  }
  const done = () => {
    const key = `${mode}-${round}`, score = scoreOf(mode, picks.map(p => p.points)), counted = !seenBefore(key)
    if (counted) save(key, score)
    summary(mode, round, picks, score, counted)
  }
  ask(0)
}

/** Opens the real box score on top of the page. */
async function showBox(q       , round        , i        ) {
  const dialog = document.createElement('dialog')
  dialog.innerHTML = `<div class="boxhead"><h2>Box score</h2><button class="link" data-close>Close</button></div><div id="boxbody"><p class="soft">Loading…</p></div>`
  // Inside app, so leaving the question removes it.
  app.append(dialog)
  dialog.addEventListener('close', () => dialog.remove())
  dialog.addEventListener('click', e => { if (e.target === dialog || (e.target               ).closest('[data-close]')) dialog.close() })
  dialog.showModal()
  const body = dialog.querySelector('#boxbody') 
  try { boxes ??= await get('box') } catch { body.innerHTML = '<p>The box score didn’t load. Close this and try again.</p>'; return }
  const [us, them] = boxes [round][i], n = us.line.length - 1
  const row = (name        , f                              ) => `<tr><td>${f(us)}</td><th scope="row">${name}</th><td>${f(them)}</td></tr>`
  const people = (name        , s      ) => `<h3>${name}</h3>${(['passing', 'rushing', 'receiving']         ).map(k => s[k].map(p => `<p class="stat">${esc(p)}</p>`).join('')).join('')}`
  body.innerHTML = `<p class="soft">${q.us} ${q.at ? 'at' : 'vs.'} ${q.them}, ${q.when}</p>
    <div class="scroll"><table class="linescore"><thead><tr><th></th>${us.line.map((_, k) => `<th>${k === n ? 'Final' : k > 3 ? 'OT' : k + 1}</th>`).join('')}</tr></thead>
      <tbody>${[[q.us, us], [q.them, them]].map(([name, s]) => `<tr><th scope="row">${name          }</th>${(s        ).line.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <table class="teamstats"><thead><tr><th>${q.us}</th><th></th><th>${q.them}</th></tr></thead><tbody>
      ${row('Total yards', s => s.yards)}${row('Passing', s => s.pass)}${row('Rushing', s => s.rush)}${row('First downs', s => s.firsts)}
      ${row('3rd downs', s => `${s.third[0]}/${s.third[1]}`)}${row('Turnovers', s => s.lost)}${row('Times sacked', s => s.sacked)}${row('Penalties', s => `${s.flags[0]} for ${s.flags[1]}`)}</tbody></table>
    ${people(q.us, us)}${people(q.them, them)}
    <p class="soft">Added up from the play-by-play, so a few numbers can differ slightly from the official box score.</p>`
}

const margin = (m        ) => (m ? `${m > 0 ? 'Up' : 'Down'} ${Math.abs(m)}` : 'Tied')
const quarter = (q        ) => (q > 4 ? 'OT' : `Q${q}`)
const friendTag = (i        , theirs         ) => (i === theirs ? ' <em>Friend’s pick</em>' : '')

const label = (p                               ) => ({
  give: p.pick ? 'Threw a pick' : 'Lost a fumble', td: 'Gave up a touchdown', miss: 'Missed a field goal', fg: 'Gave up a field goal',
  stop: 'Came up short on 4th down', sack: 'Took a sack', big: 'Gave up a big play', conv: 'Couldn’t get the stop',
})[p.kind]

const playQuestion = (q       ) => `<h2>${q.us} lost ${q.score[1]}-${q.score[0]}</h2>
  <p class="place">${q.at ? 'at' : 'vs.'} ${q.them}, ${q.when}</p>
  <p class="lead">Which play dropped their chance to win the most?</p>
  ${q.o.map((p, i) => `<button class="opt play" data-opt="${i}" aria-pressed="false"><small>${quarter(p.q)} ${p.t} · ${margin(p.m)}</small><strong>${label(p)}</strong><span>${esc(p.text)}</span></button>`).join('')}`

function playReveal(q       , choice        , theirs         ) {
  return `${explain(q, choice)}
    <button class="plain" id="box">Box score</button>
    <h3>All six plays</h3>
    <div class="verdict odds">${q.o.map((p, i) => `<div class="row"><span><b>${quarter(p.q)} ${p.t} ${label(p)}</b>${i === choice ? ' (you)' : ''}${friendTag(i, theirs)}<br><small>${esc(p.text)}</small></span><b>-${Math.round(p.cost * 100)}</b></div>
      <div class="meter"><i class="${i === q.best ? 'best' : ''}" style="width:${Math.min(100, p.cost * 130)}%"></i></div>`).join('')}</div>
    <p class="soft">The number is how many points each play took off their chance to win.</p>
    <details><summary>Where do these numbers come from?</summary>
      <p>Before every snap, a model from nflverse estimates each team's chance to win. It looks at the score, time left, down and distance, field position and timeouts, and compares them with years of past games.</p>
      <p>We take the chance before the play and subtract the chance after it. The biggest drop is the answer.</p>
      <p>To keep it fair, we only use a game if one play clearly stands out, and a second model that also knows the point spread has to pick the same play.</p>
      <p>These are good estimates, not facts. They know the situation, but not who was hurt or who was hot.</p>
    </details>`
}

/** Why the answer is the answer, built only from that game's real numbers. */
function explain(q       , choice        ) {
  const b = q.o[q.best], last = q.o[q.o.length - 1], mine = q.o[choice]
  const [min] = b.t.split(':').map(Number)
  const late = b.q > 4 || (b.q === 4 && min < 5)
  const side = b.y > 50 ? `${b.ours ? 'their own' : `the ${q.them}'${q.them.endsWith('s') ? '' : 's'} own`} ${100 - b.y}` : b.y === 50 ? 'midfield' : `the ${b.ours ? q.them : q.us} ${b.y}`
  const score = b.m ? `${b.m > 0 ? 'up' : 'down'} ${Math.abs(b.m)}` : 'tied'
  const snap = b.d ? `${['1st', '2nd', '3rd', '4th'][b.d - 1]} & ${b.n >= b.y ? 'goal' : b.n} at ${side}` : ''
  const setup = `The ${q.us} were ${score} ${b.q > 4 ? 'in overtime' : `with ${b.t} left in ${quarter(b.q)}`}. ${snap ? `${b.ours ? 'They' : `The ${q.them}`} had the ball, ${snap}.` : b.d === 0 ? 'It came on a kickoff.' : ''}`
  const spotFor = (y        ) => (y > 50 ? `their own ${100 - y}` : y === 50 ? 'midfield' : `the ${q.us} ${y}`)
  const why                       = {
    give: b.back ? 'They lost the ball and gave up a touchdown on the same play, so it hurt them twice.'
      : b.d && b.y <= 30 ? `They were already in scoring range, so it cost them the ball and likely points.`
      : b.spot ? `It gave the ${q.them} the ball at ${spotFor(b.spot)}${b.spot <= 35 ? ', already in scoring range' : ''}.`
      : `It handed the ball to the ${q.them}.`,
    td: b.m === 0 ? 'It broke a tie.' : b.m > 0 && b.m <= 7 ? 'It wiped out their lead.' : b.m > 7 ? 'It cut into a lead that had felt safe.' : 'They were already behind, and it put them in a deeper hole.',
    miss: b.m === 0 ? 'A make would have put them ahead.' : b.m < 0 && b.m >= -3 ? `A make would have ${b.m === -3 ? 'tied it' : 'put them ahead'}.` : 'They came away with nothing and gave up the ball.',
    fg: b.m === 0 ? 'It broke a tie.' : b.m > 0 && b.m < 3 ? 'It took away their lead.' : b.m === 3 ? 'It erased their lead.' : 'Those three points changed what they needed.',
    stop: b.y <= 20 ? 'They were close to scoring and came away with nothing.' : 'It gave the ball away right there.',
    sack: 'It cost them yards and a down when they needed both.',
    big: b.end <= 10 ? 'It put the other team on the doorstep of a touchdown.' : b.end <= 35 ? 'It put the other team in scoring range in one snap.' : 'It flipped the field in one snap.',
    conv: 'One stop would have gotten them off the field. Instead the drive kept going.',
  }
  const clock = late ? ' And there was little time left to make up for it.' : b.q <= 2 ? ' It came early, but it still moved the game more than anything later.' : ''
  const move = (p                    ) => `${pct(p.before)} to ${pct(p.after)}`
  const trap = choice !== q.best ? `<p><strong>Your pick:</strong> the ${quarter(mine.q)} ${mine.t} play dropped it from ${move(mine)}. ${pointsFor(q, choice) ? 'That was the second-biggest drop, so you get 10 points.' : 'It hurt, but less.'}</p>`
    : last !== b ? `<p><strong>Why not the last one?</strong> The ${quarter(last.q)} ${last.t} play only dropped it from ${move(last)}.</p>` : ''
  return `<section class="why"><h3>Why it's the ${quarter(b.q)} ${b.t} play</h3>
    <div class="swing"><div><span class="big">${pct(b.before)}</span>before</div><div aria-hidden="true" class="big">→</div><div><span class="big L">${pct(b.after)}</span>after</div></div>
    <p>This play dropped the ${q.us}${q.us.endsWith('s') ? '’' : '’s'} chance to win from ${pct(b.before)} to ${pct(b.after)}.</p>
    <p>${setup}</p><p class="theplay">${esc(b.text)}</p><p>${why[b.kind]}${clock}</p>${trap}</section>`.replace(/\b[Tt]he Washington(?! \d)/g, 'Washington').replace(/Washington were/g, 'Washington was')
}

const downText = (t      ) => `${['1st', '2nd', '3rd', '4th'][t.d - 1]} & ${t.n >= t.y ? 'goal' : t.n}`
const secs = (t        ) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`

const redoQuestion = (q       ) => `<h2>Who gets the redo?</h2>
  <p>All three needed a touchdown. All three lost. Who had the best chance to win from here? Each spot is in the other team’s territory.</p>
  ${q.o.map((t, i) => `<button class="opt team" data-opt="${i}" aria-pressed="false"><small>${t.us} ${t.at ? 'at' : 'vs.'} ${t.them}, ${t.when}</small>
    <strong>${downText(t)} at the ${t.y}</strong>
    <span class="facts"><b>${secs(t.t)}</b> left <b>Down ${-t.m}</b> <b>${t.to}</b> timeout${t.to === 1 ? '' : 's'}</span></button>`).join('')}`

function redoReveal(q       , choice        , seed        , top        , head        , theirs                    , next            ) {
  const t = q.o[choice], sim = new Sim(pool )
  sim.names = [t.us, t.them]
  const events          = []
  // At this point only the margin matters, so the board starts from the real margin.
  const result = sim.finish({ off: 0, lead: t.m, yards: t.y, clock: t.t, outs: [t.to, t.dto], down: t.d, togo: Math.min(t.n, t.y) }, rng(seed * 7919 + choice), e => events.push(e))
  show(`${top}<p>The ${t.us} get another shot.</p>${scoreboard({ us: t.us, them: t.them, score: [0, -t.m], clock: secs(t.t), down: downText(t), ball: 100 - t.y })}<ol class="log" id="log" aria-live="polite"></ol><button class="plain" id="skip">Skip to the end</button>`)
  reel(t, [0, -t.m], events, log => {
    log.insertAdjacentHTML('afterend', `<div id="end">${head}
      <p>${result === 1 ? `Your redo worked. The ${t.us} win it this time.` : result === 0 ? `The ${t.us} lose again.` : 'It ends in a tie.'}</p>
      <div class="verdict odds">${q.o.map((x, i) => `<div class="row"><span>${x.us}, ${downText(x)} at the ${x.y}${i === choice ? ' (you)' : ''}${friendTag(i, theirs)}</span><b>${pct(x.p)}</b></div>
        <div class="meter"><i class="${i === q.best ? 'best' : ''}" style="width:${x.p * 100}%"></i></div>`).join('')}</div>
      <p><strong>How that drive really ended:</strong> ${esc(t.end)} Final: ${t.them} ${t.score[1]}, ${t.us} ${t.score[0]}.</p></div>`)
    next()
    document.getElementById('end') .scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, true)
}

/** Plays events into the log one at a time. relative = show margins, not real scores. */
function reel(names                              , start                  , events         , finish                                             , relative = false) {
  const $ = (id        ) => document.getElementById(id) 
  const log = $('log'), score = [...start]
  let n = 0, timer = 0, over = false
  const paint = () => {
    if (relative) { const d = score[0] - score[1]; $('us').textContent = margin(d); $('them').textContent = '' }
    else { $('us').textContent = String(score[0]); $('them').textContent = String(score[1]) }
  }
  paint()
  const end = () => { if (over) return; over = true; clearTimeout(timer); $('skip').remove(); finish(log, score) }
  const step = () => {
    if (n >= events.length) return end()
    const e = events[n++]
    if (e.lead !== undefined) {
      const change = e.lead - (score[0] - score[1])
      if (change > 0) score[0] += change
      else score[1] -= change
    }
    paint()
    $('clock').textContent = (e.ot ? 'OT ' : '') + clockText(e)
    $('down').textContent = e.off === undefined ? '' : `${e.off ? names.them : names.us} ball`
    if (e.ball !== undefined) $('ball').style.left = `${Math.min(100, Math.max(0, e.ball))}%`
    if (e.off !== undefined) $('dir').textContent = e.off ? `← ${names.them} drive this way` : `${names.us} drive this way →`
    log.insertAdjacentHTML('beforeend', `<li><time>${clockText(e)}</time><div${/[A-Z]{4,}/.test(e.text) ? ' class="hot"' : ''}>${esc(e.text)}${e.source ? `<small>Real play from ${source(e.source)}</small>` : ''}</div></li>`)
  }
  const tick = () => {
    // Leaving the screen stops the reel.
    if (!log.isConnected) return
    step()
    if (over) return
    $('skip').scrollIntoView({ block: 'end', behavior: 'smooth' })
    timer = window.setTimeout(tick, 1100)
  }
  on('#skip', () => { while (n < events.length) step(); end() })
  tick()
}

const shareLink = (mode      , round        , picks         ) => `${location.origin}${location.pathname}?mode=${mode}&round=${round}&vs=${encode(picks)}`
const ratingCard = (label        , score        , kinds          , extra = '') => `<div class="card"><div class="soft">${label}</div>
  <div class="big rec">${score}</div><div class="big" style="font-size:1.8rem">${titleOf(score)}</div>
  <div class="grid">${kinds.map(k => `<div class="${k}">${k === 'right' ? '✓' : k === 'toss' ? '~' : '✗'}</div>`).join('')}</div>${extra}</div>`
function versus(mode      , score        ) {
  if (!rival) return ''
  const theirs = scoreOf(mode, rival.map(g => g.points))
  return `<p class="note"><strong>${score > theirs ? 'You know more ball.' : score < theirs ? 'Your friend knows more ball.' : 'Dead even.'}</strong> You ${score}, friend ${theirs}.</p>`
}
function shareButton(text        , link        ) {
  on('#share', async el => {
    try {
      if (navigator.share) await navigator.share({ text, url: link })
      else { await navigator.clipboard.writeText(`${text}\n${link}`); el.textContent = 'Copied. Paste it to a friend.' }
    } catch (err) {
      if ((err         ).name !== 'AbortError') el.textContent = "Couldn't share from this browser"
    }
  })
}
const squares = (kinds          ) => kinds.map(k => ({ right: '🟩', toss: '🟨', wrong: '🟥' })[k]).join('')

function summary(mode                  , round        , picks         , score        , counted         ) {
  const kinds = picks.map(p => (p.points === 10 ? 'toss' : p.points > 0 ? 'right' : 'wrong')), me = career()
  const count = (k        ) => kinds.filter(x => x === k).length
  show(`${bar(`${MODES[mode].name} #${round}`, 'Final')}
    ${ratingCard('Ball Knowledge, this round', score, kinds, `<div>${mode === 'plays' ? 'Out of 100. ' : ''}${count('right')} of 5 right${count('toss') ? `, ${count('toss')} close` : ''}</div>`)}
    ${versus(mode, score)}
    <p>${me && mode === 'plays' ? `Your overall rating is <strong>${me.rating}, ${titleOf(me.rating)}</strong>.` : ''}${counted ? '' : ' You had already played this round, so it didn’t change your rating.'}</p>
    <button class="go" id="share">Challenge a friend</button>
    <button class="plain" id="again">Next round</button>
    <p class="soft">Titles: ${TITLES.map(([min, t]) => `${t} ${min}+`).join(', ')}.</p>`)
  on('#again', () => { rival = null; void open(mode) })
  shareButton(`${MODES[mode].name} #${round}: ${score}${mode === 'plays' ? '/100' : ''}, ${titleOf(score)}\n${squares(kinds)}\nThink you know more ball?`, shareLink(mode, round, picks))
}

function decide(i        , redo = false) {
  const m = MOMENTS[i], report = scouting(m, teams)
  let choice = '', bet = redo ? 0 : -1
  show(`${bar(redo ? 'Redo Week' : `Moment ${i + 1} of ${MOMENTS.length}`, m.date)}
    <p class="coach">You are<strong>${m.coach}</strong>${m.us} head coach</p>
    ${scoreboard(m)}
    ${situation(m)}
    <h3>${m.title}</h3>
    <p>${m.setup}</p>
    ${report ? `<table class="stats"><tbody>${report.map(r => `<tr><td>${r.label}</td><td>${pct(r.value)}</td></tr>`).join('')}</tbody></table>` : ''}
    ${m.options.map(o => `<button class="opt" data-opt="${o.id}" aria-pressed="false"><strong>${o.label}</strong><span>${o.hint}</span></button>`).join('')}
    ${redo ? '' : betRow()}
    <button class="go" id="snap" disabled>Snap it</button>`)
  const refresh = () => {
    app.querySelectorAll('[data-opt]').forEach(el => el.setAttribute('aria-pressed', String((el               ).dataset.opt === choice)))
    app.querySelectorAll('[data-bet]').forEach(el => el.setAttribute('aria-pressed', String(Number((el               ).dataset.bet) === bet)))
    ;(app.querySelector('#snap')                     ).disabled = !choice || bet < 0
  }
  on('[data-opt]', el => { choice = el.dataset.opt ; refresh() })
  on('[data-bet]', el => { bet = Number(el.dataset.bet); refresh() })
  on('#snap', () => playback(i, choice, bet, redo))
}

function judge(m        , choice        , bet        )                                {
  const o = odds[m.id].odds, [a, b] = Object.values(o)
  if (Math.abs(a - b) <= TOSS_UP) return { kind: 'toss', points: 1 }
  return o[choice] === Math.max(a, b) ? { kind: 'right', points: BETS[bet].win } : { kind: 'wrong', points: BETS[bet].lose }
}

function playback(i        , choice        , bet        , redo         ) {
  const m = MOMENTS[i]
  // The run number fixes the luck. A redo gets fresh luck, but the same for everyone.
  const seed = Math.imul(run, 7919) + i * 101 + (redo ? 53 : 0)
  const { result, events } = playOut(table(pool , teams, m), m, choice, rng(seed))
  show(`${bar(`You chose: ${optionOf(m, choice).label}`, redo ? 'Redo' : '')}
    ${scoreboard(m)}<ol class="log" id="log" aria-live="polite"></ol><button class="plain" id="skip">Skip to the end</button>`)
  reel(m, m.score, events, (log, score) => {
    if (redo) calls[i] = { ...calls[i], result, redone: true }
    else calls[i] = { choice, bet, result, ...judge(m, choice, bet) }
    const theirs = redo ? undefined : m.options[rival?.[i]?.choice ?? -1]
    log.insertAdjacentHTML('afterend', `<p class="big result ${letter(result)}">${result === 1 ? 'You win' : result === 0 ? 'You lose' : 'A tie'}</p>
      <p class="soft">Final: ${m.us} ${score[0]}, ${m.them} ${score[1]}</p>
      ${redo ? '' : review(m, calls[i])}${theirs ? `<p class="note">Your friend chose “${theirs.label.toLowerCase()}”.</p>` : ''}
      <button class="go" id="next">${redo ? 'See your season' : i + 1 < MOMENTS.length ? 'Next moment' : 'On to Redo Week'}</button>`)
    on('#next', () => (redo ? final() : i + 1 < MOMENTS.length ? decide(i + 1) : redoWeek()))
    app.querySelector('.result') .scrollIntoView({ block: 'start', behavior: 'smooth' })
  })
}

/** "2009_10_NE_IND" -> "NE at IND, 2009 week 10" */
function source(g        ) {
  const [year, week, away, home] = g.split('_')
  return `${away} at ${home}, ${year} week ${Number(week)}`
}

function review(m        , c      ) {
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
  show(`${bar('Coaching Calls', `Run #${run}`)}<h1>Redo Week</h1>
    <p>You're ${record()}. Pick one game to play again. You can change your call, and the new result counts. Your decision points don't change.</p>
    ${open.map(({ m, i }) => `<button class="opt" data-i="${i}"><strong>${m.title}</strong><span>${m.us} vs. ${m.them}. You chose “${optionOf(m, calls[i].choice).label.toLowerCase()}” and ${calls[i].result ? 'tied' : 'lost'}.</span></button>`).join('')}`)
  on('[data-i]', el => decide(Number(el.dataset.i), true))
}

function final() {
  const w = wins()
  const finish = ['Missed the playoffs', 'Missed the playoffs', 'Missed the playoffs', 'Wild card', 'Division champs', 'First-round bye'][w]
  const beat = MOMENTS.filter((m, i) => odds[m.id].odds[calls[i].choice] - odds[m.id].odds[m.real.choice] > TOSS_UP).map(m => m.coach)
  const picks = calls.map((c, i) => ({ choice: MOMENTS[i].options.findIndex(o => o.id === c.choice), bet: c.bet, points: c.points }))
  // The five calls never change, so only the first time through says anything about you.
  const score = scoreOf('calls', picks.map(p => p.points)), counted = !seenBefore('calls')
  if (counted) save('calls', score)
  const kinds = calls.map(c => c.kind)
  show(`${bar('Coaching Calls', `Run #${run}`)}
    ${ratingCard('Ball Knowledge, this round', score, kinds, `<div><strong>${record()}, ${finish}</strong></div>
      <div class="soft">${calls.map(c => letter(c.result) + (c.redone ? '*' : '')).join(' ')}${calls.some(c => c.redone) ? ' (* redone)' : ''}</div>`)}
    ${versus('calls', score)}
    <p>${beat.length ? `You made a better call than ${beat.join(' and ')}.` : 'You never made a better call than the real coach.'}${counted ? '' : ' You had already played these five, so your overall rating didn’t change.'}</p>
    <button class="go" id="share">Challenge a friend</button>
    <button class="plain" id="again">Play again with new luck</button>
    <p class="soft">The odds come from 40,000 simulated endings per choice, using real plays from 2006 to 2012. They're good to a few points, not exact.</p>`)
  on('#again', () => { rival = null; run = 1000 + Math.floor(Math.random() * 9000); calls = []; callsIntro() })
  shareButton(`Coaching Calls: ${score}, ${titleOf(score)}\n${squares(kinds)}\n${record()}, ${finish}\nThink you know more ball?`, shareLink('calls', run, picks))
}

async function get(f        ) {
  const res = await fetch(`data/${f}.json?v=${VERSION}`)
  if (!res.ok) throw new Error(`${f}: ${res.status}`)
  return res.json()
}

app.addEventListener('click', e => { if ((e.target               ).closest('[data-home]')) home() })

const LINK_MODES         = ['redo', 'plays', 'calls']
function start() {
  const q = new URLSearchParams(location.search)
  // Links shared before there were three modes only had ?run=
  const mode = q.has('run') ? 'calls' : LINK_MODES.find(m => m === q.get('mode'))
  const round = Number(q.get('round') ?? q.get('run'))
  if (!mode) return home()
  rival = decode(q.get('vs') ?? '', mode === 'plays' ? 6 : mode === 'redo' ? 3 : 2)
  void open(mode, Number.isInteger(round) && round > 0 && round < 1e6 ? round : undefined)
}
start()
