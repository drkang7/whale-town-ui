// Studio-grade 2D indie RPG vector-illustrated monster & Mythic Boss art for WhaleTown HD Expedition Theater (1280x720 HiDPI Canvas2D).
// Aesthetic: Hollow Knight x Slay the Spire x Dave the Diver — multi-stop gradients, specular highlights,
// bioluminescent glows, bold crisp dark-ink outlines (#140d1f), expressive eyes, and fluid multi-part animation.
// Every monster is centered around local origin (0, 0) facing LEFT (-X).

const INK = '#140d1f';
const TAU = Math.PI * 2;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeOutCubic(x) {
  const t = clamp(x, 0, 1);
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutSine(x) {
  const t = clamp(x, 0, 1);
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

// Asymmetric snappy impulse peaking around x = 0.28 for punchy melee/chomp strikes
function attackImpulse(x) {
  const t = clamp(x, 0, 1);
  if (t <= 0.28) return easeOutCubic(t / 0.28);
  return Math.pow(1 - (t - 0.28) / 0.72, 1.65);
}

function hash1(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// ============================================================================
// Shared Illustration Helpers
// ============================================================================

function glowOrb(g, x, y, r, innerCol, midCol, alpha = 1) {
  if (r <= 0.5 || alpha <= 0.005) return;
  g.save();
  g.globalAlpha *= alpha;
  const grad = g.createRadialGradient(x, y, 0, x, y, r);
  grad.addColorStop(0, innerCol);
  grad.addColorStop(0.42, midCol);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
  g.restore();
}

function strokeFill(g, fillStyle, strokeStyle = INK, lw = 2.8) {
  if (fillStyle) {
    g.fillStyle = fillStyle;
    g.fill();
  }
  if (strokeStyle && lw > 0) {
    g.strokeStyle = strokeStyle;
    g.lineWidth = lw;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.stroke();
  }
}

function roundedRectPath(g, x, y, w, h, r) {
  const rr = Math.min(r, Math.abs(w) * 0.5, Math.abs(h) * 0.5);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.lineTo(x + w - rr, y);
  g.quadraticCurveTo(x + w, y, x + w, y + rr);
  g.lineTo(x + w, y + h - rr);
  g.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  g.lineTo(x + rr, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - rr);
  g.lineTo(x, y + rr);
  g.quadraticCurveTo(x, y, x + rr, y);
  g.closePath();
}

function drawRivets(g, pts, r = 2.0, hi = '#ffe8b5', base = '#4a2b18') {
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i];
    g.fillStyle = base;
    g.beginPath();
    g.arc(x, y, r + 0.5, 0, TAU);
    g.fill();
    g.fillStyle = hi;
    g.beginPath();
    g.arc(x - r * 0.28, y - r * 0.28, r * 0.58, 0, TAU);
    g.fill();
  }
}

function drawFang(g, x, y, len, baseW, angle, tipCol = '#ffffff', rootCol = '#dce6f2', lw = 2.0) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  const grad = g.createLinearGradient(0, 0, 0, len);
  grad.addColorStop(0, rootCol);
  grad.addColorStop(0.6, tipCol);
  grad.addColorStop(1, '#ffffff');
  g.beginPath();
  g.moveTo(-baseW * 0.5, 0);
  g.quadraticCurveTo(-baseW * 0.35, len * 0.55, 0, len);
  g.quadraticCurveTo(baseW * 0.35, len * 0.55, baseW * 0.5, 0);
  g.closePath();
  strokeFill(g, grad, INK, lw);
  // Specular streak
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 1.1;
  g.beginPath();
  g.moveTo(-baseW * 0.14, len * 0.18);
  g.lineTo(-baseW * 0.04, len * 0.72);
  g.stroke();
  g.restore();
}

