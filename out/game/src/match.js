// The match: two teams of six, the ball, the clock, and the state machine that runs kickoffs,
// open play, goals, restarts, half-time and full-time. The human (when present) drives one
// player on team 0; everyone else is steered by ai.js. Events are queued for sound and effects.

import { PITCH, BALL, PLAYER, GK, DIFFICULTIES, SQUAD_NAMES, clamp, dist, angleTo } from './config.js';
import { Ball, BALL_LOOSE, BALL_HELD } from './ball.js';
import { Player, separatePlayers } from './player.js';
import { steerTeam, bestPassTarget, goalCentre } from './ai.js';

export const STATE_COUNTDOWN = 'countdown';
export const STATE_PLAY = 'play';
export const STATE_GOAL = 'goal';
export const STATE_RESTART = 'restart';
export const STATE_HALFTIME = 'halftime';
export const STATE_FULLTIME = 'fulltime';

const COUNTDOWN_TIME = 1.5;
const GOAL_TIME = 3.4;
const RESTART_TIME = 1.0;
const HALFTIME_TIME = 4.0;

export class Match {
  constructor(rng, options = {}) {
    this.rng = rng;
    this.difficultyKey = options.difficulty || 'pro';
    this.diff = DIFFICULTIES[this.difficultyKey];
    this.halfLength = options.halfLength || 120;
    this.demo = !!options.demo;
    this.kitIndex = options.kits || [0, 1];
    this.ball = new Ball();
    this.teams = [0, 1].map((t) => SQUAD_NAMES[t].map((name, i) => new Player(t, i, name)));
    for (const p of this.teams[1]) p.speedScale = this.diff.aiSpeed;
    for (const p of this.teams[0]) p.speedScale = this.demo ? this.diff.aiSpeed : 1;
    this.events = [];
    this.resetMatch();
  }

  resetMatch() {
    this.score = [0, 0];
    this.half = 1;
    this.elapsed = 0;
    this.attackDir = [1, -1];
    this.stats = [0, 1].map(() => ({
      shots: 0, onTarget: 0, passes: 0, passesCompleted: 0, saves: 0, tackles: 0, possession: 0,
    }));
    this.scorers = [];
    this.controlled = this.teams[0][5];
    this.pendingPass = null;
    this.celebration = null;
    this.restartInfo = null;
    this.kickoffTeam = 0;
    this.setupKickoff(0);
    this.state = STATE_COUNTDOWN;
    this.stateTimer = COUNTDOWN_TIME;
  }

  get clockMinute() {
    return Math.min(90, Math.floor((this.elapsed / this.halfLength) * 45) + (this.half - 1) * 45);
  }
  get clockText() {
    const total = Math.floor((this.elapsed / this.halfLength) * 45 * 60) + (this.half - 1) * 45 * 60;
    const m = Math.floor(total / 60), s = total % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }
  drainEvents() { const e = this.events; this.events = []; return e; }

  setupKickoff(team) {
    this.kickoffTeam = team;
    for (let t = 0; t < 2; t++) {
      const dir = this.attackDir[t];
      for (const p of this.teams[t]) {
        const home = p.homeSpot(dir);
        p.place(home.x, home.y, dir > 0 ? 0 : Math.PI);
        p.stamina = Math.max(p.stamina, 55);
      }
    }
    const fw = this.teams[team][5];
    const mf = this.teams[team][3];
    fw.place(PITCH.width / 2 - this.attackDir[team] * 14, PITCH.height / 2, this.attackDir[team] > 0 ? 0 : Math.PI);
    mf.place(PITCH.width / 2 - this.attackDir[team] * 46, PITCH.height / 2 + 26, this.attackDir[team] > 0 ? 0 : Math.PI);
    this.ball.place(PITCH.width / 2, PITCH.height / 2);
    this.ball.giveTo(fw);
    this.pendingPass = null;
    if (!this.demo && team === 0) this.controlled = fw;
  }

