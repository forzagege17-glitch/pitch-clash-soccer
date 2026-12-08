// PITCH CLASH — shared constants: pitch geometry, physics tuning, difficulties, kit palettes.
// World units are roughly decimetres: the pitch is 105 m x 68 m drawn at 10 units per metre.

export const VIEW = { width: 1280, height: 720 };
export const STEP = 1 / 60;

export const PITCH = {
  width: 1050,
  height: 680,
  marginX: 95, // canvas room left/right of the pitch for goals and boards
  marginY: 64, // canvas room above/below for stands and boards
  goalWidth: 150,
  goalDepth: 30,
  postRadius: 5,
  boxWidth: 165,
  boxHeight: 400,
  sixYardWidth: 55,
  sixYardHeight: 190,
  penaltySpot: 110,
  centreCircle: 92,
  cornerArc: 14,
};

export const BALL = {
  radius: 7,
  friction: 150, // rolling deceleration, units per second squared
  stopSpeed: 6,
  passSpeed: 400,
  shotMinSpeed: 430,
  shotMaxSpeed: 780,
  dribbleOffset: 16, // how far ahead of its owner the ball rides
  pickupRadius: 17,
  pickupMaxSpeed: 300,
  blockDamping: 0.42,
  postDamping: 0.72,
  spinCurve: 26, // sideways acceleration per unit of spin
  spinDecay: 1.6,
};

export const PLAYER = {
  radius: 11,
  walkSpeed: 152,
  sprintSpeed: 222,
  accel: 900,
  turnRate: 11, // radians per second
  staminaMax: 100,
  staminaDrain: 26, // per second while sprinting
  staminaRegen: 13,
  tackleRange: 27,
  slideRange: 34,
  slideSpeed: 340,
  slideTime: 0.24,
  slideRecovery: 0.55,
  tackleCooldown: 0.7,
};

export const GK = {
  arcDepth: 34, // how far off the line the keeper stands at rest
  catchSpeed: 430, // shots slower than this can be caught
  saveRadius: 15,
  diveSaveRadius: 30,
  diveSpeed: 330,
  holdTime: 1.1, // seconds a keeper holds the ball before distributing
};

export const DIFFICULTIES = {
  amateur: { label: 'Amateur', aiSpeed: 0.86, reaction: 0.3, shotError: 0.16, tackleSkill: 0.45, press: 0.7 },
  pro: { label: 'Pro', aiSpeed: 0.97, reaction: 0.19, shotError: 0.09, tackleSkill: 0.62, press: 0.95 },
  legend: { label: 'Legend', aiSpeed: 1.06, reaction: 0.11, shotError: 0.045, tackleSkill: 0.78, press: 1.2 },
};

export const KITS = [
  { name: 'Azure', shirt: '#2f7fe0', trim: '#eaf3ff', shorts: '#173a63', socks: '#2f7fe0' },
  { name: 'Crimson', shirt: '#d63b3b', trim: '#ffe9e9', shorts: '#5c1717', socks: '#d63b3b' },
  { name: 'Emerald', shirt: '#2fae62', trim: '#eafff2', shorts: '#12402a', socks: '#2fae62' },
  { name: 'Amber', shirt: '#e8a51c', trim: '#fff6e0', shorts: '#4d3405', socks: '#e8a51c' },
  { name: 'Violet', shirt: '#8a5fd6', trim: '#f3ecff', shorts: '#331d5c', socks: '#8a5fd6' },
  { name: 'Ivory', shirt: '#eef1f4', trim: '#2b3440', shorts: '#2b3440', socks: '#eef1f4' },
];

export const TEAM_NAMES = ['AZURE', 'CRIMSON'];
export const TEAM_FULL_NAMES = ['Azure Rovers', 'Crimson United'];

// Fictional squad names shown for scorers and the full-time report.
export const SQUAD_NAMES = [
  ['R. Calloway', 'T. Brenner', 'J. Okafor', 'M. Lindqvist', 'D. Ferreira', 'K. Voss'],
  ['S. Marchetti', 'P. Duvall', 'A. Kone', 'L. Brandt', 'N. Petrov', 'E. Salas'],
];

export const HALF_LENGTHS = [60, 120, 180]; // real seconds per half; the clock shows 45 minutes

export const COLORS = {
  grassLight: '#3f9e4d',
  grassDark: '#378c44',
  grassEdge: '#2c7038',
  line: 'rgba(255,255,255,0.92)',
  skyTop: '#0d1b33',
  skyBottom: '#1d3357',
  standA: '#27355a',
  standB: '#1c2947',
  boardA: '#12233f',
  boardB: '#17325c',
  hudPanel: 'rgba(8,14,26,0.78)',
  hudText: '#f2f6ff',
  accent: '#ffd94d',
};

export const AD_BOARDS = ['PITCH CLASH', 'NOVA SPORTS', 'KICKZ', 'ORBIT ENERGY', 'VOLTA COLA', 'STRIDE', 'PITCH CLASH', 'AERO KIT'];

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
export const angleTo = (ax, ay, bx, by) => Math.atan2(by - ay, bx - ax);
export function angleDelta(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