// Draws a smooth tapered tentacle or whip along a polyline with optional segments / suckers
function drawTaperedLimb(g, pts, wStart, wEnd, fillStyle, lw = 2.6, opts = {}) {
  const n = pts.length;
  if (n < 2) return;
  const left = [];
  const right = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(n - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dy = next[1] - prev[1];
    const d = Math.hypot(dx, dy) || 1;
    dx /= d;
    dy /= d;
    const nx = -dy;
    const ny = dx;
    const w = lerp(wStart, wEnd, Math.pow(u, opts.taperPow ?? 0.85)) * 0.5;
    left.push([pts[i][0] + nx * w, pts[i][1] + ny * w]);
    right.push([pts[i][0] - nx * w, pts[i][1] - ny * w]);
  }
  g.beginPath();
  g.moveTo(left[0][0], left[0][1]);
  for (let i = 1; i < n; i++) {
    const p0 = left[i - 1];
    const p1 = left[i];
    g.quadraticCurveTo(p0[0], p0[1], (p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5);
  }
  g.lineTo(left[n - 1][0], left[n - 1][1]);
  g.lineTo(right[n - 1][0], right[n - 1][1]);
  for (let i = n - 2; i >= 0; i--) {
    const p0 = right[i + 1];
    const p1 = right[i];
    g.quadraticCurveTo(p0[0], p0[1], (p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5);
  }
  g.closePath();
  strokeFill(g, fillStyle, INK, lw);

  // Optional mechanical armor rings
  if (opts.rings) {
    g.save();
    g.strokeStyle = opts.ringCol || '#3d1e12';
    g.lineWidth = opts.ringW || 1.9;
    for (let i = 1; i < n - 1; i++) {
      g.beginPath();
      g.moveTo(left[i][0], left[i][1]);
      g.lineTo(right[i][0], right[i][1]);
      g.stroke();
      if (opts.ringHi) {
        g.strokeStyle = opts.ringHi;
        g.lineWidth = 1.0;
        g.beginPath();
        g.moveTo(lerp(left[i][0], right[i][0], 0.2), lerp(left[i][1], right[i][1], 0.2));
        g.lineTo(lerp(left[i][0], right[i][0], 0.65), lerp(left[i][1], right[i][1], 0.65));
        g.stroke();
        g.strokeStyle = opts.ringCol || '#3d1e12';
        g.lineWidth = opts.ringW || 1.9;
      }
    }
    g.restore();
  }

  // Optional glowing sucker nodes along inner edge
  if (opts.suckerCol) {
    for (let i = 1; i < n - 1; i++) {
      const side = opts.suckerSide === 'right' ? right[i] : left[i];
      const sr = lerp(wStart * 0.22, wEnd * 0.35, i / (n - 1));
      g.fillStyle = opts.suckerCol;
      g.beginPath();
      g.arc(side[0], side[1], Math.max(1.4, sr), 0, TAU);
      g.fill();
    }
  }
}

// Expressive RPG monster eye reacting to anim.eyeMood
function drawExpressiveEye(g, x, y, rx, ry, irisCol, coreCol, anim, opts = {}) {
  const mood = anim.eyeMood;
  const glowR = opts.glowR ?? Math.max(rx, ry) * 2.5;
  const slit = opts.slit ?? false;
  const angryTilt = opts.angryTilt ?? 0.25;

  g.save();
  g.translate(x, y);

  if (mood === 'ko') {
    // Dimmed KO cross/shut eye
    g.strokeStyle = INK;
    g.lineWidth = 2.6;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-rx * 0.75, -ry * 0.55);
    g.lineTo(rx * 0.75, ry * 0.55);
    g.moveTo(rx * 0.75, -ry * 0.55);
    g.lineTo(-rx * 0.75, ry * 0.55);
    g.stroke();
    g.restore();
    return;
  }

  if (mood === 'wince') {
    // Sharp hit wince chevron (> facing left)
    g.strokeStyle = '#fff5d6';
    g.lineWidth = 3.2;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(rx * 0.85, -ry * 0.7);
    g.lineTo(-rx * 0.65, 0);
    g.lineTo(rx * 0.85, ry * 0.7);
    g.stroke();
    g.strokeStyle = INK;
    g.lineWidth = 1.6;
    g.stroke();
    g.restore();
    return;
  }

  const flare = mood === 'fierce' ? 1.28 : mood === 'charge' ? 1.15 : 1.0;
  glowOrb(g, 0, 0, glowR * flare, coreCol, irisCol, mood === 'fierce' ? 0.65 : 0.38);

  // Outer eye socket / sclera
  g.save();
  g.rotate(angryTilt * (mood === 'charge' ? 1.35 : mood === 'fierce' ? 1.5 : 1));
  const sclGrad = g.createRadialGradient(-rx * 0.2, -ry * 0.15, 0, 0, 0, Math.max(rx, ry));
  sclGrad.addColorStop(0, '#ffffff');
  sclGrad.addColorStop(0.45, coreCol);
  sclGrad.addColorStop(1, irisCol);

  g.beginPath();
  g.ellipse(0, 0, rx, ry * (mood === 'charge' ? 0.82 : 1), 0, 0, TAU);
  strokeFill(g, sclGrad, INK, opts.lw ?? 2.2);

  // Pupil (faces slightly left toward heroes)
  const px = -rx * 0.22;
  g.fillStyle = INK;
  g.beginPath();
  if (slit) {
    const sw = mood === 'fierce' ? rx * 0.2 : rx * 0.26;
    g.ellipse(px, 0, sw, ry * 0.78, 0, 0, TAU);
  } else {
    const pr = Math.min(rx, ry) * (mood === 'fierce' ? 0.44 : 0.52);
    g.arc(px, 0, pr, 0, TAU);
  }
  g.fill();

  // Crisp glossy specular dots
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(px - rx * 0.22, -ry * 0.26, Math.max(1.2, rx * 0.22), 0, TAU);
  g.fill();
  g.beginPath();
  g.arc(px + rx * 0.26, ry * 0.2, Math.max(0.8, rx * 0.11), 0, TAU);
  g.fill();

  // Fierce upper brow shadow lid
  if (opts.browCol) {
    g.fillStyle = opts.browCol;
    g.beginPath();
    g.moveTo(-rx * 1.15, -ry * 0.25);
    g.lineTo(rx * 1.15, -ry * 0.85);
    g.lineTo(rx * 1.15, -ry * 1.45);
    g.lineTo(-rx * 1.15, -ry * 1.05);
    g.closePath();
    strokeFill(g, opts.browCol, INK, 2.0);
  }

  g.restore();
  g.restore();
}

// ============================================================================
// Kinematic Pose Calculator
// ============================================================================

function computeAnim(t, pose, isBoss) {
  const state = String(pose?.state || 'idle').toLowerCase();
  const st = clamp(Number(pose?.stateT ?? 0) || 0, 0, 1);
  const hpRatio = clamp(pose?.hpRatio == null ? 1 : Number(pose.hpRatio), 0, 1);

  const bobSpd = isBoss ? 1.85 : 2.55;
  const bobAmp = isBoss ? 5.2 : 3.6;
  let bobY = Math.sin(t * bobSpd) * bobAmp;
  let breathX = 1 + Math.sin(t * bobSpd - 0.6) * (isBoss ? 0.018 : 0.028);
  let breathY = 1 - Math.sin(t * bobSpd - 0.6) * (isBoss ? 0.018 : 0.028);
  let lungeX = 0;
  let lungeY = 0;
  let tilt = Math.sin(t * (bobSpd * 0.65)) * 0.025;

  let windup = 0;
  let attack = 0;
  let hit = 0;
  let hitKind = '';
  let ko = 0;
  let glitchX = 0;
  let shiverX = 0;
  let eyeMood = 'normal';

  if (state === 'windup') {
    windup = easeOutCubic(st);
    const quiver = Math.sin(t * 36) * 1.4 * windup;
    lungeX = (isBoss ? 18 : 13) * windup + quiver;
    lungeY = (isBoss ? -5 : -4) * windup;
    tilt += 0.1 * windup;
    breathX *= 1 - 0.06 * windup;
    breathY *= 1 + 0.07 * windup;
    eyeMood = 'charge';
  } else if (state === 'attack') {
    attack = attackImpulse(st);
    lungeX = -(isBoss ? 36 : 28) * attack;
    lungeY = (isBoss ? 4 : 3) * attack;
    tilt -= (isBoss ? 0.11 : 0.15) * attack;
    breathX *= 1 + 0.09 * attack;
    breathY *= 1 - 0.07 * attack;
    eyeMood = 'fierce';
  } else if (state === 'hit_melee') {
    hit = Math.pow(1 - st, 1.4);
    hitKind = 'melee';
    lungeX = (isBoss ? 22 : 20) * hit;
    lungeY = -4 * Math.sin(st * Math.PI);
    tilt += (isBoss ? 0.15 : 0.22) * hit;
    breathX *= 1 - 0.14 * hit;
    breathY *= 1 + 0.13 * hit;
    eyeMood = hit > 0.25 ? 'wince' : 'normal';
  } else if (state === 'hit_fire') {
    hit = Math.pow(1 - st, 1.35);
    hitKind = 'fire';
    lungeX = (isBoss ? 15 : 14) * hit;
    lungeY = -(isBoss ? 14 : 15) * Math.sin(clamp(st * 1.25, 0, 1) * Math.PI);
    tilt += 0.16 * hit;
    breathX *= 1 - 0.08 * hit;
    breathY *= 1 + 0.09 * hit;
    eyeMood = hit > 0.22 ? 'wince' : 'normal';
  } else if (state === 'hit_cyber') {
    hit = Math.pow(1 - st, 1.25);
    hitKind = 'cyber';
    glitchX = Math.sin(st * 62 + t * 85) * (isBoss ? 10 : 8.5) * hit;
    lungeX = (isBoss ? 10 : 9) * hit + glitchX;
    tilt += Math.sin(st * 45) * 0.09 * hit;
    eyeMood = hit > 0.2 ? 'wince' : 'normal';
  } else if (state === 'hit_poison') {
    hit = Math.pow(1 - st, 1.3);
    hitKind = 'poison';
    shiverX = Math.sin(st * 48 + t * 40) * 5.2 * hit;
    lungeX = 7 * hit + shiverX;
    lungeY = 4 * hit;
    tilt += 0.08 * hit;
    breathX *= 1 - 0.05 * hit;
    breathY *= 1 + 0.06 * hit;
    eyeMood = hit > 0.25 ? 'wince' : 'normal';
  } else if (state === 'hit_shield') {
    hit = Math.pow(1 - st, 1.5);
    hitKind = 'shield';
    lungeX = 6.5 * hit;
    tilt += 0.05 * hit;
    eyeMood = 'normal';
  } else if (state === 'ko') {
    ko = easeOutCubic(st > 0 ? st : 1);
    bobY *= 1 - ko * 0.85;
    lungeX = (isBoss ? 14 : 10) * ko;
    lungeY = (isBoss ? 22 : 18) * ko;
    tilt = (isBoss ? 0.24 : 0.34) * ko;
    breathX = lerp(1, 0.96, ko);
    breathY = lerp(1, 0.88, ko);
    eyeMood = 'ko';
  }

  return {
    t,
    state,
    st,
    hpRatio,
    isLowHp: hpRatio <= 0.25,
    isCritical: hpRatio <= 0.2,
    bobY,
    breathX,
    breathY,
    lungeX,
    lungeY,
    tilt,
    windup,
    attack,
    hit,
    hitKind,
    ko,
    glitchX,
    shiverX,
    eyeMood,
  };
}

// ============================================================================
// 1. C05_SINGULARITY — 失落主控鲸·奇点 (COLOSSAL MYTHIC FINAL BOSS!)
// Bounds: roughly -135..+135 X, -95..+95 Y
// ============================================================================

function drawSingularityRingHalf(g, cx, cy, rx, ry, rot, phase, primaryCol, accentCol, isFront, critical, t) {
  g.save();
  g.translate(cx, cy);
  g.rotate(rot);

  const segs = 28;
  const startAngle = isFront ? 0 : Math.PI;
  const endAngle = isFront ? Math.PI : TAU;
  const step = Math.PI / segs;

  // Soft outer holographic glow band
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.strokeStyle = primaryCol;
  g.globalAlpha = critical ? 0.2 + 0.16 * Math.sin(t * 26) : 0.24;
  g.lineWidth = 7.5;
  g.beginPath();
  g.ellipse(0, 0, rx, ry, 0, startAngle, endAngle);
  g.stroke();
  g.restore();

  // Segmented holographic protocol ticks & arcs
  for (let i = 0; i < segs; i++) {
    const a0 = startAngle + i * step;
    const a1 = a0 + step * 0.72;
    const idx = Math.floor((i + phase * 6) % 7);

    // Critical damage: ragged dropped & flickering magenta-jittering segments!
    if (critical) {
      const flicker = hash1(i * 13.7 + Math.floor(t * 14));
      if (flicker < 0.24) continue;
    }

    const rJitter = critical ? (hash1(i * 7.3 + Math.floor(t * 18)) - 0.5) * 6 : 0;
    const col = critical && idx % 3 === 0 ? '#ff3385' : idx === 0 ? accentCol : primaryCol;

    g.strokeStyle = col;
    g.lineWidth = idx === 0 ? 3.2 : 1.9;
    g.globalAlpha = isFront ? 0.92 : 0.52;
    g.beginPath();
    g.ellipse(0, 0, rx + rJitter, ry + rJitter * 0.4, 0, a0, a1);
    g.stroke();

    // Inner rune ticks every 4th segment
    if (i % 4 === 0) {
      const midA = (a0 + a1) * 0.5;
      const x0 = Math.cos(midA) * (rx - 5 + rJitter);
      const y0 = Math.sin(midA) * (ry - 3 + rJitter * 0.4);
      const x1 = Math.cos(midA) * (rx + 5 + rJitter);
      const y1 = Math.sin(midA) * (ry + 3 + rJitter * 0.4);
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
    }
  }

  // Orbiting glowing protocol nodes
  for (let k = 0; k < 3; k++) {
    const ang = (phase + k * (TAU / 3)) % TAU;
    const normAng = ang < 0 ? ang + TAU : ang;
    const onFront = normAng >= 0 && normAng <= Math.PI;
    if (onFront !== isFront) continue;
    const nx = Math.cos(normAng) * rx;
    const ny = Math.sin(normAng) * ry;
    glowOrb(g, nx, ny, 9.5, '#ffffff', k === 0 ? accentCol : primaryCol, isFront ? 0.95 : 0.55);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(nx, ny, 2.5, 0, TAU);
    g.fill();
  }

  g.restore();
}

function drawSingularityBoss(g, anim) {
  const { t, windup, attack, isCritical } = anim;
  const ringSpeed = 1 + windup * 2.2 + attack * 3.0 + (isCritical ? 1.1 : 0);
  const tailWave = Math.sin(t * 2.4) * 9 + attack * 8;
  const finWave = Math.sin(t * 2.1 - 0.8) * 7;
  const jawOpen = 0.08 + Math.sin(t * 1.9) * 0.04 + windup * 0.58 + attack * 0.42;
  const ringScale = 1 - windup * 0.08 + attack * 0.1;

  // Ambient cosmic abyss aura behind colossal boss
  glowOrb(
    g, -18, 2, 128,
    isCritical ? 'rgba(255,40,115,0.28)' : 'rgba(92,50,190,0.22)',
    'rgba(34,242,255,0.12)',
    0.85 + attack * 0.3
  );

  // --- LAYER 1: BACK HALVES OF DUAL COUNTER-ROTATING 3D HOLOGRAPHIC RINGS ---
  drawSingularityRingHalf(
    g, -4, 4, 124 * ringScale, 42 * ringScale, -0.26,
    t * 0.72 * ringSpeed, '#36f4ff', '#ff3b8d', false, isCritical, t
  );
  drawSingularityRingHalf(
    g, 6, -2, 114 * ringScale, 36 * ringScale, 0.34,
    -t * 0.95 * ringSpeed + 1.4, '#8c6eff', '#5efaff', false, isCritical, t
  );

  // --- LAYER 2: BACK PECTORAL FIN (DARKER DEPTH LAYER) ---
  g.save();
  g.translate(-22, 30);
  g.rotate(0.18 - finWave * 0.018);
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(18, 26, 36, 44);
  g.quadraticCurveTo(14, 42, -16, 22);
  g.closePath();
  strokeFill(g, '#160d2c', INK, 2.8);
  g.restore();

  // --- LAYER 3: FORKED CYBERNETIC ENERGY-BLADE TAIL FLUKES ---
  g.save();
  g.translate(64, 4);
  g.rotate(tailWave * 0.012);

  // Tail peduncle armor segments
  const pedGrad = g.createLinearGradient(-10, -24, 38, 24);
  pedGrad.addColorStop(0, '#1e153c');
  pedGrad.addColorStop(0.5, '#332561');
  pedGrad.addColorStop(1, '#150d29');
  g.beginPath();
  g.moveTo(-14, -22);
  g.quadraticCurveTo(14, -18, 36, -7);
  g.lineTo(36, 9);
  g.quadraticCurveTo(14, 20, -14, 22);
  g.closePath();
  strokeFill(g, pedGrad, INK, 3.0);

  // Upper energy-blade tail fluke
  const flukeGradU = g.createLinearGradient(26, -6, 66, -54);
  flukeGradU.addColorStop(0, '#2a1d54');
  flukeGradU.addColorStop(0.55, '#463382');
  flukeGradU.addColorStop(1, '#4cf5ff');
  g.beginPath();
  g.moveTo(28, -6);
  g.bezierCurveTo(38, -28, 52, -46, 66, -54 + tailWave * 0.3);
  g.bezierCurveTo(60, -32, 56, -14, 44, 0);
  g.closePath();
  strokeFill(g, flukeGradU, INK, 3.0);

  // Lower energy-blade tail fluke
  const flukeGradL = g.createLinearGradient(26, 8, 66, 56);
  flukeGradL.addColorStop(0, '#241848');
  flukeGradL.addColorStop(0.58, '#3b2872');
  flukeGradL.addColorStop(1, '#4cf5ff');
  g.beginPath();
  g.moveTo(28, 8);
  g.bezierCurveTo(40, 26, 54, 44, 66, 54 - tailWave * 0.25);
  g.bezierCurveTo(58, 32, 52, 16, 44, 2);
  g.closePath();
  strokeFill(g, flukeGradL, INK, 3.0);

  // Blazing cyan energy blade trim along tail edges
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.strokeStyle = isCritical ? '#ff4f9a' : '#6af8ff';
  g.lineWidth = 3.2;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(39, -20);
  g.quadraticCurveTo(54, -38, 63, -50 + tailWave * 0.3);
  g.moveTo(39, 20);
  g.quadraticCurveTo(54, 38, 63, 50 - tailWave * 0.25);
  g.stroke();
  g.restore();

  // Tail armor plate ribs
  g.strokeStyle = '#6cf4ff';
  g.lineWidth = 2.0;
  g.beginPath();
  g.moveTo(6, -15);
  g.lineTo(10, 14);
  g.moveTo(20, -11);
  g.lineTo(23, 11);
  g.stroke();
  g.restore();

  // --- LAYER 4: DORSAL CYBERNETIC THRUSTER FINS ---
  g.save();
  g.beginPath();
  g.moveTo(-2, -44);
  g.quadraticCurveTo(22, -68, 44, -56);
  g.quadraticCurveTo(32, -44, 30, -34);
  g.closePath();
  const dorsalGrad = g.createLinearGradient(0, -64, 38, -36);
  dorsalGrad.addColorStop(0, '#6279a8');
  dorsalGrad.addColorStop(0.5, '#333b66');
  dorsalGrad.addColorStop(1, '#1a1333');
  strokeFill(g, dorsalGrad, INK, 2.8);
  // Glowing dorsal vent slit
  g.strokeStyle = '#52f6ff';
  g.lineWidth = 2.6;
  g.beginPath();
  g.moveTo(10, -49);
  g.quadraticCurveTo(24, -56, 36, -52);
  g.stroke();
  g.restore();

  // --- LAYER 5: HINGED ARMORED LOWER JAW & PLASMA THROAT ---
  g.save();
  g.translate(-22, 18);
  g.rotate(-jawOpen * 0.56); // Opens downward-left!

  // Inner glowing plasma throat visible when jaw opens
  if (jawOpen > 0.1) {
    const throatGrad = g.createRadialGradient(-38, -6, 2, -38, -4, 48);
    throatGrad.addColorStop(0, '#ffffff');
    throatGrad.addColorStop(0.32, '#ff3380');
    throatGrad.addColorStop(0.7, '#6f1b9c');
    throatGrad.addColorStop(1, 'rgba(20,8,40,0)');
    g.fillStyle = throatGrad;
    g.beginPath();
    g.ellipse(-34, -4, 42, 16 + jawOpen * 14, 0.12, 0, TAU);
    g.fill();
  }

  // Heavy lower mandible steel plate
  const jawGrad = g.createLinearGradient(-84, 0, 12, 26);
  jawGrad.addColorStop(0, '#5a6f96');
  jawGrad.addColorStop(0.45, '#334063');
  jawGrad.addColorStop(1, '#161129');
  g.beginPath();
  g.moveTo(14, 2);
  g.lineTo(-74, 2);
  g.quadraticCurveTo(-86, 6, -80, 17);
  g.quadraticCurveTo(-50, 32, 12, 22);
  g.closePath();
  strokeFill(g, jawGrad, INK, 3.2);

  // Energy fangs along lower jaw
  for (let i = 0; i < 4; i++) {
    const fx = -68 + i * 16;
    drawFang(g, fx, 2, -10 - (i % 2) * 3, 6.5, 0.1, '#aefcff', '#52e8ff', 1.7);
  }
  // Glowing chin vents
  g.strokeStyle = '#ff4488';
  g.lineWidth = 2.2;
  g.beginPath();
  g.moveTo(-64, 15);
  g.lineTo(-36, 19);
  g.moveTo(-28, 19);
  g.lineTo(-6, 17);
  g.stroke();
  g.restore();

  // --- LAYER 6: COLOSSAL OBSIDIAN-INDIGO ARMORED WHALE BODY ---
  g.save();
  const bodyGrad = g.createLinearGradient(-95, -56, 65, 48);
  bodyGrad.addColorStop(0, '#3a2b70');
  bodyGrad.addColorStop(0.32, '#24184a');
  bodyGrad.addColorStop(0.72, '#171033');
  bodyGrad.addColorStop(1, '#0e0920');

  const traceBossBody = () => {
    g.beginPath();
    g.moveTo(-104, 10);
    g.bezierCurveTo(-108, -26, -78, -54, -22, -52);
    g.bezierCurveTo(26, -50, 62, -30, 82, -8);
    g.bezierCurveTo(86, 6, 78, 22, 62, 28);
    g.bezierCurveTo(32, 40, -14, 38, -42, 28);
    g.bezierCurveTo(-68, 20, -92, 22, -104, 10);
    g.closePath();
  };
  traceBossBody();
  strokeFill(g, bodyGrad, INK, 3.4);

  // Clip interior armor plates, circuit veins, reality fissures, and highlights inside body
  g.save();
  g.clip();

  // Top-left cool rim specular sheen
  const rimGrad = g.createLinearGradient(-102, -54, -18, 4);
  rimGrad.addColorStop(0, 'rgba(130, 235, 255, 0.34)');
  rimGrad.addColorStop(0.45, 'rgba(120, 95, 215, 0.14)');
  rimGrad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rimGrad;
  g.fillRect(-110, -60, 200, 105);

  // Layered slate-steel & obsidian carapace armor plates
  const plateGrad1 = g.createLinearGradient(-86, -54, -14, -8);
  plateGrad1.addColorStop(0, '#6277a6');
  plateGrad1.addColorStop(0.38, '#3d4a75');
  plateGrad1.addColorStop(1, '#1e2140');
  g.beginPath();
  g.moveTo(-98, -8);
  g.bezierCurveTo(-86, -42, -52, -54, -10, -50);
  g.lineTo(-18, -16);
  g.quadraticCurveTo(-56, -14, -98, -8);
  g.closePath();
  strokeFill(g, plateGrad1, INK, 2.4);

  // Mid carapace armor plate
  const plateGrad2 = g.createLinearGradient(-16, -52, 44, -2);
  plateGrad2.addColorStop(0, '#556896');
  plateGrad2.addColorStop(0.45, '#333d66');
  plateGrad2.addColorStop(1, '#191936');
  g.beginPath();
  g.moveTo(-12, -51);
  g.bezierCurveTo(18, -48, 44, -36, 58, -16);
  g.lineTo(34, -4);
  g.quadraticCurveTo(6, -14, -18, -16);
  g.closePath();
  strokeFill(g, plateGrad2, INK, 2.4);

  // Belly under-rib steel plating
  g.fillStyle = '#252c4a';
  g.beginPath();
  g.moveTo(-64, 24);
  g.quadraticCurveTo(-8, 42, 64, 26);
  g.lineTo(64, 48);
  g.lineTo(-70, 48);
  g.closePath();
  g.fill();

  // Inlaid glowing neon-cyan circuit veins across carapace!
  const pulse = 0.72 + 0.28 * Math.sin(t * 4.2);
  g.save();
  g.strokeStyle = '#3ef4ff';
  g.lineWidth = 2.4;
  g.globalAlpha = pulse;
  g.beginPath();
  // Cranial circuit line
  g.moveTo(-88, -20);
  g.lineTo(-64, -34);
  g.lineTo(-34, -34);
  g.lineTo(-22, -22);
  // Flank main bus
  g.moveTo(-14, -10);
  g.lineTo(14, -10);
  g.lineTo(28, -22);
  g.lineTo(54, -22);
  // Vertical rib conduits
  g.moveTo(4, -42);
  g.lineTo(2, -10);
  g.lineTo(14, 18);
  g.moveTo(28, -36);
  g.lineTo(26, -8);
  g.lineTo(36, 16);
  g.moveTo(48, -24);
  g.lineTo(48, 12);
  g.stroke();

  // Circuit node dots
  g.fillStyle = '#d8feff';
  const nodes = [[-64, -34], [-34, -34], [14, -10], [28, -22], [14, 18], [36, 16]];
  for (const [nx, ny] of nodes) {
    g.beginPath();
    g.arc(nx, ny, 2.6, 0, TAU);
    g.fill();
  }
  g.restore();

  // Crimson-magenta reality fissures glowing along lower-mid flank
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.strokeStyle = '#ff2a78';
  g.lineWidth = 4.2;
  g.globalAlpha = 0.55 + 0.25 * Math.sin(t * 5.6) + windup * 0.25;
  g.beginPath();
  g.moveTo(-34, 12);
  g.lineTo(-14, 4);
  g.lineTo(4, 10);
  g.lineTo(24, 1);
  g.lineTo(46, 8);
  g.stroke();
  g.strokeStyle = '#ffc2dd';
  g.lineWidth = 1.6;
  g.globalAlpha = 0.9;
  g.stroke();
  g.restore();

  // Glowing energy vent gills behind the jaw
  for (let i = 0; i < 4; i++) {
    const gx = -24 + i * 10;
    const gy = 8 + i * 1.4;
    g.strokeStyle = INK;
    g.lineWidth = 4.4;
    g.beginPath();
    g.moveTo(gx, gy - 8);
    g.quadraticCurveTo(gx + 3, gy, gx - 1, gy + 11);
    g.stroke();
    g.strokeStyle = i % 2 === 0 ? '#50f7ff' : '#ff4d94';
    g.lineWidth = 2.0;
    g.stroke();
  }

  // Armor rivets along main brow plate
  drawRivets(g, [[-78, -26], [-62, -38], [-42, -43], [-22, -44], [12, -41], [34, -32]], 1.8, '#a6c6f0', '#16132b');

  // --- CRITICAL LOW-HP BATTLE-DAMAGED ARMOR FISSURES (<= 20% HP!) ---
  if (isCritical) {
    const dmgPulse = 0.65 + 0.35 * Math.sin(t * 17);
    g.save();
    g.strokeStyle = '#120518';
    g.lineWidth = 4.6;
    const cracks = [
      [[-76, -34], [-60, -20], [-66, -6], [-48, 2]],
      [[-10, -44], [2, -26], [-8, -10], [8, 8]],
      [[26, -32], [38, -14], [30, 4], [48, 16]],
    ];
    for (const c of cracks) {
      g.beginPath();
      g.moveTo(c[0][0], c[0][1]);
      for (let i = 1; i < c.length; i++) g.lineTo(c[i][0], c[i][1]);
      g.stroke();
    }
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = '#ff2277';
    g.lineWidth = 3.0;
    g.globalAlpha = dmgPulse;
    for (const c of cracks) {
      g.beginPath();
      g.moveTo(c[0][0], c[0][1]);
      for (let i = 1; i < c.length; i++) g.lineTo(c[i][0], c[i][1]);
      g.stroke();
    }
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1.2;
    g.globalAlpha = dmgPulse * 0.9;
    for (const c of cracks) {
      g.beginPath();
      g.moveTo(c[0][0], c[0][1]);
      for (let i = 1; i < c.length; i++) g.lineTo(c[i][0], c[i][1]);
      g.stroke();
    }
    g.restore();
  }

  g.restore(); // end body clip

  // Re-stroke bold outer silhouette contour so inner plates stay razor-crisp
  traceBossBody();
  g.strokeStyle = INK;
  g.lineWidth = 3.4;
  g.lineJoin = 'round';
  g.stroke();

  // Overloaded plasma mouth core burst during boss attack!
  if (attack > 0.18) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    glowOrb(g, -96, 18, 26 + attack * 22, '#ffffff', '#ff2e80', attack * 0.88);
    glowOrb(g, -104, 18, 16 + attack * 14, '#ffffff', '#4ef7ff', attack * 0.72);
    g.restore();
  }

  // Upper energy teeth peeking under upper lip
  for (let i = 0; i < 4; i++) {
    drawFang(g, -90 + i * 16, 15 + i * 1.4, 9 + (i % 2) * 2.5, 6.0, -0.08, '#ffffff', '#6af7ff', 1.6);
  }
  g.restore();

  // --- LAYER 7: BLAZING MULTI-RING CRIMSON-MAGENTA SINGULARITY CORE EYE ---
  const eyeX = -58;
  const eyeY = -5;
  const eyePulse = 1 + Math.sin(t * (isCritical ? 14 : 5.2)) * 0.1 + windup * 0.25 + attack * 0.42;

  g.save();
  g.translate(eyeX, eyeY);

  // Armored ocular bezel
  g.beginPath();
  g.ellipse(0, 0, 19, 14, -0.14, 0, TAU);
  strokeFill(g, '#120820', INK, 3.0);

  if (anim.eyeMood === 'ko') {
    g.strokeStyle = '#5c2d4a';
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(-10, -6);
    g.lineTo(10, 6);
    g.moveTo(10, -6);
    g.lineTo(-10, 6);
    g.stroke();
  } else if (anim.eyeMood === 'wince') {
    glowOrb(g, 0, 0, 26, '#ff85b3', '#ff1c68', 0.65);
    g.strokeStyle = '#fff0f7';
    g.lineWidth = 3.6;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(9, -7);
    g.lineTo(-9, 0);
    g.lineTo(9, 7);
    g.stroke();
  } else {
    // Blazing multi-ring accretion aura
    glowOrb(g, 0, 0, 34 * eyePulse, '#ff9ec4', '#ff1464', 0.78);
    glowOrb(g, 0, 0, 20 * eyePulse, '#ffffff', '#4ef7ff', 0.45 + attack * 0.45);

    // Outer spinning crimson segmented ring
    g.save();
    g.rotate(t * (2.4 + windup * 4));
    g.strokeStyle = '#ff226a';
    g.lineWidth = 3.0;
    for (let k = 0; k < 4; k++) {
      g.beginPath();
      g.arc(0, 0, 11.5 * Math.min(1.2, eyePulse), k * Math.PI * 0.5 + 0.12, k * Math.PI * 0.5 + 1.15);
      g.stroke();
    }
    g.restore();

    // Inner counter-spinning cyan-magenta singularity ring
    g.save();
    g.rotate(-t * (3.6 + windup * 6));
    g.strokeStyle = '#6cf8ff';
    g.lineWidth = 2.0;
    for (let k = 0; k < 3; k++) {
      g.beginPath();
      g.arc(0, 0, 7.6, k * (TAU / 3), k * (TAU / 3) + 1.35);
      g.stroke();
    }
    g.restore();

    // Event horizon black slit core + gravitational lens glare
    g.fillStyle = '#090312';
    g.beginPath();
    g.ellipse(-1, 0, 4.2 * (1 + attack * 0.25), 7.2, 0, 0, TAU);
    g.fill();
    g.strokeStyle = '#ff99c2';
    g.lineWidth = 1.4;
    g.stroke();

    // Specular star flare on overload/attack
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(-3.5, -3.2, 2.4, 0, TAU);
    g.fill();

    if (windup > 0.15 || attack > 0.15) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      const rayLen = 20 + windup * 18 + attack * 42;
      g.strokeStyle = '#ff72ad';
      g.lineWidth = 2.4 + attack * 2.5;
      g.beginPath();
      g.moveTo(-rayLen, 0);
      g.lineTo(rayLen * 0.7, 0);
      g.moveTo(0, -rayLen * 0.65);
      g.lineTo(0, rayLen * 0.65);
      g.stroke();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.3;
      g.stroke();
      g.restore();
    }
  }
  g.restore();

  // --- LAYER 8: FOREGROUND CYBERNETIC PECTORAL WING-FIN ---
  g.save();
  g.translate(-14, 24);
  g.rotate(0.12 + finWave * 0.022 - attack * 0.24);
  const pecGrad = g.createLinearGradient(-16, -4, 38, 46);
  pecGrad.addColorStop(0, '#5a6f9c');
  pecGrad.addColorStop(0.45, '#2f3861');
  pecGrad.addColorStop(1, '#191336');
  g.beginPath();
  g.moveTo(-16, -4);
  g.bezierCurveTo(6, 4, 34, 24, 48, 46);
  g.bezierCurveTo(22, 46, -4, 34, -22, 12);
  g.closePath();
  strokeFill(g, pecGrad, INK, 3.0);
  // Fin glowing circuit trim
  g.strokeStyle = '#4ef6ff';
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(-6, 6);
  g.quadraticCurveTo(18, 22, 40, 41);
  g.stroke();
  g.restore();

  // --- LAYER 9: HOVERING ORNATE GOLDEN MYTHIC CROWN CREST ---
  const crownHover = Math.sin(t * 3.1 + 0.9) * 3.8 - windup * 8 - attack * 5;
  const crownTilt = -0.14 + Math.sin(t * 2.2) * 0.04 + (isCritical ? 0.16 * Math.sin(t * 11) : 0);
  g.save();
  g.translate(-52, -70 + crownHover);
  g.rotate(crownTilt);

  // Soft golden levitation halo beneath crown
  glowOrb(g, 0, 12, 28 + windup * 12 + attack * 16, '#fff3b0', '#ffaa22', 0.48 + windup * 0.35);

  const goldGrad = g.createLinearGradient(-26, -18, 26, 14);
  goldGrad.addColorStop(0, '#fff7ba');
  goldGrad.addColorStop(0.32, '#ffd447');
  goldGrad.addColorStop(0.7, '#d98a18');
  goldGrad.addColorStop(1, '#8f4d0c');

  // 5-spire ornate mythic crown silhouette
  g.beginPath();
  g.moveTo(-24, 12);
  g.lineTo(-29, -8);
  g.lineTo(-16, 1);
  g.lineTo(-12, -16);
  g.lineTo(-4, -3);
  g.lineTo(0, -23); // tall central mythic spire
  g.lineTo(4, -3);
  g.lineTo(12, -16);
  g.lineTo(16, 1);
  g.lineTo(29, -8);
  g.lineTo(24, 12);
  g.quadraticCurveTo(0, 17, -24, 12);
  g.closePath();
  strokeFill(g, goldGrad, INK, 2.8);

  // Bevel highlight along crown band
  g.strokeStyle = '#fff9d6';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(-20, 8);
  g.quadraticCurveTo(0, 12, 20, 8);
  g.stroke();

  // Central inset crimson-magenta singularity gem
  g.beginPath();
  g.moveTo(0, -7);
  g.lineTo(5.5, 2);
  g.lineTo(0, 9.5);
  g.lineTo(-5.5, 2);
  g.closePath();
  strokeFill(g, '#ff2670', INK, 1.8);
  g.fillStyle = '#ffe5f0';
  g.beginPath();
  g.arc(-1.4, -0.5, 1.7, 0, TAU);
  g.fill();

  // Flanking floating gold diamonds
  for (const s of [-1, 1]) {
    const dy = Math.sin(t * 4.5 + s) * 2.5;
    g.save();
    g.translate(s * 36, -2 + dy);
    g.beginPath();
    g.moveTo(0, -5);
    g.lineTo(3.5, 0);
    g.lineTo(0, 5);
    g.lineTo(-3.5, 0);
    g.closePath();
    strokeFill(g, '#ffe066', INK, 1.6);
    g.restore();
  }
  g.restore();

  // --- LAYER 10: FRONT HALVES OF DUAL COUNTER-ROTATING 3D HOLOGRAPHIC RINGS ---
  drawSingularityRingHalf(
    g, -4, 4, 124 * ringScale, 42 * ringScale, -0.26,
    t * 0.72 * ringSpeed, '#36f4ff', '#ff3b8d', true, isCritical, t
  );
  drawSingularityRingHalf(
    g, 6, -2, 114 * ringScale, 36 * ringScale, 0.34,
    -t * 0.95 * ringSpeed + 1.4, '#8c6eff', '#5efaff', true, isCritical, t
  );

  // --- LAYER 11: CRITICAL LOW-HP UNSTABLE ARCS & SPARKING DEBRIS (<= 20% HP!) ---
  if (isCritical) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const seed = Math.floor(t * 14) + i * 31;
      if (hash1(seed) < 0.25) continue;
      const sx = lerp(-80, 55, hash1(seed + 1));
      const sy = lerp(-42, 26, hash1(seed + 2));
      g.strokeStyle = i % 2 === 0 ? '#ff3385' : '#4cf8ff';
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(sx, sy);
      let cx = sx, cy = sy;
      for (let s = 0; s < 4; s++) {
        cx += (hash1(seed + s * 7 + 3) - 0.5) * 28;
        cy += (hash1(seed + s * 7 + 5) - 0.5) * 24;
        g.lineTo(cx, cy);
      }
      g.stroke();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.0;
      g.stroke();
    }
    // Rising critical hot sparks & ember wisps
    for (let i = 0; i < 7; i++) {
      const life = (t * 1.15 + i * 0.143) % 1;
      const sx = -72 + i * 22 + Math.sin(t * 6 + i * 2) * 8;
      const sy = 14 - life * 74;
      g.fillStyle = i % 2 === 0 ? '#ff5ca8' : '#7efcff';
      g.globalAlpha = (1 - life) * 0.9;
      g.beginPath();
      g.arc(sx, sy, 2.5 * (1 - life * 0.5), 0, TAU);
      g.fill();
    }
    g.restore();
  }
}

