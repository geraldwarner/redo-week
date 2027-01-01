// The five moments. Game states come from the official play-by-play.
// Team 0 is always the team you coach.
import { Sim, describe,                                                                     } from './engine.js?v=575375e0b5'
import { edge, rate, strength,                } from './teams.js?v=575375e0b5'

                                                         
                                                                    
                      
            
               
              
               
            
              
                         
               
              
                                       
              
                        
               
               
                         
               
                           
                                                                
                                         
             
 

/** Runs a 4th-down try, then hands the rest of the game to `after`. */
function goForIt(sim       , r     , log     , yards        , togo        , clock        , ot         ,
  after                                                          ) {
  const ok = r() < sim.convert
  const pool = ok ? sim.made : sim.missed
  const p = pool[Math.floor(r() * pool.length)]
  const gain = Math.min(p.g1, yards)
  const left = yards - (p.to ? 0 : gain)
  // In sudden death a touchdown here ends it, so the score has to change now.
  const at = (text        , source         , lead         ) => log({ clock, text, source, off: 0, ball: 100 - left, ot, lead: ot ? lead : undefined })
  at(describe(p, 4, togo, gain, left === 0), p.g)
  if (p.dtd) { at('And it goes back the other way for a TOUCHDOWN!', undefined, -6); return after(false, left, true) }
  at(ok ? (left === 0 ? 'TOUCHDOWN!' : 'FIRST DOWN!') : 'Stopped. Ball goes over.', undefined, left === 0 ? 6 : 0)
  return after(ok, left, false)
}

const line = (codes                  , stats           , us        , them        ) => [
  { label: `${us}: short 3rd/4th downs converted`, value: rate(stats, 'offShort', codes[0]) },
  { label: `${them}: short 3rd/4th downs allowed`, value: rate(stats, 'defShort', codes[1]) },
  { label: `${them}: successful plays on offense`, value: rate(stats, 'offSuccess', codes[1]) },
  { label: `${us}: successful plays allowed`, value: rate(stats, 'defSuccess', codes[0]) },
]
/** Four weeks in, team rates start to mean something. Before that, use league averages. */
const seasoned = (m        ) => Number(m.stats.split('-')[1]) > 4
/** Scouting report, or null when there is too little season behind it to mean anything. */
export const scouting = (m        , teams                           ) =>
  seasoned(m) ? line(m.codes, teams[m.stats], m.us, m.them) : null

