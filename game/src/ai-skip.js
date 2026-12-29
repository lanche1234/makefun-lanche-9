import { RINK, WEIGHT_PRESETS, clamp, randomRange } from './config.js';
import { computePreviewPath, createRock, launchRock, rockSpeed, stepRockMotion } from './physics.js';
import {
  applyFreeGuardZoneRule,
  applyHogLineRule,
  isRockInFreeGuardZone,
  resolveRockCollisions,
  snapshotRocks,
  updateRockOutOfPlay,
} from './collisions.js';
import { distanceToButton, isInHouse, scoreEnd } from './rules.js';

/** O(1) sweep judgement: sweep when current weight falls short of target or excessive curl pulls wide. */
export function shouldAutoSweepRock(rock, targetY = RINK.teeY) {
  const speed = rockSpeed(rock);
  if (speed < 0.55 || !rock.inPlay) return false;
  const roughStopY = rock.y - (speed * speed) / (2 * RINK.baseFriction);
  if (roughStopY > targetY + 0.32) return true;
  return Math.abs(rock.x) > 1.25 && rock.y > RINK.rings.twelve;
}

/** Find lateral drift caused by rotation so a delivery can aim along a compensated skip line. */
export function computeCurlCompensatedAngle(targetX, targetY, speed, turn) {
  if (!turn) return Math.atan2(targetX, RINK.hackY - targetY);
  const preview = computePreviewPath({ angle: 0, speed, turn, x: 0, y: RINK.hackY }, 12);
  let driftX = preview.endX;
  for (let i = 1; i < preview.points.length; i += 1) {
    const a = preview.points[i - 1];
    const b = preview.points[i];
    if (b.y <= targetY) {
      const t = Math.abs(b.y - a.y) < 1e-6 ? 0 : (targetY - a.y) / (b.y - a.y);
      driftX = a.x + (b.x - a.x) * clamp(t, 0, 1);
      break;
    }
  }
  const compensatedX = targetX - driftX;
  return Math.atan2(compensatedX, RINK.hackY - targetY);
}

function simulateCandidate(rocks, spec, team, stonesThrownAfter, fgzLimit) {
  const simRocks = rocks
    .filter((r) => r.inPlay && !r.removed)
    .map((r) => ({ ...r, vx: 0, vy: 0, trail: [], sweeping: 0, sweepingOn: false }));
  const before = snapshotRocks(simRocks);
  const candidate = createRock({ id: 99000 + stonesThrownAfter, team, x: 0, y: RINK.hackY, turn: spec.turn });
  launchRock(candidate, spec);
  simRocks.push(candidate);
  const dt = 1 / 60;
  let elapsed = 0;
  while (elapsed < 9.5) {
    let moving = false;
    for (const rock of simRocks) {
      const sweep = rock === candidate ? shouldAutoSweepRock(candidate, spec.targetY ?? RINK.teeY) : false;
      if (stepRockMotion(rock, dt, sweep, false)) moving = true;
    }
    resolveRockCollisions(simRocks, null);
    updateRockOutOfPlay(simRocks, null);
    elapsed += dt;
    if (!moving || elapsed > 0.4 && simRocks.every((r) => !r.inPlay || rockSpeed(r) < RINK.minStopSpeed)) break;
  }
  for (const rock of simRocks) {
    if (rock.inPlay && rockSpeed(rock) < 0.04) {
      rock.vx = 0;
      rock.vy = 0;
    }
  }
  applyHogLineRule(simRocks, null);
  applyFreeGuardZoneRule(before, simRocks, team, stonesThrownAfter, fgzLimit);
  return { simRocks, candidate, before };
}