// ============================================================================
// 2. F04_BOILER — 蒸汽锅炉章·铁炉 (Steampunk Brass Boiler Octopus · 燃血狂战)
// Bounds: -68..+68 X, -62..+62 Y
// ============================================================================

function drawBoilerOctopus(g, anim) {
  const { t, hpRatio, windup, attack } = anim;
  // Boiling Core passive: furnace glows hotter & vents faster as HP drops!
  const heat = clamp((1 - hpRatio) * 0.85 + windup * 0.45 + attack * 0.5, 0, 1.35);
  const pulse = 0.5 + 0.5 * Math.sin(t * (5 + heat * 6));
  const boilShake = heat > 0.45 ? Math.sin(t * 42) * heat * 1.3 : 0;

  // --- BACK 3 ARTICULATED MECHANICAL TENTACLES ---
  const backTentacles = [
    { bx: -24, by: 16, reachX: -60, reachY: 42, ph: 0.4 },
    { bx: 6, by: 24, reachX: 20, reachY: 58, ph: 1.9 },
    { bx: 30, by: 12, reachX: 64, reachY: 32, ph: 3.1 },
  ];
  for (const tk of backTentacles) {
    const sw = Math.sin(t * 3.1 + tk.ph) * 6;
    const pts = [
      [tk.bx, tk.by],
      [lerp(tk.bx, tk.reachX, 0.36), lerp(tk.by, tk.reachY, 0.45) + sw * 0.4],
      [lerp(tk.bx, tk.reachX, 0.72) + sw * 0.5, lerp(tk.by, tk.reachY, 0.88)],
      [tk.reachX + sw, tk.reachY - Math.abs(sw) * 0.35],
    ];
    drawTaperedLimb(g, pts, 13, 4.5, '#592313', 2.5, {
      rings: true,
      ringCol: '#291008',
      ringW: 1.6,
    });
  }

  // --- TWIN SMOKING BRASS CHIMNEY STACKS ---
  const stacks = [
    { x: -16, y: -38, rot: -0.18 },
    { x: 18, y: -38, rot: 0.18 },
  ];
  for (let si = 0; si < stacks.length; si++) {
    const st = stacks[si];
    // Animated rising steam puffs & fire sparks behind/out of stack
    for (let p = 0; p < 3; p++) {
      const u = (t * (0.95 + heat * 0.55) + p * 0.33 + si * 0.17) % 1;
      const px = st.x + Math.sin(u * 5 + si * 2) * 6 + st.rot * 16 * u;
      const py = st.y - 17 - u * (14 + heat * 6);
      const pr = 3.8 + u * 5.2;
      g.save();
      g.globalAlpha = (1 - u) * 0.55;
      g.fillStyle = heat > 0.6 && p === 0 ? '#ffd599' : '#d6dfe8';
      g.beginPath();
      g.arc(px, py, pr, 0, TAU);
      g.fill();
      g.restore();

      // Rising fire sparks
      const spX = st.x + (hash1(p * 11 + si * 5) - 0.5) * 12 + Math.sin(t * 9 + p) * 3.5;
      const spY = st.y - 14 - ((u + 0.4) % 1) * (16 + heat * 8);
      g.fillStyle = p % 2 === 0 ? '#fff299' : '#ff6a1a';
      g.beginPath();
      g.arc(spX, spY, 1.7 + heat * 0.7, 0, TAU);
      g.fill();
    }

    g.save();
    g.translate(st.x + boilShake * 0.5, st.y);
    g.rotate(st.rot);
    const chGrad = g.createLinearGradient(-8, 0, 8, 0);
    chGrad.addColorStop(0, '#542a16');
    chGrad.addColorStop(0.35, '#d6823a');
    chGrad.addColorStop(0.68, '#964920');
    chGrad.addColorStop(1, '#3d1c0d');
    g.beginPath();
    g.moveTo(-7, 6);
    g.lineTo(-6, -16);
    g.lineTo(6, -16);
    g.lineTo(7, 6);
    g.closePath();
    strokeFill(g, chGrad, INK, 2.5);

    // Flared iron chimney rim
    roundedRectPath(g, -9.5, -20, 19, 6, 2.5);
    strokeFill(g, '#4a3d38', INK, 2.4);

    // Mouth fire glow
    glowOrb(g, 0, -20, 11 + heat * 8, '#fff7b8', '#ff5900', 0.55 + heat * 0.35);
    g.restore();
  }

  // --- BULBOUS RIVETED BURNISHED-BRASS BOILER DOME ---
  g.save();
  g.translate(boilShake, 0);
  const domeGrad = g.createRadialGradient(-16, -24, 6, 2, -6, 52);
  domeGrad.addColorStop(0, '#f5ba67');
  domeGrad.addColorStop(0.35, '#d47431');
  domeGrad.addColorStop(0.75, '#8f3919');
  domeGrad.addColorStop(1, '#4a1b0e');

  const traceBoilerDome = () => {
    g.beginPath();
    g.moveTo(-40, 14);
    g.bezierCurveTo(-48, -14, -34, -44, 2, -44);
    g.bezierCurveTo(38, -44, 48, -14, 42, 14);
    g.bezierCurveTo(36, 30, -34, 30, -40, 14);
    g.closePath();
  };
  traceBoilerDome();
  strokeFill(g, domeGrad, INK, 3.0);

  // Iron reinforcement bands & rivets clipped inside boiler dome
  g.save();
  g.clip();
  // Dark iron vertical seam straps
  g.fillStyle = '#382a29';
  g.fillRect(-48, -46, 12, 80);
  g.fillRect(28, -46, 12, 80);
  g.strokeStyle = INK;
  g.lineWidth = 2.0;
  g.beginPath();
  g.moveTo(-36, -46);
  g.lineTo(-36, 34);
  g.moveTo(28, -46);
  g.lineTo(28, 34);
  g.stroke();

  // Horizontal brass waist collar
  g.fillStyle = '#5c311b';
  g.fillRect(-48, 16, 96, 14);
  g.strokeStyle = INK;
  g.lineWidth = 2.2;
  g.beginPath();
  g.moveTo(-48, 16);
  g.lineTo(48, 16);
  g.stroke();

  // Metallic specular dome highlight arc
  g.strokeStyle = 'rgba(255, 240, 195, 0.42)';
  g.lineWidth = 4.5;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(-6, -12, 30, -2.4, -1.3);
  g.stroke();

  // Boiler rivets
  drawRivets(g, [
    [-32, -26], [-32, -8], [-32, 10],
    [33, -24], [33, -6], [33, 10],
    [-22, 22], [-6, 23], [10, 23], [24, 22],
  ], 1.8, '#ffdfa0', '#2b130a');
  g.restore();

  // Re-stroke dome contour
  traceBoilerDome();
  g.strokeStyle = INK;
  g.lineWidth = 3.0;
  g.lineJoin = 'round';
  g.stroke();

  // Side pressure gauge dial (right flank)
  g.save();
  g.translate(32, -4);
  g.beginPath();
  g.arc(0, 0, 8.5, 0, TAU);
  strokeFill(g, '#f7ecc8', INK, 2.2);
  // Red danger arc
  g.strokeStyle = '#e03131';
  g.lineWidth = 2.2;
  g.beginPath();
  g.arc(0, 0, 5.8, -0.8, 0.7);
  g.stroke();
  // Quivering gauge needle
  const needleAng = -2.2 + heat * 2.1 + Math.sin(t * 28) * 0.16;
  g.strokeStyle = INK;
  g.lineWidth = 1.8;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(Math.cos(needleAng) * 5.8, Math.sin(needleAng) * 5.8);
  g.stroke();
  g.restore();

  // --- IRON FURNACE BELLY GRATE (WHITE-HOT MOLTEN CORE!) ---
  g.save();
  g.translate(-8, 6);
  // Ambient orange radiance spilling onto boiler
  glowOrb(g, 0, 2, 28 + heat * 16, '#fff3a8', '#ff4d00', 0.45 + heat * 0.32 + pulse * 0.14);

  // Heavy forged-iron arched grate frame
  g.beginPath();
  g.moveTo(-22, 13);
  g.lineTo(-22, -4);
  g.quadraticCurveTo(-22, -16, 0, -16);
  g.quadraticCurveTo(22, -16, 22, -4);
  g.lineTo(22, 13);
  g.closePath();
  strokeFill(g, '#2e2426', INK, 2.8);

  // Molten fire interior
  const fireGrad = g.createRadialGradient(0, 4, 2, 0, 2, 22);
  fireGrad.addColorStop(0, heat > 0.35 ? '#ffffff' : '#fff7b2');
  fireGrad.addColorStop(0.45, heat > 0.55 ? '#ffe169' : '#ffaa1d');
  fireGrad.addColorStop(0.85, '#ff3c00');
  fireGrad.addColorStop(1, '#9e1300');
  g.beginPath();
  g.moveTo(-18, 10);
  g.lineTo(-18, -3);
  g.quadraticCurveTo(-18, -12, 0, -12);
  g.quadraticCurveTo(18, -12, 18, -3);
  g.lineTo(18, 10);
  g.closePath();
  g.fillStyle = fireGrad;
  g.fill();

  // Animated inner flame tongues
  g.fillStyle = 'rgba(255, 255, 220, 0.72)';
  for (let fi = -1; fi <= 1; fi++) {
    const fh = 8 + Math.sin(t * 14 + fi * 2.2) * 3.5 + heat * 3;
    g.beginPath();
    g.moveTo(fi * 8 - 4, 10);
    g.quadraticCurveTo(fi * 8, 10 - fh, fi * 8 + 4, 10);
    g.fill();
  }

  // Iron grate vertical bars silhouetting the molten belly
  g.strokeStyle = '#241a1c';
  g.lineWidth = 3.0;
  for (const bx of [-10, 0, 10]) {
    g.beginPath();
    g.moveTo(bx, -13);
    g.lineTo(bx, 11);
    g.stroke();
  }
  g.strokeStyle = INK;
  g.lineWidth = 2.4;
  g.strokeRect(-20, 10, 40, 3);
  g.restore();

  // --- FURIOUS GLOWING AMBER EYES UNDER IRON BROW PLATES ---
  drawExpressiveEye(g, -22, -20, 7.2, 6.2, '#ff6a00', '#fff7b0', anim, {
    angryTilt: 0.34,
    slit: false,
    browCol: '#3d2a24',
  });
  drawExpressiveEye(g, 3, -20, 7.6, 6.5, '#ff6a00', '#fff7b0', anim, {
    angryTilt: -0.22,
    slit: false,
    browCol: '#3d2a24',
  });
  g.restore(); // end boilShake

  // --- FRONT 3 ARTICULATED SWAYING BRONZE-CRIMSON MECHANICAL TENTACLES ---
  const atkReach = attack * 22;
  const windLift = windup * 14;
  const frontTentacles = [
    { bx: -30, by: 22, mx: -54 - atkReach * 0.7, my: 34 - windLift * 0.6, ex: -66 - atkReach, ey: 20 - windLift + Math.sin(t * 3.6) * 7, w0: 15 },
    { bx: -8, by: 25, mx: -24 - atkReach * 0.4, my: 46, ex: -42 - atkReach * 0.6, ey: 56 + Math.sin(t * 3.3 + 1.4) * 6, w0: 14 },
    { bx: 20, by: 24, mx: 38, my: 44, ex: 56, ey: 52 + Math.sin(t * 3.0 + 2.7) * 6, w0: 14 },
  ];

  for (let i = 0; i < frontTentacles.length; i++) {
    const tk = frontTentacles[i];
    const tGrad = g.createLinearGradient(tk.bx, tk.by, tk.ex, tk.ey);
    tGrad.addColorStop(0, '#c25e29');
    tGrad.addColorStop(0.5, '#99361e');
    tGrad.addColorStop(1, '#5e1f18');
    const pts = [
      [tk.bx, tk.by],
      [lerp(tk.bx, tk.mx, 0.55), lerp(tk.by, tk.my, 0.55)],
      [tk.mx, tk.my],
      [tk.ex, tk.ey],
    ];
    drawTaperedLimb(g, pts, tk.w0, 5.2, tGrad, 2.6, {
      rings: true,
      ringCol: '#2e1610',
      ringHi: '#f5b864',
      ringW: 2.0,
      suckerCol: '#ff8a3d',
      suckerSide: i === 2 ? 'left' : 'right',
    });

    // Armored claw tip on each mechanical tentacle
    g.fillStyle = '#524442';
    g.strokeStyle = INK;
    g.lineWidth = 2.0;
    g.beginPath();
    g.arc(tk.ex, tk.ey, 4.4, 0, TAU);
    g.fill();
    g.stroke();
  }
}

