// The ball: position, velocity, spin, and who owns it. When owned it rides just ahead of its
// player's boots; when loose it rolls with friction, curves with spin, bounces off the posts,
// and reports goals and out-of-bounds crossings to the match.

import { BALL, PITCH, clamp } from './config.js';

export const BALL_LOOSE = 0;
export const BALL_OWNED = 1;
export const BALL_HELD = 2; // in a goalkeeper's hands

export class Ball {
  constructor() {
    this.x = PITCH.width / 2;
    this.y = PITCH.height / 2;
    this.vx = 0;
    this.vy = 0;
    this.spin = 0;
    this.angle = 0; // rolling rotation for the pattern
    this.owner = null;
    this.state = BALL_LOOSE;
    this.lastTouchTeam = -1;
    this.lastTouchPlayer = null;
    this.shotBy = null; // set while a shot is travelling, for stats and saves
    this.trail = []; // recent positions for hard-shot streaks
  }

  get speed() { return Math.hypot(this.vx, this.vy); }

  place(x, y) {
    this.x = x; this.y = y;
    this.vx = 0; this.vy = 0; this.spin = 0;
    this.owner = null; this.state = BALL_LOOSE;
    this.shotBy = null;
    this.trail.length = 0;
  }

  giveTo(player) {
    this.owner = player;
    this.state = player.role === 'GK' ? BALL_HELD : BALL_OWNED;
    this.vx = 0; this.vy = 0; this.spin = 0;
    this.shotBy = null;
    this.lastTouchTeam = player.team;
    this.lastTouchPlayer = player;
    this.snapToOwner();
  }

  snapToOwner() {
    const p = this.owner;
    if (!p) return;
    if (this.state === BALL_HELD) {
      this.x = p.x + Math.cos(p.facing) * 10;
      this.y = p.y + Math.sin(p.facing) * 10;
    } else {
      this.x = p.x + Math.cos(p.facing) * BALL.dribbleOffset;
      this.y = p.y + Math.sin(p.facing) * BALL.dribbleOffset;
    }
  }

  /** Kick the ball loose toward (tx, ty) at the given speed, with optional spin and shot credit. */
  kick(from, tx, ty, speed, spin = 0, isShot = false) {
    const dx = tx - this.x, dy = ty - this.y;
    const len = Math.hypot(dx, dy) || 1;
    this.vx = (dx / len) * speed;
    this.vy = (dy / len) * speed;
    this.spin = spin;
    this.owner = null;
    this.state = BALL_LOOSE;
    this.shotBy = isShot ? from : null;
    this.lastTouchTeam = from.team;
    this.lastTouchPlayer = from;
  }

  /** Deflect off a body or a post: reflect velocity around the normal, damped. */
  bounce(nx, ny, damping) {
    const dot = this.vx * nx + this.vy * ny;
    if (dot < 0) {
      this.vx = (this.vx - 2 * dot * nx) * damping;
      this.vy = (this.vy - 2 * dot * ny) * damping;
      this.spin *= 0.4;
      this.shotBy = null;
    }
  }

  /**
   * Advance one step. Returns an event string: 'goal-left' | 'goal-right' | 'out-top' |
   * 'out-bottom' | 'out-left' | 'out-right' | 'post' | null. Goal lines are the pitch edges;
   * the goal mouths sit in the middle of each short side.
   */
  step(dt) {
    if (this.state !== BALL_LOOSE) {
      this.snapToOwner();
      return null;
    }
    const prevX = this.x, prevY = this.y;
    // Spin curves the ball sideways, perpendicular to travel.
    const sp = this.speed;
    if (sp > 1 && this.spin !== 0) {
      const px = -this.vy / sp, py = this.vx / sp;
      this.vx += px * this.spin * BALL.spinCurve * dt;
      this.vy += py * this.spin * BALL.spinCurve * dt;
      this.spin *= Math.max(0, 1 - BALL.spinDecay * dt);
    }
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    // Rolling friction.
    const ns = this.speed;
    if (ns > 0) {
      const slowed = Math.max(0, ns - BALL.friction * dt);
      const scale = ns > BALL.stopSpeed ? slowed / ns : 0;
      this.vx *= scale; this.vy *= scale;
      this.angle += (ns * dt) / BALL.radius;
    }
    // Trail for fast shots.
    if (ns > 380) {
      this.trail.push({ x: this.x, y: this.y });
      if (this.trail.length > 10) this.trail.shift();
    } else if (this.trail.length) this.trail.shift();

    // Posts: four circles at the goal mouths.
    const midY = PITCH.height / 2, halfGoal = PITCH.goalWidth / 2;
    const posts = [
      { x: 0, y: midY - halfGoal }, { x: 0, y: midY + halfGoal },
      { x: PITCH.width, y: midY - halfGoal }, { x: PITCH.width, y: midY + halfGoal },
    ];
    for (const post of posts) {
      const dx = this.x - post.x, dy = this.y - post.y;
      const d = Math.hypot(dx, dy);
      const minD = BALL.radius + PITCH.postRadius;
      if (d > 0 && d < minD) {
        this.x = post.x + (dx / d) * minD;
        this.y = post.y + (dy / d) * minD;
        this.bounce(dx / d, dy / d, BALL.postDamping);
        return 'post';
      }
    }

    // Goal-line crossings: inside the mouth is a goal, outside is out of play.
    const inMouth = this.y > midY - halfGoal && this.y < midY + halfGoal;
    if (this.x < -BALL.radius) return inMouth ? 'goal-left' : 'out-left';
    if (this.x > PITCH.width + BALL.radius) return inMouth ? 'goal-right' : 'out-right';
    if (this.y < -BALL.radius) return 'out-top';
    if (this.y > PITCH.height + BALL.radius) return 'out-bottom';
    void prevX; void prevY;
    return null;
  }

  /** Where the ball will be in t seconds ignoring collisions (for AI interception). */
  predict(t) {
    let x = this.x, y = this.y, vx = this.vx, vy = this.vy;
    const steps = Math.max(1, Math.round(t * 30));
    const dt = t / steps;
    for (let i = 0; i < steps; i++) {
      x += vx * dt; y += vy * dt;
      const sp = Math.hypot(vx, vy);
      if (sp > 0) {
        const s = Math.max(0, sp - BALL.friction * dt) / sp;
        vx *= s; vy *= s;
      }
    }
    return { x: clamp(x, 0, PITCH.width), y: clamp(y, 0, PITCH.height) };
  }
}