function evaluateCandidate(simResult, spec, match, team, strategy) {
  const opp = 1 - team;
  const { simRocks, candidate, before } = simResult;
  if (candidate.removed && candidate.removeReason === 'free-guard-zone') return -80;
  if (candidate.removed && candidate.removeReason === 'hog-line') return -60;
  const endScore = scoreEnd(simRocks);
  const mine = endScore.scoringTeam === team ? endScore.points : 0;
  const theirs = endScore.scoringTeam === opp ? endScore.points : 0;
  let utility = mine * 9.5 - theirs * 11;

  let myHouse = 0;
  let theirHouse = 0;
  let myGuards = 0;
  for (const rock of simRocks) {
    if (!rock.inPlay || rock.removed) continue;
    const d = distanceToButton(rock);
    if (isInHouse(rock)) {
      const closeness = Math.max(0, 1.85 - d);
      if (rock.team === team) {
        myHouse += 1;
        utility += 1.4 + closeness * 2.2;
      } else {
        theirHouse += 1;
        utility -= 1.7 + closeness * 2.5;
      }
    } else if (isRockInFreeGuardZone(rock) && rock.y > 1.4) {
      if (rock.team === team) {
        myGuards += 1;
        utility += 1.15 * (strategy.guardBias + 0.6);
      } else {
        utility -= 0.65;
      }
    }
  }
  void myHouse;
  void theirHouse;
  void myGuards;

  const beforeMyHouse = before.filter((r) => r.team === team && isInHouse(r)).length;
  const afterMyHouse = simRocks.filter((r) => r.team === team && isInHouse(r)).length;
  if (afterMyHouse < beforeMyHouse) utility -= (beforeMyHouse - afterMyHouse) * 3.2;

  if (spec.kind === 'takeout') {
    utility += strategy.takeoutBias;
    if (!candidate.removed) utility += 0.9;
  } else if (spec.kind === 'guard') {
    utility += strategy.guardBias;
  } else {
    utility += strategy.drawBias;
    if (candidate.inPlay) {
      const miss = Math.hypot(candidate.x - (spec.aimTargetX ?? 0), candidate.y - (spec.targetY ?? 0));
      utility -= Math.min(4, miss) * 1.3;
    }
  }
  return utility;
}

