import { RINK } from './config.js';
import { createRock, launchRock } from './physics.js';

export function distanceToButton(rock) {
  return Math.hypot(rock.x, rock.y - RINK.teeY);
}

export function isInHouse(rock) {
  return Boolean(rock.inPlay && !rock.removed && distanceToButton(rock) <= RINK.rings.twelve + RINK.rockRadius);
}

/** Standard scoring: one point per rock closer to the button than the opponent's nearest rock. */
export function scoreEnd(rocks) {
  const candidates = rocks
    .filter((r) => isInHouse(r))
    .map((r) => ({ rock: r, dist: distanceToButton(r) }))
    .sort((a, b) => a.dist - b.dist || a.rock.id - b.rock.id);
  if (candidates.length === 0) {
    return { scoringTeam: null, points: 0, scoredRocks: [], standings: [], nearestOpponentDist: Infinity };
  }
  const scoringTeam = candidates[0].rock.team;
  const opponent = candidates.find((c) => c.rock.team !== scoringTeam);
  const nearestOpponentDist = opponent ? opponent.dist : Infinity;
  const scored = candidates.filter((c) => c.rock.team === scoringTeam && c.dist < nearestOpponentDist - 1e-9);
  const standings = candidates.map((c, index) => ({
    rock: c.rock,
    dist: c.dist,
    position: index + 1,
    scoring: c.rock.team === scoringTeam && c.dist < nearestOpponentDist - 1e-9,
  }));
  return { scoringTeam, points: scored.length, scoredRocks: scored.map((c) => c.rock), standings, nearestOpponentDist };
}

/** Scorer gives up the hammer next end; a blank end keeps hammer unchanged. */
export function nextHammerAfterEnd(currentHammer, scoringTeam, points) {
  return points > 0 && scoringTeam !== null ? 1 - scoringTeam : currentHammer;
}

export function formatEndFraction(currentEnd, totalEnds) {
  return currentEnd > totalEnds ? `${currentEnd} (EE)` : `${currentEnd} / ${totalEnds}`;
}

/** Full match state machine: 8 rocks per team per end, alternating throws, hammer and end history. */
export class CurlingMatch {
  constructor(options = {}) {
    this.totalEnds = options.totalEnds ?? RINK.defaultEnds;
    this.mode = options.mode ?? 'ai';
    this.fgzLimit = options.fgzLimit ?? RINK.freeGuardRocks;
    this.initialHammer = options.hammer ?? 0;
    this.startNewMatch({ hammer: this.initialHammer, totalEnds: this.totalEnds, mode: this.mode });
  }

  startNewMatch({ hammer = this.hammer ?? 0, totalEnds = this.totalEnds, mode = this.mode } = {}) {
    this.totalEnds = totalEnds;
    this.mode = mode;
    this.hammer = hammer;
    this.initialHammer = hammer;
    this.scores = [0, 0];
    this.history = [];
    this.currentEnd = 1;
    this.nextRockId = 1;
    this.matchOver = false;
    this.beginEnd();
  }

  beginEnd() {
    this.rocks = [];
    this.iceTrails = [];
    this.stonesThrown = 0;
    this.teamThrown = [0, 0];
    this.endOver = false;
    this.lastEndResult = null;
    this.phase = 'aiming';
  }

  endScorePreview() {
    return scoreEnd(this.rocks);
  }

  get throwingTeam() {
    return this.stonesThrown % 2 === 0 ? 1 - this.hammer : this.hammer;
  }

  get isHammerShot() {
    return this.stonesThrown === RINK.totalRocksPerEnd - 1;
  }

  rocksRemaining(team) {
    return Math.max(0, RINK.stonesPerTeam - this.teamThrown[team]);
  }

  canDeliver() {
    return !this.endOver && this.stonesThrown < RINK.totalRocksPerEnd && this.phase === 'aiming';
  }

  registerThrow(spec = {}) {
    const team = spec.team ?? this.throwingTeam;
    if (this.rocksRemaining(team) <= 0) throw new Error(`Team ${team} has no stones remaining`);
    const rock = createRock({
      id: this.nextRockId++,
      team,
      x: spec.x ?? 0,
      y: spec.y ?? RINK.hackY,
      turn: spec.turn ?? 1,
      throwNumber: this.stonesThrown + 1,
    });
    launchRock(rock, { angle: spec.angle ?? 0, speed: spec.speed ?? 2.53, turn: spec.turn ?? 1 });
    this.rocks.push(rock);
    this.iceTrails.push({ team: rock.team, points: rock.trail, id: rock.id });
    this.stonesThrown += 1;
    this.teamThrown[team] += 1;
    this.phase = 'traveling';
    return rock;
  }

  completeEnd() {
    if (this.endOver) return this.lastEndResult;
    const result = scoreEnd(this.rocks);
    const nextHammer = nextHammerAfterEnd(this.hammer, result.scoringTeam, result.points);
    const entry = {
      end: this.currentEnd,
      red: result.scoringTeam === 0 ? result.points : 0,
      gold: result.scoringTeam === 1 ? result.points : 0,
      points: result.points,
      scoringTeam: result.scoringTeam,
      blank: result.points === 0,
    };
    this.history.push(entry);
    this.scores[0] += entry.red;
    this.scores[1] += entry.gold;
    this.lastEndResult = {
      ...entry,
      previousHammer: this.hammer,
      nextHammer,
      standings: result.standings,
    };
    this.endOver = true;
    this.matchOver = this.currentEnd >= this.totalEnds && this.scores[0] !== this.scores[1];
    this.phase = 'end-summary';
    return this.lastEndResult;
  }

  advanceAfterEnd() {
    if (!this.endOver || this.matchOver) return false;
    this.hammer = this.lastEndResult.nextHammer;
    this.currentEnd += 1;
    this.beginEnd();
    return true;
  }
}
