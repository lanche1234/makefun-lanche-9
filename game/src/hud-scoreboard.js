import { RINK, TEAMS, WEIGHT_PRESETS, clamp } from './config.js';
import { describeShotWeight, rockSpeed } from './physics.js';
import { formatEndFraction, scoreEnd } from './rules.js';

export function hitTestHudButtons(buttons, x, y) {
  for (let i = buttons.length - 1; i >= 0; i -= 1) {
    const b = buttons[i];
    if (b.disabled) continue;
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
  }
  return null;
}

export function formatSpeedAndWeight(speed, turn) {
  const w = describeShotWeight(speed);
  const turnLabel = turn > 0 ? 'CW ↻' : turn < 0 ? 'CCW ↺' : 'STRAIGHT';
  return `${w.label.toUpperCase()} · ${turnLabel} · ~${w.seconds.toFixed(1)}s`;
}

export function drawHammerIcon(ctx, x, y, scale = 1, color = '#f4c430') {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.rotate(-0.55);
  ctx.fillStyle = '#b9872c';
  ctx.fillRect(-1.4, -1, 2.8, 11);
  roundedRect(ctx, -6, -6, 12, 6, 1.8);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = '#161f2b';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.restore();
}

function roundedRect(ctx, x, y, w, h, r = 6) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawSnowflake(ctx, cx, cy, r, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i += 1) {
    const a = (i * Math.PI) / 3;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + dx * r, cy + dy * r);
    ctx.stroke();
    const bx = cx + dx * r * 0.62;
    const by = cy + dy * r * 0.62;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(a + 0.8) * r * 0.3, by + Math.sin(a + 0.8) * r * 0.3);
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(a - 0.8) * r * 0.3, by + Math.sin(a - 0.8) * r * 0.3);
    ctx.stroke();
  }
  ctx.restore();
}

/** Club-style scoreboard, live shot telemetry, bottom weight controls and non-obscuring side panels. */
export class HudScoreboard {
  constructor() {
    this.buttons = [];
  }

  draw(ctx, view) {
    this.buttons = [];
    this.drawTopScoreboard(ctx, view);
    this.drawBottomControls(ctx, view);
    if (view.helpOpen) this.drawHelpPanel(ctx, view);
    else if (view.phase === 'end-summary') this.drawEndSummaryPanel(ctx, view);
    else this.drawRightRail(ctx, view);
    return this.buttons;
  }

  addButton(ctx, view, id, x, y, w, h, label, opts = {}) {
    const hover = view.hoverX >= x && view.hoverX <= x + w && view.hoverY >= y && view.hoverY <= y + h;
    const active = Boolean(opts.active);
    const disabled = Boolean(opts.disabled);
    roundedRect(ctx, x, y, w, h, opts.radius ?? 7);
    let fill = active ? opts.activeFill || '#215a86' : hover ? '#263e5b' : '#182b44';
    if (opts.variant === 'gold' && !disabled) fill = hover ? '#ffd94f' : '#f0bf24';
    if (opts.variant === 'red' && !disabled) fill = hover ? '#ef5247' : '#cf352d';
    if (opts.variant === 'green' && !disabled) fill = hover ? '#2fb97c' : '#229866';
    ctx.fillStyle = disabled ? '#162336' : fill;
    ctx.fill();
    ctx.lineWidth = active || opts.variant ? 2 : 1.2;
    ctx.strokeStyle = disabled ? '#2c3d52' : active ? '#ffd84d' : opts.border || '#395a7d';
    ctx.stroke();

    ctx.fillStyle = disabled ? '#62758d' : opts.textColor || (opts.variant ? '#102033' : '#eef6ff');
    ctx.textAlign = opts.align || 'center';
    const tx = opts.align === 'left' ? x + 10 : x + w / 2;
    if (opts.sub) {
      ctx.font = `bold ${opts.fontSize || 13}px "Segoe UI", sans-serif`;
      ctx.fillText(label, tx, y + (opts.subOffsetY ?? 16));
      ctx.font = '10px "Segoe UI", sans-serif';
      ctx.fillStyle = disabled ? '#5a6c84' : active ? '#ffe680' : opts.subColor || '#b5d2ea';
      ctx.fillText(opts.sub, tx, y + h - 7);
    } else {
      ctx.font = `bold ${opts.fontSize || 12}px "Segoe UI", sans-serif`;
      ctx.fillText(label, tx, y + h / 2 + (opts.fontSize || 12) * 0.35);
    }
    this.buttons.push({ id, x, y, w, h, disabled, data: opts.data });
  }