// ============================================================================
// 3. G03_FLYTRAP — 食虫捕蝇葵·咔嚓 (Carnivorous Sea-Flytrap · 毒爆收割)
// Bounds: -70..+66 X, -60..+62 Y
// ============================================================================

function drawFlytrap(g, anim) {
  const { t, windup, attack } = anim;
  // Articulated jaw aperture: wide open on windup, VIOLENTLY SNAPS SHUT on attack!
  const idleBreathe = 0.44 + Math.sin(t * 3.1) * 0.1;
  let jawOpen = idleBreathe + windup * 0.56;
  if (attack > 0.01) {
    // Snap cleanly shut at peak strike (attack = 1 -> jawOpen = 0.02)
    jawOpen = Math.max(0.02, idleBreathe * (1 - attack * 1.15));
  }
  const sway = Math.sin(t * 2.3) * 5;

  // --- COILED THORNY VINE-STALK & WHIP LEAVES ---
  // Back whip leaves
  const backLeaves = [
    { ang: -2.4, len: 42, ph: 0.5 },
    { ang: -0.65, len: 40, ph: 2.1 },
  ];
  for (const lf of backLeaves) {
    g.save();
    g.translate(16, 42);
    g.rotate(lf.ang + Math.sin(t * 2.5 + lf.ph) * 0.12);
    const lGrad = g.createLinearGradient(0, 0, lf.len, 0);
    lGrad.addColorStop(0, '#18542c');
    lGrad.addColorStop(1, '#3fa84f');
    g.beginPath();
    g.moveTo(0, -6);
    g.quadraticCurveTo(lf.len * 0.55, -14, lf.len, 0);
    g.quadraticCurveTo(lf.len * 0.55, 11, 0, 6);
    g.closePath();
    strokeFill(g, lGrad, INK, 2.5);
    g.restore();
  }

  // Muscular S-curved thorny vine stalk
  const stalkPts = [
    [16, 56],
    [28 + sway * 0.4, 42],
    [32 + sway * 0.7, 22],
    [18 + sway * 0.4, 6],
  ];
  const stalkGrad = g.createLinearGradient(10, 56, 36, 4);
  stalkGrad.addColorStop(0, '#164d29');
  stalkGrad.addColorStop(0.5, '#2f8a43');
  stalkGrad.addColorStop(1, '#58c95d');
  drawTaperedLimb(g, stalkPts, 18, 15, stalkGrad, 2.8, {
    rings: true,
    ringCol: '#144222',
    ringW: 1.4,
  });

  // Sharp thorns jutting outward from stalk
  const thorns = [
    [34 + sway * 0.5, 36, -1.45],
    [37 + sway * 0.7, 20, -1.75],
    [20 + sway * 0.3, 30, 2.15],
  ];
  for (const [tx, ty, ta] of thorns) {
    drawFang(g, tx, ty, 9, 5, ta, '#b8ff6b', '#277035', 1.8);
  }

  // Front sweeping whip leaves flanking base
  const frontLeaves = [
    { x: 14, y: 46, dir: -1, ph: 0.2 },
    { x: 24, y: 48, dir: 1, ph: 1.8 },
  ];
  for (const fl of frontLeaves) {
    g.save();
    g.translate(fl.x, fl.y);
    const wave = Math.sin(t * 2.8 + fl.ph) * 0.14;
    g.rotate(wave);
    const gL = g.createLinearGradient(0, 0, fl.dir * 46, -8);
    gL.addColorStop(0, '#1f6e37');
    gL.addColorStop(0.6, '#48bd56');
    gL.addColorStop(1, '#9af567');
    g.beginPath();
    g.moveTo(0, -4);
    g.bezierCurveTo(fl.dir * 18, -16, fl.dir * 34, -8, fl.dir * 46, 2);
    g.bezierCurveTo(fl.dir * 32, 12, fl.dir * 16, 12, 0, 6);
    g.closePath();
    strokeFill(g, gL, INK, 2.6);
    // Central leaf vein
    g.strokeStyle = '#c8ff8c';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(fl.dir * 4, 1);
    g.quadraticCurveTo(fl.dir * 22, -2, fl.dir * 38, 1);
    g.stroke();
    g.restore();
  }

  // --- HINGED CARNIVOROUS HEAD (PIVOT AT x: 16, y: -2) ---
  g.save();
  g.translate(16 + sway * 0.35, -4);

  const upperAng = jawOpen * 0.62;  // rotates clockwise (+rad) to lift left snout UP!
  const lowerAng = -jawOpen * 0.48; // rotates CCW (-rad) to drop left snout DOWN!

  // Deep crimson throat glow between jaws
  if (jawOpen > 0.12) {
    const tGrad = g.createRadialGradient(-20, 0, 2, -16, 0, 30);
    tGrad.addColorStop(0, '#54061d');
    tGrad.addColorStop(0.65, '#b81845');
    tGrad.addColorStop(1, '#ff4d79');
    g.beginPath();
    g.ellipse(-18, 2, 26, 12 + jawOpen * 16, 0, 0, TAU);
    strokeFill(g, tGrad, INK, 2.4);
  }

  // Stretching neon-green venom saliva strands between upper and lower jaw
  if (jawOpen > 0.22) {
    g.save();
    g.strokeStyle = '#7dff42';
    g.lineWidth = 2.1;
    g.globalAlpha = 0.85;
    for (let s = 0; s < 3; s++) {
      const sx = -24 - s * 13;
      const topY = -8 - jawOpen * (18 + s * 6);
      const botY = 8 + jawOpen * (14 + s * 4);
      g.beginPath();
      g.moveTo(sx, topY);
      g.quadraticCurveTo(sx + Math.sin(t * 6 + s) * 3.5, (topY + botY) * 0.5, sx + 1, botY);
      g.stroke();
    }
    g.restore();
  }

  // --- LOWER HINGED JAW POD ---
  g.save();
  g.rotate(lowerAng);
  // Crimson lower interior bed
  g.beginPath();
  g.moveTo(4, -2);
  g.bezierCurveTo(-18, -6, -48, -4, -64, 4);
  g.bezierCurveTo(-50, 22, -14, 24, 8, 12);
  g.closePath();
  strokeFill(g, '#c91e48', INK, 2.6);

  // Gleaming sharp lower white fangs pointing UP
  for (let i = 0; i < 4; i++) {
    const fx = -54 + i * 13;
    drawFang(g, fx, 1, -(12 + (i % 2) * 3.5), 6.2, 0.14 - i * 0.04, '#ffffff', '#dff5e1', 1.8);
  }

  // Emerald outer lower jaw shell
  const lowGrad = g.createLinearGradient(-58, 6, 8, 28);
  lowGrad.addColorStop(0, '#5ed462');
  lowGrad.addColorStop(0.55, '#2e9643');
  lowGrad.addColorStop(1, '#195c2d');
  g.beginPath();
  g.moveTo(-64, 4);
  g.bezierCurveTo(-48, 16, -20, 18, 6, 8);
  g.bezierCurveTo(6, 22, -18, 30, -44, 24);
  g.bezierCurveTo(-56, 20, -64, 12, -64, 4);
  g.closePath();
  strokeFill(g, lowGrad, INK, 2.8);
  g.restore();

  // --- UPPER HINGED JAW POD ---
  g.save();
  g.rotate(upperAng);
  // Crimson inner upper maw
  g.beginPath();
  g.moveTo(6, 2);
  g.bezierCurveTo(-16, 10, -48, 8, -68, -2);
  g.bezierCurveTo(-54, -24, -14, -28, 10, -10);
  g.closePath();
  strokeFill(g, '#e02856', INK, 2.6);

  // Gleaming sharp upper white fangs pointing DOWN
  for (let i = 0; i < 5; i++) {
    const fx = -60 + i * 12;
    drawFang(g, fx, -1 + i * 1.1, 13 + ((i + 1) % 2) * 4, 6.4, -0.12 + i * 0.04, '#ffffff', '#e6ffe3', 1.8);
  }

  // Sculpted emerald upper jaw dome with leafy crest ridges
  const upGrad = g.createLinearGradient(-64, -36, 12, 2);
  upGrad.addColorStop(0, '#78eb6c');
  upGrad.addColorStop(0.45, '#35a649');
  upGrad.addColorStop(1, '#1b6131');
  g.beginPath();
  g.moveTo(-68, -2);
  g.bezierCurveTo(-60, -28, -24, -40, 12, -24);
  g.bezierCurveTo(18, -14, 14, -2, 6, 2);
  g.bezierCurveTo(-16, -10, -46, -12, -68, -2);
  g.closePath();
  strokeFill(g, upGrad, INK, 3.0);

  // Leaf vein striations & spiny dorsal serrations
  g.strokeStyle = '#174f28';
  g.lineWidth = 1.8;
  g.beginPath();
  g.moveTo(-46, -14);
  g.quadraticCurveTo(-34, -24, -20, -26);
  g.moveTo(-26, -12);
  g.quadraticCurveTo(-12, -22, 4, -20);
  g.stroke();

  // Sharp neon-green dorsal lip spikes
  for (let i = 0; i < 3; i++) {
    drawFang(g, -44 + i * 16, -24 - i * 2, -10, 6.5, -0.35 + i * 0.15, '#c6ff70', '#39a84a', 1.9);
  }

  // Specular glossy dew sheen on upper dome
  g.strokeStyle = 'rgba(220, 255, 195, 0.55)';
  g.lineWidth = 3.2;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-50, -19);
  g.quadraticCurveTo(-30, -31, -10, -28);
  g.stroke();
  g.restore();

  // --- EMERALD CALYX HEAD COLLAR & GLOWING YELLOW PREDATOR EYES ---
  const calyxGrad = g.createRadialGradient(8, -10, 3, 12, -2, 24);
  calyxGrad.addColorStop(0, '#6ce667');
  calyxGrad.addColorStop(0.6, '#2b8a42');
  calyxGrad.addColorStop(1, '#144d28');
  g.beginPath();
  g.ellipse(12, -2, 18, 20, 0.1, 0, TAU);
  strokeFill(g, calyxGrad, INK, 2.8);

  // Predator glowing yellow slit eyes
  drawExpressiveEye(g, 2, -10, 6.8, 5.8, '#ff9d00', '#fff75e', anim, {
    slit: true,
    angryTilt: 0.34,
    browCol: '#1b5e2f',
  });
  drawExpressiveEye(g, 16, -7, 5.4, 4.8, '#ff9d00', '#fff75e', anim, {
    slit: true,
    angryTilt: -0.15,
    browCol: '#1b5e2f',
  });

  // Animated dripping neon-green venom droplets!
  for (let d = 0; d < 3; d++) {
    const u = (t * 1.15 + d * 0.34) % 1;
    const dx = -52 + d * 17;
    const dy = 12 + u * 34;
    g.save();
    g.globalAlpha = 1 - u * 0.85;
    glowOrb(g, dx, dy, 6.5, '#d2ff99', '#52ff2e', 0.5);
    g.beginPath();
    g.moveTo(dx, dy - 4.5);
    g.quadraticCurveTo(dx + 3.2, dy + 1, dx, dy + 4);
    g.quadraticCurveTo(dx - 3.2, dy + 1, dx, dy - 4.5);
    strokeFill(g, '#7aff3d', INK, 1.5);
    g.restore();
  }

  // Venom splash burst on attack bite!
  if (attack > 0.35) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 5; k++) {
      const ang = Math.PI + (k - 2) * 0.35;
      const dist = 54 + (1 - attack) * 28 + k * 4;
      const px = Math.cos(ang) * dist;
      const py = Math.sin(ang) * dist * 0.65;
      g.fillStyle = '#8aff47';
      g.globalAlpha = attack;
      g.beginPath();
      g.arc(px, py, 3.2, 0, TAU);
      g.fill();
    }
    g.restore();
  }

  g.restore();
}

