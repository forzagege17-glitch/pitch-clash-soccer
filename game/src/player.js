// A footballer: position, velocity, facing, stamina, and the little state machine for tackles,
// slides and goalkeeper dives. The match and the AI tell a player where to run each step; this
// class turns that intent into motion.

import { PLAYER, PITCH, clamp, angleDelta } from './config.js';

export const ROLE_GK = 'GK';
export const ROLE_DF = 'DF';
export const ROLE_MF = 'MF';
export const ROLE_FW = 'FW';

// Formation homes as fractions of pitch width (from own goal) and height. Two defenders, two
// midfielders, one forward: a compact 2-2-1 for six-a-side.
export const FORMATION = [
  { role: ROLE_GK, fx: 0.035, fy: 0.5, number: 1 },
  { role: ROLE_DF, fx: 0.2, fy: 0.3, number: 4 },
  { role: ROLE_DF, fx: 0.2, fy: 0.7, number: 5 },
  { role: ROLE_MF, fx: 0.42, fy: 0.32, number: 8 },
  { role: ROLE_MF, fx: 0.42, fy: 0.68, number: 10 },
  { role: ROLE_FW, fx: 0.62, fy: 0.5, number: 9 },
];

export class Player {
  constructor(team, index, name) {
    this.team = team;
    this.index = index;
    this.name = name;
    const f = FORMATION[index];
    this.role = f.role;
    this.number = f.number;
    this.homeFx = f.fx;
    this.homeFy = f.fy;
    this.x = 0; this.y = 0;
    this.vx = 0; this.vy = 0;
    this.facing = team === 0 ? 0 : Math.PI;
    this.stamina = PLAYER.staminaMax;
    this.runPhase = index * 1.7; // leg-swing animation phase
    this.slideTimer = 0;
    this.recoverTimer = 0;
    this.tackleCooldown = 0;
    this.diveTimer = 0;
    this.diveDirX = 0; this.diveDirY = 0;
    this.holdTimer = 0; // goalkeeper holding the ball
    this.kickTimer = 0; // brief leg-swing after a kick
    this.speedScale = 1; // difficulty scaling for AI teams
    this.intent = { x: 0, y: 0, sprint: false };
  }

  get speed() { return Math.hypot(this.vx, this.vy); }
  get isGK() { return this.role === ROLE_GK; }
  get busy() { return this.slideTimer > 0 || this.recoverTimer > 0 || this.diveTimer > 0; }

  /** Home spot in world coordinates given which way this team attacks (+1 right, -1 left). */
  homeSpot(attackDir) {
    const fx = attackDir > 0 ? this.homeFx : 1 - this.homeFx;
    return { x: fx * PITCH.width, y: this.homeFy * PITCH.height };
  }

  place(x, y, facing) {
    this.x = x; this.y = y;
    this.vx = 0; this.vy = 0;
    if (facing !== undefined) this.facing = facing;
    this.slideTimer = 0; this.recoverTimer = 0; this.diveTimer = 0;
  }

  setIntent(x, y, sprint) {
    this.intent.x = x; this.intent.y = y; this.intent.sprint = !!sprint;
  }

  startSlide(dirX, dirY) {
    if (this.busy || this.tackleCooldown > 0) return false;
    const len = Math.hypot(dirX, dirY) || 1;
    this.vx = (dirX / len) * PLAYER.slideSpeed;
    this.vy = (dirY / len) * PLAYER.slideSpeed;
    this.facing = Math.atan2(dirY, dirX);
    this.slideTimer = PLAYER.slideTime;
    this.tackleCooldown = PLAYER.tackleCooldown;
    return true;
  }

  startDive(dirX, dirY) {
    const len = Math.hypot(dirX, dirY) || 1;
    this.diveDirX = dirX / len; this.diveDirY = dirY / len;
    this.diveTimer = 0.42;
    this.facing = Math.atan2(dirY, dirX);
  }

  step(dt, hasBall) {
    this.tackleCooldown = Math.max(0, this.tackleCooldown - dt);
    this.kickTimer = Math.max(0, this.kickTimer - dt);

    if (this.diveTimer > 0) {
      this.diveTimer -= dt;
      const sp = 330 * Math.max(0.25, this.diveTimer / 0.42);
      this.vx = this.diveDirX * sp;
      this.vy = this.diveDirY * sp;
      if (this.diveTimer <= 0) this.recoverTimer = 0.35;
    } else if (this.slideTimer > 0) {
      this.slideTimer -= dt;
      this.vx *= Math.max(0, 1 - 3.2 * dt);
      this.vy *= Math.max(0, 1 - 3.2 * dt);
      if (this.slideTimer <= 0) this.recoverTimer = PLAYER.slideRecovery;
    } else if (this.recoverTimer > 0) {
      this.recoverTimer -= dt;
      this.vx *= Math.max(0, 1 - 8 * dt);
      this.vy *= Math.max(0, 1 - 8 * dt);
    } else {
      const ix = this.intent.x, iy = this.intent.y;
      const ilen = Math.hypot(ix, iy);
      const wantSprint = this.intent.sprint && ilen > 0.1 && this.stamina > 2;
      let top = (wantSprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed) * this.speedScale;
      if (hasBall) top *= wantSprint ? 0.94 : 0.97; // dribbling slows you a touch
      if (wantSprint) this.stamina = Math.max(0, this.stamina - PLAYER.staminaDrain * dt);
      else this.stamina = Math.min(PLAYER.staminaMax, this.stamina + PLAYER.staminaRegen * dt);
      const tx = ilen > 0 ? (ix / ilen) * top * Math.min(1, ilen) : 0;
      const ty = ilen > 0 ? (iy / ilen) * top * Math.min(1, ilen) : 0;
      const dvx = tx - this.vx, dvy = ty - this.vy;
      const dv = Math.hypot(dvx, dvy);
      const maxDv = PLAYER.accel * dt;
      if (dv > maxDv && dv > 0) {
        this.vx += (dvx / dv) * maxDv;
        this.vy += (dvy / dv) * maxDv;
      } else {
        this.vx = tx; this.vy = ty;
      }
      if (ilen > 0.1) {
        const target = Math.atan2(iy, ix);
        const d = angleDelta(this.facing, target);
        const maxTurn = PLAYER.turnRate * dt;
        this.facing += clamp(d, -maxTurn, maxTurn);
      }
    }

    this.x = clamp(this.x + this.vx * dt, -24, PITCH.width + 24);
    this.y = clamp(this.y + this.vy * dt, -24, PITCH.height + 24);
    this.runPhase += this.speed * dt * 0.09;
  }
}

/** Push two overlapping players apart so bodies never stack. */
export function separatePlayers(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = PLAYER.radius * 2 - 2;
  if (d > 0.01 && d < min) {
    const push = (min - d) / 2;
    const nx = dx / d, ny = dy / d;
    a.x -= nx * push; a.y -= ny * push;
    b.x += nx * push; b.y += ny * push;
  }
}
