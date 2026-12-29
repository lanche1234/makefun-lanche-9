import { RINK } from './config.js';
import { rockSpeed } from './physics.js';

/** Mark a rock as out of play with a reason and notify any optional event sink. */
export function markRockOutOfPlay(rock, reason, events = null) {
  if (!rock.inPlay) return;
  rock.outX = rock.x;
  rock.outY = rock.y;
  rock.inPlay = false;
  rock.removed = true;
  rock.removeReason = reason;
  rock.vx = 0;
  rock.vy = 0;
  rock.sweeping = 0;
  rock.sweepingOn = false;
  if (events) events.push({ type: 'removed', rock, reason, x: rock.outX, y: rock.outY });
}

/**
 * Resolve granite-on-granite disc collisions with equal masses, restitution and overlap separation.
 * Momentum is conserved along the line of impact; tangential velocity passes through cleanly.
 */
export function resolveRockCollisions(rocks, events = null) {
  const active = rocks.filter((r) => r.inPlay && !r.removed);
  const diameter = RINK.rockRadius * 2;
  for (let pass = 0; pass < 3; pass += 1) {
    for (let i = 0; i < active.length; i += 1) {
      const a = active[i];
      for (let j = i + 1; j < active.length; j += 1) {
        const b = active[j];
        if (Math.abs(b.x - a.x) >= diameter || Math.abs(b.y - a.y) >= diameter) continue;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        if (dist >= diameter) continue;
        if (dist < 1e-7) {
          dx = (i + j) % 2 === 0 ? 0.00001 : 0;
          dy = 0.00001;
          dist = Math.hypot(dx, dy);
        }
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = diameter - dist;
        if (overlap > 0.0004) {
          const correction = (overlap - 0.0002) * 0.5;
          a.x -= nx * correction;
          a.y -= ny * correction;
          b.x += nx * correction;
          b.y += ny * correction;
        }
        const relNormal = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (relNormal < -0.002) {
          const impulse = (-(1 + RINK.restitution) * relNormal) / 2;
          a.vx -= impulse * nx;
          a.vy -= impulse * ny;
          b.vx += impulse * nx;
          b.vy += impulse * ny;
          a.touchedStone = true;
          b.touchedStone = true;
          if (pass === 0 && events) {
            events.push({
              type: 'collision',
              x: (a.x + b.x) * 0.5,
              y: (a.y + b.y) * 0.5,
              impact: -relNormal,
              a,
              b,
            });
          }
        }
      }
    }
  }
}

/** Remove rocks touching side boundaries, wholly beyond the back line, or out of the playing corridor. */
export function updateRockOutOfPlay(rocks, events = null) {
  for (const rock of rocks) {
    if (!rock.inPlay || rock.removed) continue;
    if (Math.abs(rock.x) + RINK.rockRadius > RINK.halfWidth) {
      markRockOutOfPlay(rock, 'sideline', events);
    } else if (rock.y + RINK.rockRadius < RINK.backLineY) {
      markRockOutOfPlay(rock, 'back-line', events);
    } else if (rock.y > RINK.hackY + 2 || rock.y < RINK.backboardY - 2) {
      markRockOutOfPlay(rock, 'out-of-bounds', events);
    }
  }
}

export function violatesHogLine(rock) {
  return Boolean(
    rock.inPlay &&
    !rock.removed &&
    !rock.crossedHog &&
    !rock.touchedStone &&
    rock.y >= RINK.farHogY &&
    rockSpeed(rock) < 0.04,
  );
}

/** A delivered rock that stops short of the far hog line (and hit nothing) is removed from play. */
export function applyHogLineRule(rocks, events = null) {
  const removed = [];
  for (const rock of rocks) {
    if (violatesHogLine(rock)) {
      markRockOutOfPlay(rock, 'hog-line', events);
      removed.push(rock);
    }
  }
  return removed;
}

/** Guard zone: beyond the far hog line and not touching the rings. */
export function isInFreeGuardZoneGeometry(x, y) {
  return y <= RINK.farHogY && Math.hypot(x, y - RINK.teeY) > RINK.rings.twelve + RINK.rockRadius * 0.5;
}

export function isRockInFreeGuardZone(rock) {
  return Boolean(rock.inPlay && !rock.removed && isInFreeGuardZoneGeometry(rock.x, rock.y));
}

export function snapshotRocks(rocks) {
  return rocks.map((r) => ({
    id: r.id,
    team: r.team,
    x: r.x,
    y: r.y,
    handleAngle: r.handleAngle,
    inPlay: r.inPlay,
    removed: r.removed,
    removeReason: r.removeReason,
    crossedHog: r.crossedHog,
    touchedStone: r.touchedStone,
  }));
}

/**
 * Free Guard Zone (five-rock or classic four-rock): removing an opponent guard early in the end
 * restores displaced stones and removes the delivered stone from play.
 */
export function applyFreeGuardZoneRule(beforeSnapshot, rocks, throwerTeam, stonesThrown, fgzLimit = RINK.freeGuardRocks) {
  if (!fgzLimit || stonesThrown > fgzLimit || stonesThrown < 1) return { applied: false, restoredIds: [] };
  const beforeById = new Map(beforeSnapshot.map((r) => [r.id, r]));
  const removedOpponentGuards = [];
  for (const snap of beforeSnapshot) {
    if (snap.team === throwerTeam || !snap.inPlay || !isInFreeGuardZoneGeometry(snap.x, snap.y)) continue;
    const current = rocks.find((r) => r.id === snap.id);
    if (current && (!current.inPlay || current.removed)) removedOpponentGuards.push(snap.id);
  }
  if (removedOpponentGuards.length === 0) return { applied: false, restoredIds: [] };

  for (const rock of rocks) {
    const snap = beforeById.get(rock.id);
    if (snap) {
      rock.x = snap.x;
      rock.y = snap.y;
      rock.vx = 0;
      rock.vy = 0;
      rock.handleAngle = snap.handleAngle;
      rock.inPlay = snap.inPlay;
      rock.removed = snap.removed;
      rock.removeReason = snap.removeReason;
      rock.crossedHog = snap.crossedHog;
      rock.touchedStone = snap.touchedStone;
      rock.sweeping = 0;
      rock.sweepingOn = false;
    } else {
      markRockOutOfPlay(rock, 'free-guard-zone');
    }
  }
  return { applied: true, restoredIds: removedOpponentGuards };
}