export const MOMENTS           = [
  {
    id: 'manning', title: 'Manning is waiting', date: 'Nov 15, 2009', coach: 'Bill Belichick',
    us: 'Patriots', them: 'Colts', score: [34, 28], clock: '2:08', down: '4th & 2', ball: 28, outs: [0, 1],
    setup: 'You lead by 6 in Indianapolis. Peyton Manning just scored in under two minutes, and he wants the ball back.',
    stats: '2009-10', codes: ['NE', 'IND'], togo: 2,
    options: [
      { id: 'go', label: 'Go for it', hint: 'Get 2 yards and you are nearly home. Miss, and he starts 28 yards out.' },
      { id: 'punt', label: 'Punt', hint: 'Make him drive the field for a touchdown.' },
    ],
    play(sim, choice, r, log) {
      const end = (s                ) => sim.finish({ off: 1, lead: -6, yards: 80, clock: 120, outs: [0, 1], ...s }, r, log)
      if (choice === 'punt') return puntAway(sim, r, log, 72, 128, false, to => end(to ? { yards: to } : { off: 0, lead: -1 }))
      return goForIt(sim, r, log, 72, 2, 128, false, (made, left, defTd) =>
        defTd ? end({ off: 0, lead: -1 }) : made ? (left ? end({ off: 0, lead: 6, yards: left }) : end({ lead: -13 })) : end({ yards: 100 - left }))
    },
    real: { choice: 'go', story: 'Brady hit Kevin Faulk, who was stopped a yard short. Manning found Reggie Wayne with 13 seconds left. Colts 35, Patriots 34.' },
    why: 'One first down nearly ends it, and a punt still leaves Manning two minutes.',
  },
  {
    id: 'overtime', title: 'Sudden death', date: 'Nov 13, 2011', coach: 'Mike Smith',
    us: 'Falcons', them: 'Saints', score: [23, 23], clock: 'OT 10:52', down: '4th & 1', ball: 29, outs: [1, 1],
    setup: 'Overtime at home. Any score wins it, and Drew Brees is on the other sideline. You are deep in your own end.',
    stats: '2011-10', codes: ['ATL', 'NO'], togo: 1,
    options: [
      { id: 'punt', label: 'Punt', hint: 'Flip the field and trust your defense.' },
      { id: 'go', label: 'Go for it', hint: 'One yard keeps the ball. Miss, and they are already in field goal range.' },
    ],
    play(sim, choice, r, log) {
      const end = (off       , yards        ) => sim.suddenDeath({ off, lead: 0, yards, clock: 646, outs: [1, 1] }, r, log)
      if (choice === 'punt') return puntAway(sim, r, log, 71, 652, true, to => (to ? end(1, to) : 0))
      return goForIt(sim, r, log, 71, 1, 652, true, (made, left, defTd) =>
        defTd ? 0 : made ? (left ? end(0, left) : 1) : end(1, 100 - left))
    },
    real: { choice: 'go', story: 'Michael Turner was stuffed for no gain. The Saints kicked a 26-yard field goal four snaps later. Saints 26, Falcons 23.' },
    why: 'Missing hands them a field goal try, but one yard is likely, and punting gives Brees the ball when any score ends it.',
  },
  {
    id: 'two', title: 'One play to win it', date: 'Sep 14, 2008', coach: 'Mike Shanahan',
    us: 'Broncos', them: 'Chargers', score: [37, 38], clock: '0:24', down: 'After the TD', ball: 98, outs: [1, 0],
    setup: 'A blown whistle on a fumble kept you alive, and you just scored to get within 1. The Chargers are furious and out of timeouts.',
    stats: '2008-2', codes: ['DEN', 'LAC'],
    options: [
      { id: 'two', label: 'Go for 2', hint: 'Convert and you lead with 24 seconds left. Miss and you need an onside kick.' },
      { id: 'kick', label: 'Kick it', hint: 'Almost surely ties it. Then survive 24 seconds and win in overtime.' },
    ],
    play(sim, choice, r, log) {
      const two = choice === 'two'
      const good = r() < (two ? sim.raw.two : sim.raw.xp)
      log({ clock: 24, off: 0, lead: good ? (two ? 1 : 0) : -1, ball: good && two ? 100 : 98, text: two ? (good ? 'The two-point try... is GOOD! You lead by 1.' : 'The two-point try... is NO GOOD.') : good ? 'The extra point is good. Tied at 38.' : 'The extra point is NO GOOD!' })
      const st        = { off: 0, lead: good ? (two ? 1 : 0) : -1, yards: 98, clock: 24, outs: [1, 0] }
      if (good) { sim.kickoff(st, r, log); return sim.finish(st, r, log) }
      const got = r() < sim.raw.onside
      log({ clock: 22, text: got ? 'Onside kick... YOU RECOVER IT!' : 'Onside kick... they fall on it.', off: got ? 0 : 1, ball: 45 })
      return sim.finish({ off: got ? 0 : 1, lead: got ? -1 : 1, yards: got ? 55 : 45, clock: 22, outs: [1, 0] }, r, log)
    },
    real: { choice: 'two', story: 'Cutler had just hit Eddie Royal for the touchdown. He hit him again for two. Broncos 39, Chargers 38.' },
    why: 'A two-point try works a bit under half the time. A tie is not a win either: you still have to survive 24 seconds, then overtime.',
  },
  {
    id: 'kneel', title: 'The open door', date: 'Nov 15, 2009', coach: 'Jack Del Rio',
    us: 'Jaguars', them: 'Jets', score: [21, 22], clock: '1:48', down: '2nd & 6', ball: 90, outs: [3, 0],
    setup: 'You trail by 1. Maurice Jones-Drew breaks through the line with nothing in front of him. The Jets have no timeouts.',
    stats: '2009-10', codes: ['JAX', 'NYJ'],
    options: [
      { id: 'score', label: 'Score the touchdown', hint: 'Take the lead now. The Jets get the ball back with about 1:40.' },
      { id: 'down', label: 'Go down at the 1', hint: 'Bleed the clock to nothing, then kick a short field goal to win.' },
    ],
    play(sim, choice, r, log) {
      if (choice === 'score') {
        log({ clock: 108, text: '10-yard run for a TOUCHDOWN!', off: 0, ball: 100 })
        const st        = { off: 0, lead: -1, yards: 1, clock: 102, outs: [3, 0] }
        sim.touchdown(st, r, log, text => log({ clock: 102, text, lead: st.lead }))
        return sim.finish(st, r, log)
      }
      log({ clock: 108, text: 'He drops to a knee at the 1. The crowd has no idea why.', off: 0, ball: 99 })
      log({ clock: 63, text: 'Kneel.', off: 0, ball: 98 })
      log({ clock: 20, text: 'Kneel. You call timeout with 3 seconds left.', off: 0, ball: 97 })
      const good = r() < sim.fgChance(21)
      log({ clock: 3, text: `21-yard field goal for the win... ${good ? 'GOOD!' : 'NO GOOD!'}`, lead: good ? 2 : -1, off: 0, ball: 97 })
      return good ? 1 : 0
    },
    real: { choice: 'down', story: 'Jones-Drew took a knee at the 1, and Josh Scobee hit the field goal as time ran out. Jaguars 24, Jets 22.' },
    why: 'A kick that short is close to automatic, and it leaves the other team no time at all.',
  },
  {
    id: 'mystery', title: 'The one nobody remembers', date: 'Dec 5, 2010', coach: 'Josh McDaniels',
    us: 'Broncos', them: 'Chiefs', score: [6, 10], clock: '2:32', down: '4th & 4', ball: 39, outs: [2, 3],
    setup: 'You trail by 4 in Kansas City and have managed two field goals all day. A field goal will not help you now.',
    stats: '2010-13', codes: ['DEN', 'KC'], togo: 4,
    options: [
      { id: 'punt', label: 'Punt', hint: 'Pin them deep, get a stop, and use your timeouts to get it back.' },
      { id: 'go', label: 'Go for it', hint: 'Keep the drive alive. Miss, and they can nearly run out the clock.' },
    ],
    play(sim, choice, r, log) {
      const end = (s                ) => sim.finish({ off: 1, lead: 4, yards: 80, clock: 145, outs: [2, 3], ...s }, r, log)
      if (choice === 'punt') return puntAway(sim, r, log, 61, 152, false, to => end(to ? { yards: to } : { off: 0, lead: -11 }))
      return goForIt(sim, r, log, 61, 4, 152, false, (made, left, defTd) =>
        defTd ? end({ off: 0, lead: -11 }) : made ? (left ? end({ off: 0, lead: -4, yards: left }) : end({ lead: -3 })) : end({ yards: 100 - left }))
    },
    real: { choice: 'punt', story: 'They punted and never caught up. Chiefs 10, Broncos 6. Denver fired McDaniels the next day.' },
    why: 'You need the ball and a touchdown. A punt gives away the ball and most of the clock.',
  },
]

