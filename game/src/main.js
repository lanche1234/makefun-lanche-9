import { RINK, TEAMS, WEIGHT_PRESETS, clamp, createSeededRandom } from './config.js';
import { createRock, describeShotWeight, launchRock, rockSpeed, stepRockMotion } from './physics.js';
import {
  applyFreeGuardZoneRule,
  applyHogLineRule,
  resolveRockCollisions,
  snapshotRocks,
  updateRockOutOfPlay,
} from './collisions.js';
import { CurlingMatch, scoreEnd } from './rules.js';
import { chooseSkipShot, describeHouseSituation, shouldAutoSweepRock } from './ai-skip.js';
import { SheetRenderer } from './sheet-renderer.js';
import { HudScoreboard, hitTestHudButtons } from './hud-scoreboard.js';
import { CurlingInput, RinkAudio } from './input-controls.js';

export const FIXED_STEP = 1 / 120;
const CAMERA_MODES = ['classic', 'close', 'follow'];

/** Build a smooth quadratic brush trail ending tangent to the stone's current travel direction. */
function buildTangentBrushTrail(startX, startY, endX, endY, dirX, dirY, sweepAfterT = 0.32, ctrlReach = 3.4) {
  const len = Math.hypot(dirX, dirY) || 1;
  const ux = dirX / len;
  const uy = dirY / len;
  const ctrlX = endX - ux * ctrlReach;
  const ctrlY = endY - uy * ctrlReach;
  const points = [];
  const steps = 96;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const omt = 1 - t;
    points.push({
      x: omt * omt * startX + 2 * omt * t * ctrlX + t * t * endX,
      y: omt * omt * startY + 2 * omt * t * ctrlY + t * t * endY,
      s: t >= sweepAfterT ? 0.95 : 0.05,
    });
  }
  return points;
}

function placeRestingStone(match, team, x, y, turn = 1, handleSeed = null) {
  const rock = createRock({ id: match.nextRockId++, team, x, y, turn });
  rock.handleAngle = handleSeed ?? (x * 3.7 + y * 5.1) % (Math.PI * 2);
  rock.crossedHog = y < RINK.farHogY;
  rock.vx = 0;
  rock.vy = 0;
  match.rocks.push(rock);
  return rock;
}

function addTrailToRestingStone(match, team, rock, turnBias = 1) {
  const bendX = rock.x - turnBias * 0.85;
  const points = buildTangentBrushTrail(0, RINK.hackY, rock.x, rock.y, rock.x - bendX, -2.6, 0.36, 2.5);
  match.iceTrails.push({ team, points, id: rock.id });
}

function historyEntry(end, red, gold) {
  return {
    end,
    red,
    gold,
    scoringTeam: red > 0 ? 0 : gold > 0 ? 1 : null,
    blank: red + gold === 0,
  };
}

/**
 * Deterministic, photogenic scenes for ?shot=1..4. Simulation is gently frozen with rocks in motion,
 * active sweepers, frosted brush trails and authentic scoreboard states so browser captures never drift.
 */