  panelBox(ctx, x, y, w, h, title = '') {
    roundedRect(ctx, x, y, w, h, 10);
    ctx.fillStyle = 'rgba(13,28,46,0.94)';
    ctx.fill();
    ctx.strokeStyle = '#2d4f73';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    if (title) {
      ctx.fillStyle = '#8ec7ee';
      ctx.font = 'bold 10.5px "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(title, x + 11, y + 17);
      ctx.strokeStyle = 'rgba(120,175,220,0.22)';
      ctx.beginPath();
      ctx.moveTo(x + 10, y + 24);
      ctx.lineTo(x + w - 10, y + 24);
      ctx.stroke();
    }
  }

  drawTopScoreboard(ctx, view) {
    const match = view.match;
    const scores = match.scores;
    const hammer = match.hammer;
    this.panelBox(ctx, 12, 10, 1256, 84);

    // Club crest and game identity.
    ctx.beginPath();
    ctx.arc(47, 52, 24, 0, Math.PI * 2);
    ctx.fillStyle = '#174672';
    ctx.fill();
    ctx.strokeStyle = '#f0bf24';
    ctx.lineWidth = 2;
    ctx.stroke();
    drawSnowflake(ctx, 47, 52, 17, '#dff3ff');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 23px "Segoe UI", sans-serif';
    ctx.fillText('ROCKLINE', 79, 43);
    ctx.fillStyle = '#f0bf24';
    ctx.font = 'bold 11px "Segoe UI", sans-serif';
    ctx.fillText('LAST STONE', 80, 59);
    ctx.fillStyle = '#9ec5e3';
    ctx.font = '9.5px "Segoe UI", sans-serif';
    ctx.fillText('NORTHERN LIGHTS CC', 80, 73);

    // End fraction and HAMMER badge.
    roundedRect(ctx, 224, 18, 148, 68, 8);
    ctx.fillStyle = '#0b1c2f';
    ctx.fill();
    ctx.strokeStyle = '#315d87';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9ec5e3';
    ctx.font = 'bold 10px "Segoe UI", sans-serif';
    ctx.fillText('END', 234, 32);
    ctx.fillStyle = '#ffffff';
    const frac = formatEndFraction(match.currentEnd, match.totalEnds);
    ctx.font = `bold ${frac.length > 6 ? 18 : 23}px "Segoe UI", sans-serif`;
    ctx.fillText(frac, 264, 41);

    roundedRect(ctx, 232, 50, 132, 29, 6);
    ctx.fillStyle = TEAMS[hammer].handle;
    ctx.fill();
    drawHammerIcon(ctx, 248, 63, 1.15, '#fff6d6');
    ctx.fillStyle = hammer === 1 ? '#231b04' : '#ffffff';
    ctx.font = 'bold 12.5px "Segoe UI", sans-serif';
    ctx.fillText(`HAMMER ${TEAMS[hammer].name}`, 263, 69);

    // Traditional end-by-end scoreboard grid with TOT totals.
    this.drawEndGrid(ctx, match, 380, 18, 356, 68);

    // Rocks remaining and current speed / weight readout.
    roundedRect(ctx, 746, 18, 296, 68, 8);
    ctx.fillStyle = '#0b1c2f';
    ctx.fill();
    ctx.strokeStyle = '#315d87';
    ctx.stroke();
    for (let team = 0; team < 2; team += 1) {
      const rowY = team === 0 ? 31 : 50;
      ctx.fillStyle = TEAMS[team].accent;
      ctx.font = 'bold 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(TEAMS[team].name, 755, rowY + 3.5);
      const left = match.rocksRemaining(team);
      for (let i = 0; i < 8; i += 1) {
        ctx.beginPath();
        ctx.arc(793 + i * 10.5, rowY, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = i < left ? TEAMS[team].handle : '#24364b';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
      ctx.fillStyle = '#cfe6f8';
      ctx.font = '10px "Segoe UI", sans-serif';
      ctx.fillText(`${left}`, 880, rowY + 3.5);
    }

    const liveRock = view.activeRock && view.activeRock.inPlay ? view.activeRock : view.aimRock;
    const shownSpeed = view.phase === 'traveling' && liveRock ? rockSpeed(liveRock) : view.aimSpec.speed;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 21px "Segoe UI", sans-serif';
    ctx.fillText(`${shownSpeed.toFixed(2)}`, 904, 39);
    ctx.fillStyle = '#8fc9f2';
    ctx.font = 'bold 11px "Segoe UI", sans-serif';
    ctx.fillText('m/s', 970, 39);
    const weightBasis = view.phase === 'traveling' && view.deliveredSpeed ? view.deliveredSpeed : view.aimSpec.speed;
    const wLabel = describeShotWeight(weightBasis).label.toUpperCase();
    ctx.fillStyle = '#f0bf24';
    ctx.font = 'bold 10.5px "Segoe UI", sans-serif';
    ctx.fillText(wLabel, 904, 54);

    // Bottom status strip: stones thrown, turn in flight or sweep indicator.
    const isSweeping = Boolean(view.activeRock && view.activeRock.sweeping > 0.2 && view.phase === 'traveling');
    roundedRect(ctx, 753, 66, 282, 16, 4);
    ctx.fillStyle = isSweeping ? '#1e8c5a' : '#17324f';
    ctx.fill();
    ctx.fillStyle = isSweeping ? '#ffffff' : '#bfe1f8';
    ctx.font = 'bold 9.5px "Segoe UI", sans-serif';
    ctx.fillText(
      isSweeping
        ? `SWEEPING ACTIVE · STONE ${match.stonesThrown} OF 16 IN FLIGHT`
        : `ROCKS THROWN ${match.stonesThrown}/16 · ${view.statusShort || 'READY'}`,
      760,
      77.5,
    );

    // Match settings and quick action buttons.
    this.addButton(ctx, view, 'toggle-mode', 1050, 19, 66, 30, match.mode === 'ai' ? 'VS AI' : '2P LOCAL', { active: match.mode === 'hotseat', fontSize: 11 });
    this.addButton(ctx, view, 'cycle-ends', 1122, 19, 66, 30, `${match.totalEnds} ENDS`, { fontSize: 11 });
    this.addButton(ctx, view, 'toggle-help', 1194, 19, 66, 30, view.helpOpen ? 'CLOSE' : '? HELP', { active: view.helpOpen, fontSize: 11 });
    this.addButton(ctx, view, 'cycle-camera', 1050, 54, 66, 28, 'VIEW', { fontSize: 11 });
    this.addButton(ctx, view, 'toggle-sound', 1122, 54, 66, 28, view.muted ? 'MUTED' : 'SFX ON', { fontSize: 10.5 });
    this.addButton(ctx, view, 'new-match', 1194, 54, 66, 28, 'NEW', { fontSize: 11 });
    void scores;
  }

  drawEndGrid(ctx, match, x, y, w, h) {
    roundedRect(ctx, x, y, w, h, 8);
    ctx.fillStyle = '#0b1c2f';
    ctx.fill();
    ctx.strokeStyle = '#315d87';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const totalCols = Math.min(10, Math.max(match.totalEnds, match.currentEnd));
    const labelW = 55;
    const totW = 43;
    const cellW = (w - labelW - totW - 14) / totalCols;
    const gx = x + 7;
    ctx.font = 'bold 10px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    for (let e = 0; e < totalCols; e += 1) {
      const cx = gx + labelW + e * cellW + cellW / 2;
      if (e + 1 === match.currentEnd) {
        roundedRect(ctx, cx - cellW / 2 + 1, y + 3, cellW - 2, h - 6, 4);
        ctx.fillStyle = 'rgba(240,191,36,0.13)';
        ctx.fill();
      }
      ctx.fillStyle = e + 1 === match.currentEnd ? '#ffd84d' : '#9ec5e3';
      ctx.fillText(String(e + 1), cx, y + 16);
    }
    ctx.fillStyle = '#f0bf24';
    ctx.fillText('TOT', gx + labelW + totalCols * cellW + totW / 2 + 4, y + 16);

    for (let team = 0; team < 2; team += 1) {
      const ry = y + 21 + team * 22;
      roundedRect(ctx, gx, ry, 39, 19, 4);
      ctx.fillStyle = TEAMS[team].handle;
      ctx.fill();
      ctx.fillStyle = team === 1 ? '#241a03' : '#ffffff';
      ctx.font = 'bold 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(TEAMS[team].name, gx + 19.5, ry + 13);
      if (match.hammer === team) drawHammerIcon(ctx, gx + 48, ry + 9, 0.95, TEAMS[team].accent);

      for (let e = 0; e < totalCols; e += 1) {
        const entry = match.history[e];
        const cx = gx + labelW + e * cellW + cellW / 2;
        const val = entry ? (team === 0 ? entry.red : entry.gold) : null;
        ctx.fillStyle = entry ? (val > 0 ? '#ffffff' : '#6f8aa6') : '#4c6782';
        ctx.font = `${val > 0 ? 'bold ' : ''}12px "Segoe UI", sans-serif`;
        ctx.fillText(val === null ? '·' : val === 0 ? '-' : String(val), cx, ry + 14);
      }
      const totX = gx + labelW + totalCols * cellW + totW / 2 + 4;
      ctx.fillStyle = TEAMS[team].accent;
      ctx.font = 'bold 21px "Segoe UI", sans-serif';
      ctx.fillText(String(match.scores[team]), totX, ry + 17);
    }
  }

  drawBottomControls(ctx, view) {
    this.panelBox(ctx, 12, 626, 1256, 84);
    const canThrow = view.canHumanThrow;

    for (let i = 0; i < WEIGHT_PRESETS.length; i += 1) {
      const preset = WEIGHT_PRESETS[i];
      const active = view.weightIndex === i;
      this.addButton(ctx, view, `preset-${i}`, 24 + i * 118, 636, 112, 40, `${preset.key} · ${preset.short}`, {
        sub: `${preset.speed.toFixed(2)} m/s`,
        active,
        activeFill: '#1d557f',
      });
    }

    const turns = [
      { id: 'turn-ccw', key: 'Q', label: 'CCW', value: -1 },
      { id: 'turn-straight', key: 'R', label: 'STR', value: 0 },
      { id: 'turn-cw', key: 'E', label: 'CW', value: 1 },
    ];
    turns.forEach((t, idx) => {
      this.addButton(ctx, view, t.id, 622 + idx * 72, 636, 67, 40, t.label, {
        sub: `KEY ${t.key}`,
        active: view.turn === t.value,
        activeFill: '#4b3a12',
        fontSize: 13,
      });
    });

    // Fine weight slider with custom drawn track and handle.
    ctx.textAlign = 'left';
    ctx.font = 'bold 10px "Segoe UI", sans-serif';
    ctx.fillStyle = '#9ec5e3';
    ctx.fillText('FINE WEIGHT', 846, 642);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd84d';
    ctx.font = 'bold 11.5px "Segoe UI", sans-serif';
    ctx.fillText(`${view.aimSpec.speed.toFixed(2)} m/s`, 1034, 642);
    ctx.strokeStyle = '#355879';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(850, 664);
    ctx.lineTo(1030, 664);
    ctx.stroke();
    ctx.strokeStyle = '#2c9be0';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(850, 664);
    const frac = (view.fineWeight - 0.86) / 0.28;
    ctx.lineTo(850 + frac * 180, 664);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(850 + frac * 180, 664, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#f4c430';
    ctx.fill();
    ctx.strokeStyle = '#0e2033';
    ctx.lineWidth = 2;
    ctx.stroke();
    this.buttons.push({ id: 'weight-slider', x: 838, y: 649, w: 204, h: 30 });

    ctx.textAlign = 'left';
    ctx.font = '10.5px "Segoe UI", sans-serif';
    ctx.fillStyle = '#b9d5ec';
    ctx.fillText(`${view.aimSpec.label} · handle ${view.turn > 0 ? 'clockwise' : view.turn < 0 ? 'counterclockwise' : 'straight'}`, 846, 694);

    if (view.phase === 'aiming') {
      this.addButton(ctx, view, 'throw', 1044, 636, 126, 40, 'THROW', {
        sub: canThrow ? 'ENTER / CLICK ICE' : 'WAIT FOR SKIP',
        variant: canThrow ? 'gold' : undefined,
        disabled: !canThrow,
        fontSize: 15,
      });
    } else {
      const sweeping = view.isSweepActive;
      this.addButton(ctx, view, 'sweep-latch', 1044, 636, 126, 40, sweeping ? 'HURRY HARD!' : 'SWEEP!', {
        sub: 'SPACE / HOLD MOUSE',
        active: sweeping,
        activeFill: '#229866',
        fontSize: 12,
      });
    }
    this.addButton(ctx, view, 'toggle-auto-sweep', 1178, 636, 82, 40, 'AUTO', {
      sub: view.autoSweep ? 'SWEEP ON [F]' : 'SWEEP [F]',
      active: view.autoSweep,
      activeFill: '#1c6b7a',
      fontSize: 13,
    });

    ctx.textAlign = 'left';
    ctx.font = '10.5px "Segoe UI", sans-serif';
    ctx.fillStyle = '#9ec5e3';
    ctx.fillText('MOUSE aim · click ice to throw', 24, 697);
    ctx.fillText('← → Aim · ↑ ↓ Fine weight', 218, 697);
    ctx.fillText('1–5 Presets · Q/E Turn · R Straight', 378, 697);
    ctx.fillText('SPACE / LMB Sweep · H Help · C View', 628, 697);
  }

  drawRightRail(ctx, view) {
    const x = 1078;
    const w = 190;
    const match = view.match;
    const isAiTurn = view.isAiTurn;

    this.panelBox(ctx, x, 108, w, 144, isAiTurn ? 'AI SKIP CALLING' : 'SKIP’S SHOT CALL');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd84d';
    ctx.font = 'bold 14px "Segoe UI", sans-serif';
    ctx.fillText(view.shotCallTitle.slice(0, 23), x + 11, 150);
    ctx.fillStyle = '#e6f3fd';
    ctx.font = '11.5px "Segoe UI", sans-serif';
    this.wrapText(ctx, view.shotCallBody, x + 11, 170, w - 22, 15, 3);
    roundedRect(ctx, x + 10, 224, w - 20, 20, 5);
    ctx.fillStyle = view.isSweepActive ? '#1e8c5a' : '#1c3b5c';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px "Segoe UI", sans-serif';
    ctx.fillText(view.isSweepActive ? 'BRUSHING · CARRYING LINE' : `HANDLE: ${view.turn > 0 ? 'CLOCKWISE' : view.turn < 0 ? 'CCW' : 'STRAIGHT'}`, x + 18, 238);

    this.panelBox(ctx, x, 260, w, 162, 'HOUSE RADAR · DISTANCE');
    const sc = scoreEnd(match.rocks);
    const radarCx = x + 55;
    const radarCy = 343;
    const radarR = 44;
    const rings = [
      [radarR, '#1f66b8'],
      [radarR * 0.667, '#eef6fc'],
      [radarR * 0.333, '#d9322b'],
      [radarR * 0.083, '#ffffff'],
    ];
    for (const [rr, col] of rings) {
      ctx.beginPath();
      ctx.arc(radarCx, radarCy, rr, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
    }
    const near = sc.standings.slice(0, 3);
    for (const item of near) {
      const px = radarCx - item.rock.y * (radarR / RINK.rings.twelve);
      const py = radarCy + item.rock.x * (radarR / RINK.rings.twelve);
      ctx.beginPath();
      ctx.arc(px, py, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = TEAMS[item.rock.team].handle;
      ctx.fill();
      ctx.strokeStyle = '#101c28';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    for (let i = 0; i < 3; i += 1) {
      const rowY = 311 + i * 22;
      const item = near[i];
      ctx.textAlign = 'left';
      ctx.font = '10.5px "Segoe UI", sans-serif';
      if (item) {
        ctx.fillStyle = TEAMS[item.rock.team].accent;
        ctx.fillText(`${item.rock.team === 0 ? 'RED' : 'GLD'}`, x + 110, rowY);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(`${item.dist.toFixed(2)}m`, x + 138, rowY);
      } else {
        ctx.fillStyle = '#6f8aa6';
        ctx.fillText('—', x + 110, rowY);
      }
    }
    ctx.fillStyle = '#9ec5e3';
    ctx.font = '10px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(sc.scoringTeam === null ? 'No rocks in rings yet' : `${TEAMS[sc.scoringTeam].name} lying ${sc.points} point${sc.points === 1 ? '' : 's'}`, x + 11, 409);

    this.panelBox(ctx, x, 430, w, 188, 'RINK OPTIONS & RULES');
    const fgzText = match.fgzLimit === 0 ? 'FGZ RULE: OFF' : `FGZ RULE: ${match.fgzLimit}-ROCK`;
    this.addButton(ctx, view, 'cycle-fgz', x + 10, 458, w - 20, 26, fgzText, { fontSize: 11 });
    this.addButton(ctx, view, 'cycle-pace', x + 10, 490, w - 20, 26, `PACE: ${view.simSpeed.toFixed(1)}x`, { fontSize: 11 });
    this.addButton(ctx, view, 'cycle-camera', x + 10, 522, w - 20, 26, `CAMERA: ${view.cameraModeLabel}`, { fontSize: 11 });

    ctx.fillStyle = '#c5def2';
    ctx.font = '10px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('5-rock rule protects guards early.', x + 11, 565);
    ctx.fillText('F toggles smart auto-sweep.', x + 11, 581);
    ctx.fillText('M mutes · R straight · C camera', x + 11, 597);
  }

  drawEndSummaryPanel(ctx, view) {
    const match = view.match;
    const result = match.lastEndResult || { end: match.currentEnd, red: 0, gold: 0, scoringTeam: null, blank: true, nextHammer: match.hammer };
    const x = 998;
    const y = 104;
    const w = 272;
    const h = 514;
    this.panelBox(ctx, x, y, w, h);

    roundedRect(ctx, x + 10, y + 10, w - 20, 34, 7);
    ctx.fillStyle = '#17456e';
    ctx.fill();
    ctx.fillStyle = '#ffd84d';
    ctx.textAlign = 'center';
    ctx.font = 'bold 17px "Segoe UI", sans-serif';
    ctx.fillText(match.matchOver ? 'FINAL SCORE · MATCH OVER' : `END ${result.end} COMPLETE`, x + w / 2, y + 33);

    ctx.fillStyle = result.scoringTeam === null ? '#e6f3fd' : TEAMS[result.scoringTeam].accent;
    ctx.font = 'bold 22px "Segoe UI", sans-serif';
    const headline = result.scoringTeam === null ? 'BLANK END · NO SCORE' : `${TEAMS[result.scoringTeam].name} SCORES ${result.points}`;
    ctx.fillText(headline, x + w / 2, y + 72);
    ctx.fillStyle = '#b8d6ee';
    ctx.font = '11px "Segoe UI", sans-serif';
    ctx.fillText(result.scoringTeam === null ? 'House clears without a point' : `${result.points} rock${result.points === 1 ? '' : 's'} closer than opponent’s nearest`, x + w / 2, y + 90);

    // Mini house with actual resting stones and scoring badges.
    const rcx = x + 62;
    const rcy = y + 132;
    const rr = 40;
    [[rr, '#1f66b8'], [rr * 0.667, '#f2f8fd'], [rr * 0.333, '#d9322b'], [rr * 0.083, '#ffffff']].forEach(([r, c]) => {
      ctx.beginPath();
      ctx.arc(rcx, rcy, r, 0, Math.PI * 2);
      ctx.fillStyle = c;
      ctx.fill();
    });
    const sc = scoreEnd(match.rocks);
    for (const rock of match.rocks) {
      if (!rock.inPlay || rock.removed) continue;
      if (Math.hypot(rock.x, rock.y) > 2.4) continue;
      const px = rcx - rock.y * (rr / RINK.rings.twelve);
      const py = rcy + rock.x * (rr / RINK.rings.twelve);
      ctx.beginPath();
      ctx.arc(px, py, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = TEAMS[rock.team].handle;
      ctx.fill();
      ctx.strokeStyle = rock.team === sc.scoringTeam ? '#10233a' : 'rgba(0,0,0,0.35)';
      ctx.lineWidth = rock.team === sc.scoringTeam ? 1.5 : 1;
      ctx.stroke();
    }
    sc.standings.slice(0, 4).forEach((s, idx) => {
      const rowY = y + 100 + idx * 17;
      ctx.textAlign = 'left';
      ctx.font = '10.5px "Segoe UI", sans-serif';
      ctx.fillStyle = TEAMS[s.rock.team].accent;
      ctx.fillText(`${s.rock.team === 0 ? 'RED' : 'GLD'} #${s.rock.id}`, x + 116, rowY);
      ctx.fillStyle = s.scoring ? '#ffd84d' : '#d4e8f8';
      ctx.fillText(`${s.dist.toFixed(2)}m${s.scoring ? ' ★' : ''}`, x + 184, rowY);
    });

    // End-by-end scoreboard history table beside the live sheet with fixed non-overlapping rows.
    const tx = x + 12;
    const ty = y + 198;
    const tw = w - 24;
    ctx.fillStyle = '#8ec7ee';
    ctx.font = 'bold 10.5px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('SCOREBOARD HISTORY', tx, ty);
    const cols = [tx + 4, tx + 42, tx + 86, tx + 134];
    ctx.fillStyle = '#173350';
    ctx.fillRect(tx, ty + 6, tw, 20);
    ctx.fillStyle = '#dcefff';
    ctx.font = 'bold 10px "Segoe UI", sans-serif';
    ctx.fillText('END', cols[0], ty + 20);
    ctx.fillText('RED', cols[1], ty + 20);
    ctx.fillText('GOLD', cols[2], ty + 20);
    ctx.fillText('HAMMER NEXT', cols[3], ty + 20);

    const totalRows = Math.min(10, Math.max(match.totalEnds, match.history.length));
    const rowH = Math.min(17.5, 176 / totalRows);
    const rowStart = y + 236;
    for (let i = 0; i < totalRows; i += 1) {
      const hRow = match.history[i];
      const ry = rowStart + i * rowH;
      if (hRow && hRow.end === result.end) {
        ctx.fillStyle = 'rgba(240,191,36,0.18)';
        ctx.fillRect(tx, ry, tw, rowH);
      }
      ctx.font = `${hRow && hRow.end === result.end ? 'bold ' : ''}10.5px "Segoe UI", sans-serif`;
      ctx.fillStyle = hRow ? '#ffffff' : '#54708e';
      ctx.textAlign = 'left';
      ctx.fillText(String(hRow ? hRow.end : i + 1), cols[0], ry + rowH - 5);
      ctx.fillStyle = hRow && hRow.red ? '#ff8b80' : '#6f8aa6';
      ctx.fillText(!hRow ? '·' : String(hRow.red), cols[1] + 8, ry + rowH - 5);
      ctx.fillStyle = hRow && hRow.gold ? '#ffe074' : '#6f8aa6';
      ctx.fillText(!hRow ? '·' : String(hRow.gold), cols[2] + 10, ry + rowH - 5);
      if (hRow) {
        let hAfter = match.initialHammer;
        for (let k = 0; k <= i; k += 1) {
          const hr = match.history[k];
          if (hr && (hr.red + hr.gold) > 0 && hr.scoringTeam !== null) hAfter = 1 - hr.scoringTeam;
        }
        ctx.fillStyle = TEAMS[hAfter].accent;
        ctx.fillText(hAfter === 0 ? '→ RED' : '→ GOLD', cols[3] + 12, ry + rowH - 5);
      }
    }

    const footY = y + 424;
    roundedRect(ctx, tx, footY, tw, 24, 5);
    ctx.fillStyle = '#0c2034';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px "Segoe UI", sans-serif';
    ctx.fillText(`TOTAL   RED ${match.scores[0]}  —  ${match.scores[1]} GOLD`, tx + 12, footY + 16);

    ctx.fillStyle = '#c8e4f8';
    ctx.font = '11px "Segoe UI", sans-serif';
    const nextText = match.matchOver
      ? `${match.scores[0] > match.scores[1] ? 'Red' : 'Gold'} wins the match ${match.scores[0]}–${match.scores[1]}!`
      : result.blank
        ? `Blank end: ${TEAMS[result.nextHammer].name} keeps hammer.`
        : `Hammer to ${TEAMS[result.nextHammer].name} next end.`;
    ctx.fillText(nextText, tx + 2, y + 464);

    this.addButton(ctx, view, 'next-end', x + 14, y + h - 40, w - 28, 30, match.matchOver ? 'PLAY AGAIN · ENTER' : `START END ${match.currentEnd + 1} · ENTER`, {
      variant: 'gold',
      fontSize: 12,
    });
  }

  drawHelpPanel(ctx, view) {
    const x = 998;
    const y = 104;
    const w = 272;
    const h = 514;
    this.panelBox(ctx, x, y, w, h, 'HOW TO PLAY ROCKLINE · HELP');
    const lines = [
      ['AIM & THROW', [
        'Move mouse over the sheet to aim.',
        'Click ice or press Enter to deliver.',
        '← → adjust angle · ↑ ↓ fine weight.',
      ]],
      ['WEIGHT & HANDLE', [
        'Keys 1–5: Guard, Draw, Control, Hit, Peel.',
        'Q: counterclockwise (curls left).',
        'E: clockwise (curls right). R: straight.',
      ]],
      ['SWEEPING', [
        'Hold SPACE or left mouse button while',
        'the rock slides — or toggle AUTO [F].',
        'Brushing reduces friction and curl:',
        'rock carries further on a straighter line.',
      ]],
      ['SCORING & HAMMER', [
        '8 stones per team; non-hammer team',
        'throws first. Closest stones to the',
        'button score 1 point each. Scorer gives',
        'up hammer; blank end keeps hammer.',
      ]],
      ['RULES ON ICE', [
        'Short of far hog line: removed.',
        'Free Guard Zone protects early guards;',
        'use the 5-rock, 4-rock or off toggle.',
      ]],
    ];
    let cy = y + 42;
    for (const [heading, body] of lines) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#f0bf24';
      ctx.font = 'bold 11px "Segoe UI", sans-serif';
      ctx.fillText(heading, x + 13, cy);
      cy += 15;
      ctx.fillStyle = '#dceefc';
      ctx.font = '10.5px "Segoe UI", sans-serif';
      for (const line of body) {
        ctx.fillText(line, x + 13, cy);
        cy += 14;
      }
      cy += 6;
    }
    this.addButton(ctx, view, 'toggle-help', x + 14, y + h - 40, w - 28, 30, 'CLOSE HELP · H', { variant: 'gold' });
  }

  wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 4) {
    const words = String(text || '').split(/\s+/);
    let line = '';
    let lines = 0;
    for (let i = 0; i < words.length; i += 1) {
      const test = line ? `${line} ${words[i]}` : words[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, y + lines * lineHeight);
        lines += 1;
        line = words[i];
        if (lines >= maxLines) return;
      } else {
        line = test;
      }
    }
    if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineHeight);
  }
}

export { clamp };
