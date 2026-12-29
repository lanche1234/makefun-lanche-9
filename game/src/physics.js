import { RINK, clamp } from './config.js';

/**
 * Create a granite curling rock with linear velocity, handle turn and an ice brush-trail buffer.
 * Turn convention: +1 clockwise handle (curls right in travel direction), -1 counterclockwise, 0 straight.
 */
export function createRock({ id = 1, team = 0, x = 0, y = RINK.hackY, turn = 1, throwNumber = 1 } = {}) {
  return {
    id,
    team,
    x,
    y,
    vx: 0,
    vy: 0,
    turn,
    angularVelocity: 0,
    handleAngle: (id * 1.91) % 6.283,
    sweeping: 0,
    sweepingOn: false,
    inPlay: true,
    removed: false,
    removeReason: '',
    crossedHog: y < RINK.farHogY,
    touchedStone: false,
    travelDistance: 0,
    throwNumber,
    trail: [{ x, y, s: 0 }],
  };
}

/** Launch a rock from the hack toward the house; angle 0 is straight up-sheet (negative y). */
export function launchRock(rock, { angle = 0, speed = 2.53, turn = 1 } = {}) {
  rock.turn = turn;
  rock.vx = Math.sin(angle) * speed;
  rock.vy = -Math.cos(angle) * speed;
  rock.angularVelocity = turn * (3.4 + speed * 0.55);
  rock.inPlay = true;
  rock.removed = false;
  rock.removeReason = '';
  rock.crossedHog = rock.y < RINK.farHogY;
  rock.touchedStone = false;
  rock.trail = [{ x: rock.x, y: rock.y, s: 0 }];
  return rock;
}

export function rockSpeed(rock) {
  return Math.hypot(rock.vx, rock.vy);
}

/**
 * Advance one rock by dt seconds using kinetic sliding friction, handle-dependent curl and sweeping.
 * Sweeping lowers friction so the rock carries further and damps curl so it holds a straighter line.
 */
export function stepRockMotion(rock, dt, sweepCommand = rock.sweepingOn, recordTrail = true) {
  if (!rock.inPlay || rock.removed) return false;
  rock.sweeping += ((sweepCommand ? 1 : 0) - rock.sweeping) * Math.min(1, dt * 11);
  const speed = Math.hypot(rock.vx, rock.vy);
  if (speed <= RINK.minStopSpeed) {
    rock.vx = 0;
    rock.vy = 0;
    rock.angularVelocity = 0;
    return false;
  }

  const frictionDecel = RINK.baseFriction * (1 - (1 - RINK.sweepFrictionFactor) * rock.sweeping);
  const nextSpeed = Math.max(0, speed - frictionDecel * dt);
  const scale = nextSpeed / speed;
  rock.vx *= scale;
  rock.vy *= scale;

  if (nextSpeed > 0.025) {
    const perpX = -rock.vy / nextSpeed;
    const perpY = rock.vx / nextSpeed;
    const lowSpeedHook = clamp(0.35 + (3.2 - nextSpeed) * 0.25, 0.25, 1.2);
    const curlAccel = RINK.curlStrength * rock.turn * lowSpeedHook * (1 - 0.82 * rock.sweeping);
    rock.vx += perpX * curlAccel * dt;
    rock.vy += perpY * curlAccel * dt;
    rock.x += rock.vx * dt;
    rock.y += rock.vy * dt;
    rock.travelDistance += nextSpeed * dt;
    rock.handleAngle = (rock.handleAngle + rock.angularVelocity * dt) % (Math.PI * 2);
    rock.angularVelocity *= Math.exp(-0.3 * dt);
  } else {
    rock.vx = 0;
    rock.vy = 0;
  }

  if (rock.y < RINK.farHogY) rock.crossedHog = true;
  if (recordTrail && rock.trail.length < 1200) {
    const last = rock.trail[rock.trail.length - 1];
    if (Math.hypot(rock.x - last.x, rock.y - last.y) >= 0.045 || ((rock.sweeping > 0.4) !== (last.s > 0.4))) {
      rock.trail.push({ x: rock.x, y: rock.y, s: rock.sweeping });
    }
  }
  return rock.vx !== 0 || rock.vy !== 0;
}

/** Simulate a proposed delivery from the hack with and without continuous sweeping for aiming arcs. */
export function computePreviewPath({ angle = 0, speed = 2.53, turn = 1, x = 0, y = RINK.hackY, sweeping = false } = {}, maxSeconds = 14) {
  const rock = createRock({ id: 0, team: 0, x, y, turn });
  launchRock(rock, { angle, speed, turn });
  const dt = 1 / 60;
  const points = [{ x: rock.x, y: rock.y }];
  let elapsed = 0;
  while (elapsed < maxSeconds && stepRockMotion(rock, dt, sweeping, false)) {
    elapsed += dt;
    points.push({ x: rock.x, y: rock.y });
    if (Math.abs(rock.x) > RINK.halfWidth + 0.3 || rock.y < RINK.backboardY - 0.5) break;
  }
  return { points, endX: rock.x, endY: rock.y, travelTime: elapsed };
}

/** Estimate where a rock already in motion will stop under a given sweep decision. */
export function estimateRockTravel(rock, sweeping = false) {
  const ghost = {
    ...rock,
    vx: rock.vx,
    vy: rock.vy,
    trail: [],
  };
  const dt = 1 / 60;
  let elapsed = 0;
  while (elapsed < 14 && stepRockMotion(ghost, dt, sweeping, false)) {
    elapsed += dt;
  }
  return { x: ghost.x, y: ghost.y, time: elapsed, distance: Math.hypot(ghost.x - rock.x, ghost.y - rock.y) };
}

/** Map an initial launch speed to a human-readable weight label and hog-to-hog time equivalent. */
export function describeShotWeight(speed) {
  const safe = Math.max(0.4, speed);
  if (safe < 2.1) return { label: 'Guard', seconds: 25.4 * (1.96 / safe) };
  if (safe < 2.36) return { label: 'Draw', seconds: 23.1 * (2.3 / safe) };
  if (safe < 2.76) return { label: 'Control', seconds: 21.4 * (2.44 / safe) };
  if (safe < 3.6) return { label: 'Normal Hit', seconds: 16.3 * (3.15 / safe) };
  return { label: 'Peel / Heavy', seconds: 12.7 * (4.05 / safe) };
}
