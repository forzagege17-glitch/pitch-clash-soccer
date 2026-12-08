// Team intelligence. Every non-human player is steered here: formations that breathe with the
// ball, forwards making runs, the nearest man pressing, cover behind him, and a goalkeeper who
// guards his arc, reacts to shots and distributes. The same brain runs both teams in the title
// demo and the human's teammates during a match.

import { PITCH, BALL, GK, clamp, dist, angleTo } from './config.js';
import { ROLE_GK, ROLE_DF, ROLE_MF, ROLE_FW } from './player.js';

function goalCentre(team, attackDir) {
  // The goal this team attacks.
  return { x: attackDir > 0 ? PITCH.width : 0, y: PITCH.height / 2 };
}
function ownGoalCentre(attackDir) {
  return { x: attackDir > 0 ? 0 : PITCH.width, y: PITCH.height / 2 };
}

/** How open a passing lane from (x1,y1) to (x2,y2) is: 1 = clear, 0 = an opponent stands on it. */
export function laneOpenness(x1, y1, x2, y2, opponents) {
  let worst = 1;
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1;
  for (const o of opponents) {
    const t = clamp(((o.x - x1) * dx + (o.y - y1) * dy) / len2, 0, 1);
    const px = x1 + dx * t, py = y1 + dy * t;
    const d = dist(px, py, o.x, o.y);
    worst = Math.min(worst, clamp((d - 14) / 60, 0, 1));
  }
  return worst;
}

/** Score a teammate as a pass option: open lane, space around him, and forward progress. */
export function passScore(from, mate, opponents, attackDir) {
  const lane = laneOpenness(from.x, from.y, mate.x, mate.y, opponents);
  let nearestOpp = Infinity;
  for (const o of opponents) nearestOpp = Math.min(nearestOpp, dist(mate.x, mate.y, o.x, o.y));
  const space = clamp(nearestOpp / 130, 0, 1);
  const forward = clamp(((mate.x - from.x) * attackDir) / 260, -1, 1) * 0.5 + 0.5;
  const d = dist(from.x, from.y, mate.x, mate.y);
  const rangeFit = d < 60 ? 0.4 : d > 430 ? 0.35 : 1;
  return (lane * 0.5 + space * 0.3 + forward * 0.2) * rangeFit;
}

export function bestPassTarget(from, teammates, opponents, attackDir) {
  let best = null, bestScore = -1;
  for (const mate of teammates) {
    if (mate === from || mate.isGK) continue;
    const s = passScore(from, mate, opponents, attackDir);
    if (s > bestScore) { bestScore = s; best = mate; }
  }
  return { target: best, score: bestScore };
}

/** Where a player should stand when his team does not have the ball near him. */
function shapeSpot(player, match, attackDir) {
  const home = player.homeSpot(attackDir);
  const ball = match.ball;
  // The whole shape slides toward the ball's third and squeezes toward its lane.
  const ballFx = attackDir > 0 ? ball.x / PITCH.width : 1 - ball.x / PITCH.width;
  const push = (ballFx - 0.5) * (player.role === ROLE_DF ? 150 : player.role === ROLE_MF ? 190 : 220);
  const squeezeY = (ball.y - PITCH.height / 2) * (player.role === ROLE_GK ? 0 : 0.22);
  return {
    x: clamp(home.x + push * attackDir, 24, PITCH.width - 24),
    y: clamp(home.y + squeezeY, 24, PITCH.height - 24),
  };
}

/** A run into space for a teammate of the ball carrier. */
function runSpot(player, match, attackDir) {
  const ball = match.ball;
  const home = player.homeSpot(attackDir);
  const goal = goalCentre(player.team, attackDir);
  if (player.role === ROLE_FW) {
    // Stretch the defence: beyond the ball, toward the far post lane.
    return {
      x: clamp(ball.x + attackDir * 190, 40, PITCH.width - 40),
      y: clamp(goal.y + (player.y < goal.y ? -95 : 95), 40, PITCH.height - 40),
    };
  }
  if (player.role === ROLE_MF) {
    // Offer the wide lane on his side, level with or ahead of the ball.
    const side = player.homeFy < 0.5 ? 70 : PITCH.height - 70;
    return {
      x: clamp(Math.max(home.x, ball.x + attackDir * 60), 30, PITCH.width - 30),
      y: clamp(side + (ball.y - PITCH.height / 2) * 0.15, 30, PITCH.height - 30),
    };
  }
  // Defenders step up to keep the team compact, staying goal-side.
  return {
    x: clamp(home.x + attackDir * 70, 24, PITCH.width - 24),
    y: home.y,
  };
}

function steerTo(player, spot, sprint, arrive = 10) {
  const dx = spot.x - player.x, dy = spot.y - player.y;
  const d = Math.hypot(dx, dy);
  if (d < arrive) { player.setIntent(0, 0, false); return; }
  const mag = clamp(d / 60, 0.25, 1);
  player.setIntent((dx / d) * mag, (dy / d) * mag, sprint && d > 70);
}