  startSecondHalf() {
    this.half = 2;
    this.elapsed = 0;
    this.attackDir = [-1, 1];
    this.setupKickoff(1);
    this.state = STATE_COUNTDOWN;
    this.stateTimer = COUNTDOWN_TIME;
  }

  // ---------- kicking actions ----------

  aiPass(from, target) {
    const d = dist(from.x, from.y, target.x, target.y);
    const lead = clamp(d / BALL.passSpeed, 0.1, 0.9);
    const tx = target.x + target.vx * lead;
    const ty = target.y + target.vy * lead;
    const speed = clamp(d * 1.95, 340, 620);
    this.ball.kick(from, tx, ty, speed);
    from.kickTimer = 0.25;
    this.stats[from.team].passes += 1;
    this.pendingPass = { from, target, team: from.team };
    this.emit('kick', { power: 0.4 });
  }

  humanPass(from) {
    const opponents = this.teams[1 - from.team];
    const { target } = bestPassTarget(from, this.teams[from.team], opponents, this.attackDir[from.team]);
    if (target) this.aiPass(from, target);
  }

  shootAt(from, tx, ty, power, errorScale = 1) {
    const speed = BALL.shotMinSpeed + power * (BALL.shotMaxSpeed - BALL.shotMinSpeed);
    const err = (this.rng.next() - 0.5) * 2 * 26 * errorScale * (0.4 + power);
    const spin = this.rng.range(-0.7, 0.7) * power;
    this.ball.kick(from, tx, ty + err, speed, spin, true);
    from.kickTimer = 0.3;
    const st = this.stats[from.team];
    st.shots += 1;
    // On target if the struck line crosses the goal plane inside the mouth.
    const gx = this.attackDir[from.team] > 0 ? PITCH.width : 0;
    const t = (gx - from.x) / (this.ball.vx || 1);
    if (t > 0) {
      const crossY = from.y + this.ball.vy * t;
      if (Math.abs(crossY - PITCH.height / 2) < PITCH.goalWidth / 2) st.onTarget += 1;
    }
    this.pendingPass = null;
    this.emit('kick', { power: 0.6 + power * 0.4 });
  }

  aiShoot(player, diff) {
    const goal = goalCentre(player.team, this.attackDir[player.team]);
    const gk = this.teams[1 - player.team][0];
    // Aim away from the keeper: far corner relative to his position.
    const side = gk.y < PITCH.height / 2 ? 1 : -1;
    const tx = goal.x;
    const ty = PITCH.height / 2 + side * (PITCH.goalWidth / 2 - 16) * this.rng.range(0.55, 1);
    const d = dist(player.x, player.y, goal.x, goal.y);
    const power = clamp(d / 340, 0.45, 1);
    this.shootAt(player, tx, ty, power, diff.shotError * 8);
  }

  humanShoot(player, power) {
    const goal = goalCentre(player.team, this.attackDir[player.team]);
    const gk = this.teams[1 - player.team][0];
    const side = gk.y < PITCH.height / 2 ? 1 : -1;
    const ty = PITCH.height / 2 + side * (PITCH.goalWidth / 2 - 14);
    this.shootAt(player, goal.x, ty, power, 0.6);
  }

  humanClickShoot(player, worldX, worldY) {
    const d = dist(player.x, player.y, worldX, worldY);
    const power = clamp(d / 420, 0.4, 1);
    this.shootAt(player, worldX, worldY, power, 0.5);
  }

  goalkeeperDistribute(gk) {
    const teammates = this.teams[gk.team].filter((p) => !p.isGK);
    const opponents = this.teams[1 - gk.team];
    const { target } = bestPassTarget(gk, teammates, opponents, this.attackDir[gk.team]);
    if (target && this.rng.chance(0.65)) {
      this.aiPass(gk, target);
    } else {
      // Punt upfield toward the forward's lane.
      const fw = this.teams[gk.team][5];
      const tx = fw.x + this.attackDir[gk.team] * 60;
      const ty = fw.y + this.rng.range(-50, 50);
      this.ball.kick(gk, tx, ty, 560);
      gk.kickTimer = 0.3;
      this.emit('kick', { power: 0.8 });
    }
  }