export function stageScreenshotScene(shotNumber) {
  const n = clamp(Number.parseInt(shotNumber, 10) || 1, 1, 4);
  const match = new CurlingMatch({ totalEnds: 8, hammer: 1, mode: n === 3 || n === 4 ? 'ai' : 'hotseat', fgzLimit: 5 });
  const scene = {
    match,
    shotNumber: n,
    frozen: true,
    renderClock: 2.35 + n * 0.37,
    sceneSeed: 101 + n * 37,
    forceSweepers: false,
    aimLocked: n === 3,
    iceBadges: [],
    helpOpen: false,
    cameraMode: n === 2 ? 'close' : 'classic',
    weightIndex: 1,
    fineWeight: 1,
    turn: 1,
    aimAngle: 0,
    autoSweep: false,
    sweepLatch: false,
    isSweepActive: false,
    skipBubble: 'Skip: hold the broom line',
    shotCallTitle: '',
    shotCallBody: '',
    activeRock: null,
    statusShort: 'IN FLIGHT',
  };

  if (n === 1) {
    // End 4 of 8, Red 3 Gold 2, Gold holds hammer; Gold's 6th rock is in motion heading into the house.
    match.initialHammer = 0;
    match.currentEnd = 4;
    match.scores = [3, 2];
    match.history = [historyEntry(1, 2, 0), historyEntry(2, 0, 2), historyEntry(3, 1, 0)];
    match.hammer = 1;
    match.stonesThrown = 12;
    match.teamThrown = [6, 6];
    match.phase = 'traveling';

    const placed = [
      [0, 0.16, 0.2],
      [1, -0.24, -0.34],
      [0, 0.56, -0.46],
      [1, -0.74, 0.44],
      [0, -0.38, 0.98],
      [1, 0.2, 1.08],
      [1, 0.88, 3.15],
      [0, -1.18, 3.48],
      [0, 1.32, 2.35],
    ];
    for (const [team, x, y] of placed) {
      const r = placeRestingStone(match, team, x, y, x >= 0 ? -1 : 1);
      addTrailToRestingStone(match, team, r, team === 0 ? 1 : -1);
    }

    const active = createRock({ id: match.nextRockId++, team: 1, x: -0.42, y: 1.48, turn: 1, throwNumber: 12 });
    const dirX = 0.24;
    const dirY = -0.97;
    active.vx = dirX * 2.08;
    active.vy = dirY * 2.08;
    active.sweeping = 1;
    active.sweepingOn = true;
    active.handleAngle = 0.95;
    active.trail = buildTangentBrushTrail(0, RINK.hackY, active.x, active.y, dirX, dirY, 0.26, 3.8);
    match.rocks.push(active);
    match.iceTrails.push({ team: 1, points: active.trail, id: active.id });
    scene.activeRock = active;
    scene.isSweepActive = true;
    scene.weightIndex = 1;
    scene.turn = 1;
    scene.fineWeight = 1;
    scene.deliveredSpeed = 2.3;
    scene.skipBubble = 'HURRY HARD! Line’s good!';
    scene.shotCallTitle = 'Draw through the port';
    scene.shotCallBody = 'Gold draws into the four-foot behind its centre guard. Sweepers carrying the line.';
    scene.iceBadges.push({ text: 'BRUSH TRAIL · CARRYING', x: -1.3, y: 4.45, color: '#dff8ff', border: '#4dc9f5', bg: 'rgba(13,48,72,0.92)' });
  } else if (n === 2) {
    // Close-up heavy take-out just after impact: rocks separating, real collision transfer.
    match.initialHammer = 0;
    match.currentEnd = 6;
    match.scores = [2, 4];
    match.history = [historyEntry(1, 2, 0), historyEntry(2, 0, 1), historyEntry(3, 0, 2), historyEntry(4, 0, 1), historyEntry(5, 0, 0)];
    match.hammer = 0;
    match.stonesThrown = 14;
    match.teamThrown = [7, 7];
    match.phase = 'traveling';

    const guards = [[-0.85, 3.2, 0], [1.15, 2.75, 1]];
    for (const [x, y, team] of guards) {
      const r = placeRestingStone(match, team, x, y, team ? -1 : 1);
      addTrailToRestingStone(match, team, r, team ? -1 : 1);
    }
    const houseRocks = [
      [1, -0.78, -0.22],
      [0, 0.78, -0.45],
      [1, -1.05, 0.62],
      [0, 1.18, 0.55],
      [1, -0.22, 1.15],
      [0, -1.15, -0.85],
    ];
    for (const [team, x, y] of houseRocks) {
      const r = placeRestingStone(match, team, x, y, team ? -1 : 1);
      if (team === 1 && x < -0.5) addTrailToRestingStone(match, team, r, 1);
    }

    const shooter = createRock({ id: match.nextRockId++, team: 0, x: 0.21, y: 0.43, turn: 1, throwNumber: 14 });
    launchRock(shooter, { angle: 0.1, speed: 3.05, turn: 1 });
    shooter.vx = -0.4;
    shooter.vy = -1.2;
    shooter.sweeping = 0.85;
    shooter.sweepingOn = false;
    shooter.handleAngle = 2.2;
    shooter.trail = buildTangentBrushTrail(0, RINK.hackY, shooter.x, shooter.y, -0.4, -1.2, 0.2, 2.6);
    match.rocks.push(shooter);
    match.iceTrails.push({ team: 0, points: shooter.trail, id: shooter.id });
    const targetRock = placeRestingStone(match, 1, -0.02, 0.12, -1, 1.8);
    targetRock.vx = -1.6;
    targetRock.vy = -0.5;
    void targetRock;

    scene.activeRock = shooter;
    scene.isSweepActive = true;
    scene.forceSweepers = true;
    scene.weightIndex = 3;
    scene.turn = 1;
    scene.fineWeight = 1;
    scene.deliveredSpeed = 3.15;
    scene.skipBubble = 'Clean hit! Roll to centre';
    scene.shotCallTitle = 'Normal take-out · 3.15 m/s';
    scene.shotCallBody = 'Heavy weight delivered on a clockwise turn. Rock contact clears the four-foot.';
    scene.iceBadges.push({ text: 'CRACK! TAKE-OUT CONTACT', x: 0.05, y: -0.65, color: '#fff3b0', border: '#f4c430', bg: 'rgba(50,32,10,0.92)' });
  } else if (n === 3) {
    // Final end, tied 4–4, Red has last-rock hammer with 15 stones thrown. Aiming preview threads the house.
    match.initialHammer = 0;
    match.currentEnd = 8;
    match.scores = [4, 4];
    match.history = [historyEntry(1, 2, 0), historyEntry(2, 0, 2), historyEntry(3, 1, 0), historyEntry(4, 0, 1), historyEntry(5, 1, 0), historyEntry(6, 0, 1), historyEntry(7, 0, 0)];
    match.hammer = 0;
    match.stonesThrown = 15;
    match.teamThrown = [7, 8];
    match.phase = 'aiming';
    match.endOver = false;

    const packed = [
      [0, -0.22, -0.12],
      [1, 0.18, 0.22],
      [0, -0.52, 0.36],
      [1, -0.15, 0.62],
      [0, 0.38, -0.42],
      [1, -0.66, -0.34],
      [0, 0.88, 0.18],
      [1, -1.12, 0.22],
      [0, 0.12, -1.02],
      [1, 1.18, -0.55],
      [0, -0.75, 1.06],
      [1, 0.05, 2.85],
      [1, 1.18, 3.65],
    ];
    packed.forEach(([team, x, y], idx) => {
      const r = placeRestingStone(match, team, x, y, idx % 2 ? -1 : 1);
      if (idx === 3 || idx === 8 || idx === 11) addTrailToRestingStone(match, team, r, team ? -1 : 1);
    });

    // Verified collision-free port through the packed house landing as a scoring draw.
    scene.weightIndex = 1;
    scene.turn = -1;
    scene.fineWeight = 0.988;
    scene.aimAngle = 0.20709;
    scene.shotCallTitle = 'LAST ROCK · Draw to win';
    scene.shotCallBody = 'Tied 4–4 in end 8 with hammer. Draw through the port to lie shot rock and win 5–4.';
    scene.skipBubble = 'Last rock! Draw to win';
    scene.iceBadges.push({ text: 'HAMMER ROCK #16 · SCORING PORT', x: 0.2, y: 4.25, color: '#ffe680', border: '#f4c430', bg: 'rgba(18,34,54,0.92)' });
  } else {
    // End-of-end scoring: Red scores 3 in end 4 (total 5–3). Real stones and trails stay on the sheet.
    match.initialHammer = 0;
    match.currentEnd = 4;
    match.hammer = 0;
    match.phase = 'end-summary';
    match.endOver = true;

    const finishSpots = [
      [0, 0.08, -0.08],
      [0, -0.26, 0.34],
      [0, 0.38, 0.42],
      [1, -0.64, -0.38],
      [1, 0.72, -0.62],
      [0, -0.95, 0.75],
      [1, 0.18, 2.95],
      [0, -1.1, 3.45],
      [1, 0.95, 0.95],
    ];
    const stones = finishSpots.map(([team, x, y], i) => {
      const r = placeRestingStone(match, team, x, y, i % 2 ? -1 : 1);
      if (i < 6) addTrailToRestingStone(match, team, r, team ? -1 : 1);
      return r;
    });
    void stones;
    const sc = scoreEnd(match.rocks);
    const points = sc.points;
    match.history = [historyEntry(1, 2, 0), historyEntry(2, 0, 3), historyEntry(3, 0, 0)];
    match.history.push(historyEntry(4, sc.scoringTeam === 0 ? points : 0, sc.scoringTeam === 1 ? points : 0));
    match.scores = [0, 0];
    for (const row of match.history) {
      match.scores[0] += row.red;
      match.scores[1] += row.gold;
    }
    match.stonesThrown = 16;
    match.teamThrown = [8, 8];
    match.lastEndResult = {
      end: 4,
      red: sc.scoringTeam === 0 ? points : 0,
      gold: sc.scoringTeam === 1 ? points : 0,
      scoringTeam: sc.scoringTeam,
      points,
      blank: points === 0,
      previousHammer: 0,
      nextHammer: points > 0 && sc.scoringTeam !== null ? 1 - sc.scoringTeam : 0,
      standings: sc.standings,
    };
    scene.weightIndex = 1;
    scene.turn = -1;
    scene.shotCallTitle = 'End 4 scoring';
    scene.shotCallBody = 'Measure stones against the button to count scoring rocks.';
  }
  return scene;
}