// ============================================================================
// 4. F05_MAGMA_WHALE — 熔核灯笼鲸·炎穹 (Volcanic Obsidian Magma Whale · 史诗)
// Bounds: -72..+72 X, -60..+58 Y
// ============================================================================

function drawMagmaWhale(g, anim) {
  const { t, windup, attack } = anim;
  const tailWag = Math.sin(t * 2.7) * 7;
  const magmaPulse = 0.72 + 0.28 * Math.sin(t * 4.5) + windup * 0.3 + attack * 0.35;

  // --- VOLCANIC TAIL & TRANSLUCENT BLAZING FIERY FLUKES ---
  g.save();
  g.translate(36, 4);
  g.rotate(tailWag * 0.018);

  // Flame membrane flukes
  const flameGrad = g.createLinearGradient(6, -34, 38, 34);
  flameGrad.addColorStop(0, '#fff299');
  flameGrad.addColorStop(0.4, '#ff8e24');
  flameGrad.addColorStop(1, '#d92818');

  g.beginPath();
  g.moveTo(4, -6);
  g.bezierCurveTo(16, -24, 28, -32, 36, -30 + Math.sin(t * 9) * 3);
  g.bezierCurveTo(30, -14, 28, -2, 18, 2);
  g.bezierCurveTo(28, 8, 32, 20, 35, 32 + Math.cos(t * 8) * 3);
  g.bezierCurveTo(22, 28, 12, 18, 4, 8);
  g.closePath();
  strokeFill(g, flameGrad, INK, 2.6);

  // Obsidian tail spine
  g.beginPath();
  g.moveTo(-8, -12);
  g.quadraticCurveTo(12, -8, 20, 0);
  g.quadraticCurveTo(12, 10, -8, 12);
  g.closePath();
  strokeFill(g, '#291c26', INK, 2.6);
  g.restore();

  // --- BLAZING TRANSLUCENT FIERY DORSAL FIN ---
  g.save();
  const dfGrad = g.createLinearGradient(0, -52, 10, -18);
  dfGrad.addColorStop(0, '#fff7b0');
  dfGrad.addColorStop(0.45, '#ff881c');
  dfGrad.addColorStop(1, '#cc2214');
  glowOrb(g, 6, -32, 26, '#ffd24c', '#ff4d00', 0.35 + magmaPulse * 0.18);
  g.beginPath();
  g.moveTo(-14, -22);
  g.quadraticCurveTo(-4, -44, 6 + Math.sin(t * 8) * 2.5, -50);
  g.quadraticCurveTo(14, -36, 18 + Math.cos(t * 7) * 2, -44);
  g.quadraticCurveTo(28, -28, 26, -16);
  g.closePath();
  strokeFill(g, dfGrad, INK, 2.5);
  g.restore();

  // --- VOLCANIC OBSIDIAN DWARF-WHALE BODY ---
  const bodyGrad = g.createRadialGradient(-20, -14, 6, 0, 4, 52);
  bodyGrad.addColorStop(0, '#4f313b');
  bodyGrad.addColorStop(0.48, '#2b1b26');
  bodyGrad.addColorStop(1, '#140c14');

  const traceMagmaBody = () => {
    g.beginPath();
    g.moveTo(-50, 8);
    g.bezierCurveTo(-52, -20, -28, -36, 4, -32);
    g.bezierCurveTo(28, -28, 44, -12, 46, 4);
    g.bezierCurveTo(44, 22, 22, 34, -8, 34);
    g.bezierCurveTo(-32, 34, -48, 22, -50, 8);
    g.closePath();
  };
  traceMagmaBody();
  strokeFill(g, bodyGrad, INK, 3.0);

  // Clip glowing magma veins & scorched rocky facets inside body
  g.save();
  g.clip();
  // Warm under-glow cast by magma belly
  const bellyGrad = g.createLinearGradient(-40, 34, -10, 6);
  bellyGrad.addColorStop(0, 'rgba(255, 110, 20, 0.55)');
  bellyGrad.addColorStop(1, 'rgba(255, 110, 20, 0)');
  g.fillStyle = bellyGrad;
  g.fillRect(-55, 4, 105, 36);

  // Jagged glowing molten orange-gold magma veins
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.strokeStyle = '#ff4800';
  g.lineWidth = 4.6;
  g.globalAlpha = clamp(magmaPulse, 0.4, 1);
  const veins = [
    [[-38, 12], [-22, 4], [-6, 10], [14, 0], [34, 6]],
    [[-16, -26], [-8, -10], [-6, 10], [2, 26]],
    [[14, -22], [14, 0], [24, 18]],
  ];
  for (const v of veins) {
    g.beginPath();
    g.moveTo(v[0][0], v[0][1]);
    for (let i = 1; i < v.length; i++) g.lineTo(v[i][0], v[i][1]);
    g.stroke();
  }
  g.strokeStyle = '#ffe985';
  g.lineWidth = 1.8;
  for (const v of veins) {
    g.beginPath();
    g.moveTo(v[0][0], v[0][1]);
    for (let i = 1; i < v.length; i++) g.lineTo(v[i][0], v[i][1]);
    g.stroke();
  }
  g.restore();

  // Warm rim highlight on brow from dangling fire-lantern!
  const faceLight = g.createRadialGradient(-48, -10, 2, -40, -6, 36);
  faceLight.addColorStop(0, 'rgba(255, 224, 115, 0.48)');
  faceLight.addColorStop(1, 'rgba(255, 120, 20, 0)');
  g.fillStyle = faceLight;
  g.fillRect(-56, -40, 60, 75);
  g.restore();

  // Re-stroke body silhouette
  traceMagmaBody();
  g.strokeStyle = INK;
  g.lineWidth = 3.0;
  g.lineJoin = 'round';
  g.stroke();

  // Fierce chin/mouth line with ember teeth
  g.strokeStyle = INK;
  g.lineWidth = 2.6;
  g.beginPath();
  g.moveTo(-49, 13);
  g.quadraticCurveTo(-30, 17, -14, 13);
  g.stroke();

  // Intense glowing amber eye
  drawExpressiveEye(g, -29, -3, 7.5, 6.2, '#ff5e00', '#fff8a8', anim, {
    slit: true,
    angryTilt: 0.28,
    browCol: '#24151e',
  });

  // Foreground lava-cracked pectoral flipper
  g.save();
  g.translate(-4, 20);
  g.rotate(0.2 + Math.sin(t * 2.5 - 0.6) * 0.15 - attack * 0.25);
  g.beginPath();
  g.moveTo(-8, -4);
  g.quadraticCurveTo(10, 6, 22, 24);
  g.quadraticCurveTo(4, 26, -12, 8);
  g.closePath();
  strokeFill(g, '#2e1d26', INK, 2.6);
  g.strokeStyle = '#ff9924';
  g.lineWidth = 1.8;
  g.beginPath();
  g.moveTo(-4, 4);
  g.lineTo(14, 19);
  g.stroke();
  g.restore();

  // --- CURVED DORSAL ANGLER STALK & RADIANT FIRE-LANTERN ORB ---
  const sway = Math.sin(t * 3.1) * 4.5 - attack * 10;
  const orbX = -56 + sway * 0.6;
  const orbY = -12 + Math.cos(t * 3.1) * 3.5;

  // Curved volcanic angler horn stalk
  g.strokeStyle = INK;
  g.lineWidth = 6.2;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-16, -26);
  g.bezierCurveTo(-28, -56, -58, -54, orbX, orbY - 10);
  g.stroke();
  g.strokeStyle = '#874c2b';
  g.lineWidth = 2.8;
  g.stroke();

  // Radiant incandescent fire-lantern orb!
  const orbR = 9 + windup * 3 + attack * 4.5;
  glowOrb(g, orbX, orbY, orbR * 3.2, '#ffffff', '#ff7b1c', 0.72 + magmaPulse * 0.22);
  const orbGrad = g.createRadialGradient(orbX - 2, orbY - 2, 1, orbX, orbY, orbR);
  orbGrad.addColorStop(0, '#ffffff');
  orbGrad.addColorStop(0.5, '#ffe66d');
  orbGrad.addColorStop(1, '#ff5900');
  g.beginPath();
  g.arc(orbX, orbY, orbR, 0, TAU);
  strokeFill(g, orbGrad, INK, 2.2);

  // Delicate dark-gold lantern filigree cage bands
  g.strokeStyle = '#5c2c12';
  g.lineWidth = 1.5;
  g.beginPath();
  g.ellipse(orbX, orbY, orbR * 0.5, orbR, 0, 0, TAU);
  g.stroke();
}

// ============================================================================
// 5. G05_SYLVAN_WHALE — 世界树幼鲸·森灵 (Ancient Forest-Spirit Whale · 史诗)
// Bounds: -72..+72 X, -62..+56 Y
// ============================================================================

function drawSylvanWhale(g, anim) {
  const { t, windup, attack } = anim;
  const tailFlow = Math.sin(t * 2.2) * 7;
  const bloomGlow = 0.55 + 0.25 * Math.sin(t * 3.4) + windup * 0.35 + attack * 0.35;

  // --- GRACEFUL LEAF-RIBBON TAIL FLUKES ---
  g.save();
  g.translate(34, 8);
  g.rotate(tailFlow * 0.016);
  const leafTailGrad = g.createLinearGradient(0, -28, 36, 28);
  leafTailGrad.addColorStop(0, '#1e6e48');
  leafTailGrad.addColorStop(0.6, '#48bd74');
  leafTailGrad.addColorStop(1, '#a6ff96');
  g.beginPath();
  g.moveTo(-4, -8);
  g.bezierCurveTo(14, -22, 26, -30, 36, -22);
  g.bezierCurveTo(28, -10, 22, -2, 16, 2);
  g.bezierCurveTo(24, 10, 30, 20, 34, 28);
  g.bezierCurveTo(18, 26, 8, 16, -4, 8);
  g.closePath();
  strokeFill(g, leafTailGrad, INK, 2.6);
  // Luminous leaf veins
  g.strokeStyle = '#d4ffb8';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(4, -2);
  g.quadraticCurveTo(18, -14, 30, -18);
  g.moveTo(4, 3);
  g.quadraticCurveTo(18, 14, 28, 22);
  g.stroke();
  g.restore();

  // --- MINIATURE LUMINOUS WORLD-TREE SAPLING ON ITS BACK ---
  g.save();
  g.translate(4, -18);
  const treeSway = Math.sin(t * 1.9) * 0.06;
  g.rotate(treeSway);

  // Soft golden-emerald spirit aura behind tree canopy
  glowOrb(g, 0, -24, 32 + windup * 10, '#fff7b8', '#68f08a', bloomGlow * 0.65);

  // Gnarled sculpted trunk & roots
  const barkGrad = g.createLinearGradient(-10, 4, 10, -24);
  barkGrad.addColorStop(0, '#593724');
  barkGrad.addColorStop(0.55, '#8c5a3c');
  barkGrad.addColorStop(1, '#472a1a');
  g.beginPath();
  g.moveTo(-14, 6);
  g.quadraticCurveTo(-5, 0, -5, -14);
  g.lineTo(-14, -22);
  g.lineTo(-9, -24);
  g.lineTo(-2, -16);
  g.lineTo(2, -24);
  g.lineTo(7, -22);
  g.lineTo(4, -12);
  g.quadraticCurveTo(8, 0, 16, 6);
  g.closePath();
  strokeFill(g, barkGrad, INK, 2.3);

  // Lush layered bioluminescent emerald canopy clouds
  const canopyPuffs = [
    [-14, -24, 13],
    [13, -23, 12],
    [0, -32, 16],
    [-4, -22, 13],
  ];
  const canGrad = g.createRadialGradient(-4, -36, 3, 0, -24, 28);
  canGrad.addColorStop(0, '#a8ff96');
  canGrad.addColorStop(0.5, '#3cb569');
  canGrad.addColorStop(1, '#1a6644');
  g.beginPath();
  for (const [cx, cy, cr] of canopyPuffs) {
    g.moveTo(cx + cr, cy);
    g.arc(cx, cy, cr, 0, TAU);
  }
  strokeFill(g, canGrad, INK, 2.5);

  // Radiant golden world-tree blossoms!
  const blossoms = [
    [-12, -28, 4.4],
    [2, -37, 5.2],
    [14, -26, 4.2],
    [-2, -22, 3.8],
  ];
  for (let bi = 0; bi < blossoms.length; bi++) {
    const [bx, by, br] = blossoms[bi];
    const bp = 1 + Math.sin(t * 4 + bi) * 0.14;
    glowOrb(g, bx, by, br * 2.5, '#ffffff', '#ffda47', 0.65);
    g.fillStyle = '#ffe052';
    g.strokeStyle = INK;
    g.lineWidth = 1.4;
    g.beginPath();
    g.arc(bx, by, br * bp, 0, TAU);
    g.fill();
    g.stroke();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(bx - 1, by - 1, br * 0.4, 0, TAU);
    g.fill();
  }
  g.restore();

  // --- SERENE MOSS-COVERED SPIRIT-WHALE BODY ---
  const hideGrad = g.createLinearGradient(-48, -22, 38, 36);
  hideGrad.addColorStop(0, '#4bb87c');
  hideGrad.addColorStop(0.45, '#247555');
  hideGrad.addColorStop(1, '#134237');

  const traceSylvanBody = () => {
    g.beginPath();
    g.moveTo(-52, 12);
    g.bezierCurveTo(-52, -14, -26, -26, 4, -22);
    g.bezierCurveTo(28, -18, 42, -4, 44, 10);
    g.bezierCurveTo(42, 26, 20, 38, -10, 38);
    g.bezierCurveTo(-34, 38, -50, 26, -52, 12);
    g.closePath();
  };
  traceSylvanBody();
  strokeFill(g, hideGrad, INK, 3.0);

  // Clip pale cream belly pleats, mossy mantle, and glowing petal markings inside body
  g.save();
  g.clip();
  // Soft cream-mint grooved whale belly
  const bellyG = g.createLinearGradient(-46, 18, -10, 42);
  bellyG.addColorStop(0, '#e5fad2');
  bellyG.addColorStop(1, '#9ad99c');
  g.beginPath();
  g.moveTo(-54, 18);
  g.quadraticCurveTo(-18, 22, 30, 24);
  g.lineTo(30, 44);
  g.lineTo(-56, 44);
  g.closePath();
  g.fillStyle = bellyG;
  g.fill();
  g.strokeStyle = '#367a5a';
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(-44, 24);
  g.quadraticCurveTo(-16, 29, 14, 29);
  g.moveTo(-36, 30);
  g.quadraticCurveTo(-12, 35, 10, 34);
  g.stroke();

  // Lush moss-drape scallops along upper back
  g.fillStyle = '#5bd46e';
  for (let m = 0; m < 4; m++) {
    g.beginPath();
    g.arc(-22 + m * 15, -18 + m * 2, 10, 0, Math.PI);
    g.fill();
  }

  // Bioluminescent petal & spirit-rune flank markings
  g.save();
  g.globalCompositeOperation = 'lighter';
  const marks = [[-16, 4, 7], [-2, 1, 9], [14, 5, 7], [26, 8, 5]];
  for (let i = 0; i < marks.length; i++) {
    const [mx, my, mr] = marks[i];
    const ma = 0.55 + 0.35 * Math.sin(t * 3.5 + i * 1.1);
    g.fillStyle = i % 2 === 0 ? '#b6ff99' : '#ffe975';
    g.globalAlpha = ma;
    g.beginPath();
    g.ellipse(mx, my, mr, mr * 0.42, -0.3, 0, TAU);
    g.fill();
  }
  g.restore();
  g.restore();

  // Re-stroke body outline
  traceSylvanBody();
  g.strokeStyle = INK;
  g.lineWidth = 3.0;
  g.lineJoin = 'round';
  g.stroke();

  // Serene luminous forest-gold eye
  drawExpressiveEye(g, -32, 4, 6.8, 5.8, '#38c775', '#fff8ba', anim, {
    angryTilt: 0.08,
    slit: false,
  });

  // Gentle vine-leaf pectoral flipper
  g.save();
  g.translate(-6, 22);
  g.rotate(0.24 + Math.sin(t * 2.1 - 0.5) * 0.14 - attack * 0.22);
  const fpGrad = g.createLinearGradient(-8, -4, 24, 24);
  fpGrad.addColorStop(0, '#44b370');
  fpGrad.addColorStop(1, '#1d6646');
  g.beginPath();
  g.moveTo(-10, -4);
  g.bezierCurveTo(6, 4, 20, 14, 24, 26);
  g.bezierCurveTo(8, 26, -6, 18, -14, 6);
  g.closePath();
  strokeFill(g, fpGrad, INK, 2.6);
  g.restore();

  // Drifting golden spirit petals around the world-tree whale
  for (let p = 0; p < 5; p++) {
    const u = (t * 0.42 + p * 0.2) % 1;
    const px = -24 + p * 14 + Math.sin(t * 2.5 + p * 2) * 9;
    const py = -22 - u * 34;
    g.save();
    g.globalAlpha = Math.sin(u * Math.PI) * 0.88;
    g.fillStyle = p % 2 === 0 ? '#ffe566' : '#a8ff9e';
    g.translate(px, py);
    g.rotate(t * 2 + p);
    g.beginPath();
    g.ellipse(0, 0, 3.6, 1.9, 0, 0, TAU);
    g.fill();
    g.restore();
  }
}