function puntAway(sim       , r     , log     , from        , clock        , ot         , after                        ) {
  const p = sim.punt(from, r)
  log({ clock, ot, source: p.source, off: 1, ball: p.to, lead: ot && !p.to ? -6 : undefined, text: p.to ? `The punt is away. ${sim.names[1]} take over ${p.to} yards from the end zone.` : 'The punt is returned for a TOUCHDOWN!' })
  return after(p.to)
}

/** A sim tuned to this moment's two teams (or to average teams). */
export function table(base         , teams                           , m        , realTeams = true)        {
  const sim = new Sim(base)         
  const stats = teams[m.stats], [us, them] = m.codes
  sim.names = [m.us, m.them]
  realTeams &&= seasoned(m)
  if (realTeams) sim.strength = [strength(stats, us, them), strength(stats, them, us)]
  const tries = sim.short.filter(p => p.n === m.togo)
  const good = (p      ) => !p.to && (p.g1 >= p.n || p.fd === 1)
  sim.made = tries.filter(good)
  // Flags that only replay the down don't answer the question, so they are left out.
  sim.missed = tries.filter(p => !good(p) && p.k !== 'no_play')
  sim.convert = sim.made.length / (sim.made.length + sim.missed.length || 1) + (realTeams ? edge(stats, 'Short', us, them) : 0)
  return sim
}

export function playOut(sim       , m        , choice        , r     ) {
  const events          = []
  return { result: m.play(sim, choice, r, e => events.push(e)), events }
}