/** Goalkeeper brain: guard the arc, react to shots, come for loose balls in the box. */
function goalkeeperIntent(gk, match, attackDir, diff, dt) {
  const ball = match.ball;
  const own = ownGoalCentre(attackDir);
  const inBox = (p) => {
    const gx = attackDir > 0 ? p.x < PITCH.boxWidth + 30 : p.x > PITCH.width - PITCH.boxWidth - 30;
    return gx && Math.abs(p.y - PITCH.height / 2) < PITCH.boxHeight / 2 + 30;
  };
  if (ball.owner === gk) {
    gk.setIntent(0, 0, false);
    gk.facing = attackDir > 0 ? 0 : Math.PI;
    gk.holdTimer -= dt;
    if (gk.holdTimer <= 0) match.goalkeeperDistribute(gk);
    return;
  }
  // A shot is coming: dive at the predicted crossing point after the reaction delay.
  if (!ball.owner && ball.shotBy && ball.shotBy.team !== gk.team) {
    const headingToGoal = attackDir > 0 ? ball.vx < -60 : ball.vx > 60;
    if (headingToGoal && gk.diveTimer <= 0 && gk.recoverTimer <= 0) {
      const gx = own.x;
      const tHit = Math.abs((gx - ball.x) / (ball.vx || -1));
      const crossY = ball.y + ball.vy * tHit;
      const distToBall = dist(gk.x, gk.y, ball.x, ball.y);
      if (Math.abs(crossY - PITCH.height / 2) < PITCH.goalWidth / 2 + 60 && distToBall < 330) {
        gk.reactionTimer = (gk.reactionTimer ?? diff.reaction) - dt;
        if (gk.reactionTimer <= 0) {
          const meet = ball.predict(Math.min(tHit, 0.5));
          gk.startDive(meet.x - gk.x, meet.y - gk.y);
          gk.reactionTimer = undefined;
          return;
        }
      } else gk.reactionTimer = undefined;
    }
  } else gk.reactionTimer = undefined;

  // Loose ball in the box: come and claim it.
  if (!ball.owner && ball.speed < 240 && inBox(ball) && dist(gk.x, gk.y, ball.x, ball.y) < 190) {
    steerTo(gk, ball, true, 4);
    gk.facing = angleTo(gk.x, gk.y, ball.x, ball.y);
    return;
  }
  // Resting position: on the arc between ball and goal centre, shaded toward the ball's side.
  const toBall = angleTo(own.x, own.y, ball.x, ball.y);
  const depth = GK.arcDepth + clamp(dist(own.x, own.y, ball.x, ball.y) / 18, 0, 26);
  const spot = {
    x: clamp(own.x + Math.cos(toBall) * depth, 14, PITCH.width - 14),
    y: clamp(own.y + Math.sin(toBall) * depth * 0.85, PITCH.height / 2 - PITCH.goalWidth / 2 - 30, PITCH.height / 2 + PITCH.goalWidth / 2 + 30),
  };
  steerTo(gk, spot, false, 5);
  gk.facing = angleTo(gk.x, gk.y, ball.x, ball.y);
}

/** The ball carrier's decisions: dribble, pass under pressure, shoot in range. */
function carrierIntent(player, match, attackDir, diff, rng, dt) {
  const ball = match.ball;
  const goal = goalCentre(player.team, attackDir);
  const opponents = match.teams[1 - player.team];
  const teammates = match.teams[player.team];
  const dGoal = dist(player.x, player.y, goal.x, goal.y);

  player.decisionTimer = (player.decisionTimer ?? 0) - dt;
  let nearestOpp = Infinity, nearestOppPlayer = null;
  for (const o of opponents) {
    const d = dist(player.x, player.y, o.x, o.y);
    if (d < nearestOpp) { nearestOpp = d; nearestOppPlayer = o; }
  }

  // Shoot when in range with a sight of goal.
  const laneToGoal = laneOpenness(player.x, player.y, goal.x, goal.y, opponents.filter((o) => !o.isGK));
  const inRange = dGoal < (player.role === ROLE_FW ? 300 : 240);
  if (inRange && laneToGoal > 0.25 && player.decisionTimer <= 0) {
    const shootChance = clamp(1.15 - dGoal / 300, 0.25, 0.95);
    if (rng.chance(shootChance)) {
      match.aiShoot(player, diff);
      player.decisionTimer = 0.6;
      return;
    }
    player.decisionTimer = 0.25;
  }

  // Pass when pressed, or when a teammate is clearly better placed.
  if (player.decisionTimer <= 0) {
    const { target, score } = bestPassTarget(player, teammates, opponents, attackDir);
    const pressed = nearestOpp < 85;
    if (target && (pressed ? score > 0.32 : score > 0.62) && rng.chance(pressed ? 0.9 : 0.55)) {
      match.aiPass(player, target);
      player.decisionTimer = 0.5;
      return;
    }
    player.decisionTimer = 0.22;
  }

  // Dribble: toward goal, veering away from the nearest opponent, sprinting in space.
  let dirX = (goal.x - player.x), dirY = (goal.y - player.y);
  const dl = Math.hypot(dirX, dirY) || 1;
  dirX /= dl; dirY /= dl;
  if (nearestOppPlayer && nearestOpp < 120) {
    const ax = (player.x - nearestOppPlayer.x), ay = (player.y - nearestOppPlayer.y);
    const al = Math.hypot(ax, ay) || 1;
    const w = clamp((120 - nearestOpp) / 120, 0, 0.8);
    dirX += (ax / al) * w; dirY += (ay / al) * w;
    const nl = Math.hypot(dirX, dirY) || 1;
    dirX /= nl; dirY /= nl;
  }
  // Keep off the touchlines when carrying wide.
  if (player.y < 70) dirY += 0.35;
  if (player.y > PITCH.height - 70) dirY -= 0.35;
  const sprint = nearestOpp > 110 && dGoal > 150;
  player.setIntent(dirX, dirY, sprint);
  void ball;
}