// ============================================================================
// 6. W03_CRAB — 铁壳寄居蟹·阿钳 (Armored Diving-Bell Hermit Crab)
// Bounds: -70..+68 X, -58..+58 Y
// ============================================================================

function drawHermitCrab(g, anim) {
  const { t, windup, attack } = anim;
  const legCycle = t * 5.2;

  // --- BACK JOINTED CORAL-RED LEGS ---
  for (let i = 0; i < 2; i++) {
    const step = Math.sin(legCycle + i * 2.2) * 5;
    const pts = [
      [2 + i * 16, 22],
      [10 + i * 18, 36 + step * 0.4],
      [4 + i * 20 + step, 50],
    ];
    drawTaperedLimb(g, pts, 9, 3.5, '#8f1f24', 2.4);
  }

  // --- HEAVY RIVETED STEEL & BRASS ANTIQUE DIVING-BELL SPIRAL SHELL ---
  g.save();
  g.translate(16, -6);

  // Outer coiled iron hull dome
  const shellGrad = g.createRadialGradient(-10, -22, 6, 6, -2, 54);
  shellGrad.addColorStop(0, '#9ebbd6');
  shellGrad.addColorStop(0.38, '#5a7491');
  shellGrad.addColorStop(0.75, '#34465c');
  shellGrad.addColorStop(1, '#1d2738');

  const traceCrabShell = () => {
    g.beginPath();
    g.moveTo(-26, 28);
    g.bezierCurveTo(-36, -6, -16, -44, 18, -42);
    g.bezierCurveTo(44, -40, 54, -14, 48, 12);
    g.bezierCurveTo(44, 30, 22, 38, -2, 34);
    g.closePath();
  };
  traceCrabShell();
  strokeFill(g, shellGrad, INK, 3.0);

  // Spiral riveted plate seams & brass collar bands inside shell
  g.save();
  g.clip();
  // Burnished brass collar band around opening
  const brassGrad = g.createLinearGradient(-28, -10, -8, 34);
  brassGrad.addColorStop(0, '#f2c35c');
  brassGrad.addColorStop(0.5, '#b87624');
  brassGrad.addColorStop(1, '#663c11');
  g.beginPath();
  g.moveTo(-30, 30);
  g.bezierCurveTo(-36, 4, -24, -22, -6, -34);
  g.lineTo(4, -28);
  g.bezierCurveTo(-12, -16, -22, 6, -16, 32);
  g.closePath();
  strokeFill(g, brassGrad, INK, 2.4);

  // Spiral inner steel whorl seam
  g.strokeStyle = INK;
  g.lineWidth = 2.6;
  g.beginPath();
  g.arc(18, -2, 22, 0.3, Math.PI * 1.65);
  g.stroke();
  g.beginPath();
  g.arc(24, -1, 11, 0.5, Math.PI * 1.9);
  g.stroke();

  // Steel rivets along seam
  drawRivets(g, [
    [-20, 14], [-18, -2], [-10, -16], [4, -24],
    [22, -26], [36, -14], [38, 6], [26, 20],
  ], 1.8, '#dceeff', '#1c2633');
  g.restore();

  // Re-stroke shell silhouette
  traceCrabShell();
  g.strokeStyle = INK;
  g.lineWidth = 3.0;
  g.lineJoin = 'round';
  g.stroke();

  // Antique brass diving-bell porthole with glowing cyan glass!
  g.save();
  g.translate(16, -4);
  g.beginPath();
  g.arc(0, 0, 11, 0, TAU);
  strokeFill(g, '#c9882c', INK, 2.4);
  const glassGrad = g.createRadialGradient(-3, -3, 1, 0, 0, 7.5);
  glassGrad.addColorStop(0, '#d6ffff');
  glassGrad.addColorStop(0.55, '#42d9f5');
  glassGrad.addColorStop(1, '#185e82');
  g.beginPath();
  g.arc(0, 0, 7.2, 0, TAU);
  strokeFill(g, glassGrad, INK, 1.8);
  // Crossbar grill on porthole
  g.strokeStyle = '#6e4214';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(-7, 0);
  g.lineTo(7, 0);
  g.moveTo(0, -7);
  g.lineTo(0, 7);
  g.stroke();
  g.restore();

  // Clustered sea barnacles & tiny kelp tuft clinging on upper shell!
  const barnacles = [[-6, -34, 5], [2, -38, 6], [10, -36, 4.5]];
  for (const [bx, by, br] of barnacles) {
    g.beginPath();
    g.moveTo(bx - br, by + 3);
    g.lineTo(bx - br * 0.55, by - br * 0.9);
    g.lineTo(bx + br * 0.55, by - br * 0.9);
    g.lineTo(bx + br, by + 3);
    g.closePath();
    strokeFill(g, '#e6dcc5', INK, 1.8);
    g.fillStyle = '#5c4d3c';
    g.beginPath();
    g.ellipse(bx, by - br * 0.85, br * 0.45, 1.5, 0, 0, TAU);
    g.fill();
  }
  g.restore(); // end shell

  // --- VIBRANT CORAL-RED CRAB BODY & TOUGH STALK EYES ---
  const crabGrad = g.createRadialGradient(-20, 10, 3, -14, 16, 26);
  crabGrad.addColorStop(0, '#ff8570');
  crabGrad.addColorStop(0.5, '#e0413c');
  crabGrad.addColorStop(1, '#941b20');
  g.beginPath();
  g.ellipse(-14, 18, 22, 16, -0.1, 0, TAU);
  strokeFill(g, crabGrad, INK, 2.8);

  // Expressive stalk eyes peering fiercely left!
  const stalks = [[-26, 4, -30, -10], [-14, 3, -15, -11]];
  for (const [x0, y0, x1, y1] of stalks) {
    g.strokeStyle = INK;
    g.lineWidth = 6.2;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    g.strokeStyle = '#e0453f';
    g.lineWidth = 3.0;
    g.stroke();
  }
  drawExpressiveEye(g, -30, -11, 6.2, 6.2, '#e68a00', '#ffffff', anim, {
    angryTilt: 0.25,
    browCol: '#c4322d',
  });
  drawExpressiveEye(g, -15, -12, 5.8, 5.8, '#e68a00', '#ffffff', anim, {
    angryTilt: -0.2,
    browCol: '#c4322d',
  });

  // Front jointed coral-red walking legs
  for (let i = 0; i < 2; i++) {
    const step = Math.sin(legCycle + i * 2.5 + 1.2) * 5.5;
    const pts = [
      [-18 + i * 16, 28],
      [-26 + i * 18, 42 - step * 0.3],
      [-34 + i * 22 + step, 54],
    ];
    drawTaperedLimb(g, pts, 10, 3.6, '#d93d38', 2.5);
  }

  // --- OVERSIZED HEAVY SPIKED STEEL BATTLE-PINCER (SHIELD / HAMMER!) ---
  const clawRot = Math.sin(t * 2.6) * 0.08 + windup * 0.55 - attack * 0.72;
  const clawPinch = 0.22 + windup * 0.38 - attack * 0.28;
  g.save();
  g.translate(-26, 18);
  g.rotate(clawRot);

  // Armored coral-steel forearm
  roundedRectPath(g, -20, -8, 22, 15, 6);
  strokeFill(g, '#b8322e', INK, 2.6);

  // Hinged lower steel thumb pincer
  g.save();
  g.translate(-18, 4);
  g.rotate(-clawPinch);
  g.beginPath();
  g.moveTo(0, -4);
  g.quadraticCurveTo(-18, 2, -26, -8);
  g.quadraticCurveTo(-18, 14, 2, 10);
  g.closePath();
  strokeFill(g, '#6a829c', INK, 2.6);
  g.restore();

  // Massive heavy spiked steel upper claw shield-hammer
  const pincerGrad = g.createLinearGradient(-44, -26, -4, 16);
  pincerGrad.addColorStop(0, '#c2dcf5');
  pincerGrad.addColorStop(0.38, '#7390ad');
  pincerGrad.addColorStop(0.78, '#3f546b');
  pincerGrad.addColorStop(1, '#233142');
  g.beginPath();
  g.moveTo(-6, -10);
  g.bezierCurveTo(-18, -32, -46, -24, -46, 0);
  g.bezierCurveTo(-46, 12, -34, 14, -24, 6);
  g.quadraticCurveTo(-16, 2, -6, 6);
  g.closePath();
  strokeFill(g, pincerGrad, INK, 3.0);

  // Spiked steel armor studs jutting outward up-left along the outer battle-knuckle!
  const spikes = [
    [-42, -12, 2.15],
    [-34, -22, 2.55],
    [-22, -25, 2.95],
  ];
  for (const [sx, sy, sa] of spikes) {
    drawFang(g, sx, sy, 10, 6.5, sa, '#eaf6ff', '#7b95b0', 2.0);
  }

  // Brass hinge bolt & metallic specular slash
  g.beginPath();
  g.arc(-14, -1, 4.5, 0, TAU);
  strokeFill(g, '#e6ae45', INK, 2.0);
  g.strokeStyle = 'rgba(255,255,255,0.6)';
  g.lineWidth = 2.6;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-36, -10);
  g.quadraticCurveTo(-28, -17, -18, -16);
  g.stroke();

  g.restore();
}

// ============================================================================
// 7. A04_REAPER — 逆潮噬魂章·冥渊 (Abyssal Phantom Scythe-Cephalopod · 史诗)
// Bounds: -72..+70 X, -60..+60 Y
// ============================================================================

function drawEnergyScythe(g, len, curveDir, anim) {
  const { windup, attack } = anim;
  // Ornate obsidian-violet haft
  g.strokeStyle = INK;
  g.lineWidth = 5.4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(-len, 0);
  g.stroke();
  g.strokeStyle = '#6c42b8';
  g.lineWidth = 2.2;
  g.stroke();

  // Crescent spectral energy scythe blade!
  g.save();
  g.translate(-len, 0);
  g.scale(1, curveDir);
  glowOrb(g, -6, 14, 24 + attack * 12, '#ffffff', '#ff3b8d', 0.45 + windup * 0.25 + attack * 0.35);

  const bladeGrad = g.createLinearGradient(8, -8, -16, 36);
  bladeGrad.addColorStop(0, '#ffffff');
  bladeGrad.addColorStop(0.32, '#62f9ff');
  bladeGrad.addColorStop(0.75, '#ff3385');
  bladeGrad.addColorStop(1, '#7c1fa8');

  g.beginPath();
  g.moveTo(6, -6);
  g.bezierCurveTo(-14, -8, -26, 10, -16, 36);
  g.bezierCurveTo(-14, 16, -2, 6, 10, 4);
  g.closePath();
  strokeFill(g, bladeGrad, INK, 2.2);

  // Razor-bright inner plasma edge highlight
  g.strokeStyle = '#ffffff';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(-4, -3);
  g.quadraticCurveTo(-18, 8, -15, 31);
  g.stroke();

  // Attack crescent slash motion trail!
  if (attack > 0.2) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = '#5cf8ff';
    g.lineWidth = 4.5 * attack;
    g.globalAlpha = attack * 0.85;
    g.beginPath();
    g.arc(6, 14, 28, Math.PI * 0.65, Math.PI * 1.45);
    g.stroke();
    g.restore();
  }
  g.restore();
}

function drawAbyssalReaper(g, anim) {
  const { t, windup, attack } = anim;
  const billow = Math.sin(t * 2.8) * 6;

  // Spectral abyssal shadow aura
  glowOrb(g, 4, 0, 62, 'rgba(130,45,220,0.28)', 'rgba(255,50,130,0.1)', 0.9);

  // --- BILLOWING SHADOWY MANTLE FINS ---
  const finGrad = g.createLinearGradient(-10, -48, 66, 26);
  finGrad.addColorStop(0, '#4d2691');
  finGrad.addColorStop(0.55, '#25114a');
  finGrad.addColorStop(1, 'rgba(24, 11, 52, 0.2)');
  g.beginPath();
  g.moveTo(4, -36);
  g.bezierCurveTo(32, -56, 56, -40, 66, -24 + billow);
  g.bezierCurveTo(50, -12, 46, 4, 62, 18 - billow * 0.7);
  g.bezierCurveTo(42, 32, 22, 26, 6, 16);
  g.closePath();
  strokeFill(g, finGrad, INK, 2.6);

  // Luminous ghostly mantle edge streaks
  g.strokeStyle = 'rgba(104, 245, 255, 0.55)';
  g.lineWidth = 2.0;
  g.beginPath();
  g.moveTo(22, -40);
  g.quadraticCurveTo(44, -40, 60, -24 + billow);
  g.moveTo(22, 22);
  g.quadraticCurveTo(42, 26, 56, 18 - billow * 0.7);
  g.stroke();

  // --- BACK WRITHING TENTACLES ---
  for (let i = 0; i < 3; i++) {
    const ph = i * 1.6;
    const sw = Math.sin(t * 3.2 + ph) * 8;
    const pts = [
      [-4 + i * 14, 16],
      [2 + i * 18 + sw * 0.4, 34],
      [12 + i * 16 + sw, 52],
    ];
    drawTaperedLimb(g, pts, 11, 3, '#211042', 2.4, {
      suckerCol: '#ff4f9a',
      suckerSide: 'left',
    });
  }

  // --- HOODED PHANTOM CEPHALOPOD MANTLE BODY ---
  const hoodGrad = g.createRadialGradient(-8, -16, 4, 6, -4, 42);
  hoodGrad.addColorStop(0, '#7842cc');
  hoodGrad.addColorStop(0.5, '#3b1c73');
  hoodGrad.addColorStop(1, '#160a2e');

  g.beginPath();
  g.moveTo(-26, 16);
  g.bezierCurveTo(-34, -14, -18, -46, 12, -48);
  g.bezierCurveTo(34, -48, 44, -22, 32, 6);
  g.bezierCurveTo(22, 24, -10, 28, -26, 16);
  g.closePath();
  strokeFill(g, hoodGrad, INK, 3.0);

  // Dark shadowed phantom face recess
  g.beginPath();
  g.ellipse(-10, 4, 17, 15, -0.15, 0, TAU);
  strokeFill(g, '#0e061c', INK, 2.2);

  // Glowing forehead void sigil
  g.strokeStyle = '#6cf7ff';
  g.lineWidth = 1.8;
  g.beginPath();
  g.moveTo(-6, -24);
  g.lineTo(-1, -16);
  g.lineTo(-6, -10);
  g.lineTo(-11, -16);
  g.closePath();
  g.stroke();

  // Piercing dual-tone magenta-cyan spectral eyes!
  drawExpressiveEye(g, -18, 2, 6.8, 4.8, '#ff2678', '#78fbff', anim, {
    slit: true,
    angryTilt: 0.36,
  });
  drawExpressiveEye(g, -2, 3, 6.4, 4.6, '#ff2678', '#78fbff', anim, {
    slit: true,
    angryTilt: -0.25,
  });

  // --- FRONT SCYTHE-WIELDING TENTACLE ARMS (TWIN SPECTRAL SCYTHES!) ---
  const scyWind = windup * 0.55;
  const scySlash = attack * 0.92;

  // Upper scythe arm
  const uArmX = -32 - attack * 12 + windup * 10;
  const uArmY = -14 - windup * 10 + Math.sin(t * 3.0) * 4;
  drawTaperedLimb(g, [[-12, 12], [-22, 2], [uArmX, uArmY]], 12, 5.5, '#4c268c', 2.6, {
    suckerCol: '#6cf8ff',
    suckerSide: 'right',
  });
  g.save();
  g.translate(uArmX, uArmY);
  g.rotate(0.42 + scyWind - scySlash);
  drawEnergyScythe(g, 24, 1, anim);
  g.restore();

  // Lower scythe arm
  const lArmX = -28 - attack * 14 + windup * 8;
  const lArmY = 24 + windup * 8 + Math.cos(t * 2.8) * 4;
  drawTaperedLimb(g, [[-8, 18], [-18, 24], [lArmX, lArmY]], 12, 5.5, '#4c268c', 2.6, {
    suckerCol: '#ff529c',
    suckerSide: 'left',
  });
  g.save();
  g.translate(lArmX, lArmY);
  g.rotate(-0.36 - scyWind + scySlash);
  drawEnergyScythe(g, 24, -1, anim);
  g.restore();
}

