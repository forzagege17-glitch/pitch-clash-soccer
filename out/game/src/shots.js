// Screenshot staging behind ?shot=title|play|goal|end&seed=N. Each scene runs the real match
// simulation forward with the seeded RNG — both teams on the AI brain — until a genuine frame
// worth photographing appears, so the same seed always produces the same picture.

import { STEP, PITCH, dist } from './config.js';
import { Match, STATE_PLAY, STATE_GOAL, STATE_FULLTIME } from './match.js';
import { SCREEN_TITLE, SCREEN_PLAY } from './render.js';

function runSeconds(match, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) match.step(STEP, null);
}

/** An attacking frame: a carrier driving centrally through the final third, defenders closing. */
function isAttackingFrame(match) {
  const ball = match.ball;
  if (match.state !== STATE_PLAY || !ball.owner || ball.owner.isGK) return false;
  const carrier = ball.owner;
  const dir = match.attackDir[carrier.team];
  const progress = dir > 0 ? carrier.x / PITCH.width : 1 - carrier.x / PITCH.width;
  if (progress < 0.6 || progress > 0.9) return false;
  if (Math.abs(carrier.y - PITCH.height / 2) > 185) return false; // keep the action central
  if (carrier.speed < 130) return false;
  if (carrier.vx * dir < 40) return false; // actually driving toward goal
  let close = 0;
  for (const o of match.teams[1 - carrier.team]) {
    if (!o.isGK && dist(o.x, o.y, carrier.x, carrier.y) < 165) close += 1;
  }
  return close >= 2;
}

export function stageShot(name, rng, options) {
  const match = new Match(rng, { ...options, demo: true });

  if (name === 'title') {
    runSeconds(match, 14); // let the demo match settle into open play behind the menu
    return { match, screen: SCREEN_TITLE };
  }

  if (name === 'play') {
    // Warm up, then take the first true attacking frame; keep the best fallback either way.
    runSeconds(match, 6);
    let fallback = null;
    for (let i = 0; i < 60 * 90; i++) {
      match.step(STEP, null);
      if (isAttackingFrame(match)) return { match, screen: SCREEN_PLAY };
      if (match.state === STATE_PLAY && match.ball.owner && !match.ball.owner.isGK) {
        fallback = { match, screen: SCREEN_PLAY };
      }
    }
    return fallback || { match, screen: SCREEN_PLAY };
  }

  if (name === 'goal') {
    for (let i = 0; i < 60 * 240; i++) {
      match.step(STEP, null);
      if (match.state === STATE_GOAL) {
        runSeconds(match, 0.85); // banner up, confetti falling, scorer wheeling away
        return { match, screen: SCREEN_PLAY, goal: true };
      }
    }
    return { match, screen: SCREEN_PLAY };
  }

  if (name === 'end') {
    // A whole one-minute-half match, fast-forwarded through the real rules.
    const full = new Match(rng, { ...options, demo: true, halfLength: 60 });
    for (let i = 0; i < 60 * 400 && full.state !== STATE_FULLTIME; i++) full.step(STEP, null);
    return { match: full, screen: SCREEN_PLAY };
  }

  runSeconds(match, 8);
  return { match, screen: SCREEN_TITLE };
}
