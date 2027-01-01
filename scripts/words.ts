// Turns a play-by-play row into a sentence a fan would say. Falls back to the official text
// whenever the play is too messy to describe safely from its fields.
import type { Row } from './csv.ts'

export const WORD_COLS = ['passer_player_name', 'receiver_player_name', 'rusher_player_name', 'interception_player_name', 'sack_player_name', 'kicker_player_name',
  'kickoff_returner_player_name', 'punt_returner_player_name', 'fumbled_1_player_name', 'fumbled_2_player_name', 'fumble_recovery_1_player_name', 'fumble_recovery_1_team',
  'pass_length', 'pass_location', 'kick_distance', 'return_yards', 'qb_scramble', 'incomplete_pass', 'complete_pass', 'fumble', 'penalty_team', 'penalty_type', 'penalty_yards', 'punt_blocked']

const has = (s: string) => s !== '' && s !== 'NA'
const num = (s: string) => (has(s) ? Number(s) : 0)
const who = (s: string) => s.replace(/\.(?=[A-Z])/g, '. ')
const yards = (n: number) => `${n} yard${n === 1 ? '' : 's'}`

export function say(r: Row, us: string, them: string, team: (code: string) => string, official: string): { text: string; plain: boolean } {
  const ours = r.posteam === us, gain = num(r.yards_gained), y = num(r.yardline_100), end = y - gain
  const offense = ours ? us : them, defense = ours ? them : us
  const place = (toGoal: number) => (toGoal === 50 ? 'midfield' : toGoal < 50 ? `the ${team(defense)} ${toGoal}` : `the ${team(offense)} ${100 - toGoal}`)
  const fallback = { text: official.replace(/\b(?:[A-Z][a-z]{0,2}\.)+(?=[A-Z])/g, m => `${m} `).replace(/INTERCEPTED/g, 'intercepted').replace(/FUMBLES/g, 'fumbles').replace(/RECOVERED/g, 'recovered').replace(/TOUCHDOWN/g, 'touchdown').replace(/PENALTY/g, 'penalty').replace(/BLOCKED/g, 'blocked').replace(/is GOOD/g, 'is good').replace(/\. fumbles/g, '. Fumbles').replace(/\. penalty/g, '. Penalty'), plain: false }
  // Laterals, aborted snaps and double fumbles need the full official story.
  if (/lateral|aborted|direct snap|handoff/i.test(r.desc) || has(r.fumbled_2_player_name)) return fallback
  const flag = r.penalty === '1' && has(r.penalty_team) && has(r.penalty_type) ? ` Penalty on the ${team(r.penalty_team)}: ${r.penalty_type.toLowerCase()}, ${yards(num(r.penalty_yards))}.` : ''
  const loose = r.fumble === '1' && r.fumble_lost !== '1' ? ` The ball comes loose, but ${team(offense) === 'Washington' ? 'Washington keeps' : `the ${team(offense)} keep`} it.` : ''
  // "an 8-yard", "an 11-yard", "an 18-yard", "an 80-yard"
  const ok = (text: string) => ({ text: text.replace(/\ba (?=(?:8|11|18|8\d)-yard)/g, 'an ').replace(/\bthe Washington(?! \d)/g, 'Washington') + flag.replace('the Washington', 'Washington'), plain: true })
  const direction = r.pass_location === 'middle' ? ' over the middle' : ''
  const throws = `${who(r.passer_player_name)} throws ${r.pass_length === 'deep' ? 'deep' : 'short'}${direction}`
  // Where a return ended, read from "to SEA 13 for 31 yards".
  const ran = [...r.desc.matchAll(/(?:to|at) (?:([A-Z]{2,3}) )?(\d{1,2}) for (-?\d+) yards?/g)].at(-1)
  const ranTo = ran ? (ran[1] ? `the ${team(ran[1])} ${ran[2]}` : ran[2] === '50' ? 'midfield' : '') : ''
  const scored = r.touchdown === '1'

  if (r.interception === '1') {
    if (!has(r.passer_player_name) || !has(r.interception_player_name) || r.fumble === '1') return fallback
    const pick = `${throws}${has(r.receiver_player_name) ? ` for ${who(r.receiver_player_name)}` : ''}. Picked off by ${who(r.interception_player_name)}`
    const back = num(r.return_yards)
    if (scored) return ok(`${pick}, who returns it ${back > 0 ? yards(back) : 'all the way'} for a touchdown.`)
    if (/touchback/i.test(r.desc)) return ok(`${pick} in the end zone.`)
    return ok(back > 0 && ranTo && Number(ran![3]) === back ? `${pick}, who returns it ${yards(back)} to ${ranTo}.` : `${pick}.`)
  }
  if (r.fumble_lost === '1') {
    if (!has(r.fumbled_1_player_name) || !has(r.fumble_recovery_1_player_name) || !has(r.fumble_recovery_1_team) || r.fumble_recovery_1_team === offense) return fallback
    const how = r.sack === '1' ? 'is sacked and fumbles' : has(r.kickoff_returner_player_name) ? 'fumbles the kick return' : r.complete_pass === '1' && r.fumbled_1_player_name === r.receiver_player_name ? 'catches it, then fumbles' : 'fumbles'
    const got = `${who(r.fumbled_1_player_name)} ${how}. ${who(r.fumble_recovery_1_player_name)} recovers for the ${team(r.fumble_recovery_1_team)}`
    return ok(scored ? `${got} and takes it in for a touchdown.` : `${got}.`)
  }
  if (r.play_type === 'field_goal') {
    if (!has(r.kicker_player_name)) return fallback
    const kick = `${num(r.kick_distance)}-yard field goal`
    if (r.field_goal_result === 'made') return ok(`${who(r.kicker_player_name)} hits a ${kick}.`)
    if (scored) return fallback
    const miss = r.desc.match(/wide (left|right)|hit (?:the )?(?:left|right)? ?(upright|crossbar)|short/i)
    return ok(r.field_goal_result === 'blocked' ? `${who(r.kicker_player_name)}'s ${kick} is blocked.` : `${who(r.kicker_player_name)} misses a ${kick}${miss?.[1] ? `, wide ${miss[1].toLowerCase()}` : ''}.`)
  }
  if (r.play_type === 'kickoff' || r.play_type === 'punt') {
    const returner = r.play_type === 'punt' ? r.punt_returner_player_name : r.kickoff_returner_player_name
    if (!scored || !has(returner) || r.fumble === '1' || r.punt_blocked === '1' || num(r.return_yards) <= 0) return fallback
    return ok(`${who(returner)} returns the ${r.play_type} ${yards(num(r.return_yards))} for a touchdown.`)
  }
  if (r.sack === '1') return has(r.passer_player_name) ? ok(`${who(r.passer_player_name)} is sacked${has(r.sack_player_name) ? ` by ${who(r.sack_player_name)}` : ''}${gain < 0 ? ` for a loss of ${-gain}` : ''}.${loose}`) : fallback
  if (r.play_type === 'pass') {
    if (!has(r.passer_player_name)) return fallback
    if (r.incomplete_pass === '1') return ok(`${who(r.passer_player_name)}'s pass${has(r.receiver_player_name) ? ` to ${who(r.receiver_player_name)}` : ''} falls incomplete.`)
    if (!has(r.receiver_player_name)) return fallback
    if (scored) return ok(`${throws} to ${who(r.receiver_player_name)} for a ${gain}-yard touchdown.${loose}`)
    return ok(`${throws} to ${who(r.receiver_player_name)} for ${gain > 0 ? yards(gain) : gain === 0 ? 'no gain' : `a loss of ${-gain}`}, to ${place(end)}.${loose}`)
  }
  if (r.play_type === 'run') {
    if (!has(r.rusher_player_name)) return fallback
    const verb = r.qb_scramble === '1' ? 'scrambles' : 'runs'
    if (scored) return ok(`${who(r.rusher_player_name)} ${verb} in from ${gain} yard${gain === 1 ? '' : 's'} out.${loose}`)
    return ok(gain > 0 ? `${who(r.rusher_player_name)} ${verb} for ${yards(gain)}, to ${place(end)}.${loose}` : `${who(r.rusher_player_name)} is stopped ${gain === 0 ? 'for no gain' : `for a loss of ${-gain}`}.${loose}`)
  }
  return fallback
}