/** Main interactive controller wiring physics, rules, AI skip, input, HUD and canvas rendering. */
export class RocklineGame {
  constructor() {
    this.canvas = document.getElementById('game');
    this.statusEl = document.getElementById('status');
    this.renderer = new SheetRenderer(this.canvas);
    this.hud = new HudScoreboard();
    this.audio = new RinkAudio();
    this.rng = createSeededRandom(20261229);
    this.frozen = false;
    this.sceneData = null;
    this.helpOpen = false;
    this.muted = false;
    this.autoSweep = false;
    this.sweepLatch = false;
    this.draggingSlider = false;
    this.simSpeed = 1.6;
    this.paceOptions = [1.6, 2.5, 4.0];
    this.fgzOptions = [5, 4, 0];
    this.totalEndsSetting = 8;
    this.modeSetting = 'ai';
    this.accumulator = 0;
    this.renderClock = 0;
    this.toast = '';
    this.toastTimer = 0;
    this.iceBadges = [];
    this.lastFrameMs = 0;

    const params = new URLSearchParams(window.location.search);
    const shotParam = params.get('shot');
    if (shotParam) {
      this.applyShotScene(shotParam);
    } else {
      this.startNewMatch({ totalEnds: 8, mode: 'ai', hammer: 1 });
    }

    this.input = new CurlingInput(this.canvas, {
      toStage: (x, y) => this.renderer.toStage(x, y),
      onFirstGesture: () => this.audio.unlock(),
      onPointerMove: (x, y) => this.handlePointerMove(x, y),
      onPointerDown: (x, y) => this.handlePointerDown(x, y),
      onPointerUp: () => { this.draggingSlider = false; },
      onKeyDown: (key, code) => this.handleKeyDown(key, code),
    });

    this.lastFrameMs = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  }

