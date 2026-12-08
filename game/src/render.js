// All drawing: the stadium bowl, striped pitch with full markings, goals with nets, the players
// as kit-coloured figures with run animation, the ball with its trail, HUD, banners, confetti,
// and the half-time / full-time panels. The static scenery is pre-rendered once to an offscreen
// canvas; each frame only the moving parts are painted.

import { VIEW, PITCH, BALL, PLAYER, KITS, TEAM_NAMES, TEAM_FULL_NAMES, COLORS, AD_BOARDS, clamp } from './config.js';
import { STATE_COUNTDOWN, STATE_GOAL, STATE_RESTART, STATE_HALFTIME, STATE_FULLTIME } from './match.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';

const SCALE = Math.min(VIEW.width / (PITCH.width + PITCH.marginX * 2), VIEW.height / (PITCH.height + PITCH.marginY * 2));
const OX = (VIEW.width - PITCH.width * SCALE) / 2;
const OY = (VIEW.height - PITCH.height * SCALE) / 2;

export function toScreen(x, y) { return { x: OX + x * SCALE, y: OY + y * SCALE }; }
export function toWorld(px, py, rect) {
  const cx = (px / rect.width) * VIEW.width;
  const cy = (py / rect.height) * VIEW.height;
  return { x: (cx - OX) / SCALE, y: (cy - OY) / SCALE };
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createRenderer(canvas) {
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  const ctx = canvas.getContext('2d');
  const scenery = document.createElement('canvas');
  scenery.width = VIEW.width;
  scenery.height = VIEW.height;
  paintScenery(scenery.getContext('2d'));

  const confetti = [];
  let time = 0;

  function spawnConfetti(team) {
    const kit = KITS[team === 0 ? currentKits[0] : currentKits[1]];
    const colors = [kit.shirt, kit.trim, COLORS.accent, '#ffffff', '#7fd0ff'];
    for (let i = 0; i < 130; i++) {
      confetti.push({
        x: VIEW.width / 2 + (Math.random() - 0.5) * 500,
        y: -20 - Math.random() * 160,
        vx: (Math.random() - 0.5) * 60,
        vy: 90 + Math.random() * 160,
        w: 5 + Math.random() * 6,
        h: 3 + Math.random() * 5,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 9,
        color: colors[i % colors.length],
        life: 3.4 + Math.random(),
      });
    }
  }

  let currentKits = [0, 1];

  function drawPlayer(p, match, isControlled) {
    const s = toScreen(p.x, p.y);
    const kit = KITS[currentKits[p.team]];
    const r = PLAYER.radius * SCALE;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(s.x + 2, s.y + r * 0.75, r * 0.95, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    // Controlled marker.
    if (isControlled) {
      const pulse = 1 + Math.sin(time * 6) * 0.08;
      ctx.strokeStyle = COLORS.accent;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y + r * 0.55, r * 1.35 * pulse, r * 0.62 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = COLORS.accent;
      ctx.beginPath();
      ctx.moveTo(s.x - 6, s.y - r - 13);
      ctx.lineTo(s.x + 6, s.y - r - 13);
      ctx.lineTo(s.x, s.y - r - 5);
      ctx.closePath();
      ctx.fill();
    }
    const sliding = p.slideTimer > 0;
    const diving = p.diveTimer > 0;
    const bob = p.speed > 20 && !sliding ? Math.sin(p.runPhase * 2.2) * 1.6 : 0;
    ctx.save();
    ctx.translate(s.x, s.y + bob * 0.4);
    ctx.rotate(p.facing);
    if (sliding || diving) ctx.scale(1.45, 0.78);
    // Body: shirt with trim ring and shorts band.
    ctx.fillStyle = kit.shirt;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = kit.trim;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, r - 1.4, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = kit.shorts;
    ctx.beginPath(); ctx.arc(0, 0, r, Math.PI * 0.62, Math.PI * 1.38); ctx.closePath(); ctx.fill();
    // Head.
    ctx.fillStyle = '#e8b48c';
    ctx.beginPath(); ctx.arc(r * 0.18, 0, r * 0.42, 0, Math.PI * 2); ctx.fill();
    // Boots kicking out with the run cycle.
    const kickSwing = p.kickTimer > 0 ? 0.5 : Math.sin(p.runPhase * 2.2) * 0.35;
    ctx.fillStyle = '#1c2430';
    ctx.beginPath(); ctx.arc(r * 0.95, -r * 0.45 + kickSwing * r * 0.3, r * 0.26, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(r * 0.95, r * 0.45 - kickSwing * r * 0.3, r * 0.26, 0, Math.PI * 2); ctx.fill();
    if (p.isGK) {
      // Gloves.
      ctx.fillStyle = '#ffd94d';
      ctx.beginPath(); ctx.arc(r * 0.85, -r * 0.8, r * 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(r * 0.85, r * 0.8, r * 0.3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    // Shirt number.
    ctx.fillStyle = kit.trim;
    ctx.font = `bold ${Math.round(r * 1.05)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.number), s.x, s.y + bob * 0.4);
  }

  function drawBall(match) {
    const ball = match.ball;
    // Trail streaks for hard shots.
    for (let i = 0; i < ball.trail.length; i++) {
      const t = ball.trail[i];
      const s = toScreen(t.x, t.y);
      ctx.fillStyle = `rgba(255,255,255,${0.05 + (i / ball.trail.length) * 0.14})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, BALL.radius * SCALE * (0.5 + i / ball.trail.length * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    const s = toScreen(ball.x, ball.y);
    const r = BALL.radius * SCALE;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(s.x + 2, s.y + r * 0.8, r * 0.9, r * 0.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f7f9fb';
    ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#2b3440';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#2b3440';
    for (let i = 0; i < 5; i++) {
      const a = ball.angle + (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(s.x + Math.cos(a) * r * 0.55, s.y + Math.sin(a) * r * 0.55, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath(); ctx.arc(s.x, s.y, r * 0.24, 0, Math.PI * 2); ctx.fill();
  }

  function drawHud(match, ui) {
    // Score bug.
    const x = 18, y = 14;
    ctx.fillStyle = COLORS.hudPanel;
    roundedRect(ctx, x, y, 318, 46, 9);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.stroke();
    for (let t = 0; t < 2; t++) {
      const kit = KITS[currentKits[t]];
      const bx = x + 12 + t * 118;
      ctx.fillStyle = kit.shirt;
      roundedRect(ctx, bx, y + 10, 26, 26, 5);
      ctx.fill();
      ctx.fillStyle = COLORS.hudText;
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(TEAM_NAMES[t], bx + 32, y + 17);
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.fillText(String(match.score[t]), bx + 32, y + 36);
    }
    ctx.fillStyle = COLORS.accent;
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(match.clockText, x + 306, y + 19);
    ctx.fillStyle = 'rgba(242,246,255,0.75)';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(match.half === 1 ? '1ST HALF' : '2ND HALF', x + 306, y + 37);

    if (ui && !match.demo) {
      // Controlled player's stamina.
      const p = match.controlled;
      const bw = 190, bx = 18, by = VIEW.height - 40;
      ctx.fillStyle = COLORS.hudPanel;
      roundedRect(ctx, bx, by, bw + 70, 26, 7);
      ctx.fill();
      ctx.fillStyle = COLORS.hudText;
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${p.number} ${p.name.split(' ')[1] || ''}`.slice(0, 12), bx + 8, by + 13);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      roundedRect(ctx, bx + 66, by + 8, bw - 6, 10, 5);
      ctx.fill();
      const frac = clamp(p.stamina / 100, 0, 1);
      ctx.fillStyle = frac > 0.3 ? '#57d977' : '#ff9d4d';
      roundedRect(ctx, bx + 66, by + 8, (bw - 6) * frac, 10, 5);
      ctx.fill();
      // Shot power meter while Space is held.
      if (ui.charge > 0.02) {
        const px = VIEW.width / 2 - 110, py = VIEW.height - 46;
        ctx.fillStyle = COLORS.hudPanel;
        roundedRect(ctx, px - 8, py - 8, 236, 34, 8);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        roundedRect(ctx, px, py, 220, 12, 6);
        ctx.fill();
        const grad = ctx.createLinearGradient(px, 0, px + 220, 0);
        grad.addColorStop(0, '#57d977');
        grad.addColorStop(0.65, '#ffd94d');
        grad.addColorStop(1, '#ff5d4d');
        ctx.fillStyle = grad;
        roundedRect(ctx, px, py, 220 * ui.charge, 12, 6);
        ctx.fill();
        ctx.fillStyle = COLORS.hudText;
        ctx.font = 'bold 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('SHOT POWER', px + 110, py + 24);
      }
      // Aim reticle at the pointer.
      if (ui.pointer && ui.pointer.inside) {
        const s = toScreen(ui.pointer.worldX, ui.pointer.worldY);
        ctx.strokeStyle = 'rgba(255,217,77,0.85)';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(s.x, s.y, 9, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(s.x - 13, s.y); ctx.lineTo(s.x - 5, s.y);
        ctx.moveTo(s.x + 5, s.y); ctx.lineTo(s.x + 13, s.y);
        ctx.moveTo(s.x, s.y - 13); ctx.lineTo(s.x, s.y - 5);
        ctx.moveTo(s.x, s.y + 5); ctx.lineTo(s.x, s.y + 13);
        ctx.stroke();
      }
    }
  }

  function banner(text, sub, color = '#ffffff', scale = 1) {
    ctx.save();
    ctx.translate(VIEW.width / 2, VIEW.height / 2 - 60);
    ctx.scale(scale, scale);
    ctx.fillStyle = 'rgba(6,10,20,0.55)';
    roundedRect(ctx, -300, -58, 600, sub ? 128 : 96, 16);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.font = '900 64px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 12;
    ctx.fillText(text, 0, -6);
    if (sub) {
      ctx.shadowBlur = 0;
      ctx.fillStyle = COLORS.hudText;
      ctx.font = '600 20px system-ui, sans-serif';
      ctx.fillText(sub, 0, 38);
    }
    ctx.restore();
  }

  function drawStatsPanel(match, title) {
    ctx.fillStyle = 'rgba(5,9,18,0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const w = 640, h = 470, x = (VIEW.width - w) / 2, y = (VIEW.height - h) / 2 - 16;
    ctx.fillStyle = '#0e1a30';
    roundedRect(ctx, x, y, w, h, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = COLORS.accent;
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, VIEW.width / 2, y + 44);
    // Scoreline.
    for (let t = 0; t < 2; t++) {
      const kit = KITS[currentKits[t]];
      const cx = VIEW.width / 2 + (t === 0 ? -150 : 150);
      ctx.fillStyle = kit.shirt;
      roundedRect(ctx, cx - 22, y + 66, 44, 44, 8);
      ctx.fill();
      ctx.fillStyle = COLORS.hudText;
      ctx.font = 'bold 17px system-ui, sans-serif';
      ctx.fillText(TEAM_FULL_NAMES[t], cx, y + 130);
      ctx.font = '900 56px system-ui, sans-serif';
      ctx.fillText(String(match.score[t]), cx, y + 182);
    }
    ctx.fillStyle = 'rgba(242,246,255,0.6)';
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.fillText('–', VIEW.width / 2, y + 182);
    // Stat rows.
    const possTotal = Math.max(1, match.stats[0].possession + match.stats[1].possession);
    const rows = [
      ['Shots', match.stats[0].shots, match.stats[1].shots],
      ['On target', match.stats[0].onTarget, match.stats[1].onTarget],
      ['Possession', `${Math.round((match.stats[0].possession / possTotal) * 100)}%`, `${Math.round((match.stats[1].possession / possTotal) * 100)}%`],
      ['Passes', `${match.stats[0].passesCompleted}/${match.stats[0].passes}`, `${match.stats[1].passesCompleted}/${match.stats[1].passes}`],
      ['Saves', match.stats[0].saves, match.stats[1].saves],
      ['Tackles won', match.stats[0].tackles, match.stats[1].tackles],
    ];
    let ry = y + 224;
    for (const [label, a, b] of rows) {
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      roundedRect(ctx, x + 40, ry - 14, w - 80, 28, 7);
      ctx.fill();
      ctx.fillStyle = COLORS.hudText;
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(String(a), x + 58, ry + 1);
      ctx.textAlign = 'right';
      ctx.fillText(String(b), x + w - 58, ry + 1);
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(242,246,255,0.75)';
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.fillText(label.toUpperCase(), VIEW.width / 2, ry + 1);
      ry += 36;
    }
    // Scorers.
    if (match.scorers.length) {
      ctx.fillStyle = COLORS.accent;
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const line = match.scorers.map((s) => `${s.name} ${s.minute}'`).join('   ·   ');
      ctx.fillText(line.slice(0, 92), VIEW.width / 2, y + h - 24);
    }
  }

  function stepConfetti(dt) {
    for (let i = confetti.length - 1; i >= 0; i--) {
      const c = confetti[i];
      c.life -= dt;
      if (c.life <= 0 || c.y > VIEW.height + 30) { confetti.splice(i, 1); continue; }
      c.x += c.vx * dt + Math.sin(time * 3 + i) * 22 * dt;
      c.y += c.vy * dt;
      c.rot += c.vr * dt;
    }
  }

  function drawConfetti(dt) {
    stepConfetti(dt);
    for (const c of confetti) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
    }
  }

  return {
    setKits(kits) { currentKits = kits; },
    spawnConfetti,
    warmConfetti(seconds) { for (let t = 0; t < seconds; t += 1 / 60) stepConfetti(1 / 60); },
    draw(match, screen, ui = {}) {
      time += 1 / 60;
      ctx.drawImage(scenery, 0, 0);
      // Players sorted by y so lower figures overlap naturally.
      const all = [...match.teams[0], ...match.teams[1]].sort((a, b) => a.y - b.y);
      for (const p of all) drawPlayer(p, match, !match.demo && p === match.controlled && screen === SCREEN_PLAY);
      drawBall(match);
      drawConfetti(1 / 60);

      if (screen === SCREEN_TITLE) {
        const grad = ctx.createLinearGradient(0, 0, 0, VIEW.height);
        grad.addColorStop(0, 'rgba(6,10,22,0.42)');
        grad.addColorStop(0.5, 'rgba(6,10,22,0.08)');
        grad.addColorStop(1, 'rgba(6,10,22,0.5)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, VIEW.width, VIEW.height);
        return;
      }

      drawHud(match, ui);

      if (match.state === STATE_COUNTDOWN) {
        const n = Math.ceil(match.stateTimer / 0.5);
        banner(n > 0 ? String(Math.min(3, n)) : 'GO!', match.half === 1 ? 'Kick-off' : 'Second half', COLORS.accent, 0.9);
      } else if (match.state === STATE_GOAL && match.celebration) {
        const scorer = match.celebration.scorer;
        const pop = 1 + Math.max(0, 0.25 - match.celebration.t * 0.3);
        banner('GOAL!', `${TEAM_FULL_NAMES[match.celebration.team]} — ${scorer.name} scores!  ${match.score[0]} : ${match.score[1]}`, COLORS.accent, pop);
      } else if (match.state === STATE_RESTART && match.restartInfo) {
        const label = { throwin: 'Throw-in', corner: 'Corner', goalkick: 'Goal kick' }[match.restartInfo.kind];
        ctx.fillStyle = COLORS.hudPanel;
        roundedRect(ctx, VIEW.width / 2 - 110, 70, 220, 30, 8);
        ctx.fill();
        ctx.fillStyle = COLORS.hudText;
        ctx.font = 'bold 14px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${label} — ${TEAM_NAMES[match.restartInfo.team]}`, VIEW.width / 2, 86);
      } else if (match.state === STATE_HALFTIME) {
        drawStatsPanel(match, 'HALF-TIME');
      } else if (match.state === STATE_FULLTIME) {
        drawStatsPanel(match, 'FULL-TIME');
      }

      if (screen === SCREEN_PAUSED) {
        ctx.fillStyle = 'rgba(5,9,18,0.55)';
        ctx.fillRect(0, 0, VIEW.width, VIEW.height);
        banner('PAUSED', 'Esc or P to resume', COLORS.hudText, 0.8);
      }
    },
  };
}

// ---------- static scenery: stadium, boards, pitch, goals ----------

function paintScenery(ctx) {
  // Night sky and stands.
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  sky.addColorStop(0, COLORS.skyTop);
  sky.addColorStop(0.5, COLORS.skyBottom);
  sky.addColorStop(1, COLORS.skyTop);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  const p0 = toScreen(0, 0), p1 = toScreen(PITCH.width, PITCH.height);
  // Stand bands with crowd dots (deterministic pseudo-random so the bowl looks settled).
  let s = 1234567;
  const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const crowdColors = ['#d9e4f5', '#a9bde0', '#7e93bd', '#e8c9a0', '#c96f6f', '#8fd0a8'];
  for (const [bandY, bandH] of [[6, OY - 26], [p1.y + 20, VIEW.height - p1.y - 26]]) {
    ctx.fillStyle = COLORS.standB;
    ctx.fillRect(0, bandY, VIEW.width, bandH);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = crowdColors[Math.floor(rnd() * crowdColors.length)];
      ctx.globalAlpha = 0.35 + rnd() * 0.55;
      ctx.fillRect(rnd() * VIEW.width, bandY + rnd() * bandH, 2.4, 2.4);
    }
    ctx.globalAlpha = 1;
  }
  // Floodlight glows.
  for (const fx of [70, VIEW.width - 70]) {
    const g = ctx.createRadialGradient(fx, 26, 4, fx, 26, 300);
    g.addColorStop(0, 'rgba(255,250,220,0.5)');
    g.addColorStop(1, 'rgba(255,250,220,0)');
    ctx.fillStyle = g;
    ctx.fillRect(fx - 300, 0, 600, 330);
    ctx.fillStyle = '#fffbe8';
    for (let i = 0; i < 4; i++) ctx.fillRect(fx - 16 + i * 9, 14, 6, 8);
  }

  // Grass apron and mowing stripes (painted before the boards so the boards sit on top).
  ctx.fillStyle = COLORS.grassEdge;
  ctx.fillRect(p0.x - 26, p0.y - 26, (p1.x - p0.x) + 52, (p1.y - p0.y) + 52);
  const stripes = 12;
  const sw = (p1.x - p0.x) / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 ? COLORS.grassDark : COLORS.grassLight;
    ctx.fillRect(p0.x + i * sw, p0.y, sw + 1, p1.y - p0.y);
  }
  // Subtle grass noise.
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(p0.x + rnd() * (p1.x - p0.x), p0.y + rnd() * (p1.y - p0.y), 3, 2);
  }

  // Ad boards around the pitch.
  ctx.font = '900 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const boardH = 20;
  const bw = (p1.x - p0.x) / 8;
  for (let i = 0; i < 8; i++) {
    for (const by of [p0.y - boardH - 3, p1.y + 3]) {
      ctx.fillStyle = i % 2 ? COLORS.boardB : COLORS.boardA;
      ctx.fillRect(p0.x + i * bw, by, bw - 2, boardH);
      ctx.fillStyle = i % 2 ? '#cfe4ff' : '#ffd94d';
      ctx.fillText(AD_BOARDS[i], p0.x + i * bw + bw / 2, by + boardH / 2 + 1);
    }
  }

  // Markings.
  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 2.4;
  ctx.strokeRect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y);
  const mid = toScreen(PITCH.width / 2, PITCH.height / 2);
  ctx.beginPath(); ctx.moveTo(mid.x, p0.y); ctx.lineTo(mid.x, p1.y); ctx.stroke();
  ctx.beginPath(); ctx.arc(mid.x, mid.y, PITCH.centreCircle * SCALE, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = COLORS.line;
  ctx.beginPath(); ctx.arc(mid.x, mid.y, 3.4, 0, Math.PI * 2); ctx.fill();
  for (const side of [0, 1]) {
    const gx = side === 0 ? 0 : PITCH.width;
    const dir = side === 0 ? 1 : -1;
    const box = toScreen(gx, PITCH.height / 2 - PITCH.boxHeight / 2);
    ctx.strokeRect(side === 0 ? box.x : box.x - PITCH.boxWidth * SCALE, box.y, PITCH.boxWidth * SCALE, PITCH.boxHeight * SCALE);
    const six = toScreen(gx, PITCH.height / 2 - PITCH.sixYardHeight / 2);
    ctx.strokeRect(side === 0 ? six.x : six.x - PITCH.sixYardWidth * SCALE, six.y, PITCH.sixYardWidth * SCALE, PITCH.sixYardHeight * SCALE);
    const spot = toScreen(gx + dir * PITCH.penaltySpot, PITCH.height / 2);
    ctx.beginPath(); ctx.arc(spot.x, spot.y, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.arc(spot.x, spot.y, 62 * SCALE, dir > 0 ? -0.93 : Math.PI - 0.93, dir > 0 ? 0.93 : Math.PI + 0.93);
    ctx.stroke();
  }
  for (const [cx, cy, a0] of [[0, 0, 0], [PITCH.width, 0, Math.PI / 2], [PITCH.width, PITCH.height, Math.PI], [0, PITCH.height, Math.PI * 1.5]]) {
    const c = toScreen(cx, cy);
    ctx.beginPath();
    ctx.arc(c.x, c.y, PITCH.cornerArc * SCALE, a0, a0 + Math.PI / 2);
    ctx.stroke();
  }

  // Goals with nets.
  for (const side of [0, 1]) {
    const gx = side === 0 ? 0 : PITCH.width;
    const dir = side === 0 ? -1 : 1;
    const top = toScreen(gx, PITCH.height / 2 - PITCH.goalWidth / 2);
    const depth = PITCH.goalDepth * SCALE;
    const x0 = side === 0 ? top.x - depth : top.x;
    ctx.fillStyle = 'rgba(240,246,255,0.16)';
    ctx.fillRect(x0, top.y, depth, PITCH.goalWidth * SCALE);
    ctx.strokeStyle = 'rgba(240,246,255,0.5)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(x0 + (depth / 5) * i, top.y);
      ctx.lineTo(x0 + (depth / 5) * i, top.y + PITCH.goalWidth * SCALE);
      ctx.stroke();
    }
    for (let i = 1; i < 9; i++) {
      ctx.beginPath();
      ctx.moveTo(x0, top.y + (PITCH.goalWidth * SCALE / 9) * i);
      ctx.lineTo(x0 + depth, top.y + (PITCH.goalWidth * SCALE / 9) * i);
      ctx.stroke();
    }
    // Frame and posts.
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(top.x + dir * depth, top.y);
    ctx.moveTo(top.x, top.y + PITCH.goalWidth * SCALE);
    ctx.lineTo(top.x + dir * depth, top.y + PITCH.goalWidth * SCALE);
    ctx.moveTo(top.x + dir * depth, top.y);
    ctx.lineTo(top.x + dir * depth, top.y + PITCH.goalWidth * SCALE);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    for (const py of [top.y, top.y + PITCH.goalWidth * SCALE]) {
      ctx.beginPath(); ctx.arc(top.x, py, PITCH.postRadius * SCALE + 1, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Vignette to seat the pitch in the bowl.
  const vg = ctx.createRadialGradient(VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.42, VIEW.width / 2, VIEW.height / 2, VIEW.width * 0.72);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.34)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
}