// ============================================================================
// 8. A03_MAW — 吞噬胃囊怪·空洞 (Gaping Armored Void-Mouth Leviathan)
// Bounds: -68..+68 X, -56..+56 Y
// ============================================================================

function drawAbyssalMaw(g, anim) {
  const { t, windup, attack } = anim;
  const mawStretch = 1 + Math.sin(t * 3.4) * 0.06 + windup * 0.24 - attack * 0.14;
  const tailSway = Math.sin(t * 2.9) * 7;

  // Wispy shadowy void tail
  drawTaperedLimb(g, [
    [28, 2],
    [46, tailSway * 0.5],
    [64, -6 + tailSway],
  ], 18, 3.5, '#241145', 2.6, {
    suckerCol: '#5bf5ff',
  });

  // Dorsal spine ridges
  for (let i = 0; i < 4; i++) {
    drawFang(g, -12 + i * 14, -34 + i * 4, -13 + i * 1.5, 8, 0.25 + i * 0.15, '#9266e8', '#2a1452', 2.2);
  }

  // Bulbous armored chitin void-sac torso
  const sacGrad = g.createRadialGradient(-4, -12, 6, 8, 2, 48);
  sacGrad.addColorStop(0, '#6a3eb8');
  sacGrad.addColorStop(0.5, '#341a63');
  sacGrad.addColorStop(1, '#140929');
  g.beginPath();
  g.moveTo(-36, -34);
  g.bezierCurveTo(10, -44, 48, -22, 46, 4);
  g.bezierCurveTo(44, 30, 10, 44, -34, 34);
  g.bezierCurveTo(-50, 24, -52, -22, -36, -34);
  g.closePath();
  strokeFill(g, sacGrad, INK, 3.0);

  // Chitin armor rib bands across flank
  g.strokeStyle = INK;
  g.lineWidth = 2.4;
  for (let r = 0; r < 3; r++) {
    const rx = 2 + r * 14;
    g.beginPath();
    g.moveTo(rx, -28 + r * 5);
    g.quadraticCurveTo(rx + 8, 2, rx, 28 - r * 5);
    g.stroke();
  }

  // Bioluminescent abyssal nodules
  for (let n = 0; n < 3; n++) {
    glowOrb(g, 8 + n * 13, -12 + n * 6, 7, '#d4ffff', '#4df2ff', 0.65);
  }

  // --- ENORMOUS GAPING VOID-MAW ON LEFT FACE ---
  g.save();
  g.translate(-34, 2);
  g.scale(1, mawStretch);

  // Outer fleshy chitin lip ring
  const lipGrad = g.createRadialGradient(-4, 0, 12, 0, 0, 34);
  lipGrad.addColorStop(0, '#3a115c');
  lipGrad.addColorStop(0.7, '#753399');
  lipGrad.addColorStop(1, '#2a124d');
  g.beginPath();
  g.ellipse(0, 0, 22, 34, 0, 0, TAU);
  strokeFill(g, lipGrad, INK, 3.0);

  // Swirling dark void vortex inside throat!
  g.save();
  g.beginPath();
  g.ellipse(-2, 0, 16, 26, 0, 0, TAU);
  g.fillStyle = '#070212';
  g.fill();
  g.clip();

  const vortGrad = g.createRadialGradient(-2, 0, 2, -2, 0, 24);
  vortGrad.addColorStop(0, '#040008');
  vortGrad.addColorStop(0.55, '#4c1485');
  vortGrad.addColorStop(1, '#a833ff');
  g.fillStyle = vortGrad;
  g.fillRect(-22, -30, 40, 60);

  // Rotating spiral void rings
  g.strokeStyle = '#ff4fa3';
  g.lineWidth = 2.0;
  for (let s = 0; s < 3; s++) {
    const a = t * (3.5 + windup * 5) + s * (TAU / 3);
    g.beginPath();
    g.ellipse(-2, 0, 7 + s * 3.5, 11 + s * 5.2, 0, a, a + 1.8);
    g.stroke();
  }
  g.restore();

  // Concentric ring of jagged inward-pointing serrated fangs!
  const fangCount = 10;
  for (let i = 0; i < fangCount; i++) {
    const a = (i / fangCount) * TAU + Math.sin(t * 2) * 0.05;
    const fx = Math.cos(a) * 18;
    const fy = Math.sin(a) * 29;
    const inwardAng = Math.atan2(-fy, -fx) - Math.PI * 0.5;
    drawFang(g, fx, fy, 11 + (i % 2) * 3, 5.8, inwardAng, '#ffffff', '#b8f7ff', 1.7);
  }
  g.restore();

  // Cluster of eerie glowing multi-eyes along chitin brow ridge!
  drawExpressiveEye(g, -6, -20, 5.6, 4.6, '#26d9ff', '#e0ffff', anim, { angryTilt: 0.22 });
  drawExpressiveEye(g, 8, -15, 4.4, 3.8, '#ff3388', '#ffd6eb', anim, { angryTilt: 0.1 });
  drawExpressiveEye(g, 2, -27, 3.6, 3.2, '#26d9ff', '#e0ffff', anim, { angryTilt: 0.15 });
}

// ============================================================================
// 9. A02_MURMUR — 迷雾盲眼鱼·喃喃 (Translucent Misty Blind Lantern-Fish)
// Bounds: -66..+68 X, -56..+56 Y
// ============================================================================

function drawAbyssalMurmur(g, anim) {
  const { t, windup, attack } = anim;
  const ripple = Math.sin(t * 3.2) * 6;

  // --- EERIE PSYCHIC SONAR RINGS PULSING LEFTWARD ---
  const ringCount = attack > 0.1 ? 4 : 3;
  for (let i = 0; i < ringCount; i++) {
    const u = (t * (0.9 + windup * 1.1 + attack * 1.4) + i / ringCount) % 1;
    const rx = -34 - u * (26 + attack * 18);
    const ry = 8 + u * 22;
    g.save();
    g.globalAlpha = (1 - u) * (0.65 + windup * 0.25 + attack * 0.3);
    g.strokeStyle = i % 2 === 0 ? '#6ef7ff' : '#c09eff';
    g.lineWidth = 2.4 * (1 - u * 0.5);
    g.beginPath();
    g.arc(rx, 0, ry, Math.PI * 0.68, Math.PI * 1.32);
    g.stroke();
    g.restore();
  }

  // --- FLOWING GOSSAMER TRANSLUCENT DORSAL & RIBBON TAIL FINS ---
  const veilGrad = g.createLinearGradient(-10, -48, 66, 48);
  veilGrad.addColorStop(0, 'rgba(130, 175, 245, 0.72)');
  veilGrad.addColorStop(0.55, 'rgba(92, 115, 196, 0.45)');
  veilGrad.addColorStop(1, 'rgba(110, 245, 255, 0.15)');

  // Flowing dorsal veil
  g.beginPath();
  g.moveTo(-18, -16);
  g.bezierCurveTo(0, -48, 30, -46, 48, -28 + ripple * 0.7);
  g.quadraticCurveTo(28, -14, 24, -10);
  g.closePath();
  strokeFill(g, veilGrad, INK, 2.2);

  // Flowing ventral veil
  g.beginPath();
  g.moveTo(-12, 16);
  g.bezierCurveTo(6, 44, 30, 44, 46, 26 - ripple * 0.6);
  g.quadraticCurveTo(24, 14, 22, 10);
  g.closePath();
  strokeFill(g, veilGrad, INK, 2.2);

  // Twin gossamer ribbon tail streamers
  g.beginPath();
  g.moveTo(22, -6);
  g.bezierCurveTo(40, -26, 54, -22 + ripple, 66, -12 + ripple * 1.2);
  g.bezierCurveTo(52, -4, 42, 0, 36, 2);
  g.bezierCurveTo(44, 8, 54, 14 - ripple * 0.8, 64, 22 - ripple);
  g.bezierCurveTo(48, 26, 36, 18, 22, 8);
  g.closePath();
  strokeFill(g, veilGrad, INK, 2.3);

  // --- SEMI-TRANSLUCENT MISTY PHANTOM FISH BODY ---
  const bodyGrad = g.createRadialGradient(-16, -6, 4, 2, 0, 42);
  bodyGrad.addColorStop(0, '#a6c6f5');
  bodyGrad.addColorStop(0.45, '#4c5f9e');
  bodyGrad.addColorStop(1, '#202854');

  const traceMurmurBody = () => {
    g.beginPath();
    g.moveTo(-42, 4);
    g.bezierCurveTo(-42, -20, -14, -28, 12, -20);
    g.bezierCurveTo(28, -14, 34, -4, 34, 2);
    g.bezierCurveTo(32, 14, 16, 26, -8, 24);
    g.bezierCurveTo(-28, 22, -42, 16, -42, 4);
    g.closePath();
  };
  traceMurmurBody();
  strokeFill(g, bodyGrad, INK, 2.8);

  // Glowing ethereal spirit core & translucent ribs visible inside body!
  g.save();
  g.clip();
  glowOrb(g, -4, 2, 22, '#d8ffff', '#66e8ff', 0.48 + 0.16 * Math.sin(t * 4));
  g.strokeStyle = 'rgba(200, 248, 255, 0.55)';
  g.lineWidth = 2.0;
  for (let r = 0; r < 4; r++) {
    const rx = -6 + r * 8;
    g.beginPath();
    g.moveTo(rx, -11 + r);
    g.quadraticCurveTo(rx + 3, 2, rx - 1, 13 - r);
    g.stroke();
  }
  g.restore();
  traceMurmurBody();
  g.strokeStyle = INK;
  g.lineWidth = 2.8;
  g.lineJoin = 'round';
  g.stroke();

  // --- SMOOTH PALE BLIND FACE & SEALED SILVER EYE SCAR ---
  g.save();
  g.strokeStyle = '#d4e8ff';
  g.lineWidth = 2.4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-30, -6);
  g.quadraticCurveTo(-24, -2, -18, -5);
  g.stroke();
  g.strokeStyle = INK;
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(-29, -5);
  g.quadraticCurveTo(-24, -1, -19, -4);
  g.stroke();
  // Soft pale ghostly whisper mouth
  g.fillStyle = '#131630';
  g.beginPath();
  g.ellipse(-34, 8, 5, 3 + windup * 3 + attack * 3, -0.2, 0, TAU);
  g.fill();
  g.restore();

  // Delicate psychic brow lantern lure filament
  const lureX = -50 + Math.sin(t * 3.6) * 3;
  const lureY = -12 + Math.cos(t * 3.6) * 3;
  g.strokeStyle = '#9be8ff';
  g.lineWidth = 2.0;
  g.beginPath();
  g.moveTo(-24, -18);
  g.quadraticCurveTo(-40, -34, lureX, lureY);
  g.stroke();
  glowOrb(g, lureX, lureY, 13 + windup * 6, '#ffffff', '#63f5ff', 0.85);
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(lureX, lureY, 3.2, 0, TAU);
  g.fill();

  // Translucent gossamer pectoral wing-fin
  g.save();
  g.translate(-6, 8);
  g.rotate(0.25 + Math.sin(t * 3.2 - 0.8) * 0.22);
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(16, 4, 24, 18);
  g.quadraticCurveTo(8, 20, -4, 8);
  g.closePath();
  strokeFill(g, veilGrad, INK, 2.0);
  g.restore();
}

// ============================================================================
// 10. A01_LEECH — 幽光水蛭·吸吸 (Sinuous Glowing Abyssal Leech)
// Bounds: -68..+68 X, -48..+48 Y
// ============================================================================

function drawAbyssalLeech(g, anim) {
  const { t, windup, attack } = anim;
  const coil = windup * 10;
  const stretch = attack * 14;

  // Compute sinuous kinematic S-curve spine points (head left -> tail right)
  const pts = [];
  const segs = 9;
  for (let i = 0; i < segs; i++) {
    const u = i / (segs - 1);
    const x = lerp(-44 - stretch, 60 - coil, u);
    const amp = lerp(3, 18, Math.sin(u * Math.PI)) * (1 + windup * 0.45 - attack * 0.4);
    const y = Math.sin(t * 4.6 - u * 4.4) * amp;
    pts.push([x, y]);
  }

  // Translucent glowing violet-pink dorsal ripple fin ribbon along spine
  g.save();
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1] - 8);
  for (let i = 1; i < pts.length; i++) {
    const finH = 12 + Math.sin(i * 1.1 + t * 6) * 4;
    g.lineTo(pts[i][0], pts[i][1] - finH);
  }
  for (let i = pts.length - 1; i >= 0; i--) {
    g.lineTo(pts[i][0], pts[i][1]);
  }
  g.closePath();
  const finG = g.createLinearGradient(-44, -24, 58, 8);
  finG.addColorStop(0, 'rgba(255, 72, 150, 0.72)');
  finG.addColorStop(0.6, 'rgba(148, 60, 230, 0.55)');
  finG.addColorStop(1, 'rgba(80, 240, 255, 0.25)');
  strokeFill(g, finG, INK, 1.9);
  g.restore();

  // Sinuous segmented glossy violet-crimson leech body
  const bodyGrad = g.createLinearGradient(-48, -16, 62, 18);
  bodyGrad.addColorStop(0, '#c42b72');
  bodyGrad.addColorStop(0.45, '#681f82');
  bodyGrad.addColorStop(1, '#260d42');
  drawTaperedLimb(g, pts, 26, 6, bodyGrad, 2.9, {
    taperPow: 0.75,
    rings: true,
    ringCol: '#1b082e',
    ringHi: '#ff8ec4',
    ringW: 1.8,
  });

  // Heartbeat-pulsing bioluminescent crimson-violet organ nodes along flank!
  for (let i = 1; i < pts.length - 1; i++) {
    const [nx, ny] = pts[i];
    const pulse = 0.45 + 0.55 * Math.max(0, Math.sin(t * 5.8 - i * 0.75));
    const nr = lerp(4.2, 2.0, i / pts.length);
    glowOrb(g, nx, ny, nr * 2.6, '#ffe0f0', '#ff2e88', pulse * 0.75);
    g.fillStyle = pulse > 0.75 ? '#fff0f7' : '#ff59a8';
    g.beginPath();
    g.arc(nx, ny, nr, 0, TAU);
    g.fill();
  }

  // --- FLARED CIRCULAR BARBED SUCKER MOUTH FACING LEFT ---
  const [hx, hy] = pts[0];
  const suckScale = 1 + windup * 0.28 + attack * 0.22;
  g.save();
  g.translate(hx - 4, hy);
  g.scale(1, suckScale);

  // Outer crimson fleshy sucker bell
  g.beginPath();
  g.ellipse(0, 0, 12, 18, 0, 0, TAU);
  strokeFill(g, '#b31f5c', INK, 2.8);

  // Glowing inner gullet
  const gulletG = g.createRadialGradient(-2, 0, 1, 0, 0, 14);
  gulletG.addColorStop(0, '#14031c');
  gulletG.addColorStop(0.55, '#ff1f6b');
  gulletG.addColorStop(1, '#660b34');
  g.beginPath();
  g.ellipse(-2, 0, 7.5, 13, 0, 0, TAU);
  g.fillStyle = gulletG;
  g.fill();

  // Radial hooked leech teeth
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU;
    const tx = Math.cos(a) * 9.5;
    const ty = Math.sin(a) * 14.5;
    const ang = Math.atan2(-ty, -tx) - Math.PI * 0.5;
    drawFang(g, tx, ty, 6.5, 3.8, ang, '#ffffff', '#ffd1e3', 1.4);
  }
  g.restore();

  // Twin piercing neon-pink sensory eyes on leech brow
  drawExpressiveEye(g, hx + 11, hy - 7, 4.4, 3.6, '#ff2678', '#fff0f7', anim, { angryTilt: 0.28 });
  drawExpressiveEye(g, hx + 17, hy - 3, 3.4, 2.8, '#ff2678', '#fff0f7', anim, { angryTilt: 0.15 });
}

// ============================================================================
// 11. CLEAN ELEMENT-MATCHED FALLBACK GUARDIAN (Any Other Species Code)
// Bounds: -66..+66 X, -58..+58 Y
// ============================================================================

const ELEMENT_PALETTES = {
  FIRE:  { dark: '#4d1414', mid: '#c43e21', hi: '#ff9633', glow: '#ffe166', accent: '#ff4b1f' },
  GRASS: { dark: '#14422a', mid: '#2f8f4e', hi: '#6de071', glow: '#d2ff8c', accent: '#ffe052' },
  WATER: { dark: '#133252', mid: '#2673ad', hi: '#5ec8f2', glow: '#c8f8ff', accent: '#ffd452' },
  CYBER: { dark: '#1a1f42', mid: '#3a5496', hi: '#4cf4ff', glow: '#e0ffff', accent: '#ff3b8d' },
  ABYSS: { dark: '#1c0e38', mid: '#4b248a', hi: '#8d52e0', glow: '#66f7ff', accent: '#ff428e' },
};