  announce(text) {
    if (this.statusEl) this.statusEl.textContent = text;
  }

  applyShotScene(shotNumber) {
    this.sceneData = stageScreenshotScene(shotNumber);
    this.match = this.sceneData.match;
    this.frozen = true;
    this.helpOpen = false;
    this.cameraModeName = this.sceneData.cameraMode;
    this.renderer.setCameraMode(this.cameraModeName);
    this.renderClock = this.sceneData.renderClock;
    this.weightIndex = this.sceneData.weightIndex;
    this.fineWeight = this.sceneData.fineWeight;
    this.turn = this.sceneData.turn;
    this.aimAngle = this.sceneData.aimAngle;
    this.autoSweep = Boolean(this.sceneData.autoSweep);
    this.toast = `Scene ${this.sceneData.shotNumber} · deterministic rink view`;
    this.toastTimer = 0;
  }

  startNewMatch({ totalEnds = this.totalEndsSetting, mode = this.modeSetting, hammer = null } = {}) {
    this.totalEndsSetting = totalEnds;
    this.modeSetting = mode;
    const h = hammer ?? (this.rng() < 0.5 ? 0 : 1);
    this.match = new CurlingMatch({ totalEnds, mode, hammer: h, fgzLimit: 5 });
    this.weightIndex = 1;
    this.fineWeight = 1;
    this.turn = 1;
    this.aimAngle = 0.03;
    this.activeRock = null;
    this.shotSpec = null;
    this.shotThrower = 0;
    this.beforeShotSnapshot = [];
    this.shotElapsed = 0;
    this.aiPlan = null;
    this.aiThinkTimer = 1.2;
    this.aiDeliverTimer = 0;
    this.sweepLatch = false;
    this.iceBadges = [];
    this.renderer.particles = [];
    this.renderer.impactRings = [];
    this.renderer.shake = 0;
    this.renderer.setCameraMode('classic');
    this.currentShotLabel = 'Draw to Button';
    this.currentShotReason = 'Aim for the tee with draw weight and gentle handle turn.';
    this.toast = `${TEAMS[h].name} holds hammer — ${TEAMS[1 - h].name} throws first`;
    this.toastTimer = 4;
    this.announce(`New match. ${totalEnds} ends. ${TEAMS[h].name} has the hammer.`);
  }

  get isAiTurn() {
    return !this.frozen && this.modeSetting === 'ai' && this.match.throwingTeam === 1 && this.match.phase !== 'end-summary';
  }

  get aimSpec() {
    const preset = WEIGHT_PRESETS[this.weightIndex] ?? WEIGHT_PRESETS[1];
    return { angle: this.aimAngle, speed: preset.speed * this.fineWeight, turn: this.turn, label: preset.name, targetY: preset.targetY };
  }

  get aimRock() {
    const preset = WEIGHT_PRESETS[this.weightIndex] ?? WEIGHT_PRESETS[1];
    return {
      id: 999,
      team: this.match.throwingTeam,
      x: 0,
      y: RINK.hackY,
      handleAngle: this.aimAngle * 3 + preset.key.charCodeAt(0) * 0.3,
      vx: 0,
      vy: 0,
      turn: this.turn,
      inPlay: true,
      sweeping: 0,
    };
  }

