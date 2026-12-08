// Keyboard and mouse state for the human player. Movement is WASD or the arrow keys, Shift
// sprints, Space is pass (tap) or a charged shot (hold), X tackles, Q switches player, Esc or P
// pauses. The mouse aims shots: a click strikes the ball toward the pointer.

export const ACTION_PAUSE = 1;
export const ACTION_SWITCH = 2;
export const ACTION_CONFIRM = 4;

const MOVE_KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

export function createInput(canvas, toWorld) {
  const held = new Set();
  let actions = 0;
  let spaceDownAt = 0;
  let spaceReleased = null; // { heldFor } consumed by the match
  let tackleQueued = false;
  let pointer = { x: 0, y: 0, worldX: 0, worldY: 0, inside: false };
  let clickShot = null; // { worldX, worldY } consumed by the match
  let firstGesture = null;

  function noteGesture() {
    if (firstGesture) { const cb = firstGesture; firstGesture = null; cb(); }
  }

  window.addEventListener('keydown', (e) => {
    noteGesture();
    if (MOVE_KEYS[e.code] || e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    held.add(e.code);
    if (e.code === 'Space') spaceDownAt = performance.now();
    if (e.code === 'KeyX') tackleQueued = true;
    if (e.code === 'Escape' || e.code === 'KeyP') actions |= ACTION_PAUSE;
    if (e.code === 'KeyQ' || e.code === 'Tab') { actions |= ACTION_SWITCH; e.preventDefault(); }
    if (e.code === 'Enter') actions |= ACTION_CONFIRM;
  });
  window.addEventListener('keyup', (e) => {
    held.delete(e.code);
    if (e.code === 'Space' && spaceDownAt) {
      spaceReleased = { heldFor: (performance.now() - spaceDownAt) / 1000 };
      spaceDownAt = 0;
    }
  });
  window.addEventListener('blur', () => { held.clear(); spaceDownAt = 0; });

  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    pointer.x = e.clientX - r.left;
    pointer.y = e.clientY - r.top;
    const w = toWorld(pointer.x, pointer.y, r);
    pointer.worldX = w.x; pointer.worldY = w.y;
    pointer.inside = true;
  });
  canvas.addEventListener('pointerdown', (e) => {
    noteGesture();
    const r = canvas.getBoundingClientRect();
    const w = toWorld(e.clientX - r.left, e.clientY - r.top, r);
    clickShot = { worldX: w.x, worldY: w.y };
  });
  canvas.addEventListener('pointerleave', () => { pointer.inside = false; });

  return {
    onFirstGesture(cb) { firstGesture = cb; },
    moveVector() {
      let x = 0, y = 0;
      for (const code of held) {
        const m = MOVE_KEYS[code];
        if (m) { x += m[0]; y += m[1]; }
      }
      const len = Math.hypot(x, y);
      return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
    },
    sprinting() { return held.has('ShiftLeft') || held.has('ShiftRight'); },
    spaceHeld() { return spaceDownAt > 0; },
    spaceCharge() { return spaceDownAt ? Math.min(1, (performance.now() - spaceDownAt) / 650) : 0; },
    takeSpaceRelease() { const r = spaceReleased; spaceReleased = null; return r; },
    takeTackle() { const t = tackleQueued; tackleQueued = false; return t; },
    takeClickShot() { const c = clickShot; clickShot = null; return c; },
    pointer() { return pointer; },
    takeActions() { const a = actions; actions = 0; return a; },
  };
}