/**
 * Steer one whole team for this step. `controlled` is the human's player on this team (skipped
 * here — the match feeds him input instead); pass null for a fully AI team.
 */
export function steerTeam(match, teamIndex, controlled, diff, rng, dt) {
  const players = match.teams[teamIndex];
  const opponents = match.teams[1 - teamIndex];
  const attackDir = match.attackDir[teamIndex];
  const ball = match.ball;
  const weHaveBall = ball.owner && ball.owner.team === teamIndex;
  const loose = !ball.owner;

  // Rank our outfielders by distance to the ball for pressing and chasing duties.
  const byBallDist = players
    .filter((p) => !p.isGK && p !== controlled)
    .sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));

  for (const p of players) {
    if (p === controlled) continue;
    if (p.isGK) { goalkeeperIntent(p, match, attackDir, diff, dt); continue; }
    if (ball.owner === p) { carrierIntent(p, match, attackDir, diff, rng, dt); continue; }
    if (p.busy) { p.setIntent(0, 0, false); continue; }

    const rank = byBallDist.indexOf(p);
    if (loose) {
      // The intended receiver comes to meet his pass.
      if (match.pendingPass && match.pendingPass.target === p) {
        steerTo(p, ball.predict(0.18), true, 4);
        continue;
      }
      // Nearest man attacks the loose ball; the next offers cover; the rest hold shape.
      if (rank === 0) {
        const meet = ball.predict(0.25);
        steerTo(p, meet, true, 4);
        continue;
      }
      if (rank === 1) {
        steerTo(p, { x: ball.x - attackDir * 60, y: ball.y }, true, 14);
        continue;
      }
      steerTo(p, shapeSpot(p, match, attackDir), false);
      continue;
    }
    if (weHaveBall) {
      steerTo(p, runSpot(p, match, attackDir), p.role === ROLE_FW, 16);
      continue;
    }
    // Defending: nearest presses the carrier, second man screens the pass, rest mark shape.
    const carrier = ball.owner;
    if (rank === 0 && carrier) {
      const meet = { x: carrier.x + carrier.vx * 0.22, y: carrier.y + carrier.vy * 0.22 };
      steerTo(p, meet, true, 6);
      const d = dist(p.x, p.y, carrier.x, carrier.y);
      if (d < 30 && p.tackleCooldown <= 0) {
        const slide = d > 20 && rng.chance(0.4);
        match.tryTackle(p, slide, diff.tackleSkill);
      }
      continue;
    }
    if (rank === 1 && carrier) {
      // Screen: stand between the carrier and the most dangerous pass.
      const goal = goalCentre(teamIndex, attackDir);
      steerTo(p, { x: (carrier.x + goal.x) / 2, y: (carrier.y + goal.y) / 2 }, true, 18);
      continue;
    }
    // Mark the nearest opponent in our half, else hold the shape.
    let mark = null, markD = Infinity;
    for (const o of opponents) {
      if (o.isGK) continue;
      const d = dist(p.x, p.y, o.x, o.y);
      if (d < markD) { markD = d; mark = o; }
    }
    const own = ownGoalCentre(attackDir);
    if (mark && markD < 170 && dist(mark.x, mark.y, own.x, own.y) < 420) {
      steerTo(p, { x: (mark.x + own.x) / 2 + (mark.x - own.x) * 0.18, y: (mark.y + own.y) / 2 + (mark.y - own.y) * 0.18 }, false, 12);
    } else {
      steerTo(p, shapeSpot(p, match, attackDir), false);
    }
  }
}

export { goalCentre, ownGoalCentre };