  frame(nowMs) {
    const realDt = clamp((nowMs - this.lastFrameMs) / 1000, 0, 0.05);
    this.lastFrameMs = nowMs;
    if (!this.frozen) {
      this.renderClock += realDt;
      this.updateInteractive(realDt);
    }
    const view = this.buildView(realDt);
    this.renderer.draw(view);
    const ctx = this.renderer.ctx;
    ctx.save();
    ctx.translate(this.renderer.offsetX, this.renderer.offsetY);
    ctx.scale(this.renderer.fitScale, this.renderer.fitScale);
    this.hudButtons = this.hud.draw(ctx, view);
    ctx.restore();

    if (this.frozen) {
      this.shotPaintCount = (this.shotPaintCount || 0) + 1;
      if (this.shotPaintCount >= 2) window.__shotReady = true;
      requestAnimationFrame((t) => this.frame(t));
      return;
    }
    requestAnimationFrame((t) => this.frame(t));
  }

  updateInteractive(dt) {
    this.toastTimer = Math.max(0, this.toastTimer - dt);
    if (this.helpOpen) return;

    if (this.match.phase === 'aiming' && this.isAiTurn) {
      if (!this.aiPlan) {
        this.aiThinkTimer -= dt;
        if (this.aiThinkTimer <= 0) {
          const plan = chooseSkipShot(this.match, this.rng, 'club');
          this.aiPlan = plan;
          this.weightIndex = plan.presetIndex;
          this.turn = plan.turn;
          this.fineWeight = clamp(plan.speed / WEIGHT_PRESETS[plan.presetIndex].speed, 0.86, 1.14);
          this.aimAngle = plan.angle;
          this.aiDeliverTimer = 0.95;
          this.currentShotLabel = plan.label;
          this.currentShotReason = plan.reason;
          this.announce(`AI skip calls ${plan.label}.`);
        }
      } else {
        this.aiDeliverTimer -= dt;
        if (this.aiDeliverTimer <= 0) {
          const plan = this.aiPlan;
          this.deliverShot({
            angle: plan.angle,
            speed: plan.speed,
            turn: plan.turn,
            targetY: plan.targetY,
            label: plan.label,
            reason: plan.reason,
          });
        }
      }
    }

    if (this.draggingSlider) {
      // Pointer position in logical stage coordinates via last known hover.
      const sx = this.input.pointerX;
      this.fineWeight = clamp(0.86 + ((sx - 850) / 180) * 0.28, 0.86, 1.14);
    }

    this.accumulator += dt * this.simSpeed;
    let guard = 0;
    while (this.accumulator >= FIXED_STEP && guard < 36) {
      this.stepPhysics(FIXED_STEP);
      this.accumulator -= FIXED_STEP;
      guard += 1;
    }
  }

  stepPhysics(dt) {
    if (this.match.phase !== 'traveling' || !this.activeRock) return;
    this.shotElapsed += dt;
    const rock = this.activeRock;
    const humanControlled = !(this.modeSetting === 'ai' && rock.team === 1);
    let sweep = false;
    if (humanControlled) {
      sweep = Boolean(this.input.isSweepRequested() || this.sweepLatch || (this.autoSweep && shouldAutoSweepRock(rock, this.shotSpec?.targetY ?? 0)));
    } else {
      sweep = shouldAutoSweepRock(rock, this.shotSpec?.targetY ?? RINK.teeY);
    }
    rock.sweepingOn = sweep;
    if (sweep && rockSpeed(rock) > 0.4) this.audio.playSweepSound();

    for (const r of this.match.rocks) {
      stepRockMotion(r, dt, r === rock ? r.sweepingOn : false, true);
    }

    const collisions = [];
    resolveRockCollisions(this.match.rocks, collisions);
    for (const c of collisions) {
      if (c.impact < 0.2) continue;
      this.renderer.emitImpact(c.x, c.y, c.impact);
      this.audio.playClink(c.impact);
      this.iceBadges.push({
        x: c.x,
        y: c.y - 0.25,
        text: c.impact > 2.1 ? 'CRACK! TAKE-OUT!' : 'ROCK CONTACT',
        color: '#ffe680',
        life: 1.2,
        border: '#f4c430',
      });
    }

    const removals = [];
    updateRockOutOfPlay(this.match.rocks, removals);
    for (const e of removals) {
      this.renderer.emitRemoval(e.x, e.y);
      this.iceBadges.push({ x: Math.max(-1.5, Math.min(1.5, e.x)), y: Math.max(-1.5, Math.min(3.5, e.y)), text: 'OUT OF PLAY', color: '#ffd7d2', life: 1.1 });
    }

    for (const b of this.iceBadges) b.life -= dt;
    this.iceBadges = this.iceBadges.filter((b) => b.life > 0);

    const moving = this.match.rocks.some((r) => r.inPlay && rockSpeed(r) > 0);
    if (!moving && this.shotElapsed > 0.35) this.finishDeliveredShot();
  }

