export const TAU = Math.PI * 2;

export const RINK = Object.freeze({
  halfWidth: 2.375,
  teeY: 0,
  hackY: 8.0,
  farHogY: 4.85,
  nearHogY: 9.2,
  backLineY: -1.83,
  backboardY: -2.42,
  rings: Object.freeze({ twelve: 1.8288, eight: 1.2192, four: 0.6096, button: 0.1524 }),
  rockRadius: 0.165,
  baseFriction: 0.33,
  sweepFrictionFactor: 0.6,
  curlStrength: 0.12,
  restitution: 0.88,
  stonesPerTeam: 8,
  totalRocksPerEnd: 16,
  defaultEnds: 8,
  freeGuardRocks: 5,
  maxAimAngle: 0.34,
  minStopSpeed: 0.03,
});

export const WEIGHT_PRESETS = Object.freeze([
  Object.freeze({ id: 'guard', key: '1', name: 'Guard', short: 'GUARD', speed: 1.96, weightTime: 25.4, targetY: 2.4, hint: 'Set a tight guard in front of the house.' }),
  Object.freeze({ id: 'draw', key: '2', name: 'Draw to Button', short: 'DRAW', speed: 2.3, weightTime: 23.1, targetY: 0, hint: 'Draw to the tee with gentle handle turn.' }),
  Object.freeze({ id: 'control', key: '3', name: 'Control Weight', short: 'CONTROL', speed: 2.44, weightTime: 21.4, targetY: -0.95, hint: 'Back-eight draw or soft hit-and-roll.' }),
  Object.freeze({ id: 'hit', key: '4', name: 'Normal Take-out', short: 'HIT', speed: 3.15, weightTime: 16.3, targetY: 0, hint: 'Solid take-out with controlled roll.' }),
  Object.freeze({ id: 'peel', key: '5', name: 'Peel Weight', short: 'PEEL', speed: 4.05, weightTime: 12.7, targetY: 0, hint: 'Heavy peel to clear the house.' }),
]);

export const TEAMS = Object.freeze([
  Object.freeze({ id: 0, name: 'RED', fullName: 'Aurora Reds', handle: '#d9362e', accent: '#ff7468', dark: '#781612', pale: '#ffe7e4' }),
  Object.freeze({ id: 1, name: 'GOLD', fullName: 'Nordlys Golds', handle: '#f0bf24', accent: '#ffe477', dark: '#7d5706', pale: '#fff6d4' }),
]);

export function createSeededRandom(seed = 20261228) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function distance(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

export function angleDifference(target, current) {
  let diff = target - current;
  while (diff > Math.PI) diff -= TAU;
  while (diff < -Math.PI) diff += TAU;
  return diff;
}

export function randomRange(rng, min, max) {
  return min + (max - min) * rng();
}
