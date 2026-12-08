// Boot and the one loop. The title screen runs a live AI-vs-AI demo behind the menu; Play starts
// a real match against the AI. ?seed=N fixes the match randomness. ?shot=title|play|goal|end
// stages that scene, paints it twice and sets window.__shotReady for the screenshot harness.

import { STEP, KITS, DIFFICULTIES, HALF_LENGTHS } from './config.js';
import { createRandom } from './random.js';
import { Match, STATE_FULLTIME, STATE_HALFTIME } from './match.js';
import { createInput, ACTION_PAUSE } from './input.js';
import { createRenderer, toWorld, SCREEN_TITLE, SCREEN_PLAY, SCREEN_PAUSED } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const menuEl = document.getElementById('menu');
const helpEl = document.getElementById('help');
const endEl = document.getElementById('endbar');
const renderer = createRenderer(canvas);
const audio = createAudio();

const settings = {
  difficulty: 'pro',
  halfLength: HALF_LENGTHS[1],
  kits: [0, 1],
  sound: true,
};

function announce(message) { status.textContent = message; }

function runShot(name) {
  const rng = createRandom(seed);
  const scene = stageShot(name, rng, { difficulty: settings.difficulty, halfLength: settings.halfLength, kits: settings.kits });
  renderer.setKits(settings.kits);
  if (name === 'title') menuEl.classList.add('visible');
  if (scene.goal) { renderer.spawnConfetti(scene.match.celebration?.team ?? 0); renderer.warmConfetti(1.15); }
  let painted = 0;
  const paintsNeeded = 3;
  function paint() {
    renderer.draw(scene.match, scene.screen, {});
    painted += 1;
    if (painted < paintsNeeded) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, toWorld);
  input.onFirstGesture(() => audio.unlock());

  let demo = new Match(createRandom(seed), { difficulty: settings.difficulty, halfLength: 120, kits: settings.kits, demo: true });
  let match = null;
  let screen = SCREEN_TITLE;
  let accumulator = 0;
  let last = performance.now();
  let endShown = false;

  function startMatch() {
    match = new Match(createRandom(Math.floor(Math.random() * 4294967296)), {
      difficulty: settings.difficulty, halfLength: settings.halfLength, kits: settings.kits, demo: false,
    });
    renderer.setKits(settings.kits);
    screen = SCREEN_PLAY;
    endShown = false;
    endEl.classList.remove('visible');
    menuEl.classList.remove('visible');
    helpEl.classList.remove('visible');
    announce('Match started. You are Azure, attacking right. WASD to move, Space to pass, hold Space to shoot.');
  }

  function toMenu() {
    screen = SCREEN_TITLE;
    match = null;
    demo = new Match(createRandom(Math.floor(Math.random() * 4294967296)), { difficulty: settings.difficulty, halfLength: 120, kits: settings.kits, demo: true });
    endEl.classList.remove('visible');
    menuEl.classList.add('visible');
    announce('PITCH CLASH. Choose your settings and press Play.');
  }

  function drainAudio(m) {
    for (const ev of m.drainEvents()) {
      audio.play(ev);
      if (ev.type === 'goal') renderer.spawnConfetti(ev.team);
      if (ev.type === 'goal') announce(`Goal! ${m.score[0]} to ${m.score[1]}.`);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = input.takeActions();

    if (screen === SCREEN_TITLE) {
      while (accumulator >= STEP) { demo.step(STEP, null); accumulator -= STEP; }
      drainAudio(demo);
      renderer.draw(demo, SCREEN_TITLE, {});
      return;
    }
    if (!match) return;

    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; announce('Paused.'); }
      else if (screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; announce('Playing.'); }
    }

    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        const human = {
          move: input.moveVector(),
          sprint: input.sprinting(),
          spaceRelease: input.takeSpaceRelease(),
          tackle: input.takeTackle(),
          clickShot: input.takeClickShot(),
          switchPlayer: !!(actions & 2),
        };
        match.step(STEP, human);
        accumulator -= STEP;
      }
      drainAudio(match);
      if (match.state === STATE_FULLTIME && !endShown) {
        endShown = true;
        endEl.classList.add('visible');
        const [a, b] = match.score;
        announce(a === b ? `Full time. A ${a} all draw.` : `Full time. ${a > b ? 'Azure Rovers win' : 'Crimson United win'} ${Math.max(a, b)} to ${Math.min(a, b)}.`);
      }
      if (match.state === STATE_HALFTIME) announce('Half-time.');
    } else {
      accumulator = 0;
      input.takeSpaceRelease(); input.takeTackle(); input.takeClickShot();
    }

    renderer.draw(match, screen, {
      charge: input.spaceCharge(),
      pointer: input.pointer(),
    });
  }

  // Leaving the tab pauses a live match.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) screen = SCREEN_PAUSED;
  });

  wireMenu(startMatch, toMenu);
  announce('PITCH CLASH. A demo match is playing behind the menu. Press Play to take control of Azure.');
  requestAnimationFrame(frame);
}