function resolveFallbackElement(code, pose) {
  const el = String(pose?.element || '').toUpperCase();
  if (ELEMENT_PALETTES[el]) return el;
  const ch = String(code || '').trim().toUpperCase()[0];
  if (ch === 'F') return 'FIRE';
  if (ch === 'G') return 'GRASS';
  if (ch === 'W') return 'WATER';
  if (ch === 'C') return 'CYBER';
  return 'ABYSS';
}

function drawElementalFallback(g, element, anim) {
  const pal = ELEMENT_PALETTES[element] || ELEMENT_PALETTES.ABYSS;
  const { t, windup, attack } = anim;
  const finSway = Math.sin(t * 2.8) * 6;

  glowOrb(g, 0, 0, 56, pal.hi, pal.mid, 0.24 + windup * 0.2);

  // Flowing tail & dorsal elemental crest
  const tailGrad = g.createLinearGradient(16, -26, 62, 26);
  tailGrad.addColorStop(0, pal.mid);
  tailGrad.addColorStop(1, pal.hi);
  g.beginPath();
  g.moveTo(22, -10);
  g.bezierCurveTo(40, -32, 54, -26, 62, -16 + finSway);
  g.quadraticCurveTo(48, 0, 44, 2);
  g.quadraticCurveTo(54, 14, 58, 26 - finSway);
  g.bezierCurveTo(42, 26, 30, 18, 22, 10);
  g.closePath();
  strokeFill(g, tailGrad, INK, 2.7);

  // Floating elemental shoulder shards
  for (const s of [-1, 1]) {
    const sy = s * 32 + Math.sin(t * 3.4 + s) * 4;
    g.save();
    g.translate(-12 - attack * 10, sy);
    g.rotate(s * (-0.35 + windup * 0.2));
    g.beginPath();
    g.moveTo(-18, 0);
    g.lineTo(4, -7);
    g.lineTo(14, 0);
    g.lineTo(4, 7);
    g.closePath();
    strokeFill(g, pal.hi, INK, 2.4);
    g.restore();
  }

  // Sculpted armored sea-guardian body
  const bGrad = g.createRadialGradient(-16, -12, 4, 2, 2, 42);
  bGrad.addColorStop(0, pal.hi);
  bGrad.addColorStop(0.48, pal.mid);
  bGrad.addColorStop(1, pal.dark);
  g.beginPath();
  g.moveTo(-44, 2);
  g.bezierCurveTo(-44, -24, -14, -34, 14, -26);
  g.bezierCurveTo(34, -18, 38, -2, 34, 12);
  g.bezierCurveTo(28, 28, -4, 34, -26, 26);
  g.bezierCurveTo(-40, 20, -44, 12, -44, 2);
  g.closePath();
  strokeFill(g, bGrad, INK, 3.0);

  // Elemental core gem on flank
  glowOrb(g, 6, 2, 16, pal.glow, pal.accent, 0.55);
  g.beginPath();
  g.moveTo(6, -10);
  g.lineTo(14, 2);
  g.lineTo(6, 14);
  g.lineTo(-2, 2);
  g.closePath();
  strokeFill(g, pal.accent, INK, 2.0);

  // Expressive glowing eyes
  drawExpressiveEye(g, -24, -4, 7.0, 5.8, pal.accent, pal.glow, anim, {
    slit: true,
    angryTilt: 0.28,
    browCol: pal.dark,
  });
}

// ============================================================================
// Hit Impact Flashes & Persistent Status Effect Overlays
// ============================================================================

function drawHitFX(g, anim, isBoss) {
  const { hit, hitKind, t } = anim;
  if (hit <= 0.02) return;
  const rx = isBoss ? 105 : 58;
  const ry = isBoss ? 68 : 48;

  g.save();
  if (hitKind === 'melee') {
    // Crisp kinetic slash & impact starburst on front-left
    g.globalCompositeOperation = 'lighter';
    glowOrb(g, -rx * 0.45, -4, (isBoss ? 48 : 34) * hit, '#ffffff', '#ffd980', hit * 0.85);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 3.6 * hit;
    g.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.3;
      const r0 = 8;
      const r1 = (isBoss ? 42 : 28) * (1.2 - hit * 0.3);
      g.beginPath();
      g.moveTo(-rx * 0.45 + Math.cos(a) * r0, -4 + Math.sin(a) * r0);
      g.lineTo(-rx * 0.45 + Math.cos(a) * r1, -4 + Math.sin(a) * r1);
      g.stroke();
    }
  } else if (hitKind === 'fire') {
    // Fiery orange-gold scorch rim flash + rising hit embers
    g.globalCompositeOperation = 'lighter';
    glowOrb(g, -rx * 0.15, 0, rx * 0.95, '#fff0a6', '#ff5900', hit * 0.65);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + t * 3;
      const d = (1 - hit) * (isBoss ? 68 : 44) + 16;
      g.fillStyle = i % 2 === 0 ? '#fff299' : '#ff6a1a';
      g.globalAlpha = hit;
      g.beginPath();
      g.arc(Math.cos(a) * d, Math.sin(a) * d * 0.7 - (1 - hit) * 18, 3.2 * hit, 0, TAU);
      g.fill();
    }
  } else if (hitKind === 'cyber') {
    // Cyber-glitch chromatic horizontal slice bars + cyan static arcs
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const sy = lerp(-ry * 0.75, ry * 0.75, hash1(i * 19 + Math.floor(t * 28)));
      const sw = lerp(rx * 0.5, rx * 1.45, hash1(i * 7 + Math.floor(t * 24)));
      const sx = (hash1(i * 11 + Math.floor(t * 32)) - 0.5) * rx * 0.6 - sw * 0.5;
      g.fillStyle = i % 2 === 0 ? 'rgba(60, 248, 255, 0.55)' : 'rgba(255, 50, 145, 0.48)';
      g.globalAlpha = hit;
      g.fillRect(sx, sy, sw, 3 + (i % 3) * 2.2);
    }
    // Static lightning jolt
    g.strokeStyle = '#7efaff';
    g.lineWidth = 2.4;
    g.beginPath();
    let cx = -rx * 0.55;
    let cy = -ry * 0.4;
    g.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += rx * 0.22;
      cy += (hash1(s * 13 + Math.floor(t * 40)) - 0.5) * 34;
      g.lineTo(cx, cy);
    }
    g.stroke();
  } else if (hitKind === 'poison') {
    // Bubbling toxic green-violet sheen
    glowOrb(g, 0, 0, rx * 0.9, 'rgba(92,255,112,0.52)', 'rgba(168,68,255,0.34)', hit * 0.75);
  } else if (hitKind === 'shield') {
    // Crisp glowing hex barrier impact ripple on left flank
    const sx = -rx * 0.78;
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = '#70f6ff';
    g.lineWidth = 4.2 * hit;
    g.beginPath();
    g.arc(sx + 26, 0, ry * 1.05, Math.PI * 0.65, Math.PI * 1.35);
    g.stroke();
    g.strokeStyle = '#ffffff';
    g.lineWidth = 2.0 * hit;
    g.beginPath();
    g.arc(sx + 26, 0, ry * (1.05 + (1 - hit) * 0.35), Math.PI * 0.7, Math.PI * 1.3);
    g.stroke();
  }
  g.restore();
}

function drawStatusOverlays(g, pose, anim, isBoss) {
  const { t, ko } = anim;
  if (ko > 0.85) return;

  const rx = isBoss ? 106 : 56;
  const ry = isBoss ? 68 : 48;
  const poison = clamp(Number(pose?.poison ?? 0) || 0, 0, 6);
  const burn = clamp(Number(pose?.burn ?? 0) || 0, 0, 5);
  const shock = Boolean(pose?.shock);
  const shield = Math.max(0, Number(pose?.shield ?? 0) || 0);

  // --- SHIELD WARD ---
  if (shield > 0) {
    g.save();
    const pulse = 0.55 + 0.25 * Math.sin(t * 4.2);
    g.strokeStyle = '#6cf4ff';
    g.lineWidth = 3.0;
    g.globalAlpha = pulse;
    g.beginPath();
    g.arc(10, 0, rx * 0.92, Math.PI * 0.68, Math.PI * 1.32);
    g.stroke();
    g.strokeStyle = 'rgba(255, 240, 150, 0.55)';
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(14, 0, rx * 0.85, Math.PI * 0.74, Math.PI * 1.26);
    g.stroke();
    g.restore();
  }

  // --- POISON: RISING TOXIC EMERALD-PURPLE BUBBLES + TINY SKULL-WISP ---
  if (poison > 0) {
    const count = Math.max(3, Math.ceil(poison) + 2);
    g.save();
    for (let i = 0; i < count; i++) {
      const u = (t * (0.58 + (i % 3) * 0.14) + i / count) % 1;
      const bx = lerp(-rx * 0.68, rx * 0.68, hash1(i * 17.3)) + Math.sin(t * 3.8 + i * 2) * 7;
      const by = ry * 0.55 - u * (ry * 1.45);
      const br = (3.4 + (i % 3) * 2.1) * Math.sin(u * Math.PI);
      if (br < 0.8) continue;

      g.globalAlpha = Math.sin(u * Math.PI) * 0.88;
      const bGrad = g.createRadialGradient(bx - br * 0.3, by - br * 0.3, 0.5, bx, by, br);
      bGrad.addColorStop(0, '#d8ff99');
      bGrad.addColorStop(0.5, i % 2 === 0 ? '#2ee87c' : '#a84dff');
      bGrad.addColorStop(1, 'rgba(72, 16, 128, 0.65)');
      g.beginPath();
      g.arc(bx, by, br, 0, TAU);
      strokeFill(g, bGrad, '#1d0d2e', 1.3);
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(bx - br * 0.3, by - br * 0.3, br * 0.25, 0, TAU);
      g.fill();
    }

    // Tiny eerie hovering toxic skull-wisp
    const wu = (t * 0.45) % 1;
    const wx = -rx * 0.48 + Math.sin(t * 2.8) * 6;
    const wy = -ry * 0.45 - Math.sin(wu * Math.PI) * 14;
    g.globalAlpha = 0.78 + 0.18 * Math.sin(t * 6);
    glowOrb(g, wx, wy, 13, '#b8ff7a', '#9c3dff', 0.55);
    g.beginPath();
    g.arc(wx, wy, 6.2, 0, TAU);
    strokeFill(g, '#c2ff85', '#1b0d2b', 1.6);
    g.fillStyle = '#1b0d2b';
    g.fillRect(wx - 3.2, wy - 1.5, 2.2, 2.2);
    g.fillRect(wx + 1.0, wy - 1.5, 2.2, 2.2);
    g.fillRect(wx - 2.2, wy + 2.8, 4.4, 1.8);
    g.restore();
  }

  // --- BURN: FLICKERING FIERY ORANGE FLAMES LICKING THE SILHOUETTE ---
  if (burn > 0) {
    const flames = Math.max(3, Math.ceil(burn) + 1);
    g.save();
    for (let i = 0; i < flames; i++) {
      const fx = lerp(-rx * 0.62, rx * 0.58, i / Math.max(1, flames - 1));
      const fy = ry * 0.22 - Math.abs(fx / rx) * 14 + Math.sin(i * 2.4) * 10;
      const fh = (18 + (i % 2) * 7 + burn * 2.2) * (0.82 + 0.22 * Math.sin(t * 15 + i * 2.3));
      const fw = 7.5 + (i % 2) * 2.5;
      const sway = Math.sin(t * 13 + i * 1.9) * 4;

      glowOrb(g, fx, fy - fh * 0.3, fh * 0.9, '#ffe275', '#ff4d00', 0.35);

      const fGrad = g.createLinearGradient(fx, fy, fx + sway, fy - fh);
      fGrad.addColorStop(0, '#ff3300');
      fGrad.addColorStop(0.55, '#ff9d1c');
      fGrad.addColorStop(1, '#fff8b0');
      g.beginPath();
      g.moveTo(fx - fw * 0.6, fy);
      g.quadraticCurveTo(fx - fw, fy - fh * 0.45, fx + sway, fy - fh);
      g.quadraticCurveTo(fx + fw, fy - fh * 0.45, fx + fw * 0.6, fy);
      g.closePath();
      g.fillStyle = fGrad;
      g.fill();
      g.strokeStyle = 'rgba(255, 255, 220, 0.8)';
      g.lineWidth = 1.1;
      g.stroke();
    }
    g.restore();
  }

  // --- SHOCK: CRACKLING CYAN LIGHTNING ARCS ---
  if (shock) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let a = 0; a < 3; a++) {
      const seed = Math.floor(t * 18) + a * 23;
      const ang0 = hash1(seed) * TAU;
      const ang1 = ang0 + 1.1 + hash1(seed + 1) * 0.9;
      const p0x = Math.cos(ang0) * rx * 0.72;
      const p0y = Math.sin(ang0) * ry * 0.72;
      const p1x = Math.cos(ang1) * rx * 0.72;
      const p1y = Math.sin(ang1) * ry * 0.72;

      g.strokeStyle = '#3ef6ff';
      g.lineWidth = 3.0;
      g.beginPath();
      g.moveTo(p0x, p0y);
      for (let s = 1; s < 4; s++) {
        const u = s / 4;
        const jx = (hash1(seed + s * 5) - 0.5) * 18;
        const jy = (hash1(seed + s * 9) - 0.5) * 18;
        g.lineTo(lerp(p0x, p1x, u) + jx, lerp(p0y, p1y, u) + jy);
      }
      g.lineTo(p1x, p1y);
      g.stroke();

      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.2;
      g.stroke();

      glowOrb(g, p0x, p0y, 7, '#ffffff', '#3ef6ff', 0.85);
    }
    g.restore();
  }
}

// ============================================================================
// Public Entry Point
// ============================================================================

export function drawMonster(g, code, t = 0, pose = {}) {
  if (!g) return;
  const k = String(code || '').trim().toUpperCase();
  const time = Number.isFinite(Number(t)) ? Number(t) : 0;
  const isBoss = k === 'C05_SINGULARITY';
  const anim = computeAnim(time, pose, isBoss);

  g.save();

  // KO dimming & fading defeat presence
  if (anim.ko > 0) {
    g.globalAlpha *= lerp(1, 0.44, anim.ko);
  }

  // Apply master rig kinematics (bob, lunge, tilt, squash-and-stretch)
  g.translate(anim.lungeX, anim.bobY + anim.lungeY);
  g.rotate(anim.tilt);
  g.scale(anim.breathX, anim.breathY);

  // Subtle charge aura behind monster on windup
  if (anim.windup > 0.05) {
    const auraR = isBoss ? 118 : 62;
    glowOrb(g, 0, 0, auraR, 'rgba(255,245,185,0.22)', 'rgba(255,70,130,0.18)', anim.windup * 0.9);
  }

  // Dispatch canonical studio-grade monster renderers
  if (k === 'C05_SINGULARITY') {
    drawSingularityBoss(g, anim);
  } else if (k === 'F04_BOILER') {
    drawBoilerOctopus(g, anim);
  } else if (k === 'G03_FLYTRAP') {
    drawFlytrap(g, anim);
  } else if (k === 'F05_MAGMA_WHALE') {
    drawMagmaWhale(g, anim);
  } else if (k === 'G05_SYLVAN_WHALE') {
    drawSylvanWhale(g, anim);
  } else if (k === 'W03_CRAB') {
    drawHermitCrab(g, anim);
  } else if (k === 'A04_REAPER') {
    drawAbyssalReaper(g, anim);
  } else if (k === 'A03_MAW') {
    drawAbyssalMaw(g, anim);
  } else if (k === 'A02_MURMUR') {
    drawAbyssalMurmur(g, anim);
  } else if (k === 'A01_LEECH') {
    drawAbyssalLeech(g, anim);
  } else {
    drawElementalFallback(g, resolveFallbackElement(k, pose), anim);
  }

  // KO dark-sunken spirit wisps
  if (anim.ko > 0.25) {
    g.save();
    for (let i = 0; i < 4; i++) {
      const u = (time * 0.55 + i * 0.25) % 1;
      const wx = (i - 1.5) * (isBoss ? 36 : 20) + Math.sin(time * 3 + i) * 6;
      const wy = -10 - u * (isBoss ? 70 : 48);
      g.globalAlpha = (1 - u) * 0.6 * anim.ko;
      g.fillStyle = '#c8d6ff';
      g.beginPath();
      g.arc(wx, wy, 4.5 * (1 - u * 0.5), 0, TAU);
      g.fill();
    }
    g.restore();
  }

  // Hit impact overlays & persistent debuff/shield FX
  drawHitFX(g, anim, isBoss);
  drawStatusOverlays(g, pose, anim, isBoss);

  g.restore();
}