  tryTackle(player, slide, skill) {
    const carrier = this.ball.owner;
    if (!carrier || carrier.team === player.team || carrier.isGK) return;
    const d = dist(player.x, player.y, carrier.x, carrier.y);
    if (slide) {
      player.startSlide(carrier.x - player.x, carrier.y - player.y);
      player.slideSkill = skill;
      return;
    }
    if (d > PLAYER.tackleRange || player.tackleCooldown > 0) return;
    player.tackleCooldown = PLAYER.tackleCooldown;
    player.kickTimer = 0.2;
    const facingBall = Math.abs(((Math.atan2(carrier.y - player.y, carrier.x - player.x) - player.facing + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 1.9;
    const p = skill * (facingBall ? 1 : 0.55) * clamp(1.25 - d / PLAYER.tackleRange, 0.3, 1);
    if (this.rng.chance(p)) {
      this.stats[player.team].tackles += 1;
      this.emit('tackle', {});
      if (this.rng.chance(0.55)) {
        this.ball.giveTo(player);
        if (!this.demo && player.team === 0) this.controlled = player;
      } else {
        const a = player.facing + this.rng.range(-0.5, 0.5);
        this.ball.kick(carrier, carrier.x + Math.cos(a) * 60, carrier.y + Math.sin(a) * 60, 190);
        this.ball.lastTouchTeam = player.team;
        this.ball.lastTouchPlayer = player;
      }
    } else {
      player.recoverTimer = 0.3;
    }
  }

  resolveSlides() {
    const carrier = this.ball.owner;
    if (!carrier || carrier.isGK) return;
    for (const t of [0, 1]) {
      if (t === carrier.team) continue;
      for (const p of this.teams[t]) {
        if (p.slideTimer <= 0) continue;
        const d = dist(p.x, p.y, carrier.x, carrier.y);
        if (d < PLAYER.slideRange) {
          const skill = p.slideSkill ?? 0.6;
          if (this.rng.chance(skill + 0.12)) {
            this.stats[p.team].tackles += 1;
            this.emit('tackle', {});
            const a = p.facing + this.rng.range(-0.4, 0.4);
            this.ball.kick(carrier, carrier.x + Math.cos(a) * 70, carrier.y + Math.sin(a) * 70, 210);
            this.ball.lastTouchTeam = p.team;
            this.ball.lastTouchPlayer = p;
          }
          p.slideTimer = 0;
          p.recoverTimer = PLAYER.slideRecovery;
        }
      }
    }
  }

  // ---------- ball interactions ----------

  interactBall(dt) {
    const ball = this.ball;
    if (ball.state !== BALL_LOOSE) return;
    const sp = ball.speed;

    // Goalkeeper saves and claims.
    for (const t of [0, 1]) {
      const gk = this.teams[t][0];
      const d = dist(gk.x, gk.y, ball.x, ball.y);
      const reach = gk.diveTimer > 0 ? GK.diveSaveRadius : GK.saveRadius;
      if (d < reach + BALL.radius) {
        const isShot = ball.shotBy && ball.shotBy.team !== t;
        if (isShot) this.stats[t].saves += 1;
        if (sp <= GK.catchSpeed || (!isShot && sp <= 520)) {
          ball.giveTo(gk);
          gk.holdTimer = GK.holdTime;
          this.emit('save', { caught: true });
          return;
        }
        // Parry: push the ball away from goal, wide if possible.
        const awayX = this.attackDir[t] > 0 ? 1 : -1;
        const sideY = ball.y < PITCH.height / 2 ? -1 : 1;
        ball.vx = awayX * sp * 0.34;
        ball.vy = sideY * sp * this.rng.range(0.2, 0.45);
        ball.spin = 0;
        ball.shotBy = null;
        ball.lastTouchTeam = t;
        ball.lastTouchPlayer = gk;
        this.emit('save', { caught: false });
        return;
      }
    }

    // Blocks and pickups by outfield players.
    let nearest = null, nearestD = Infinity;
    for (const t of [0, 1]) {
      for (const p of this.teams[t]) {
        if (p.isGK) continue;
        const d = dist(p.x, p.y, ball.x, ball.y);
        if (d < nearestD) { nearestD = d; nearest = p; }
        if (d < PLAYER.radius + BALL.radius && sp > 320 && ball.lastTouchPlayer !== p) {
          const nx = (ball.x - p.x) / (d || 1), ny = (ball.y - p.y) / (d || 1);
          ball.x = p.x + nx * (PLAYER.radius + BALL.radius + 1);
          ball.y = p.y + ny * (PLAYER.radius + BALL.radius + 1);
          ball.bounce(nx, ny, BALL.blockDamping);
          ball.lastTouchTeam = t;
          ball.lastTouchPlayer = p;
          this.emit('block', {});
          return;
        }
      }
    }
    if (nearest && nearestD < BALL.pickupRadius && sp < BALL.pickupMaxSpeed) {
      if (this.pendingPass) {
        if (nearest.team === this.pendingPass.team) this.stats[this.pendingPass.team].passesCompleted += 1;
        this.pendingPass = null;
      }
      ball.giveTo(nearest);
      if (!this.demo && nearest.team === 0) this.controlled = nearest;
      this.emit('touch', {});
    } else if (nearest && this.pendingPass && nearest === this.pendingPass.target && nearestD < 24 && sp < 480) {
      // The intended receiver stretches to control a firmer pass.
      this.stats[this.pendingPass.team].passesCompleted += 1;
      this.pendingPass = null;
      ball.giveTo(nearest);
      if (!this.demo && nearest.team === 0) this.controlled = nearest;
      this.emit('touch', {});
    }
    void dt;
  }

  // ---------- flow ----------

  onGoal(scoringTeam) {
    this.score[scoringTeam] += 1;
    const scorer = this.ball.shotBy || this.ball.lastTouchPlayer;
    const name = scorer && scorer.team === scoringTeam ? scorer.name : SQUAD_NAMES[scoringTeam][5];
    this.scorers.push({ team: scoringTeam, name, minute: Math.max(1, this.clockMinute) });
    this.celebration = { team: scoringTeam, scorer: scorer || this.teams[scoringTeam][5], t: 0 };
    this.state = STATE_GOAL;
    this.stateTimer = GOAL_TIME;
    // Park the ball in the net.
    const gx = this.attackDir[scoringTeam] > 0 ? PITCH.width + 16 : -16;
    this.ball.place(gx, clamp(this.ball.y, PITCH.height / 2 - 40, PITCH.height / 2 + 40));
    this.emit('goal', { team: scoringTeam });
    this.emit('whistle', { kind: 'goal' });
  }

  startRestart(kind, team, x, y) {
    this.state = STATE_RESTART;
    this.stateTimer = RESTART_TIME;
    this.restartInfo = { kind, team, x, y };
    this.ball.place(x, y);
    // Nearest teammate takes it; opponents back off.
    let taker = null, best = Infinity;
    for (const p of this.teams[team]) {
      if (p.isGK && kind !== 'goalkick') continue;
      const d = dist(p.x, p.y, x, y);
      if (d < best) { best = d; taker = p; }
    }
    if (kind === 'goalkick') taker = this.teams[team][0];
    this.restartInfo.taker = taker;
    taker.place(x - this.attackDir[team] * 4, y, angleTo(x, y, PITCH.width / 2, PITCH.height / 2));
    for (const p of this.teams[1 - team]) {
      const d = dist(p.x, p.y, x, y);
      if (d < 70) {
        const a = angleTo(x, y, p.x, p.y);
        p.place(x + Math.cos(a) * 74, y + Math.sin(a) * 74, p.facing);
      }
    }
    this.ball.giveTo(taker);
    if (taker.isGK) taker.holdTimer = GK.holdTime;
    if (!this.demo && team === 0 && !taker.isGK) this.controlled = taker;
    this.emit('whistle', { kind: 'restart' });
  }

  handleOut(event) {
    const ball = this.ball;
    const lastTeam = ball.lastTouchTeam;
    if (event === 'out-top' || event === 'out-bottom') {
      const team = lastTeam === 0 ? 1 : 0;
      const x = clamp(ball.x, 30, PITCH.width - 30);
      const y = event === 'out-top' ? 8 : PITCH.height - 8;
      this.startRestart('throwin', team, x, y);
      return;
    }
    // Over a goal line: corner if the defenders touched last, goal kick if the attackers did.
    const leftLine = event === 'out-left';
    const defendingTeam = leftLine ? (this.attackDir[0] > 0 ? 0 : 1) : (this.attackDir[0] > 0 ? 1 : 0);
    const attackingTeam = 1 - defendingTeam;
    if (lastTeam === defendingTeam) {
      const cx = leftLine ? 10 : PITCH.width - 10;
      const cy = ball.y < PITCH.height / 2 ? 10 : PITCH.height - 10;
      this.startRestart('corner', attackingTeam, cx, cy);
    } else {
      const gx = leftLine ? 60 : PITCH.width - 60;
      this.startRestart('goalkick', defendingTeam, gx, PITCH.height / 2);
    }
  }

  endHalf() {
    this.emit('whistle', { kind: 'half' });
    if (this.half === 1) {
      this.state = STATE_HALFTIME;
      this.stateTimer = HALFTIME_TIME;
    } else {
      this.state = STATE_FULLTIME;
      this.stateTimer = 0;
      this.emit('whistle', { kind: 'full' });
    }
  }

  // ---------- main step ----------

  step(dt, human) {
    const ball = this.ball;
    switch (this.state) {
      case STATE_COUNTDOWN: {
        this.stateTimer -= dt;
        for (const t of [0, 1]) for (const p of this.teams[t]) p.step(dt, ball.owner === p);
        ball.step(dt);
        if (this.stateTimer <= 0) {
          this.state = STATE_PLAY;
          this.emit('whistle', { kind: 'start' });
        }
        return;
      }
      case STATE_GOAL: {
        this.stateTimer -= dt;
        if (this.celebration) this.celebration.t += dt;
        // Scorers wheel away toward the corner; everyone else drifts back to shape.
        const scorer = this.celebration?.scorer;
        for (const t of [0, 1]) {
          for (const p of this.teams[t]) {
            if (p === scorer) {
              const corner = { x: this.attackDir[t] > 0 ? PITCH.width - 30 : 30, y: 40 };
              const d = dist(p.x, p.y, corner.x, corner.y);
              if (d > 30) p.setIntent((corner.x - p.x) / d, (corner.y - p.y) / d, true);
              else p.setIntent(0, 0, false);
            } else if (t === this.celebration?.team && !p.isGK) {
              const d = dist(p.x, p.y, scorer.x, scorer.y);
              p.setIntent(d > 40 ? (scorer.x - p.x) / (d || 1) : 0, d > 40 ? (scorer.y - p.y) / (d || 1) : 0, d > 90);
            } else p.setIntent(0, 0, false);
            p.step(dt, false);
          }
        }
        if (this.stateTimer <= 0) {
          this.celebration = null;
          this.setupKickoff(this.lastScoringTeam === 0 ? 1 : 0);
          this.state = STATE_COUNTDOWN;
          this.stateTimer = COUNTDOWN_TIME;
        }
        return;
      }
      case STATE_RESTART: {
        this.stateTimer -= dt;
        for (const t of [0, 1]) for (const p of this.teams[t]) p.step(dt, ball.owner === p);
        ball.step(dt);
        if (this.stateTimer <= 0) this.state = STATE_PLAY;
        return;
      }
      case STATE_HALFTIME: {
        this.stateTimer -= dt;
        for (const t of [0, 1]) for (const p of this.teams[t]) { p.setIntent(0, 0, false); p.step(dt, false); }
        if (this.stateTimer <= 0) this.startSecondHalf();
        return;
      }
      case STATE_FULLTIME: {
        for (const t of [0, 1]) for (const p of this.teams[t]) { p.setIntent(0, 0, false); p.step(dt, false); }
        if (this.demo) {
          this.stateTimer += dt;
          if (this.stateTimer > 2.5) this.resetMatch();
        }
        return;
      }
      default:
        break;
    }

    // STATE_PLAY
    this.elapsed += dt;
    if (ball.owner) this.stats[ball.owner.team].possession += dt;
    else if (ball.lastTouchTeam >= 0) this.stats[ball.lastTouchTeam].possession += dt;

    // Human control selection.
    if (human && !this.demo) {
      if (ball.owner && ball.owner.team === 0 && !ball.owner.isGK) this.controlled = ball.owner;
      else if (human.switchPlayer) this.cycleControlled();
      else if (!ball.owner || ball.owner.team === 1) {
        const nearest = this.nearestOutfielder(0, ball.x, ball.y);
        const current = this.controlled;
        if (nearest && nearest !== current) {
          const dN = dist(nearest.x, nearest.y, ball.x, ball.y);
          const dC = dist(current.x, current.y, ball.x, ball.y);
          if (dN < dC - 55) this.controlled = nearest;
        }
      }
      this.applyHuman(human, dt);
    }

    steerTeam(this, 0, this.demo ? null : this.controlled, this.diff, this.rng, dt);
    steerTeam(this, 1, null, this.diff, this.rng, dt);

    for (const t of [0, 1]) for (const p of this.teams[t]) p.step(dt, ball.owner === p);
    for (let i = 0; i < 12; i++) {
      for (let j = i + 1; j < 12; j++) {
        separatePlayers(this.teams[Math.floor(i / 6)][i % 6], this.teams[Math.floor(j / 6)][j % 6]);
      }
    }

    this.resolveSlides();
    const event = ball.step(dt);
    this.interactBall(dt);

    if (event === 'post') this.emit('post', {});
    else if (event === 'goal-left' || event === 'goal-right') {
      const scoringTeam = event === 'goal-right' ? (this.attackDir[0] > 0 ? 0 : 1) : (this.attackDir[0] > 0 ? 1 : 0);
      this.lastScoringTeam = scoringTeam;
      this.onGoal(scoringTeam);
      return;
    } else if (event && event.startsWith('out')) {
      this.handleOut(event);
      return;
    }

    if (this.elapsed >= this.halfLength) this.endHalf();
  }

  nearestOutfielder(team, x, y) {
    let best = null, bestD = Infinity;
    for (const p of this.teams[team]) {
      if (p.isGK) continue;
      const d = dist(p.x, p.y, x, y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  cycleControlled() {
    const sorted = this.teams[0].filter((p) => !p.isGK)
      .sort((a, b) => dist(a.x, a.y, this.ball.x, this.ball.y) - dist(b.x, b.y, this.ball.x, this.ball.y));
    const idx = sorted.indexOf(this.controlled);
    this.controlled = sorted[(idx + 1) % sorted.length];
  }

  applyHuman(human, dt) {
    const p = this.controlled;
    const ball = this.ball;
    p.setIntent(human.move.x, human.move.y, human.sprint);
    if (ball.owner === p) {
      if (human.clickShot) this.humanClickShoot(p, human.clickShot.worldX, human.clickShot.worldY);
      else if (human.spaceRelease) {
        if (human.spaceRelease.heldFor < 0.18) this.humanPass(p);
        else this.humanShoot(p, clamp(human.spaceRelease.heldFor / 0.65, 0.15, 1));
      }
    } else {
      if (human.tackle) {
        const carrier = ball.owner;
        if (carrier && carrier.team === 1) {
          const d = dist(p.x, p.y, carrier.x, carrier.y);
          this.tryTackle(p, d > 20, 0.68);
        }
      }
      if (human.spaceRelease && human.spaceRelease.heldFor < 0.18 && ball.owner && ball.owner.team === 0) {
        // Ask the AI carrier to release the ball to us.
        this.aiPass(ball.owner, p);
      }
    }
    void dt;
  }
}
