import { RINK, TEAMS, WEIGHT_PRESETS, clamp, createSeededRandom } from './config.js';
import { computePreviewPath, rockSpeed } from './physics.js';
import { distanceToButton, scoreEnd } from './rules.js';

export function createIceCamera(mode = 'classic') {
  if (mode === 'close') return { name: 'close', label: 'HOUSE CLOSE-UP', cx: 792, cy: 358, scale: 106, panX: 0, panY: 0 };
  if (mode === 'follow') return { name: 'follow', label: 'ROCK FOLLOW', cx: 815, cy: 358, scale: 95, panX: 0, panY: 0 };
  return { name: 'classic', label: 'FULL SHEET', cx: 815, cy: 358, scale: 95, panX: 0, panY: 0 };
}

/** Top-down mapping: rocks travel left-to-right from hack toward the house; world +x maps to screen +y. */
export function projectToIce(x, y, camera) {
  return { x: camera.cx - y * camera.scale + (camera.panX || 0), y: camera.cy + x * camera.scale + (camera.panY || 0) };
}

export function projectFromIce(sx, sy, camera) {
  return { x: (sy - camera.cy - (camera.panY || 0)) / camera.scale, y: (camera.cx + (camera.panX || 0) - sx) / camera.scale };
}

function roundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawArrowHead(ctx, x, y, angle, size) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - Math.cos(angle - 0.45) * size, y - Math.sin(angle - 0.45) * size);
  ctx.lineTo(x - Math.cos(angle + 0.45) * size, y - Math.sin(angle + 0.45) * size);
  ctx.closePath();
  ctx.fill();
}