/** Choose a tactically motivated delivery for the AI skip by simulating draws, guards and take-outs. */
export function chooseSkipShot(match, rng = Math.random, difficulty = 'club') {
  const team = match.throwingTeam;
  const opp = 1 - team;
  const active = match.rocks.filter((r) => r.inPlay && !r.removed);
  const theirHouse = active.filter((r) => r.team === opp && isInHouse(r)).sort((a, b) => distanceToButton(a) - distanceToButton(b));
  const myHouse = active.filter((r) => r.team === team && isInHouse(r)).sort((a, b) => distanceToButton(a) - distanceToButton(b));
  const theirGuards = active.filter((r) => r.team === opp && isRockInFreeGuardZone(r) && r.y > 1.6);
  const scoreDiff = match.scores[team] - match.scores[opp];
  const late = match.currentEnd >= match.totalEnds - 1 || match.stonesThrown >= 11;

  const strategy = {
    takeoutBias: (theirHouse.length > 0 ? 3.2 : 0) + (scoreDiff < 0 ? 2.2 : 0) + (late ? 1.2 : 0) - (match.hammer === team && scoreDiff >= 0 && !late ? 1.2 : 0),
    guardBias: (scoreDiff > 0 && myHouse.length > 0 ? 2.6 : 0.4) + (theirHouse.length === 0 && match.hammer !== team ? 1.4 : 0),
    drawBias: (scoreDiff < 0 ? 2.2 : 0.8) + (myHouse.length === 0 ? 1.3 : 0) + (match.isHammerShot ? 1.5 : 0),
  };
  if (theirGuards.length >= 2 && theirHouse.length > 0) strategy.takeoutBias += 2.5;

  const candidates = [];
  const addCandidate = (kind, label, reason, tx, ty, speed, turn, targetY) => {
    const angle = computeCurlCompensatedAngle(tx, ty, speed, turn);
    candidates.push({ kind, label, reason, angle, speed, turn, presetIndex: presetIndexForSpeed(speed), targetY, aimTargetX: tx });
  };

  const drawTargets = [
    { x: 0, y: 0, label: 'Draw to the button' },
    myHouse[0]
      ? { x: clamp(myHouse[0].x * 0.85, -1.1, 1.1), y: clamp(myHouse[0].y - 0.3, -1.1, 1.2), label: 'Freeze to our shot rock' }
      : { x: 0.28, y: -0.2, label: 'Draw to the four-foot' },
    { x: (team === 0 ? -0.85 : 0.85), y: 0.55, label: 'Wing draw to the rings' },
  ];
  for (const t of drawTargets) {
    for (const turn of [1, -1]) {
      addCandidate('draw', t.label, 'Open sheet — play to the rings for position.', t.x, t.y, WEIGHT_PRESETS[1].speed + (turn > 0 ? 0.02 : -0.02), turn, t.y);
    }
  }

  const guardXs = [0, myHouse[0] ? clamp(myHouse[0].x, -0.9, 0.9) : -0.35];
  guardXs.forEach((gx, idx) => {
    addCandidate('guard', 'Tight centre guard', 'Protect our position and force a difficult angle.', gx, 3.25, WEIGHT_PRESETS[0].speed, idx % 2 === 0 ? 1 : -1, 3.25);
  });

  const hitTargets = theirHouse.slice(0, 3);
  for (const target of hitTargets) {
    for (const speed of [3.05, 3.4, 3.95]) {
      const turn = target.x >= 0 ? -1 : 1;
      const tx = target.x * 0.985;
      const label = speed > 4 ? 'Peel the shot rock' : 'Take out opponent rock';
      addCandidate('takeout', label, `Remove ${team === 0 ? 'Gold' : 'Red'} rock ${target.id} and clear scoring position.`, tx, target.y, speed, turn, target.y);
    }
  }

  let best = null;
  let bestScore = -Infinity;
  for (const spec of candidates) {
    const sim = simulateCandidate(active, spec, team, match.stonesThrown + 1, match.fgzLimit);
    const score = evaluateCandidate(sim, spec, match, team, strategy);
    if (score > bestScore) {
      bestScore = score;
      best = spec;
    }
  }

  if (!best) {
    best = { angle: 0, speed: WEIGHT_PRESETS[1].speed, turn: 1, kind: 'draw', label: 'Draw to button', reason: 'Play a safe draw.', presetIndex: 1, targetY: 0 };
  }
  const skillNoise = difficulty === 'championship' ? 0.0022 : 0.0048;
  best.angle = clamp(best.angle + randomRange(rng, -skillNoise, skillNoise), -RINK.maxAimAngle, RINK.maxAimAngle);
  best.speed *= 1 + randomRange(rng, -0.008, 0.008);
  best.summary = `${best.label} · ${best.turn > 0 ? 'CW' : 'CCW'} handle`;
  return best;
}

export function presetIndexForSpeed(speed) {
  let best = 0;
  for (let i = 1; i < WEIGHT_PRESETS.length; i += 1) {
    if (Math.abs(WEIGHT_PRESETS[i].speed - speed) < Math.abs(WEIGHT_PRESETS[best].speed - speed)) best = i;
  }
  return best;
}

export function describeHouseSituation(match) {
  const active = match.rocks.filter((r) => r.inPlay && !r.removed);
  const houseRocks = active.filter((r) => isInHouse(r)).sort((a, b) => distanceToButton(a) - distanceToButton(b));
  const guards = active.filter((r) => isRockInFreeGuardZone(r) && r.y > 1.5);
  if (houseRocks.length === 0) {
    return { headline: guards.length ? 'House open · guards on ice' : 'House open · centre line clear', detail: guards.length ? 'Play through the port or widen the guard with draw weight.' : 'A clean draw to the button sets up hammer and control.' };
  }
  const owner = houseRocks[0].team === 0 ? 'Red' : 'Gold';
  return {
    headline: `${owner} lies shot rock (${houseRocks[0].x.toFixed(2)}, ${houseRocks[0].y.toFixed(2)})`,
    detail: `${houseRocks.length} in the house · ${guards.length} guards in play. ${match.hammer === 0 ? 'Red' : 'Gold'} holds last-stone hammer.`,
  };
}