  finishDeliveredShot() {
    const match = this.match;
    const hogRemoved = applyHogLineRule(match.rocks, []);
    if (hogRemoved.length) {
      this.toast = 'Hogged stone removed — failed to reach the far hog line';
      this.toastTimer = 3.2;
    }
    const fgz = applyFreeGuardZoneRule(this.beforeShotSnapshot, match.rocks, this.shotThrower, match.stonesThrown, match.fgzLimit);
    if (fgz.applied) {
      match.iceTrails = match.iceTrails.filter((t) => t.id !== this.lastDeliveredRockId);
      this.toast = 'FREE GUARD ZONE! Guard restored and delivered rock removed';
      this.toastTimer = 4;
      this.iceBadges.push({ x: 0, y: 3.1, text: 'FREE GUARD ZONE · SHOT REMOVED', color: '#ffffff', life: 2.8, bg: 'rgba(165,35,30,0.95)' });
    }
    if (this.activeRock) this.activeRock.sweepingOn = false;
    this.activeRock = null;
    this.sweepLatch = false;
    this.iceBadges = [];

    if (match.stonesThrown >= RINK.totalRocksPerEnd || (match.rocksRemaining(0) === 0 && match.rocksRemaining(1) === 0)) {
      const result = match.completeEnd();
      this.audio.playEndHorn();
      const msg = result.blank
        ? `End ${result.end} is blank. ${TEAMS[result.nextHammer].name} keeps hammer.`
        : `${TEAMS[result.scoringTeam].name} scores ${result.points} in end ${result.end}. Hammer goes to ${TEAMS[result.nextHammer].name}.`;
      this.announce(msg);
      this.toast = msg;
      this.toastTimer = 5;
    } else {
      match.phase = 'aiming';
      this.aiPlan = null;
      this.aiThinkTimer = 1.15;
      const nextTeam = TEAMS[match.throwingTeam].name;
      this.toast = match.isHammerShot ? `LAST STONE · ${nextTeam} hammer rock` : `Next delivery: ${nextTeam}`;
      this.toastTimer = 2.2;
      this.announce(`${nextTeam} to deliver. ${match.rocksRemaining(match.throwingTeam)} stones left for team.`);
    }
  }

  deliverShot(spec) {
    if (!this.match.canDeliver() || this.frozen) return false;
    this.beforeShotSnapshot = snapshotRocks(this.match.rocks);
    this.shotThrower = this.match.throwingTeam;
    this.shotSpec = { ...spec };
    this.activeRock = this.match.registerThrow({ team: this.shotThrower, angle: spec.angle, speed: spec.speed, turn: spec.turn });
    this.lastDeliveredRockId = this.activeRock.id;
    this.shotElapsed = 0;
    this.accumulator = 0;
    this.sweepLatch = false;
    this.audio.playDeliver();
    this.announce(`${TEAMS[this.shotThrower].name} delivers ${spec.label || 'draw'}. Hold Space or left mouse to sweep.`);
    return true;
  }

  throwHumanRock() {
    if (this.frozen || this.isAiTurn || !this.match.canDeliver()) return false;
    const spec = this.aimSpec;
    return this.deliverShot({ angle: spec.angle, speed: spec.speed, turn: spec.turn, targetY: spec.targetY, label: spec.label, reason: 'Player delivery' });
  }

  handleNextEnd() {
    if (this.match.matchOver) {
      this.startNewMatch({ hammer: this.rng() < 0.5 ? 0 : 1 });
      return;
    }
    if (this.match.advanceAfterEnd()) {
      this.aiPlan = null;
      this.aiThinkTimer = 1.25;
      this.toast = `END ${this.match.currentEnd} · ${TEAMS[this.match.hammer].name} holds hammer`;
      this.toastTimer = 3.5;
      this.announce(this.toast);
    }
  }