/** High-DPI top-down sheet, granite stones, brush trails, sweepers, broom targets and rink surroundings. */
export class SheetRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.camera = createIceCamera('classic');
    this.cameraMode = 'classic';
    this.dpr = 1;
    this.cssW = 1280;
    this.cssH = 720;
    this.fitScale = 1;
    this.offsetX = 0;
    this.offsetY = 0;
    this.shake = 0;
    this.particles = [];
    this.impactRings = [];
    this.rng = createSeededRandom(918273);
    this.pebbles = this.buildPebbles();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  buildPebbles() {
    const rng = createSeededRandom(445566);
    const dots = [];
    for (let i = 0; i < 1900; i += 1) {
      dots.push({
        x: (rng() * 2 - 1) * (RINK.halfWidth - 0.03),
        y: RINK.backboardY + 0.1 + rng() * (RINK.hackY - RINK.backboardY - 0.1),
        r: 0.45 + rng() * 0.85,
        a: 0.06 + rng() * 0.11,
      });
    }
    return dots;
  }

  resize() {
    this.dpr = Math.min(2.5, window.devicePixelRatio || 1);
    this.cssW = this.canvas.clientWidth || window.innerWidth || 1280;
    this.cssH = this.canvas.clientHeight || window.innerHeight || 720;
    this.canvas.width = Math.round(this.cssW * this.dpr);
    this.canvas.height = Math.round(this.cssH * this.dpr);
    this.fitScale = Math.min(this.cssW / 1280, this.cssH / 720);
    this.offsetX = (this.cssW - 1280 * this.fitScale) / 2;
    this.offsetY = (this.cssH - 720 * this.fitScale) / 2;
  }

  toStage(clientX, clientY) {
    return { x: (clientX - this.offsetX) / this.fitScale, y: (clientY - this.offsetY) / this.fitScale };
  }

  setCameraMode(mode) {
    this.cameraMode = mode;
    this.camera = createIceCamera(mode);
  }

  project(x, y) {
    return projectToIce(x, y, this.camera);
  }

  unproject(sx, sy) {
    return projectFromIce(sx, sy, this.camera);
  }

  emitImpact(wx, wy, strength = 2) {
    const count = Math.min(34, Math.floor(12 + strength * 5));
    for (let i = 0; i < count; i += 1) {
      const a = this.rng() * Math.PI * 2;
      const v = 0.5 + this.rng() * (1.4 + strength * 0.4);
      this.particles.push({ x: wx, y: wy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.45 + this.rng() * 0.4, max: 0.85, size: 1.4 + this.rng() * 2.6, color: '#ffffff' });
    }
    this.impactRings.push({ x: wx, y: wy, life: 0.45, strength });
    this.shake = Math.min(7, this.shake + strength * 1.15);
  }

  emitRemoval(wx, wy) {
    for (let i = 0; i < 16; i += 1) {
      const a = this.rng() * Math.PI * 2;
      this.particles.push({ x: wx, y: wy, vx: Math.cos(a) * 1.6, vy: Math.sin(a) * 1.6, life: 0.5, max: 0.5, size: 2.2, color: '#dff6ff' });
    }
  }

  updateEffects(dt, view) {
    if (view.frozen) return;
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-2.4 * dt);
      p.vy *= Math.exp(-2.4 * dt);
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const ring of this.impactRings) ring.life -= dt;
    this.impactRings = this.impactRings.filter((r) => r.life > 0);
    this.shake *= Math.exp(-9 * dt);

    if (this.camera.name === 'follow') {
      const active = view.activeRock;
      if (active && active.inPlay) {
        const p = this.project(active.x, active.y);
        const targetPan = p.x < 330 ? (330 - p.x) * 0.8 : p.x > 700 ? (700 - p.x) * 0.5 : 0;
        this.camera.panX += (targetPan - this.camera.panX) * Math.min(1, dt * 3);
      } else {
        this.camera.panX += (0 - this.camera.panX) * Math.min(1, dt * 3);
      }
    }
  }

  draw(view) {
    this.updateEffects(view.frameDt ?? 0.016, view);
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#070f1d';
    ctx.fillRect(0, 0, this.cssW, this.cssH);
    ctx.save();
    ctx.translate(this.offsetX, this.offsetY);
    ctx.scale(this.fitScale, this.fitScale);

    this.drawArenaFloor(ctx);
    const shakeX = view.frozen ? 0 : Math.sin(view.renderClock * 73) * this.shake;
    const shakeY = view.frozen ? 0 : Math.cos(view.renderClock * 61) * this.shake * 0.7;
    ctx.save();
    ctx.translate(shakeX, shakeY);
    this.drawIceSurface(ctx);
    this.drawHouseAndLines(ctx);
    this.drawBrushTrails(ctx, view.iceTrails || []);
    this.drawAimPreview(ctx, view);
    this.drawHouseRocks(ctx, view);
    if (view.aimRock && view.phase === 'aiming') {
      this.drawStone(ctx, view.aimRock, { ghost: false, halo: true });
    }
    this.drawActiveEffects(ctx, view);
    this.drawSweepers(ctx, view);
    this.drawSkipCoach(ctx, view);
    ctx.restore();

    this.drawRinkBoardsAndLabels(ctx, view);
    ctx.restore();
  }

  drawArenaFloor(ctx) {
    const g = ctx.createLinearGradient(0, 96, 0, 626);
    g.addColorStop(0, '#14263c');
    g.addColorStop(0.5, '#1d3450');
    g.addColorStop(1, '#122238');
    ctx.fillStyle = g;
    ctx.fillRect(0, 96, 1280, 530);
    ctx.strokeStyle = 'rgba(120,165,205,0.055)';
    ctx.lineWidth = 1;
    for (let x = -40; x < 1300; x += 34) {
      ctx.beginPath();
      ctx.moveTo(x, 96);
      ctx.lineTo(x + 180, 626);
      ctx.stroke();
    }
  }

  sheetBoundsPx() {
    const top = this.project(-RINK.halfWidth, 0).y;
    const bottom = this.project(RINK.halfWidth, 0).y;
    const right = this.project(0, RINK.backboardY).x;
    const left = Math.max(16, this.project(0, RINK.hackY + 0.55).x - 34);
    return { left, right, top, bottom };
  }

  drawIceSurface(ctx) {
    const b = this.sheetBoundsPx();
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.42)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 8;
    roundedRectPath(ctx, b.left, b.top, b.right - b.left, b.bottom - b.top, 20);
    const iceGrad = ctx.createLinearGradient(b.left, b.top, b.right, b.bottom);
    iceGrad.addColorStop(0, '#dcecf7');
    iceGrad.addColorStop(0.22, '#eef7fc');
    iceGrad.addColorStop(0.55, '#f6fbff');
    iceGrad.addColorStop(0.82, '#eaf5fc');
    iceGrad.addColorStop(1, '#d7eaf6');
    ctx.fillStyle = iceGrad;
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundedRectPath(ctx, b.left, b.top, b.right - b.left, b.bottom - b.top, 20);
    ctx.clip();

    // Sweeping sheen bands along the sheet direction.
    for (let i = 0; i < 6; i += 1) {
      const y = b.top + 28 + i * 76;
      const sg = ctx.createLinearGradient(b.left, y - 22, b.right, y + 22);
      sg.addColorStop(0, 'rgba(255,255,255,0)');
      sg.addColorStop(0.5, i % 2 ? 'rgba(255,255,255,0.34)' : 'rgba(174,214,240,0.14)');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(b.left, y - 22, b.right - b.left, 44);
    }

    for (const d of this.pebbles) {
      const p = this.project(d.x, d.y);
      if (p.x < b.left || p.x > b.right || p.y < b.top || p.y > b.bottom) continue;
      ctx.fillStyle = `rgba(104,146,178,${d.a})`;
      ctx.fillRect(p.x, p.y, d.r, d.r);
    }

    // Faint old broom arcs from previous draws.
    ctx.strokeStyle = 'rgba(110,150,180,0.07)';
    ctx.lineWidth = 5;
    for (let i = 0; i < 7; i += 1) {
      ctx.beginPath();
      ctx.moveTo(b.left + 120 + i * 110, b.top + 40 + i * 48);
      ctx.bezierCurveTo(b.left + 240 + i * 90, b.top + 120, b.left + 310 + i * 80, b.bottom - 130, b.right - 90, b.bottom - 70 - i * 30);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawHouseAndLines(ctx) {
    const tee = this.project(0, RINK.teeY);
    const unit = this.camera.scale;

    // Centre line beneath house rings and across open ice.
    ctx.strokeStyle = 'rgba(28,52,80,0.42)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const b = this.sheetBoundsPx();
    ctx.moveTo(b.left, tee.y);
    ctx.lineTo(b.right, tee.y);
    ctx.stroke();

    // Full house: 12-foot blue, 8-foot white, 4-foot red, button white.
    const bands = [
      { r: RINK.rings.twelve, inner: '#3c8be0', outer: '#1b5cab', rim: '#15467f' },
      { r: RINK.rings.eight, inner: '#ffffff', outer: '#e4eef7', rim: 'rgba(24,62,104,0.22)' },
      { r: RINK.rings.four, inner: '#ef443c', outer: '#c92522', rim: '#9d1b19' },
      { r: RINK.rings.button, inner: '#ffffff', outer: '#eef5fb', rim: 'rgba(24,62,104,0.35)' },
    ];
    for (const band of bands) {
      const rp = band.r * unit;
      const g = ctx.createRadialGradient(tee.x - rp * 0.28, tee.y - rp * 0.3, rp * 0.08, tee.x, tee.y, rp);
      g.addColorStop(0, band.inner);
      g.addColorStop(1, band.outer);
      ctx.beginPath();
      ctx.arc(tee.x, tee.y, rp, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = band.rim;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(tee.x, tee.y, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#c92522';
    ctx.fill();

    // Tee line, back line and far hog line drawn over rings as on real painted ice lines.
    const vLine = (wy, color, width, dash = []) => {
      const p = this.project(0, wy);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(p.x, b.top);
      ctx.lineTo(p.x, b.bottom);
      ctx.stroke();
      ctx.restore();
    };
    vLine(RINK.teeY, 'rgba(25,48,74,0.62)', 2.2);
    vLine(RINK.backLineY, 'rgba(180,38,38,0.75)', 2.4);
    vLine(RINK.farHogY, '#c82828', 5.5);

    // Guard-zone tint between far hog line and house.
    const hogP = this.project(0, RINK.farHogY);
    const houseFront = this.project(0, RINK.rings.twelve).x;
    ctx.fillStyle = 'rgba(68,168,214,0.055)';
    ctx.fillRect(hogP.x + 3, b.top, Math.max(0, houseFront - hogP.x - 3), b.bottom - b.top);

    // Hack blocks and delivery line near bottom/left end of sheet.
    const hackX = this.project(0, RINK.hackY).x;
    ctx.save();
    ctx.strokeStyle = 'rgba(30,62,92,0.42)';
    ctx.setLineDash([7, 6]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(hackX, b.top);
    ctx.lineTo(hackX, b.bottom);
    ctx.stroke();
    ctx.restore();
    for (const side of [-1, 1]) {
      roundedRectPath(ctx, hackX - 5, tee.y + side * 15 - 8, 12, 16, 3);
      ctx.fillStyle = '#1d2630';
      ctx.fill();
      ctx.strokeStyle = '#5b6a78';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Side boundary lines.
    ctx.strokeStyle = 'rgba(20,48,78,0.65)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(b.left, b.top);
    ctx.lineTo(b.right, b.top);
    ctx.moveTo(b.left, b.bottom);
    ctx.lineTo(b.right, b.bottom);
    ctx.stroke();
  }

  drawBrushTrails(ctx, trails) {
    for (const trail of trails) {
      const pts = trail.points;
      if (!pts || pts.length < 2) continue;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Base skate/rock groove along the whole travel line.
      ctx.beginPath();
      const p0 = this.project(pts[0].x, pts[0].y);
      ctx.moveTo(p0.x, p0.y);
      for (let i = 1; i < pts.length; i += 1) {
        const p = this.project(pts[i].x, pts[i].y);
        ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = 'rgba(60,96,132,0.17)';
      ctx.lineWidth = 4;
      ctx.stroke();

      // Group runs by whether sweeping is active.
      let start = 0;
      while (start < pts.length - 1) {
        const swept = pts[start].s > 0.28;
        let end = start + 1;
        while (end < pts.length - 1 && (pts[end].s > 0.28) === swept) end += 1;
        this.drawTrailRun(ctx, pts, start, end, swept, trail.team);
        start = end;
      }
    }
  }

  drawTrailRun(ctx, pts, start, end, swept, team) {
    if (end - start < 1) return;
    ctx.beginPath();
    const first = this.project(pts[Math.max(0, start - 1)].x, pts[Math.max(0, start - 1)].y);
    ctx.moveTo(first.x, first.y);
    for (let i = start; i <= end; i += 1) {
      const p = this.project(pts[i].x, pts[i].y);
      ctx.lineTo(p.x, p.y);
    }
    if (!swept) {
      ctx.strokeStyle = team === 0 ? 'rgba(205,64,58,0.2)' : 'rgba(190,146,28,0.22)';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      return;
    }
    // Bright frosted brush ribbon with aqua halo and cross-bristle texture.
    ctx.strokeStyle = 'rgba(118,214,250,0.3)';
    ctx.lineWidth = 22;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.lineWidth = 12;
    ctx.stroke();
    ctx.strokeStyle = team === 0 ? 'rgba(220,70,60,0.25)' : 'rgba(235,184,32,0.28)';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(145,196,226,0.52)';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    for (let i = start; i <= end; i += 4) {
      const a = this.project(pts[i].x, pts[i].y);
      const b = this.project(pts[Math.min(end, i + 1)].x, pts[Math.min(end, i + 1)].y);
      const angle = Math.atan2(b.y - a.y, b.x - a.x) + 0.35;
      const len = 6.5;
      ctx.moveTo(a.x - Math.sin(angle) * len, a.y + Math.cos(angle) * len);
      ctx.lineTo(a.x + Math.sin(angle) * len, a.y - Math.cos(angle) * len);
    }
    ctx.stroke();
  }

  drawAimPreview(ctx, view) {
    if (view.phase !== 'aiming') return;
    const spec = view.aimSpec;
    if (!spec) return;
    const preview = computePreviewPath({ angle: spec.angle, speed: spec.speed, turn: spec.turn, sweeping: false }, 10);
    const swept = computePreviewPath({ angle: spec.angle, speed: spec.speed, turn: spec.turn, sweeping: true }, 10);
    const pts = preview.points;
    if (pts.length < 2) return;

    // Faint sweep-carry ghost path shows how brushing carries and straightens the rock.
    if (swept.points.length > 2) {
      ctx.save();
      ctx.beginPath();
      const sp = this.project(swept.points[0].x, swept.points[0].y);
      ctx.moveTo(sp.x, sp.y);
      for (let i = 2; i < swept.points.length; i += 3) {
        const p = this.project(swept.points[i].x, swept.points[i].y);
        ctx.lineTo(p.x, p.y);
      }
      const last = this.project(swept.endX, swept.endY);
      ctx.lineTo(last.x, last.y);
      ctx.setLineDash([4, 8]);
      ctx.strokeStyle = 'rgba(20,132,176,0.45)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }

    this.drawDashedAimCurve(ctx, preview, view);
  }

  drawDashedAimCurve(ctx, preview, view) {
    const team = TEAMS[preview.teamColor ?? view.throwingTeam] || TEAMS[0];
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const tracePath = () => {
      ctx.beginPath();
      const p0 = this.project(preview.points[0].x, preview.points[0].y);
      ctx.moveTo(p0.x, p0.y);
      for (let i = 1; i < preview.points.length; i += 2) {
        const p = this.project(preview.points[i].x, preview.points[i].y);
        ctx.lineTo(p.x, p.y);
      }
      const end = this.project(preview.endX, preview.endY);
      ctx.lineTo(end.x, end.y);
    };
    ctx.shadowColor = 'rgba(0,0,0,0.25)';
    ctx.shadowBlur = 4;
    tracePath();
    ctx.setLineDash([12, 9]);
    ctx.strokeStyle = view.aimLocked ? team.handle : '#0c5f86';
    ctx.lineWidth = 4;
    ctx.stroke();
    tracePath();
    ctx.setLineDash([12, 9]);
    ctx.lineDashOffset = -5;
    ctx.strokeStyle = '#ffe066';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.setLineDash([]);

    const end = this.project(preview.endX, preview.endY);
    ctx.beginPath();
    ctx.arc(end.x, end.y, 14, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,224,102,0.2)';
    ctx.fill();
    ctx.strokeStyle = '#f5b81d';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(end.x, end.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#c92a25';
    ctx.fill();

    // Crossed broom target marker just ahead of landing spot.
    this.drawBroomTarget(ctx, end.x + 28, end.y, view.renderClock);
    ctx.font = 'bold 11px "Segoe UI", sans-serif';
    ctx.fillStyle = '#10324d';
    ctx.textAlign = 'center';
    ctx.fillText('LANDING LINE', end.x, end.y - 21);
    ctx.restore();
  }

  drawBroomTarget(ctx, x, y, clock) {
    ctx.save();
    ctx.translate(x, y);
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.rotate(dir * 0.68);
      ctx.strokeStyle = '#26384b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -15);
      ctx.lineTo(0, 13);
      ctx.stroke();
      roundedRectPath(ctx, -7, 10, 14, 5, 2);
      ctx.fillStyle = dir > 0 ? '#f4c430' : '#e84a3c';
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    void clock;
  }

  drawHouseRocks(ctx, view) {
    const active = (view.rocks || []).filter((r) => r.inPlay && !r.removed);
    const scoring = scoreEnd(active);
    const scoringId = scoring.scoringTeam !== null && scoring.scoredRocks.length ? scoring.scoredRocks[0].id : null;
    for (const rock of active) {
      this.drawStone(ctx, rock, { scoring: rock.id === scoringId, halo: false });
    }
  }

  drawStone(ctx, rock, opts = {}) {
    const p = this.project(rock.x, rock.y);
    const r = RINK.rockRadius * this.camera.scale;
    const team = TEAMS[rock.team] || TEAMS[0];

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(p.x + 2.5, p.y + r * 0.36, r * 1.12, r * 0.86, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(14,28,44,0.32)';
    ctx.fill();

    if (opts.halo || rockSpeed(rock) > 0.04) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 6.5, 0, Math.PI * 2);
      ctx.strokeStyle = opts.halo ? 'rgba(255,205,55,0.85)' : 'rgba(60,205,248,0.72)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    const bodyGrad = ctx.createRadialGradient(p.x - r * 0.34, p.y - r * 0.38, r * 0.12, p.x, p.y, r);
    bodyGrad.addColorStop(0, '#b7c1cc');
    bodyGrad.addColorStop(0.32, '#7f8b97');
    bodyGrad.addColorStop(0.76, '#4a5562');
    bodyGrad.addColorStop(1, '#252d37');
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#1c242e';
    ctx.stroke();

    // Team colour rim band and granite mineral flecks.
    ctx.beginPath();
    ctx.arc(p.x, p.y, r - 2.1, 0, Math.PI * 2);
    ctx.strokeStyle = team.handle;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    for (let k = 0; k < 7; k += 1) {
      const a = rock.id * 2.13 + k * 1.77;
      const rr = r * (0.35 + ((rock.id * 7 + k * 13) % 5) * 0.09);
      ctx.fillStyle = k % 2 ? 'rgba(225,235,244,0.38)' : 'rgba(25,32,40,0.42)';
      ctx.fillRect(p.x + Math.cos(a) * rr - 0.8, p.y + Math.sin(a) * rr - 0.8, 1.6, 1.6);
    }

    // Top running surface and coloured plastic handle.
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.62, 0, Math.PI * 2);
    ctx.fillStyle = '#424d5a';
    ctx.fill();

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(rock.handleAngle);
    roundedRectPath(ctx, -r * 0.66, -r * 0.17, r * 1.32, r * 0.34, r * 0.14);
    const hg = ctx.createLinearGradient(0, -r * 0.2, 0, r * 0.2);
    hg.addColorStop(0, team.accent);
    hg.addColorStop(0.45, team.handle);
    hg.addColorStop(1, team.dark);
    ctx.fillStyle = hg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.32)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.23, 0, Math.PI * 2);
    ctx.fillStyle = '#d5dde6';
    ctx.fill();
    ctx.strokeStyle = '#28323d';
    ctx.stroke();
    ctx.restore();

    if (opts.scoring) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 4.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffcf33';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      roundedRectPath(ctx, p.x - 37, p.y - r - 25, 74, 18, 6);
      ctx.fillStyle = '#102438';
      ctx.fill();
      ctx.font = 'bold 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd84a';
      ctx.fillText('SHOT ROCK', p.x, p.y - r - 12);
    }

    if (!opts.halo && rockSpeed(rock) > 0.05) {
      const vxScreen = -rock.vy * this.camera.scale;
      const vyScreen = rock.vx * this.camera.scale;
      const len = Math.hypot(vxScreen, vyScreen) || 1;
      const ax = p.x + (vxScreen / len) * (r + 5);
      const ay = p.y + (vyScreen / len) * (r + 5);
      const bx = p.x + (vxScreen / len) * (r + 31);
      const by = p.y + (vyScreen / len) * (r + 31);
      ctx.strokeStyle = '#ffb41f';
      ctx.fillStyle = '#ffb41f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      drawArrowHead(ctx, bx, by, Math.atan2(by - ay, bx - ax), 8);
    }
    ctx.restore();
  }

  drawActiveEffects(ctx, view) {
    // Expanding impact rings and deterministic ice spray for live and staged scenes.
    for (const ring of this.impactRings) {
      const p = this.project(ring.x, ring.y);
      const t = 1 - ring.life / 0.45;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 12 + t * (36 + ring.strength * 6), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,255,255,${(1 - t) * 0.8})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    for (const chip of this.particles) {
      const p = this.project(chip.x, chip.y);
      ctx.globalAlpha = clamp(chip.life / chip.max, 0, 1);
      ctx.fillStyle = chip.color;
      ctx.fillRect(p.x - chip.size / 2, p.y - chip.size / 2, chip.size, chip.size);
    }
    ctx.globalAlpha = 1;

    const active = view.activeRock;
    if (active && active.inPlay && (active.sweeping > 0.2 || view.forceSweepers)) {
      // Deterministic frost spray plume ahead of the rock.
      const speed = rockSpeed(active);
      const fx = speed > 0.01 ? -active.vy / speed : 0;
      const fy = speed > 0.01 ? active.vx / speed : 0;
      const rx = -fy;
      const ry = fx;
      const seedBase = view.sceneSeed || 77;
      for (let i = 0; i < 26; i += 1) {
        const h1 = Math.sin(seedBase * 12.9898 + i * 78.233) * 43758.5453;
        const h2 = Math.sin(seedBase * 39.346 + i * 11.135) * 24634.6345;
        const r1 = h1 - Math.floor(h1);
        const r2 = h2 - Math.floor(h2);
        const ahead = 0.22 + r1 * 0.85;
        const side = (r2 - 0.5) * 1.15;
        const p = this.project(active.x + fx * ahead + rx * side, active.y + fy * ahead + ry * side);
        ctx.fillStyle = i % 3 === 0 ? 'rgba(130,220,255,0.72)' : 'rgba(255,255,255,0.85)';
        const sz = 1.6 + (i % 4) * 0.8;
        ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
      }
    }

    for (const badge of view.iceBadges || []) {
      const p = this.project(badge.x, badge.y);
      ctx.save();
      ctx.font = 'bold 12px "Segoe UI", sans-serif';
      const w = ctx.measureText(badge.text).width + 22;
      roundedRectPath(ctx, p.x - w / 2, p.y - 13, w, 26, 9);
      ctx.fillStyle = badge.bg || 'rgba(12,34,56,0.92)';
      ctx.fill();
      ctx.strokeStyle = badge.border || '#f4c430';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = badge.color || '#ffe680';
      ctx.textAlign = 'center';
      ctx.fillText(badge.text, p.x, p.y + 4.5);
      ctx.restore();
    }
  }

  drawSweepers(ctx, view) {
    const active = view.activeRock;
    if (!active || !active.inPlay || view.phase !== 'traveling') return;
    const speed = rockSpeed(active);
    if (speed < 0.03 && !view.forceSweepers) return;
    const ux = speed > 0.01 ? active.vx / speed : 0;
    const uy = speed > 0.01 ? active.vy / speed : -1;
    const rx = -uy;
    const ry = ux;
    const isSweeping = active.sweeping > 0.18 || view.forceSweepers;
    const team = TEAMS[active.team] || TEAMS[0];
    const clock = view.renderClock;

    const targets = [
      { side: -1, lead: 0.56 },
      { side: 1, lead: 0.48 },
    ];
    for (const t of targets) {
      const jitter = isSweeping ? Math.sin(clock * 54 + t.side * 1.9) * 0.085 : 0;
      const broomWorldX = active.x + ux * (t.lead - 0.16) + rx * (t.side * 0.13 + jitter);
      const broomWorldY = active.y + uy * (t.lead - 0.16) + ry * (t.side * 0.13 + jitter);
      const personWorldX = active.x + ux * (t.lead + 0.22) + rx * (t.side * 0.52);
      const personWorldY = active.y + uy * (t.lead + 0.22) + ry * (t.side * 0.52);
      const b = this.project(broomWorldX, broomWorldY);
      const p = this.project(personWorldX, personWorldY);
      const travelScreenAngle = Math.atan2(ux * this.camera.scale, -uy * this.camera.scale);

      // Broom pad on the ice (or lifted when simply running alongside).
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(travelScreenAngle + (isSweeping ? Math.PI / 2 : 0.35));
      if (isSweeping) {
        roundedRectPath(ctx, -13, -5, 26, 9, 3);
        ctx.fillStyle = '#fff2a8';
        ctx.fill();
        ctx.strokeStyle = '#8d6b10';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      ctx.restore();

      // Broom handle from sweeper to pad.
      ctx.strokeStyle = isSweeping ? '#2d3b4a' : '#5c6b78';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Top-down sweeper shoulders, jacket and cap.
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(travelScreenAngle + Math.PI / 2);
      ctx.beginPath();
      ctx.ellipse(0, 0, 12, 8.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = team.handle;
      ctx.fill();
      ctx.strokeStyle = team.dark;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-2, 0, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#e9c3a1';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-3.5, 0, 4.6, 0, Math.PI * 2);
      ctx.fillStyle = team.dark;
      ctx.fill();
      ctx.restore();

      if (isSweeping) {
        ctx.font = 'bold 10px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#b82520';
        if (t.side === -1 && speed > 0.6) ctx.fillText('HURRY!', p.x, p.y - 14);
      }
    }
  }

  drawSkipCoach(ctx, view) {
    const b = this.sheetBoundsPx();
    const x = Math.min(b.right - 150, 872);
    const y = b.bottom + 20;
    const pointing = view.phase === 'aiming' || Boolean(view.activeRock?.sweepingOn);
    ctx.save();
    // Skip standing on the walkway holding a broom toward the house.
    ctx.beginPath();
    ctx.ellipse(x, y, 12, 9, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#24364c';
    ctx.fill();
    ctx.strokeStyle = '#f0bf24';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x - 3, y, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = '#e9c3a1';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x - 4, y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#10243c';
    ctx.fill();
    ctx.strokeStyle = '#b5852a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + 3, y - 6);
    ctx.lineTo(pointing ? x + 16 : x + 8, y - 25);
    ctx.stroke();

    const bubbleText = view.skipBubble || 'Skip: watch the line';
    ctx.font = 'bold 11px "Segoe UI", sans-serif';
    const w = ctx.measureText(bubbleText).width + 20;
    roundedRectPath(ctx, x - w - 22, y - 13, w, 26, 8);
    ctx.fillStyle = 'rgba(248,252,255,0.96)';
    ctx.fill();
    ctx.strokeStyle = '#274d70';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#13304b';
    ctx.textAlign = 'center';
    ctx.fillText(bubbleText, x - 22 - w / 2, y + 4);
    ctx.restore();
  }

  drawRinkBoardsAndLabels(ctx, view) {
    const b = this.sheetBoundsPx();
    // Arena kickboards and sponsor fascia strips above and below the ice.
    for (const [y, labelSeed] of [[b.top - 22, 0], [b.bottom + 2, 1]]) {
      roundedRectPath(ctx, b.left - 10, y, b.right - b.left + 20, 20, 4);
      ctx.fillStyle = '#173656';
      ctx.fill();
      ctx.strokeStyle = '#4b83b5';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      const sponsors = labelSeed === 0
        ? ['NORTHERN LIGHTS CURLING CLUB', 'PEMBERTON GRANITE', 'BOREAL BROOM CO-OP']
        : ['RINK 2 · EST. 1968', 'CASCADE PEBBLE WORKS', 'AURORA SPORTING CLUB'];
      ctx.font = 'bold 10.5px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      for (let i = 0; i < 3; i += 1) {
        const cx = b.left + ((i + 0.5) / 3) * (b.right - b.left);
        ctx.fillStyle = i === 1 ? '#ffd55c' : '#e8f3fc';
        ctx.fillText(sponsors[i], cx, y + 14);
      }
    }

    const labelAt = (wx, wy, text, color = 'rgba(20,48,76,0.72)') => {
      const p = this.project(wx, wy);
      ctx.save();
      ctx.font = 'bold 10px "Segoe UI", sans-serif';
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.fillText(text, p.x, p.y);
      ctx.restore();
    };
    labelAt(0, RINK.farHogY, '', 'transparent');
    const hog = this.project(0, RINK.farHogY);
    ctx.save();
    ctx.translate(hog.x - 9, b.top + 64);
    ctx.rotate(-Math.PI / 2);
    ctx.font = 'bold 10px "Segoe UI", sans-serif';
    ctx.fillStyle = 'rgba(165,32,32,0.85)';
    ctx.textAlign = 'center';
    ctx.fillText('FAR HOG LINE · FREE GUARD ZONE', 0, 0);
    ctx.restore();

    labelAt(RINK.rings.twelve + 0.22, RINK.teeY, 'TEE LINE');
    labelAt(-RINK.halfWidth + 0.16, RINK.backLineY, 'BACK LINE', 'rgba(175,40,40,0.8)');
    labelAt(1.45, RINK.hackY, 'HACK DELIVERY', 'rgba(20,48,76,0.72)');
    labelAt(-RINK.rings.twelve - 0.26, RINK.teeY, '12-FT HOUSE', 'rgba(20,65,120,0.78)');

    // View badge in open ice top-left corner.
    roundedRectPath(ctx, b.left + 12, b.top + 10, 176, 25, 7);
    ctx.fillStyle = 'rgba(14,38,62,0.88)';
    ctx.fill();
    ctx.font = 'bold 11px "Segoe UI", sans-serif';
    ctx.fillStyle = '#bfe7ff';
    ctx.textAlign = 'left';
    ctx.fillText(`TOP VIEW · ${this.camera.label}`, b.left + 22, b.top + 27);
    void view;
  }
}

export { WEIGHT_PRESETS };