// ---------- menu wiring ----------

function wireMenu(startMatch, toMenu) {
  const playBtn = document.getElementById('play');
  const helpBtn = document.getElementById('howto');
  const helpClose = document.getElementById('help-close');
  const soundBtn = document.getElementById('sound');
  const rematchBtn = document.getElementById('rematch');
  const menuBtn = document.getElementById('tomenu');

  playBtn.addEventListener('click', () => { audio.unlock(); audio.click(); startMatch(); });
  rematchBtn.addEventListener('click', () => { audio.click(); startMatch(); });
  menuBtn.addEventListener('click', () => { audio.click(); toMenu(); });
  helpBtn.addEventListener('click', () => { audio.click(); helpEl.classList.add('visible'); });
  helpClose.addEventListener('click', () => { audio.click(); helpEl.classList.remove('visible'); });
  soundBtn.addEventListener('click', () => {
    settings.sound = !settings.sound;
    audio.setMuted(!settings.sound);
    soundBtn.textContent = settings.sound ? 'Sound: On' : 'Sound: Off';
    soundBtn.setAttribute('aria-pressed', String(settings.sound));
    audio.click();
  });

  const diffRow = document.getElementById('difficulty');
  for (const key of Object.keys(DIFFICULTIES)) {
    const b = document.createElement('button');
    b.textContent = DIFFICULTIES[key].label;
    b.className = 'chip' + (key === settings.difficulty ? ' selected' : '');
    b.addEventListener('click', () => {
      settings.difficulty = key;
      for (const el of diffRow.children) el.classList.remove('selected');
      b.classList.add('selected');
      audio.click();
    });
    diffRow.appendChild(b);
  }

  const halfRow = document.getElementById('halflength');
  HALF_LENGTHS.forEach((seconds, i) => {
    const b = document.createElement('button');
    b.textContent = `${seconds / 60} min`;
    b.className = 'chip' + (seconds === settings.halfLength ? ' selected' : '');
    b.addEventListener('click', () => {
      settings.halfLength = seconds;
      for (const el of halfRow.children) el.classList.remove('selected');
      b.classList.add('selected');
      audio.click();
    });
    halfRow.appendChild(b);
    void i;
  });

  for (const team of [0, 1]) {
    const row = document.getElementById(team === 0 ? 'kit-home' : 'kit-away');
    KITS.forEach((kit, i) => {
      const b = document.createElement('button');
      b.className = 'swatch' + (settings.kits[team] === i ? ' selected' : '');
      b.style.background = kit.shirt;
      b.title = kit.name;
      b.setAttribute('aria-label', `${team === 0 ? 'Azure' : 'Crimson'} kit ${kit.name}`);
      b.addEventListener('click', () => {
        if (settings.kits[1 - team] === i) return; // keep the teams distinguishable
        settings.kits[team] = i;
        for (const el of row.children) el.classList.remove('selected');
        b.classList.add('selected');
        renderer.setKits(settings.kits);
        audio.click();
      });
      row.appendChild(b);
    });
  }
}

if (shot) {
  wireMenu(() => {}, () => {});
  runShot(shot);
} else {
  menuEl.classList.add('visible');
  runGame();
}