  handleButtonAction(id) {
    this.audio.playUiClick();
    if (id.startsWith('preset-')) {
      this.weightIndex = Number.parseInt(id.slice(7), 10) || 0;
      this.fineWeight = 1;
      return;
    }
    switch (id) {
      case 'turn-ccw': this.turn = -1; break;
      case 'turn-straight': this.turn = 0; break;
      case 'turn-cw': this.turn = 1; break;
      case 'throw': this.throwHumanRock(); break;
      case 'sweep-latch': this.sweepLatch = !this.sweepLatch; break;
      case 'toggle-auto-sweep': this.autoSweep = !this.autoSweep; break;
      case 'toggle-help': this.helpOpen = !this.helpOpen; break;
      case 'toggle-sound':
        this.muted = !this.muted;
        this.audio.setMuted(this.muted);
        break;
      case 'toggle-mode':
        this.startNewMatch({ mode: this.modeSetting === 'ai' ? 'hotseat' : 'ai' });
        this.toast = this.modeSetting === 'ai' ? 'Mode: VS AI Skip' : 'Mode: 2-Player Local Hotseat';
        this.toastTimer = 3.5;
        break;
      case 'cycle-ends': {
        const options = [6, 8, 10];
        const next = options[(options.indexOf(this.totalEndsSetting) + 1) % options.length];
        this.startNewMatch({ totalEnds: next });
        break;
      }
      case 'cycle-camera': {
        const idx = CAMERA_MODES.indexOf(this.renderer.camera.name);
        const next = CAMERA_MODES[(idx + 1) % CAMERA_MODES.length];
        this.renderer.setCameraMode(next);
        break;
      }
      case 'new-match':
        this.startNewMatch({ hammer: this.rng() < 0.5 ? 0 : 1 });
        break;
      case 'cycle-fgz': {
        const current = this.match.fgzLimit;
        const next = this.fgzOptions[(this.fgzOptions.indexOf(current) + 1) % this.fgzOptions.length];
        this.match.fgzLimit = next;
        this.toast = next ? `Free Guard Zone: ${next}-rock rule` : 'Free Guard Zone protection off';
        this.toastTimer = 2.5;
        break;
      }
      case 'cycle-pace': {
        const idx = this.paceOptions.indexOf(this.simSpeed);
        this.simSpeed = this.paceOptions[(idx + 1) % this.paceOptions.length];
        break;
      }
      case 'next-end':
        this.handleNextEnd();
        break;
      default:
        break;
    }
  }

  aimAtStagePoint(sx, sy) {
    const world = this.renderer.unproject(sx, sy);
    if (world.y >= RINK.hackY - 0.45) return null;
    this.aimAngle = clamp(Math.atan2(world.x, RINK.hackY - world.y), -RINK.maxAimAngle, RINK.maxAimAngle);
    return world;
  }

  handlePointerMove(sx, sy) {
    if (this.frozen || this.helpOpen) return;
    if (this.match.phase === 'aiming' && !this.isAiTurn) {
      this.aimAtStagePoint(sx, sy);
    }
  }

  handlePointerDown(sx, sy) {
    if (this.frozen) return;
    const button = hitTestHudButtons(this.hudButtons || [], sx, sy);
    if (button) {
      if (button.id === 'weight-slider') {
        this.draggingSlider = true;
        this.fineWeight = clamp(0.86 + ((sx - 850) / 180) * 0.28, 0.86, 1.14);
      } else {
        this.handleButtonAction(button.id);
      }
      return;
    }
    if (this.helpOpen || this.match.phase !== 'aiming' || this.isAiTurn) return;
    const world = this.aimAtStagePoint(sx, sy);
    if (world && Math.abs(world.x) <= RINK.halfWidth + 0.35 && world.y > RINK.backLineY - 0.6) {
      this.throwHumanRock();
    }
  }

  handleKeyDown(key, code) {
    if (key === 'h' || key === '?') {
      this.helpOpen = !this.helpOpen;
      return;
    }
    if (key === 'escape') { this.helpOpen = false; return; }
    if (key === 'm') { this.handleButtonAction('toggle-sound'); return; }
    if (key === 'c') { this.handleButtonAction('cycle-camera'); return; }
    if (key === 'f') { this.autoSweep = !this.autoSweep; return; }
    if (this.frozen) return;
    if (['1', '2', '3', '4', '5'].includes(key)) {
      this.weightIndex = Number.parseInt(key, 10) - 1;
      this.fineWeight = 1;
      return;
    }
    if (key === 'q') { this.turn = -1; return; }
    if (key === 'e') { this.turn = 1; return; }
    if (key === 'r') { this.turn = 0; return; }
    if (code === 'ArrowLeft' && this.match.phase === 'aiming' && !this.isAiTurn) {
      this.aimAngle = clamp(this.aimAngle - 0.0035, -RINK.maxAimAngle, RINK.maxAimAngle);
      return;
    }
    if (code === 'ArrowRight' && this.match.phase === 'aiming' && !this.isAiTurn) {
      this.aimAngle = clamp(this.aimAngle + 0.0035, -RINK.maxAimAngle, RINK.maxAimAngle);
      return;
    }
    if (code === 'ArrowUp') { this.fineWeight = clamp(this.fineWeight + 0.005, 0.86, 1.14); return; }
    if (code === 'ArrowDown') { this.fineWeight = clamp(this.fineWeight - 0.005, 0.86, 1.14); return; }
    if (code === 'Enter') {
      if (this.helpOpen) this.helpOpen = false;
      else if (this.match.phase === 'end-summary') this.handleNextEnd();
      else this.throwHumanRock();
    }
  }

  buildView(dt) {
    if (this.frozen && this.sceneData) {
      const s = this.sceneData;
      return {
        match: this.match,
        phase: this.match.phase,
        rocks: this.match.rocks,
        iceTrails: this.match.iceTrails,
        activeRock: s.activeRock,
        aimRock: this.match.phase === 'aiming' ? { ...this.aimRock, handleAngle: s.aimAngle * 4 + 0.5 } : null,
        aimSpec: { angle: s.aimAngle, speed: WEIGHT_PRESETS[s.weightIndex].speed * s.fineWeight, turn: s.turn, label: WEIGHT_PRESETS[s.weightIndex].name },
        deliveredSpeed: s.deliveredSpeed ?? WEIGHT_PRESETS[s.weightIndex].speed * s.fineWeight,
        throwingTeam: this.match.throwingTeam,
        canHumanThrow: this.match.phase === 'aiming',
        weightIndex: s.weightIndex,
        fineWeight: s.fineWeight,
        turn: s.turn,
        autoSweep: s.autoSweep,
        isSweepActive: s.isSweepActive,
        simSpeed: 1.6,
        hoverX: -100,
        hoverY: -100,
        helpOpen: s.helpOpen,
        muted: false,
        isAiTurn: false,
        renderClock: s.renderClock,
        frameDt: 0,
        frozen: true,
        sceneSeed: s.sceneSeed,
        forceSweepers: s.forceSweepers,
        iceBadges: s.iceBadges,
        skipBubble: s.skipBubble,
        shotCallTitle: s.shotCallTitle,
        shotCallBody: s.shotCallBody,
        cameraModeLabel: this.renderer.camera.label,
        statusShort: s.statusShort,
        aimLocked: s.aimLocked,
      };
    }

    const match = this.match;
    const phase = match.phase;
    const active = phase === 'traveling' ? this.activeRock : null;
    const sweeping = Boolean(active && active.sweeping > 0.2);
    const humanTurn = phase === 'aiming' && !this.isAiTurn;
    const spec = this.aimSpec;
    const situation = describeHouseSituation(match);
    let shotCallTitle = humanTurn ? spec.label : 'Skip calling…';
    let shotCallBody = humanTurn ? WEIGHT_PRESETS[this.weightIndex].hint : this.currentShotReason;
    if (phase === 'traveling') {
      shotCallTitle = sweeping ? 'HURRY HARD!' : this.currentShotLabel;
      shotCallBody = this.shotSpec?.reason || situation.detail;
    } else if (phase === 'aiming') {
      shotCallBody = `${WEIGHT_PRESETS[this.weightIndex].hint} Target: ${situation.headline}`;
    }

    return {
      match,
      phase,
      rocks: match.rocks,
      iceTrails: match.iceTrails,
      activeRock: active,
      aimRock: phase === 'aiming' ? this.aimRock : null,
      aimSpec: spec,
      deliveredSpeed: phase === 'traveling' && this.shotSpec ? this.shotSpec.speed : spec.speed,
      throwingTeam: match.throwingTeam,
      canHumanThrow: match.canDeliver() && !this.isAiTurn && !this.helpOpen,
      weightIndex: this.weightIndex,
      fineWeight: this.fineWeight,
      turn: this.turn,
      autoSweep: this.autoSweep,
      isSweepActive: sweeping,
      simSpeed: this.simSpeed,
      hoverX: this.input ? this.input.pointerX : -100,
      hoverY: this.input ? this.input.pointerY : -100,
      helpOpen: this.helpOpen,
      muted: this.muted,
      isAiTurn: this.isAiTurn,
      renderClock: this.renderClock,
      frameDt: this.helpOpen ? 0 : dt,
      frozen: false,
      sceneSeed: 77,
      forceSweepers: false,
      iceBadges: this.iceBadges.map((b) => ({ ...b, bg: b.bg || 'rgba(12,34,56,0.92)' })),
      skipBubble: sweeping ? 'HURRY HARD!' : active && rockSpeed(active) > 2.4 ? 'Whoa! Easy weight!' : humanTurn ? 'Skip: pick your line' : 'Skip watching line',
      shotCallTitle,
      shotCallBody,
      cameraModeLabel: this.renderer.camera.label,
      statusShort: this.toastTimer > 0 ? this.toast.toUpperCase().slice(0, 40) : `${TEAMS[match.throwingTeam].name} TO THROW · ${TEAMS[match.hammer].name} HAMMER`,
      aimLocked: false,
    };
  }
}

export function bootRockline() {
  const game = new RocklineGame();
  window.__rockline = game;
  return game;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.getElementById('game')) {
  bootRockline();
}

export { describeShotWeight, scoreEnd };
