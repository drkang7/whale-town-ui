// Studio HD 2D Vector-Illustrated Hero & Vehicle Art for WhaleTown Expedition Theater (1280x720 HiDPI Canvas2D).
// Zero external dependencies. Every asset is centered around (0, 0), facing RIGHT (+X), ~135px bounding box at scale=1.0.

const INK = '#1a1226';
const TAU = Math.PI * 2;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function hash01(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function blinkFactor(t, period = 3.8, phase = 0) {
  const u = ((t + phase) % period + period) % period;
  if (u > period - 0.16) {
    const k = (u - (period - 0.16)) / 0.16;
    return Math.sin(k * Math.PI); // 0 = open, 1 = closed
  }
  return 0;
}

function fillAndInk(g, fill, lw = 2.4, stroke = INK) {
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (lw > 0) {
    g.lineWidth = lw;
    g.strokeStyle = stroke;
    g.stroke();
  }
}

function roundRectPath(g, x, y, w, h, r = 0) {
  const rad = Math.min(r, Math.abs(w) * 0.5, Math.abs(h) * 0.5);
  g.beginPath();
  g.moveTo(x + rad, y);
  g.lineTo(x + w - rad, y);
  g.quadraticCurveTo(x + w, y, x + w, y + rad);
  g.lineTo(x + w, y + h - rad);
  g.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  g.lineTo(x + rad, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - rad);
  g.lineTo(x, y + rad);
  g.quadraticCurveTo(x, y, x + rad, y);
  g.closePath();
}

function drawGlowOrb(g, x, y, r, c0, c1, c2 = 'rgba(0,0,0,0)') {
  if (r <= 0.1) return;
  const grad = g.createRadialGradient(x, y, 0, x, y, r);
  grad.addColorStop(0, c0);
  grad.addColorStop(0.45, c1);
  grad.addColorStop(1, c2);
  g.fillStyle = grad;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}

function drawSparkStar(g, x, y, r, color, rot = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? r : r * 0.28;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.restore();
}

function drawLightningArc(g, x1, y1, x2, y2, seed, amp = 7, color = '#42f5ff', width = 2.2, steps = 6) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const pts = [{ x: x1, y: y1 }];
  for (let i = 1; i < steps; i++) {
    const f = i / steps;
    const env = Math.sin(f * Math.PI);
    const jitter = (hash01(seed + i * 13.7) - 0.5) * 2 * amp * env;
    pts.push({ x: x1 + dx * f + nx * jitter, y: y1 + dy * f + ny * jitter });
  }
  pts.push({ x: x2, y: y2 });

  g.save();
  const baseAlpha = g.globalAlpha;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  pts.forEach((pt, idx) => (idx === 0 ? g.moveTo(pt.x, pt.y) : g.lineTo(pt.x, pt.y)));
  g.strokeStyle = color;
  g.lineWidth = width * 2.4;
  g.globalAlpha = baseAlpha * 0.35;
  g.stroke();

  g.globalAlpha = baseAlpha;
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();

  g.strokeStyle = '#ffffff';
  g.lineWidth = Math.max(0.8, width * 0.45);
  g.stroke();
  g.restore();
}

function drawHexCell(g, cx, cy, r) {
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + Math.PI / 6;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
}

function drawHexDome(g, cx, cy, rx, ry, t, opts = {}) {
  const alpha = opts.alpha ?? 0.55;
  const hexR = opts.hexR ?? 11;
  const scanlines = opts.scanlines ?? false;
  const impactFlash = opts.impactFlash ?? 0;
  const rotDrift = opts.rotDrift ?? 0;

  g.save();
  g.translate(cx, cy);

  // Soft outer rim glow
  const rimGrad = g.createRadialGradient(0, 0, Math.min(rx, ry) * 0.52, 0, 0, Math.max(rx, ry) * 1.08);
  rimGrad.addColorStop(0, 'rgba(56, 242, 255, 0.02)');
  rimGrad.addColorStop(0.75, `rgba(56, 242, 255, ${(0.18 + impactFlash * 0.25) * alpha})`);
  rimGrad.addColorStop(0.95, `rgba(145, 250, 255, ${(0.55 + impactFlash * 0.35) * alpha})`);
  rimGrad.addColorStop(1, 'rgba(56, 242, 255, 0)');
  g.save();
  g.scale(1, ry / rx);
  g.fillStyle = rimGrad;
  g.beginPath();
  g.arc(0, 0, rx * 1.08, 0, TAU);
  g.fill();
  g.restore();

  // Clip inside forcefield ellipse for honeycomb cells & scanlines
  g.save();
  g.beginPath();
  g.ellipse(0, 0, rx, ry, 0, 0, TAU);
  g.clip();

  const dx = hexR * Math.sqrt(3);
  const dy = hexR * 1.5;
  const cols = Math.ceil((rx * 2) / dx) + 2;
  const rows = Math.ceil((ry * 2) / dy) + 2;
  const shiftX = Math.sin(t * 0.9 + rotDrift) * 5;

  for (let row = -rows; row <= rows; row++) {
    for (let col = -cols; col <= cols; col++) {
      const hx = col * dx + (row & 1 ? dx * 0.5 : 0) + shiftX;
      const hy = row * dy;
      const nx = hx / rx;
      const ny = hy / ry;
      const dist = Math.hypot(nx, ny);
      if (dist > 1.08) continue;
      const wave = 0.5 + 0.5 * Math.sin(t * 4.2 - dist * 5.2 + hx * 0.05);
      const edgeBoost = clamp((dist - 0.35) / 0.65, 0.15, 1);
      const cellAlpha = (0.06 + wave * 0.14 + impactFlash * 0.26) * edgeBoost * alpha;

      drawHexCell(g, hx, hy, hexR * 0.92);
      g.fillStyle = `rgba(56, 242, 255, ${cellAlpha * 0.6})`;
      g.fill();
      g.strokeStyle = `rgba(140, 252, 255, ${cellAlpha * 1.75})`;
      g.lineWidth = 1.1;
      g.stroke();
    }
  }

  if (scanlines) {
    g.strokeStyle = `rgba(155, 252, 255, ${0.18 * alpha})`;
    g.lineWidth = 1;
    for (let y = -ry; y <= ry; y += 5) {
      g.beginPath();
      g.moveTo(-rx, y);
      g.lineTo(rx, y);
      g.stroke();
    }
    // Animated bright optical sweep bar
    const sweepY = (((t * 46) % (ry * 2.4)) - ry * 1.2);
    const sweepGrad = g.createLinearGradient(0, sweepY - 12, 0, sweepY + 12);
    sweepGrad.addColorStop(0, 'rgba(56, 242, 255, 0)');
    sweepGrad.addColorStop(0.5, `rgba(195, 255, 255, ${0.34 * alpha})`);
    sweepGrad.addColorStop(1, 'rgba(56, 242, 255, 0)');
    g.fillStyle = sweepGrad;
    g.fillRect(-rx, sweepY - 12, rx * 2, 24);
  }

  // Impact ripple ring on right side (incoming attack direction)
  if (impactFlash > 0.02) {
    const ripR = 14 + (1 - impactFlash) * 44;
    g.strokeStyle = `rgba(215, 255, 255, ${impactFlash * 0.95})`;
    g.lineWidth = 2.6;
    g.beginPath();
    g.arc(rx * 0.62, -2, ripR, 0, TAU);
    g.stroke();
    drawGlowOrb(g, rx * 0.68, -2, 24 * impactFlash, 'rgba(255,255,255,0.85)', 'rgba(56,242,255,0.45)');
  }

  // Glossy curved specular highlight on dome
  g.strokeStyle = `rgba(225, 255, 255, ${(0.45 + impactFlash * 0.35) * alpha})`;
  g.lineWidth = 2.4;
  g.beginPath();
  g.ellipse(0, 0, rx * 0.9, ry * 0.9, 0, -Math.PI * 0.82, -Math.PI * 0.25);
  g.stroke();

  g.restore();

  // Outer energy ring border
  g.strokeStyle = `rgba(88, 245, 255, ${(0.68 + impactFlash * 0.3) * alpha})`;
  g.lineWidth = 1.8 + impactFlash * 1.4;
  g.beginPath();
  g.ellipse(0, 0, rx, ry, 0, 0, TAU);
  g.stroke();

  // Orbiting subtle energy nodes
  for (let i = 0; i < 3; i++) {
    const ang = t * 1.9 + rotDrift + (i * TAU) / 3;
    const ox = Math.cos(ang) * rx;
    const oy = Math.sin(ang) * ry;
    drawGlowOrb(g, ox, oy, 5.5, 'rgba(235,255,255,0.9)', 'rgba(56,242,255,0.45)');
  }

  g.restore();
}

// ============================================================================
// Shared Character: Mini Cat Captain (Captain / Sub Pilot)
// ============================================================================
function drawMiniCatDuke(g, x, y, scale, t, opts = {}) {
  const waveLantern = Boolean(opts.waveLantern);
  const inCockpit = Boolean(opts.inCockpit);
  const blink = blinkFactor(t, 3.9, 0.7);

  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  g.lineJoin = 'round';
  g.lineCap = 'round';

  const sway = Math.sin(t * 2.8) * 0.04;
  g.rotate(sway);

  // Flowing royal purple cape (more billowing on skiff)
  if (!inCockpit) {
    const capeWave = Math.sin(t * 5.2) * 3.5;
    g.beginPath();
    g.moveTo(-4, 4);
    g.quadraticCurveTo(-18, 9 + capeWave * 0.5, -24, 18 + capeWave);
    g.quadraticCurveTo(-14, 21 + capeWave * 0.3, -4, 19);
    g.closePath();
    const capeGrad = g.createLinearGradient(-22, 6, -2, 20);
    capeGrad.addColorStop(0, '#441f78');
    capeGrad.addColorStop(1, '#7a3ec4');
    fillAndInk(g, capeGrad, 1.8);
  }

  // Royal tunic & high collar
  g.beginPath();
  g.moveTo(-7, 17);
  g.quadraticCurveTo(-8, 6, -4, 4);
  g.lineTo(5, 4);
  g.quadraticCurveTo(9, 7, 8, 17);
  g.closePath();
  const coatGrad = g.createLinearGradient(-7, 4, 8, 17);
  coatGrad.addColorStop(0, '#783dc4');
  coatGrad.addColorStop(1, '#3b1c69');
  fillAndInk(g, coatGrad, 1.8);

  // Gold tunic clasp & trim
  g.beginPath();
  g.moveTo(-4, 5);
  g.lineTo(1, 9);
  g.lineTo(5, 5);
  g.strokeStyle = '#ffd95e';
  g.lineWidth = 1.6;
  g.stroke();
  g.beginPath();
  g.arc(1, 9, 1.9, 0, TAU);
  fillAndInk(g, '#ffe680', 1);

  // Back hair volume (silver-lavender)
  g.beginPath();
  g.arc(-1, -4, 10.5, 0, TAU);
  const backHairGrad = g.createLinearGradient(-10, -14, 8, 6);
  backHairGrad.addColorStop(0, '#f7f2ff');
  backHairGrad.addColorStop(0.6, '#d3c2f5');
  backHairGrad.addColorStop(1, '#9f87d4');
  fillAndInk(g, backHairGrad, 1.9);

  // Glowing cyan-tipped Cat Ears!
  const earTwitch = Math.pow(Math.max(0, Math.sin(t * 1.7 + 0.4)), 22) * 0.16;
  const drawCatEar = (ex, ey, tilt, flip) => {
    g.save();
    g.translate(ex, ey);
    g.rotate(tilt);
    g.beginPath();
    g.moveTo(-4 * flip, 2);
    g.quadraticCurveTo(-2 * flip, -9, 1 * flip, -11);
    g.quadraticCurveTo(5 * flip, -6, 4.5 * flip, 2);
    g.closePath();
    const earGrad = g.createLinearGradient(0, -11, 0, 2);
    earGrad.addColorStop(0, '#5ef8ff');
    earGrad.addColorStop(0.45, '#b0f6ff');
    earGrad.addColorStop(0.75, '#e8dcff');
    earGrad.addColorStop(1, '#c3b0eb');
    fillAndInk(g, earGrad, 1.7);

    // Inner pink-cyan ear flush
    g.beginPath();
    g.moveTo(-1.8 * flip, 1);
    g.lineTo(0.8 * flip, -6.5);
    g.lineTo(2.6 * flip, 1);
    g.closePath();
    g.fillStyle = 'rgba(255, 168, 214, 0.72)';
    g.fill();

    // Soft cyan glow at ear tip
    drawGlowOrb(g, 1 * flip, -9.5, 5, 'rgba(130,255,255,0.65)', 'rgba(56,242,255,0.2)');
    g.restore();
  };
  drawCatEar(-6.5, -10.5, -0.24 - earTwitch, 1);
  drawCatEar(6.2, -10.5, 0.22, -1);

  // Tiny ornate 3-point Gold Crown between ears!
  g.save();
  g.translate(0.4, -12.5);
  g.rotate(0.06);
  g.beginPath();
  g.moveTo(-4.8, 1);
  g.lineTo(-5.5, -4.5);
  g.lineTo(-2, -1.8);
  g.lineTo(0, -6.2);
  g.lineTo(2, -1.8);
  g.lineTo(5.5, -4.5);
  g.lineTo(4.8, 1);
  g.closePath();
  const crownGrad = g.createLinearGradient(0, -6, 0, 2);
  crownGrad.addColorStop(0, '#fff4a8');
  crownGrad.addColorStop(0.5, '#f5bc38');
  crownGrad.addColorStop(1, '#b87212');
  fillAndInk(g, crownGrad, 1.4);
  // Gem dot on crown
  g.beginPath();
  g.arc(0, -1.2, 1.25, 0, TAU);
  g.fillStyle = '#4ef2ff';
  g.fill();
  g.restore();

  // Face (facing slightly right 3/4)
  g.beginPath();
  g.ellipse(1.5, -2.5, 7.8, 7.2, 0, 0, TAU);
  const faceGrad = g.createRadialGradient(2.5, -4, 1, 1.5, -2, 8.5);
  faceGrad.addColorStop(0, '#fff2e6');
  faceGrad.addColorStop(0.8, '#ffe0cc');
  faceGrad.addColorStop(1, '#f2c1a5');
  fillAndInk(g, faceGrad, 1.7);

  // Rosy cheeks
  g.fillStyle = 'rgba(255, 130, 155, 0.38)';
  g.beginPath();
  g.ellipse(-1.8, -0.2, 1.8, 1.1, 0, 0, TAU);
  g.ellipse(6.5, -0.2, 1.6, 1.1, 0, 0, TAU);
  g.fill();

  // Expressive blinking Amber Eyes
  const drawAmberEye = (ex, ey) => {
    if (blink > 0.65) {
      g.beginPath();
      g.moveTo(ex - 1.8, ey + 0.3);
      g.quadraticCurveTo(ex, ey - 1.2, ex + 1.8, ey + 0.3);
      g.strokeStyle = INK;
      g.lineWidth = 1.6;
      g.stroke();
      return;
    }
    const h = 2.6 * (1 - blink * 0.75);
    g.beginPath();
    g.ellipse(ex, ey, 1.8, Math.max(0.5, h), 0, 0, TAU);
    g.fillStyle = '#24142e';
    g.fill();
    g.beginPath();
    g.ellipse(ex + 0.15, ey + 0.45, 1.35, Math.max(0.4, h * 0.68), 0, 0, TAU);
    g.fillStyle = '#ffae24';
    g.fill();
    g.beginPath();
    g.arc(ex + 0.45, ey - 0.7, 0.75, 0, TAU);
    g.fillStyle = '#ffffff';
    g.fill();
  };
  drawAmberEye(0.2, -2.6);
  drawAmberEye(5.4, -2.6);

  // Tiny cheerful smile
  g.beginPath();
  g.moveTo(1.8, 0.4);
  g.quadraticCurveTo(3.1, 1.7, 4.4, 0.4);
  g.strokeStyle = '#753c48';
  g.lineWidth = 1.2;
  g.stroke();

  // Layered silver-lavender bangs framing forehead
  g.beginPath();
  g.moveTo(-7.2, -4.5);
  g.quadraticCurveTo(-5, -12, 2, -11.5);
  g.quadraticCurveTo(8, -11, 9.2, -4.5);
  g.lineTo(6.8, -6.5);
  g.lineTo(4.2, -4.6);
  g.lineTo(2, -7.2);
  g.lineTo(-1, -4.6);
  g.lineTo(-4.2, -6.6);
  g.closePath();
  const bangGrad = g.createLinearGradient(-6, -12, 8, -4);
  bangGrad.addColorStop(0, '#ffffff');
  bangGrad.addColorStop(0.55, '#dfd2fa');
  bangGrad.addColorStop(1, '#b69ee6');
  fillAndInk(g, bangGrad, 1.6);

  // Outstretched arm + Tiny Golden Lantern!
  const armWave = waveLantern ? Math.sin(t * 3.8) * 0.24 : Math.sin(t * 2.2) * 0.06;
  g.save();
  g.translate(6, inCockpit ? 4.5 : 8);
  g.rotate(inCockpit ? -0.34 + armWave : armWave);
  // Sleeve
  g.beginPath();
  g.moveTo(-1, -1);
  g.lineTo(7, -3.5);
  g.lineTo(8, 0.5);
  g.lineTo(0, 2.8);
  g.closePath();
  fillAndInk(g, '#6a34b0', 1.5);

  // Hanging lantern pivot
  g.translate(8.5, -2);
  g.rotate((inCockpit ? 0.34 : 0) - armWave * 0.85 + Math.sin(t * 4.5) * 0.08);
  const pulse = 0.85 + 0.15 * Math.sin(t * 6.5);

  // Warm lantern bloom
  drawGlowOrb(g, 0, 5.5, 13 * pulse, 'rgba(255,244,168,0.85)', 'rgba(255,180,55,0.34)');

  // Lantern handle
  g.beginPath();
  g.arc(0, 1.2, 2.2, Math.PI, 0);
  g.strokeStyle = '#ffd95e';
  g.lineWidth = 1.3;
  g.stroke();

  // Lantern glass body
  roundRectPath(g, -2.7, 2.2, 5.4, 6.4, 1.5);
  const lantGrad = g.createRadialGradient(0, 5.2, 0.5, 0, 5.2, 4.2);
  lantGrad.addColorStop(0, '#ffffff');
  lantGrad.addColorStop(0.5, '#ffe57a');
  lantGrad.addColorStop(1, '#f2951d');
  fillAndInk(g, lantGrad, 1.3);

  // Gold lantern cap & base
  roundRectPath(g, -3.6, 1.3, 7.2, 1.7, 0.8);
  fillAndInk(g, '#e6a82e', 1.2);
  roundRectPath(g, -3.3, 7.9, 6.6, 1.6, 0.8);
  fillAndInk(g, '#e6a82e', 1.2);
  g.restore();

  g.restore();
}

// ============================================================================
// Vehicle 1: Expedition Deep-Sea Bathyscaphe ("远洋深潜艇")
// ============================================================================
function drawSubmarine(g, t, opts = {}) {
  const stealth = Boolean(opts.stealth);
  const showLight = opts.searchlight !== false;
  const bobY = Math.sin(t * 2.2) * 2.4;
  const pitch = Math.sin(t * 1.65) * 0.025;

  g.save();
  g.translate(0, bobY);
  g.rotate(pitch);
  g.lineJoin = 'round';
  g.lineCap = 'round';

  // 1. Volumetric translucent amber searchlight cone projecting forward!
  if (showLight) {
    g.save();
    const lightAlpha = stealth ? 0.34 : 1.0;
    const flicker = 0.94 + 0.06 * Math.sin(t * 7.3);
    const lx = 58;
    const ly = 13;

    // Outer wide volumetric beam
    const coneGrad = g.createLinearGradient(lx, ly, lx + 175, ly + 18);
    if (stealth) {
      coneGrad.addColorStop(0, `rgba(140, 245, 255, ${0.38 * lightAlpha})`);
      coneGrad.addColorStop(0.45, `rgba(92, 215, 240, ${0.15 * lightAlpha})`);
      coneGrad.addColorStop(1, 'rgba(56, 200, 235, 0)');
    } else {
      coneGrad.addColorStop(0, `rgba(255, 238, 158, ${0.46 * flicker})`);
      coneGrad.addColorStop(0.35, `rgba(255, 205, 92, ${0.22 * flicker})`);
      coneGrad.addColorStop(0.75, `rgba(255, 178, 64, ${0.07 * flicker})`);
      coneGrad.addColorStop(1, 'rgba(255, 168, 48, 0)');
    }
    g.beginPath();
    g.moveTo(lx, ly - 5);
    g.lineTo(lx + 176, ly - 46);
    g.quadraticCurveTo(lx + 188, ly + 16, lx + 168, ly + 66);
    g.lineTo(lx, ly + 6);
    g.closePath();
    g.fillStyle = coneGrad;
    g.fill();

    // Tighter bright core cone
    const coreGrad = g.createLinearGradient(lx, ly, lx + 115, ly + 8);
    coreGrad.addColorStop(0, stealth ? 'rgba(215,255,255,0.34)' : `rgba(255,250,210,${0.48 * flicker})`);
    coreGrad.addColorStop(0.6, stealth ? 'rgba(110,240,255,0.08)' : `rgba(255,214,108,${0.12 * flicker})`);
    coreGrad.addColorStop(1, 'rgba(255,200,90,0)');
    g.beginPath();
    g.moveTo(lx, ly - 3);
    g.lineTo(lx + 118, ly - 20);
    g.lineTo(lx + 114, ly + 30);
    g.lineTo(lx, ly + 4);
    g.closePath();
    g.fillStyle = coreGrad;
    g.fill();

    // Drifting sunlit plankton/dust motes illuminated inside beam
    for (let i = 0; i < 6; i++) {
      const f = ((t * 0.22 + i * 0.17) % 1);
      const mx = lx + 24 + f * 126;
      const spread = 8 + f * 32;
      const my = ly + 4 + Math.sin(t * 1.8 + i * 2.7) * spread * 0.6;
      const ma = Math.sin(f * Math.PI) * (stealth ? 0.35 : 0.68);
      g.fillStyle = stealth ? `rgba(175, 252, 255, ${ma})` : `rgba(255, 246, 188, ${ma})`;
      g.beginPath();
      g.arc(mx, my, 1.3 + (i % 2) * 0.8, 0, TAU);
      g.fill();
    }
    g.restore();
  }

  // 2. Soft glowing engine tail bubbles & thruster exhaust
  {
    const thrustColor0 = stealth ? 'rgba(170,252,255,0.65)' : 'rgba(190,145,255,0.68)';
    const thrustColor1 = stealth ? 'rgba(56,242,255,0.28)' : 'rgba(118,62,214,0.26)';
    const thrustPulse = 12 + Math.sin(t * 12) * 2.5;
    drawGlowOrb(g, -69, 4, stealth ? thrustPulse * 0.85 : thrustPulse * 1.15, thrustColor0, thrustColor1);

    for (let i = 0; i < 8; i++) {
      const cycle = ((t * (stealth ? 0.55 : 0.85) + i * 0.13) % 1);
      const bx = -72 - cycle * 44;
      const by = 4 + Math.sin(cycle * 9 + i * 2.1) * (3 + cycle * 9) - cycle * 8;
      const br = (1.6 + (i % 3) * 1.15) * (1 - cycle * 0.35);
      const ba = Math.sin(cycle * Math.PI) * (stealth ? 0.45 : 0.72);
      g.save();
      g.globalAlpha = ba;
      g.beginPath();
      g.arc(bx, by, br, 0, TAU);
      g.fillStyle = stealth ? 'rgba(130, 248, 255, 0.36)' : 'rgba(186, 238, 255, 0.32)';
      g.fill();
      g.strokeStyle = stealth ? '#9af8ff' : '#d6f5ff';
      g.lineWidth = 1;
      g.stroke();
      g.beginPath();
      g.arc(bx - br * 0.32, by - br * 0.32, Math.max(0.5, br * 0.28), 0, TAU);
      g.fillStyle = '#ffffff';
      g.fill();
      g.restore();
    }
  }

  // 3. Stern Stabilizer Rudders (upper & lower whale-tail hydrofoils)
  const drawRudder = (signY) => {
    g.beginPath();
    g.moveTo(-42, 4 + signY * 8);
    g.quadraticCurveTo(-56, 4 + signY * 22, -67, 4 + signY * 27);
    g.quadraticCurveTo(-58, 4 + signY * 14, -55, 4 + signY * 5);
    g.closePath();
    const rudGrad = g.createLinearGradient(-64, 4, -44, 4 + signY * 24);
    rudGrad.addColorStop(0, '#5a2d9c');
    rudGrad.addColorStop(1, '#2a134f');
    fillAndInk(g, rudGrad, 2.2);
    // Gold leading edge highlight
    g.beginPath();
    g.moveTo(-44, 4 + signY * 9);
    g.quadraticCurveTo(-55, 4 + signY * 19, -65, 4 + signY * 25);
    g.strokeStyle = '#f2bc46';
    g.lineWidth = 1.8;
    g.stroke();
  };
  drawRudder(-1);
  drawRudder(1);

  // 4. Spinning Animated Brass Stern Propeller (t * 14)
  {
    const px = -64;
    const py = 4;
    const spin = t * (stealth ? 9 : 14);

    // Subtle motion blur disc
    g.save();
    g.fillStyle = 'rgba(255, 224, 130, 0.14)';
    g.beginPath();
    g.ellipse(px - 2, py, 3.5, 13.5, 0, 0, TAU);
    g.fill();

    // 3 perspective-foreshortened brass blades
    for (let i = 0; i < 3; i++) {
      const a = spin + (i * TAU) / 3;
      const by = Math.sin(a) * 13;
      const depth = Math.cos(a);
      const bladeW = 2.6 + Math.abs(depth) * 1.4;
      g.beginPath();
      g.ellipse(px - 2, py + by * 0.56, bladeW, Math.max(2, Math.abs(by) * 0.54), depth * 0.25, 0, TAU);
      const bGrad = g.createLinearGradient(px - 5, py + by - 4, px + 2, py + by + 4);
      bGrad.addColorStop(0, depth > 0 ? '#fff2a8' : '#b87620');
      bGrad.addColorStop(1, depth > 0 ? '#d99326' : '#6e410d');
      fillAndInk(g, bGrad, 1.5);
    }

    // Brass stern propeller hub & collar
    roundRectPath(g, -64, -2.5, 9, 13, 3);
    const hubGrad = g.createLinearGradient(-64, -2.5, -64, 10.5);
    hubGrad.addColorStop(0, '#ffe88a');
    hubGrad.addColorStop(0.5, '#d48f28');
    hubGrad.addColorStop(1, '#754610');
    fillAndInk(g, hubGrad, 2);
    g.restore();
  }

  // 5. Dorsal Neon-Cyan Glowing Cat-Ear Sonar Fins (back ear first, then front ear)
  const drawSonarEar = (ox, oy, sc, isFront) => {
    g.save();
    g.translate(ox, oy);
    g.scale(sc, sc);

    // Outer royal violet fin with gold bevel
    g.beginPath();
    g.moveTo(-12, 4);
    g.quadraticCurveTo(-15, -17, -4, -26);
    g.quadraticCurveTo(9, -15, 13, 4);
    g.closePath();
    const finGrad = g.createLinearGradient(-10, -25, 10, 4);
    finGrad.addColorStop(0, isFront ? '#7b45c7' : '#532a91');
    finGrad.addColorStop(0.6, isFront ? '#4a2385' : '#331761');
    finGrad.addColorStop(1, '#26114a');
    fillAndInk(g, finGrad, 2.3);

    // Gold leading trim
    g.beginPath();
    g.moveTo(-4, -24.5);
    g.quadraticCurveTo(7.5, -14, 11.5, 2);
    g.strokeStyle = '#f5c249';
    g.lineWidth = 2;
    g.stroke();

    // Glowing neon-cyan inner sonar crystal panel!
    const pulse = 0.8 + 0.2 * Math.sin(t * 5.2 + (isFront ? 0 : 1.2));
    g.beginPath();
    g.moveTo(-6.5, 1);
    g.quadraticCurveTo(-7.5, -11, -3, -17.5);
    g.quadraticCurveTo(3.5, -10.5, 6, 1);
    g.closePath();
    const neonGrad = g.createLinearGradient(0, -18, 0, 2);
    neonGrad.addColorStop(0, '#e6ffff');
    neonGrad.addColorStop(0.45, '#3ef2ff');
    neonGrad.addColorStop(1, '#0891b2');
    fillAndInk(g, neonGrad, 1.4, '#13314f');

    // Soft cyan neon halo
    drawGlowOrb(g, -1, -9, 13 * pulse, 'rgba(130,252,255,0.45)', 'rgba(56,242,255,0.16)');

    // Tiny sonar pulse wave arcs radiating gently
    if (isFront) {
      const wCycle = (t * 0.75) % 1;
      g.strokeStyle = `rgba(92, 246, 255, ${(1 - wCycle) * 0.55})`;
      g.lineWidth = 1.4;
      g.beginPath();
      g.arc(-2, -16, 6 + wCycle * 15, -Math.PI * 0.8, -Math.PI * 0.2);
      g.stroke();
    }
    g.restore();
  };
  drawSonarEar(-3, -24, 0.86, false);
  drawSonarEar(-19, -21, 1.0, true);

  // Small golden dorsal crest between sonar ears
  g.beginPath();
  g.moveTo(-12, -23);
  g.lineTo(-9, -30);
  g.lineTo(-5, -24);
  g.closePath();
  fillAndInk(g, '#ffd454', 1.6);

  // 6. Main Whale-Contoured Submersible Hull (Midnight Violet -> Royal Amethyst)
  g.save();
  g.beginPath();
  g.moveTo(-58, 3);
  g.bezierCurveTo(-56, -15, -34, -27, -4, -27);
  g.bezierCurveTo(28, -27, 56, -14, 60, 8);
  g.bezierCurveTo(61, 24, 42, 34, 8, 34);
  g.bezierCurveTo(-28, 34, -56, 21, -58, 3);
  g.closePath();

  const hullGrad = g.createLinearGradient(-10, -28, 12, 36);
  hullGrad.addColorStop(0, '#7a45c2');
  hullGrad.addColorStop(0.28, '#5a2d9c');
  hullGrad.addColorStop(0.68, '#3b1f6e');
  hullGrad.addColorStop(1, '#1e0e3d');
  fillAndInk(g, hullGrad, 2.8);

  // Clip interior hull details cleanly to hull silhouette!
  g.save();
  g.clip();

  // Top-left cool specular rim reflection along upper hull
  g.beginPath();
  g.ellipse(-8, -20, 44, 9, -0.05, 0, TAU);
  g.fillStyle = 'rgba(202, 168, 255, 0.22)';
  g.fill();

  // Subtle vertical hull armor panel seams
  g.strokeStyle = 'rgba(20, 10, 38, 0.42)';
  g.lineWidth = 1.6;
  [-34, -12, 10].forEach((sx) => {
    g.beginPath();
    g.moveTo(sx, -28);
    g.quadraticCurveTo(sx - 5, 4, sx + 2, 35);
    g.stroke();
    g.strokeStyle = 'rgba(182, 138, 255, 0.16)';
    g.beginPath();
    g.moveTo(sx + 1.8, -28);
    g.quadraticCurveTo(sx - 3.2, 4, sx + 3.8, 35);
    g.stroke();
    g.strokeStyle = 'rgba(20, 10, 38, 0.42)';
  });

  // Lower brass-reinforced ballast keel strip
  g.beginPath();
  g.moveTo(-45, 25);
  g.quadraticCurveTo(4, 32, 54, 22);
  g.lineTo(54, 38);
  g.lineTo(-45, 38);
  g.closePath();
  const keelGrad = g.createLinearGradient(0, 22, 0, 36);
  keelGrad.addColorStop(0, '#4c267d');
  keelGrad.addColorStop(1, '#180c30');
  g.fillStyle = keelGrad;
  g.fill();

  // Warm amber bounce light on chin from front lamp
  drawGlowOrb(g, 52, 20, 22, 'rgba(255,212,115,0.28)', 'rgba(255,172,56,0.08)');

  // Burnished Gold Equatorial Trim Band!
  g.beginPath();
  g.moveTo(-60, 6);
  g.bezierCurveTo(-24, 14, 24, 15, 62, 7);
  g.lineTo(62, 14);
  g.bezierCurveTo(24, 22, -24, 21, -60, 12);
  g.closePath();
  const trimGrad = g.createLinearGradient(0, 5, 0, 21);
  trimGrad.addColorStop(0, '#fff1a6');
  trimGrad.addColorStop(0.38, '#e8a934');
  trimGrad.addColorStop(0.78, '#a66816');
  trimGrad.addColorStop(1, '#633a08');
  fillAndInk(g, trimGrad, 1.8);

  // Brass rivets along the gold trim band
  for (let rx = -46; rx <= 44; rx += 11.2) {
    const ry = 13.5 + Math.cos((rx / 55) * 1.4) * 3.4 - 1.5;
    g.beginPath();
    g.arc(rx, ry, 1.6, 0, TAU);
    g.fillStyle = '#5e3508';
    g.fill();
    g.beginPath();
    g.arc(rx - 0.4, ry - 0.4, 0.9, 0, TAU);
    g.fillStyle = '#fff5bd';
    g.fill();
  }
  g.restore();

  // Re-ink outer hull border crisply
  g.lineWidth = 2.8;
  g.strokeStyle = INK;
  g.stroke();
  g.restore();

  // 7. Side Brass Porthole (warm amber interior window)
  {
    const px = -24;
    const py = -1;
    // Outer brass bezel
    g.beginPath();
    g.arc(px, py, 10.5, 0, TAU);
    const bezelGrad = g.createLinearGradient(px - 10, py - 10, px + 10, py + 10);
    bezelGrad.addColorStop(0, '#fff0a3');
    bezelGrad.addColorStop(0.5, '#d69228');
    bezelGrad.addColorStop(1, '#6e400b');
    fillAndInk(g, bezelGrad, 2);

    // Warm sunlit cabin glass
    g.beginPath();
    g.arc(px, py, 6.8, 0, TAU);
    const winGrad = g.createRadialGradient(px - 1.5, py - 1.5, 1, px, py, 7.5);
    winGrad.addColorStop(0, '#fffad1');
    winGrad.addColorStop(0.55, '#ffbe47');
    winGrad.addColorStop(1, '#a84d18');
    fillAndInk(g, winGrad, 1.4);

    // Curved glass reflection
    g.beginPath();
    g.arc(px, py, 4.6, -Math.PI * 0.85, -Math.PI * 0.28);
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 1.8;
    g.stroke();

    // 6 tiny bezel rivets
    for (let i = 0; i < 6; i++) {
      const a = (i * TAU) / 6;
      g.beginPath();
      g.arc(px + Math.cos(a) * 8.6, py + Math.sin(a) * 8.6, 0.95, 0, TAU);
      g.fillStyle = '#5c3308';
      g.fill();
    }
  }

  // 8. Crystal-Clear Curved Glass Cockpit Dome + Mini Cat Captain inside!
  {
    const dx = 21;
    const dy = -4;
    const drx = 24;
    const dry = 24;

    const traceDomePath = () => {
      g.beginPath();
      g.ellipse(dx, dy, drx, dry, 0.05, Math.PI * 0.94, Math.PI * 2.08);
      g.quadraticCurveTo(dx + 2, dy + 11, dx - drx + 0.5, dy + 3.5);
      g.closePath();
    };

    // Back warm-lit cabin interior of cockpit
    g.save();
    traceDomePath();
    const cabinGrad = g.createRadialGradient(dx + 3, dy - 4, 2, dx, dy + 2, drx * 1.15);
    cabinGrad.addColorStop(0, '#fff3bf');
    cabinGrad.addColorStop(0.4, '#f0a648');
    cabinGrad.addColorStop(0.78, '#5d2e75');
    cabinGrad.addColorStop(1, '#261442');
    g.fillStyle = cabinGrad;
    g.fill();

    // Clip Cat Captain and console cleanly inside the curved glass dome!
    g.save();
    g.clip();

    // Tiny brass cockpit control console + blinking indicator lights
    roundRectPath(g, dx + 11, dy - 1, 13, 12, 3);
    fillAndInk(g, '#4a2869', 1.4);
    const ledBlink = Math.sin(t * 6) > 0;
    g.fillStyle = ledBlink ? '#4ef2ff' : '#ffd859';
    g.beginPath();
    g.arc(dx + 15, dy + 2.5, 1.5, 0, TAU);
    g.fill();
    g.fillStyle = !ledBlink ? '#ff6ea3' : '#4ef2ff';
    g.beginPath();
    g.arc(dx + 19.5, dy + 3, 1.4, 0, TAU);
    g.fill();

    // Mini Cat Captain Pilot!
    drawMiniCatDuke(g, dx - 3, dy - 1.5, 0.95, t, { inCockpit: true, waveLantern: false });

    // Translucent cyan-glass Fresnel tint over pilot
    const glassGrad = g.createRadialGradient(dx - 8, dy - 12, 3, dx, dy, drx * 1.1);
    glassGrad.addColorStop(0, 'rgba(225, 252, 255, 0.3)');
    glassGrad.addColorStop(0.55, 'rgba(120, 230, 255, 0.1)');
    glassGrad.addColorStop(0.88, 'rgba(72, 210, 255, 0.25)');
    glassGrad.addColorStop(1, 'rgba(185, 248, 255, 0.42)');
    g.fillStyle = glassGrad;
    g.fillRect(dx - drx - 4, dy - dry - 4, drx * 2 + 8, dry * 2 + 12);

    // Glossy curved specular glass reflection arc!
    g.beginPath();
    g.ellipse(dx - 2, dy - 2, drx * 0.76, dry * 0.76, 0.05, -Math.PI * 0.86, -Math.PI * 0.34);
    g.strokeStyle = 'rgba(255, 255, 255, 0.86)';
    g.lineWidth = 3.6;
    g.stroke();

    // Secondary crisp specular dot
    g.beginPath();
    g.arc(dx + 12, dy - 15, 2.3, 0, TAU);
    g.fillStyle = 'rgba(255, 255, 255, 0.85)';
    g.fill();

    g.restore();

    // Crisp outer glass dome outline
    traceDomePath();
    g.lineWidth = 2.5;
    g.strokeStyle = INK;
    g.stroke();

    // Heavy riveted burnished-gold collar rim seating the dome onto hull
    g.beginPath();
    g.moveTo(dx - drx - 1.5, dy + 2.5);
    g.quadraticCurveTo(dx + 2, dy + 13, dx + drx + 1.5, dy + 4.5);
    g.lineTo(dx + drx + 0.5, dy + 10.5);
    g.quadraticCurveTo(dx + 2, dy + 19, dx - drx - 0.5, dy + 8.5);
    g.closePath();
    const colGrad = g.createLinearGradient(dx - drx, dy + 2, dx + drx, dy + 16);
    colGrad.addColorStop(0, '#a66816');
    colGrad.addColorStop(0.35, '#ffe894');
    colGrad.addColorStop(0.7, '#d99326');
    colGrad.addColorStop(1, '#75450d');
    fillAndInk(g, colGrad, 2);
    g.restore();
  }

  // 9. Front Brass Headlight Housing
  {
    const hx = 56;
    const hy = 12;
    // Brass lamp barrel
    roundRectPath(g, hx - 8, hy - 7.5, 11, 15, 4);
    const lampBody = g.createLinearGradient(hx - 8, hy - 8, hx - 8, hy + 8);
    lampBody.addColorStop(0, '#fff0a3');
    lampBody.addColorStop(0.5, '#cf8923');
    lampBody.addColorStop(1, '#663a0a');
    fillAndInk(g, lampBody, 2);

    // Convex glowing amber lens
    g.beginPath();
    g.ellipse(hx + 3.2, hy, 4.2, 6.4, 0, 0, TAU);
    const lensGrad = g.createRadialGradient(hx + 2, hy - 1.5, 0.8, hx + 3, hy, 7);
    lensGrad.addColorStop(0, '#ffffff');
    lensGrad.addColorStop(0.45, stealth ? '#9cf8ff' : '#fff099');
    lensGrad.addColorStop(1, stealth ? '#18b8d6' : '#f2951d');
    fillAndInk(g, lensGrad, 1.8);

    // Subtle lens bloom
    drawGlowOrb(
      g,
      hx + 4,
      hy,
      stealth ? 12 : 18,
      stealth ? 'rgba(180,252,255,0.55)' : 'rgba(255,245,180,0.62)',
      stealth ? 'rgba(56,242,255,0.16)' : 'rgba(255,182,58,0.22)'
    );
  }

  // 10. Lower Pectoral Diving Hydroplane Fin (animated gentle pitch)
  {
    g.save();
    g.translate(-2, 22);
    g.rotate(Math.sin(t * 2.5) * 0.14);
    g.beginPath();
    g.moveTo(10, -3);
    g.quadraticCurveTo(4, 14, -20, 16);
    g.quadraticCurveTo(-24, 11, -14, -1);
    g.closePath();
    const pFinGrad = g.createLinearGradient(-18, 0, 10, 15);
    pFinGrad.addColorStop(0, '#6a38b5');
    pFinGrad.addColorStop(1, '#2b1352');
    fillAndInk(g, pFinGrad, 2.2);
    // Gold fin edge & rivet
    g.beginPath();
    g.moveTo(8, -1);
    g.quadraticCurveTo(2, 12, -18, 14);
    g.strokeStyle = '#f2bc46';
    g.lineWidth = 1.9;
    g.stroke();
    g.beginPath();
    g.arc(3, 1, 2.2, 0, TAU);
    fillAndInk(g, '#ffe685', 1.2);
    g.restore();
  }

  // 11. Optical Hexagonal Stealth Cloaking Forcefield Dome (opts.stealth)
  if (stealth) {
    drawHexDome(g, 0, 2, 76, 52, t, { alpha: 0.78, hexR: 11.5, scanlines: true });
  }

  g.restore();
}

// ============================================================================
// Vehicle 2: Royal Sunlit Exploration Sailboat ("星光探索帆船" — T1 Shallows ONLY)
// ============================================================================
function drawSkiff(g, t, opts = {}) {
  const bobY = Math.sin(t * 2.6) * 2.8;
  const rock = Math.sin(t * 2.1 + 0.5) * 0.035;
  const wind = Math.sin(t * 3.2);

  g.save();
  g.translate(0, bobY);
  g.rotate(rock);
  g.lineJoin = 'round';
  g.lineCap = 'round';

  // 1. Tall Carved Cedar Mast & Rigging
  const mastX = -5;
  g.beginPath();
  g.moveTo(mastX - 3, 18);
  g.lineTo(mastX - 1.5, -55);
  g.lineTo(mastX + 2, -55);
  g.lineTo(mastX + 3.2, 18);
  g.closePath();
  const mastGrad = g.createLinearGradient(mastX - 3, 0, mastX + 3, 0);
  mastGrad.addColorStop(0, '#c27b42');
  mastGrad.addColorStop(0.55, '#8a4a20');
  mastGrad.addColorStop(1, '#4f260c');
  fillAndInk(g, mastGrad, 2.1);

  // Taut rope rigging stays
  g.strokeStyle = 'rgba(246, 224, 178, 0.72)';
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(mastX, -51);
  g.lineTo(66, 4);
  g.moveTo(mastX, -48);
  g.lineTo(-54, 12);
  g.stroke();

  // Fluttering royal-cyan masthead pennant streamer
  const pWave = Math.sin(t * 6.4) * 3.5;
  g.beginPath();
  g.moveTo(mastX - 1, -55);
  g.quadraticCurveTo(mastX - 14, -59 + pWave, mastX - 28, -53 - pWave * 0.6);
  g.lineTo(mastX - 22, -49 - pWave * 0.4);
  g.quadraticCurveTo(mastX - 12, -52 + pWave * 0.7, mastX - 1, -48);
  g.closePath();
  const penGrad = g.createLinearGradient(mastX - 28, -55, mastX, -50);
  penGrad.addColorStop(0, '#4ef2ff');
  penGrad.addColorStop(0.6, '#7f4ad1');
  penGrad.addColorStop(1, '#522894');
  fillAndInk(g, penGrad, 1.6);

  // Golden star-orb masthead finial
  g.beginPath();
  g.arc(mastX + 0.2, -56.5, 4, 0, TAU);
  fillAndInk(g, '#ffd859', 1.6);
  drawSparkStar(g, mastX + 0.2, -56.5, 5.2, '#fff9d1', t * 0.6);

  // 2. Front Starlight Jib Sail (smaller triangular foresail)
  const jibBelly = 6 + wind * 2.2;
  g.beginPath();
  g.moveTo(mastX + 2, -46);
  g.quadraticCurveTo(32 + jibBelly, -24, 52, 2);
  g.quadraticCurveTo(22 + jibBelly * 0.6, -6, mastX + 6, 4);
  g.quadraticCurveTo(16 + jibBelly * 0.4, -22, mastX + 2, -46);
  g.closePath();
  const jibGrad = g.createLinearGradient(mastX + 4, -44, 48, 2);
  jibGrad.addColorStop(0, '#a377e8');
  jibGrad.addColorStop(0.55, '#6d3eb8');
  jibGrad.addColorStop(1, '#3b1e73');
  fillAndInk(g, jibGrad, 2.2);

  // 3. Main Billowing Twilight-Purple Starlight Sail!
  const belly = 12 + wind * 3.2;
  g.beginPath();
  g.moveTo(mastX - 2, -49);
  g.bezierCurveTo(mastX + 18 + belly, -40, mastX + 26 + belly, -14, mastX + 14, 9);
  g.quadraticCurveTo(-18, 12, -46, 8);
  g.bezierCurveTo(-30 + belly * 0.55, -14, -24 + belly * 0.5, -36, mastX - 2, -49);
  g.closePath();
  const sailGrad = g.createLinearGradient(-44, -46, 28, 10);
  sailGrad.addColorStop(0, '#3a1d70');
  sailGrad.addColorStop(0.42, '#6939b5');
  sailGrad.addColorStop(0.75, '#9d6ee8');
  sailGrad.addColorStop(1, '#582d9e');
  fillAndInk(g, sailGrad, 2.5);

  // Sunlit lavender sheen along sail curve
  g.save();
  g.clip();
  g.beginPath();
  g.ellipse(-2 + belly * 0.25, -24, 16, 28, 0.2, 0, TAU);
  g.fillStyle = 'rgba(220, 198, 255, 0.2)';
  g.fill();
  // Golden braided bottom trim
  g.beginPath();
  g.moveTo(-48, 5);
  g.quadraticCurveTo(-16, 9, 18, 6);
  g.strokeStyle = '#ffd95e';
  g.lineWidth = 3;
  g.stroke();
  g.restore();
  // Re-ink sail border
  g.lineWidth = 2.4;
  g.strokeStyle = INK;
  g.stroke();

  // Gleaming 4-point Golden Star Emblem + tiny sparkles on sail!
  const starX = -10 + belly * 0.28;
  const starY = -20;
  drawGlowOrb(g, starX, starY, 15, 'rgba(255,244,175,0.52)', 'rgba(255,204,77,0.16)');
  drawSparkStar(g, starX, starY, 12.5, '#ffe57a', 0);
  drawSparkStar(g, starX, starY, 6.2, '#ffffff', 0);
  drawSparkStar(g, starX - 13, starY - 10, 3.8, '#fff2b0', t * 0.4);
  drawSparkStar(g, starX + 12, starY + 9, 3.2, '#b8f8ff', -t * 0.5);

  // Wooden boom spar
  g.beginPath();
  g.moveTo(-46, 9);
  g.lineTo(15, 10);
  g.strokeStyle = '#6e3814';
  g.lineWidth = 3.4;
  g.stroke();

  // 4. Mini Cat Captain standing proudly at the bow waving lantern!
  drawMiniCatDuke(g, 28, 4, 1.02, t, { inCockpit: false, waveLantern: true });

  // 5. Bowsprit & Gold Prow Ornament
  g.beginPath();
  g.moveTo(48, 12);
  g.lineTo(71, 3);
  g.lineTo(70, 7.5);
  g.lineTo(48, 17);
  g.closePath();
  fillAndInk(g, '#b56730', 2);

  // Carved golden prow figurehead curl
  g.beginPath();
  g.moveTo(52, 13);
  g.quadraticCurveTo(64, 10, 62, 19);
  g.quadraticCurveTo(58, 25, 50, 22);
  g.closePath();
  const prowGrad = g.createLinearGradient(50, 10, 62, 24);
  prowGrad.addColorStop(0, '#fff4a8');
  prowGrad.addColorStop(0.55, '#ebac34');
  prowGrad.addColorStop(1, '#995c10');
  fillAndInk(g, prowGrad, 1.9);

  // 6. Carved Mahogany Hull
  g.save();
  g.beginPath();
  g.moveTo(-56, 12);
  g.quadraticCurveTo(-48, 15, -36, 15);
  g.lineTo(42, 14);
  g.quadraticCurveTo(54, 13, 60, 10);
  g.bezierCurveTo(56, 26, 40, 35, 6, 35);
  g.bezierCurveTo(-32, 35, -52, 27, -56, 12);
  g.closePath();
  const hullGrad = g.createLinearGradient(0, 10, 0, 36);
  hullGrad.addColorStop(0, '#c77438');
  hullGrad.addColorStop(0.42, '#8f471d');
  hullGrad.addColorStop(0.82, '#5c290d');
  hullGrad.addColorStop(1, '#3b1806');
  fillAndInk(g, hullGrad, 2.8);

  // Clip plank details & golden trim
  g.save();
  g.clip();
  // Carved plank grain lines
  g.strokeStyle = 'rgba(42, 16, 4, 0.46)';
  g.lineWidth = 1.4;
  [21, 27].forEach((py) => {
    g.beginPath();
    g.moveTo(-56, py - 2);
    g.quadraticCurveTo(2, py + 4, 58, py - 2);
    g.stroke();
  });
  // Burnished gold sheer-strake trim ribbon
  g.beginPath();
  g.moveTo(-58, 15);
  g.quadraticCurveTo(2, 21, 61, 14);
  g.strokeStyle = '#ffd65c';
  g.lineWidth = 3.2;
  g.stroke();
  g.restore();

  // Re-ink hull
  g.lineWidth = 2.8;
  g.strokeStyle = INK;
  g.stroke();
  g.restore();

  // Warm illuminated brass portholes on hull
  [-26, -8, 10].forEach((px) => {
    const py = 24;
    g.beginPath();
    g.arc(px, py, 3.9, 0, TAU);
    fillAndInk(g, '#d9962b', 1.4);
    g.beginPath();
    g.arc(px, py, 2.3, 0, TAU);
    g.fillStyle = '#fff0a3';
    g.fill();
  });

  // 7. Sunlit Turquoise-White Waterline Foam & Wave Ripples
  g.save();
  const waveShift = Math.sin(t * 3.8) * 3;
  g.beginPath();
  g.moveTo(-62, 34);
  for (let wx = -52; wx <= 64; wx += 16) {
    const wy = 34 + Math.sin(t * 4.5 + wx * 0.14) * 2.4;
    g.quadraticCurveTo(wx - 8, wy - 3.5, wx, wy);
  }
  g.strokeStyle = 'rgba(218, 252, 255, 0.85)';
  g.lineWidth = 3.2;
  g.stroke();

  g.beginPath();
  g.moveTo(-48 + waveShift, 39);
  g.quadraticCurveTo(4 + waveShift, 42, 54 + waveShift, 38);
  g.strokeStyle = 'rgba(130, 232, 255, 0.52)';
  g.lineWidth = 2;
  g.stroke();
  g.restore();

  g.restore();
}

export function drawExpeditionVehicle(g, kind, t = 0, opts = {}) {
  const k = String(kind || 'submarine').toLowerCase();
  if (k === 'skiff' || k === 'boat' || k === 'sailboat') {
    drawSkiff(g, t, opts);
  } else {
    drawSubmarine(g, t, opts);
  }
}

// ============================================================================
// Pose & Status Choreography Engine for Hero Pets
// ============================================================================
function computePoseAnim(t, pose = {}) {
  const state = String(pose.state || 'idle').toLowerCase();
  const p = clamp(Number.isFinite(pose.stateT) ? pose.stateT : 0, 0, 1);

  let tx = 0;
  let ty = 0;
  let rot = 0;
  let sx = 1;
  let sy = 1;
  let eyeMode = 'normal'; // 'normal' | 'fierce' | 'pain' | 'shield' | 'broadcast' | 'ko'
  let charge = 0;
  let attackLunge = 0;
  let hitFlash = 0;
  let shieldFlash = 0;
  let koFade = 0;

  if (state === 'idle') {
    const breath = Math.sin(t * 3.2);
    sy = 1 + breath * 0.026;
    sx = 1 - breath * 0.018;
    ty = -breath * 1.1;
  } else if (state === 'windup') {
    const coil = 1 - (1 - p) * (1 - p);
    const tremor = Math.sin(t * 48) * 1.3 * coil;
    tx = -11 * coil + tremor;
    ty = 3.5 * coil;
    rot = -0.15 * coil;
    sx = 1 - 0.12 * coil;
    sy = 1 + 0.08 * coil;
    charge = 0.35 + 0.65 * coil;
    eyeMode = 'fierce';
  } else if (state === 'attack') {
    // Fast explosive lunge peaking quickly then settling gracefully
    const lunge = p < 0.32 ? Math.sin((p / 0.32) * (Math.PI / 2)) : Math.cos(((p - 0.32) / 0.68) * (Math.PI / 2));
    const snap = clamp(lunge, 0, 1);
    tx = 25 * snap;
    ty = -3.5 * snap;
    rot = 0.17 * snap;
    sx = 1 + 0.16 * snap;
    sy = 1 - 0.09 * snap;
    attackLunge = snap;
    charge = 0.55 * snap;
    eyeMode = 'broadcast';
  } else if (state === 'hit_melee') {
    const k = Math.sin(Math.min(1, p * 1.15) * Math.PI);
    tx = -19 * k;
    ty = -2 * k;
    rot = -0.25 * k;
    sx = 1 - 0.16 * k;
    sy = 1 + 0.15 * k;
    hitFlash = Math.max(0, 1 - p * 1.7);
    eyeMode = 'pain';
  } else if (state === 'hit_fire') {
    const j = Math.sin(Math.min(1, p * 1.25) * Math.PI);
    tx = -6 * j + Math.sin(t * 58) * 2.5 * (1 - p);
    ty = -14 * j;
    rot = -0.12 * j;
    sx = 1 - 0.06 * j;
    sy = 1 + 0.1 * j;
    hitFlash = Math.max(0, 1 - p * 1.3);
    eyeMode = 'pain';
  } else if (state === 'hit_cyber') {
    const decay = 1 - p * 0.55;
    const step = Math.floor(t * 36);
    tx = (hash01(step * 7.3) - 0.5) * 18 * decay - 5 * (1 - p);
    ty = (hash01(step * 11.9) - 0.5) * 5 * decay;
    rot = (hash01(step * 5.1) - 0.5) * 0.14 * decay;
    hitFlash = Math.max(0, 1 - p * 1.2);
    eyeMode = 'pain';
  } else if (state === 'hit_poison') {
    const shudder = Math.sin(t * 44) * 3.8 * (1 - p * 0.4);
    const slump = Math.sin(Math.min(1, p * 1.2) * Math.PI);
    tx = -5 * slump + shudder;
    ty = 4.5 * slump;
    rot = -0.09 * slump;
    sx = 1 + 0.05 * slump;
    sy = 1 - 0.08 * slump;
    hitFlash = Math.max(0, 1 - p * 1.1);
    eyeMode = 'pain';
  } else if (state === 'hit_shield') {
    const brace = Math.sin(Math.min(1, p * 1.3) * Math.PI);
    tx = -4.5 * brace;
    ty = 2.5 * brace;
    rot = -0.04 * brace;
    sx = 1 + 0.05 * brace;
    sy = 1 - 0.06 * brace;
    shieldFlash = clamp(1 - p * 0.9, 0.15, 1);
    eyeMode = 'shield';
  } else if (state === 'ko') {
    const settle = clamp(p > 0 ? p : 1, 0, 1);
    tx = -6 * settle;
    ty = 15 * settle;
    rot = -0.34 * settle;
    sx = 1.03;
    sy = 0.87;
    koFade = 0.48 + 0.52 * settle;
    eyeMode = 'ko';
  }

  return {
    state,
    p,
    tx,
    ty,
    rot,
    sx,
    sy,
    eyeMode,
    charge,
    attackLunge,
    hitFlash,
    shieldFlash,
    koFade,
    shield: Number(pose.shield || 0),
    poison: clamp(Number(pose.poison || 0), 0, 5),
    burn: clamp(Number(pose.burn || 0), 0, 5),
    shock: Boolean(pose.shock),
    buffed: Boolean(pose.buffed),
  };
}

function drawBackAura(g, t, anim, accent = '#52ff88') {
  if (anim.koFade > 0.2) return;

  // Grounding ambient shadow
  g.save();
  g.fillStyle = 'rgba(12, 10, 28, 0.34)';
  g.beginPath();
  g.ellipse(0, 44, 42, 10, 0, 0, TAU);
  g.fill();
  g.restore();

  // Coiled windup / attack charge aura!
  if (anim.charge > 0.05) {
    g.save();
    const r = 46 + anim.charge * 18 + Math.sin(t * 16) * 4;
    drawGlowOrb(g, 0, 2, r, 'rgba(255,255,255,0.22)', accent + '55');
    // Swirling charge rings pulling inward
    g.strokeStyle = accent;
    g.lineWidth = 2.2;
    for (let i = 0; i < 3; i++) {
      const a0 = t * 6.5 + (i * TAU) / 3;
      const rr = 34 + (1 - anim.charge * 0.35) * 18;
      g.globalAlpha = 0.55 * anim.charge;
      g.beginPath();
      g.arc(0, 2, rr, a0, a0 + 1.15);
      g.stroke();
    }
    g.restore();
  }

  // Buffed soft golden warm back-glow
  if (anim.buffed) {
    drawGlowOrb(g, 0, 0, 54, 'rgba(255,240,165,0.24)', 'rgba(255,196,64,0.12)');
  }
}

function drawFrontOverlays(g, t, anim, heroAccent = '#52ff88') {
  // 1. Hit-Melee impact starburst
  if (anim.state === 'hit_melee' && anim.hitFlash > 0.05) {
    g.save();
    const ix = 26;
    const iy = -4;
    const sc = 0.75 + (1 - anim.hitFlash) * 0.65;
    g.translate(ix, iy);
    g.scale(sc, sc);
    g.globalAlpha = anim.hitFlash;
    drawGlowOrb(g, 0, 0, 24, 'rgba(255,255,255,0.9)', 'rgba(255,222,125,0.55)');
    drawSparkStar(g, 0, 0, 22, '#fff5b8', t * 3);
    drawSparkStar(g, 0, 0, 12, '#ffffff', t * 3 + 0.4);
    g.restore();
  }

  // 2. Hit-Fire flickering orange ember rim + flame licks
  if (anim.state === 'hit_fire' || anim.burn > 0) {
    const intensity = anim.state === 'hit_fire' ? 1.0 : clamp(0.35 + anim.burn * 0.14, 0.35, 0.95);
    const count = anim.state === 'hit_fire' ? 8 : Math.min(6, 2 + anim.burn);
    g.save();
    if (anim.state === 'hit_fire') {
      // Scorch ember rim glow
      g.strokeStyle = `rgba(255, 118, 36, ${0.75 * anim.hitFlash})`;
      g.lineWidth = 4.5;
      g.beginPath();
      g.ellipse(0, 2, 46, 38, 0, 0, TAU);
      g.stroke();
      drawGlowOrb(g, 0, 2, 52, 'rgba(255,175,65,0.24)', 'rgba(255,82,24,0.18)');
    }
    for (let i = 0; i < count; i++) {
      const f = ((t * 2.4 + i * 0.27) % 1);
      const fx = Math.cos(i * 2.3 + t * 1.4) * 32;
      const fy = 26 - f * 58;
      const fr = (6 + (i % 3) * 2.5) * (1 - f * 0.65) * intensity;
      g.globalAlpha = Math.sin(f * Math.PI) * intensity;
      g.beginPath();
      g.moveTo(fx, fy - fr * 1.5);
      g.quadraticCurveTo(fx + fr, fy, fx, fy + fr);
      g.quadraticCurveTo(fx - fr, fy, fx, fy - fr * 1.5);
      g.closePath();
      g.fillStyle = '#ff6a1a';
      g.fill();
      g.beginPath();
      g.arc(fx, fy + fr * 0.15, fr * 0.45, 0, TAU);
      g.fillStyle = '#ffe97d';
      g.fill();
    }
    g.restore();
  }

  // 3. Hit-Cyber crackling cyan static arcs + glitch bars (also Shock status!)
  if (anim.state === 'hit_cyber' || anim.shock) {
    const isHit = anim.state === 'hit_cyber';
    const slice = Math.floor(t * 20);
    g.save();
    if (isHit) {
      // Holographic horizontal glitch scan-bars
      for (let i = 0; i < 4; i++) {
        const gy = -34 + hash01(slice * 3.1 + i * 17) * 68;
        const gw = 34 + hash01(slice * 5.7 + i * 11) * 48;
        const gx = -gw * 0.5 + (hash01(slice * 2.3 + i) - 0.5) * 28;
        g.fillStyle = i % 2 === 0 ? 'rgba(62, 245, 255, 0.52)' : 'rgba(255, 78, 178, 0.42)';
        g.fillRect(gx, gy, gw, 2.8);
      }
    }
    const arcCount = isHit ? 4 : 2;
    for (let i = 0; i < arcCount; i++) {
      const a1 = hash01(slice + i * 9.1) * TAU;
      const a2 = a1 + 1.2 + hash01(slice + i * 4.7) * 1.4;
      const r1 = 22 + hash01(slice + i * 2.1) * 24;
      const r2 = 28 + hash01(slice + i * 6.3) * 22;
      drawLightningArc(
        g,
        Math.cos(a1) * r1,
        Math.sin(a1) * r1 * 0.85,
        Math.cos(a2) * r2,
        Math.sin(a2) * r2 * 0.85,
        slice * 19 + i * 31,
        isHit ? 9 : 6,
        i === 0 ? '#5cf6ff' : '#ffe86b',
        isHit ? 2.2 : 1.7
      );
    }
    g.restore();
  }

  // 4. Hit-Poison sickly emerald-purple drip aura (also Poison stacks!)
  if (anim.state === 'hit_poison' || anim.poison > 0) {
    const isHit = anim.state === 'hit_poison';
    const intensity = isHit ? 1.0 : clamp(0.35 + anim.poison * 0.14, 0.35, 0.92);
    const count = isHit ? 8 : Math.min(6, 2 + anim.poison);
    g.save();
    if (isHit) {
      drawGlowOrb(g, 0, 4, 52, 'rgba(160,82,255,0.22)', 'rgba(72,235,98,0.22)');
    }
    for (let i = 0; i < count; i++) {
      const f = ((t * 1.45 + i * 0.21) % 1);
      const px = Math.sin(i * 3.1 + t * 0.9) * 34;
      const py = isHit ? -24 + f * 64 : 24 - f * 48; // drips down on hit, bubbles up on DoT stack
      const pr = (3.2 + (i % 3) * 1.6) * Math.sin(f * Math.PI) * intensity;
      if (pr < 0.5) continue;
      g.globalAlpha = Math.sin(f * Math.PI) * 0.88 * intensity;
      g.beginPath();
      g.arc(px, py, pr, 0, TAU);
      g.fillStyle = i % 2 === 0 ? '#5ef56e' : '#b25cff';
      g.fill();
      g.strokeStyle = '#251038';
      g.lineWidth = 1.2;
      g.stroke();
      g.beginPath();
      g.arc(px - pr * 0.3, py - pr * 0.3, pr * 0.32, 0, TAU);
      g.fillStyle = '#e8ffbd';
      g.fill();
    }
    g.restore();
  }

  // 5. Rotating Translucent Hexagonal Cyan Energy Barrier (pose.shield > 0 or hit_shield!)
  if (anim.shield > 0 || anim.state === 'hit_shield') {
    const isHit = anim.state === 'hit_shield';
    drawHexDome(g, 2, 0, 56, 48, t, {
      alpha: isHit ? 0.92 : 0.52,
      hexR: 10.5,
      scanlines: false,
      impactFlash: isHit ? anim.shieldFlash : 0,
      rotDrift: t * 0.3,
    });
  }

  // 6. Buffed: subtle rising golden warm sparkles!
  if (anim.buffed && anim.koFade < 0.2) {
    g.save();
    for (let i = 0; i < 6; i++) {
      const f = ((t * 0.85 + i * 0.17) % 1);
      const bx = Math.sin(i * 2.4 + t * 1.3) * 38;
      const by = 34 - f * 74;
      const ba = Math.sin(f * Math.PI) * 0.92;
      g.globalAlpha = ba;
      drawSparkStar(g, bx, by, 4 + (i % 2) * 2.5, i % 2 === 0 ? '#ffe570' : '#fff8cf', t * 2 + i);
    }
    g.restore();
  }

  // 7. Forward Attack Motion Speed Streaks
  if (anim.attackLunge > 0.15) {
    g.save();
    g.globalAlpha = anim.attackLunge * 0.65;
    g.strokeStyle = heroAccent;
    g.lineWidth = 2.4;
    [-22, 0, 20].forEach((sy, idx) => {
      g.beginPath();
      g.moveTo(-58 - idx * 6, sy);
      g.lineTo(-28 - idx * 4, sy);
      g.stroke();
    });
    g.restore();
  }

  // 8. KO Dimmed Desaturation Wash + Tiny Slow Dizzy Stars
  if (anim.koFade > 0.2) {
    g.save();
    for (let i = 0; i < 3; i++) {
      const a = t * 2.2 + (i * TAU) / 3;
      const sx = 8 + Math.cos(a) * 18;
      const sy = -36 + Math.sin(a) * 5;
      drawSparkStar(g, sx, sy, 4.2, 'rgba(220, 215, 255, 0.72)', t * 2);
    }
    g.restore();
  }
}

// ============================================================================
// HERO 1: G04_TURTLE — 珊瑚苔藓龟·老苔 (Coral Moss Turtle)
// ============================================================================
function drawHeroTurtle(g, t, anim) {
  const paddle = Math.sin(t * 2.8);
  const sporePulse = 1 + Math.sin(t * 4.5) * 0.12 + anim.charge * 0.42 + anim.attackLunge * 0.35;
  const blink = blinkFactor(t, 4.3, 0.2);

  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';

  // 1. Far-side armored flippers (behind body)
  {
    g.save();
    g.translate(18, 22);
    g.rotate(0.18 + paddle * 0.18 + anim.attackLunge * 0.3);
    g.beginPath();
    g.moveTo(-6, -4);
    g.quadraticCurveTo(18, 2, 24, 15);
    g.quadraticCurveTo(10, 20, -6, 9);
    g.closePath();
    fillAndInk(g, '#1f5e3b', 2.4);
    g.restore();

    g.save();
    g.translate(-26, 22);
    g.rotate(-0.2 - paddle * 0.14);
    g.beginPath();
    g.moveTo(4, -4);
    g.quadraticCurveTo(-14, 4, -20, 14);
    g.quadraticCurveTo(-6, 17, 6, 8);
    g.closePath();
    fillAndInk(g, '#1a4f32', 2.4);
    g.restore();
  }

  // 2. Sturdy armored tail
  {
    const wag = Math.sin(t * 3.5) * 2.5;
    g.beginPath();
    g.moveTo(-42, 14);
    g.quadraticCurveTo(-56, 16 + wag, -59, 23 + wag);
    g.quadraticCurveTo(-50, 25, -40, 22);
    g.closePath();
    fillAndInk(g, '#2e7a4a', 2.3);
  }

  // 3. Cream-Gold Armored Underbelly Plastron
  {
    g.beginPath();
    g.moveTo(-42, 16);
    g.quadraticCurveTo(-4, 34, 34, 18);
    g.quadraticCurveTo(26, 29, -4, 30);
    g.quadraticCurveTo(-34, 29, -42, 16);
    g.closePath();
    const bellyGrad = g.createLinearGradient(-30, 16, 20, 32);
    bellyGrad.addColorStop(0, '#f5e6ba');
    bellyGrad.addColorStop(0.6, '#cfb278');
    bellyGrad.addColorStop(1, '#8c7244');
    fillAndInk(g, bellyGrad, 2.5);
  }

  // 4. Faceted Layered Stone-Emerald Dome Shell!
  {
    g.save();
    g.beginPath();
    g.moveTo(-48, 16);
    g.bezierCurveTo(-52, -16, -28, -34, -4, -34);
    g.bezierCurveTo(22, -34, 40, -14, 38, 15);
    g.quadraticCurveTo(-4, 24, -48, 16);
    g.closePath();

    const shellGrad = g.createRadialGradient(-16, -18, 6, -4, 2, 52);
    shellGrad.addColorStop(0, '#6cd47e');
    shellGrad.addColorStop(0.38, '#369454');
    shellGrad.addColorStop(0.76, '#1f5e39');
    shellGrad.addColorStop(1, '#113622');
    fillAndInk(g, shellGrad, 2.8);

    // Clipped faceted hexagonal armor plates & stone-jade ridges
    g.save();
    g.clip();
    const drawFacet = (fx, fy, rx, ry, col1, col2) => {
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * TAU) / 6;
        const px = fx + Math.cos(a) * rx;
        const py = fy + Math.sin(a) * ry;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      const fg = g.createLinearGradient(fx - rx, fy - ry, fx + rx, fy + ry);
      fg.addColorStop(0, col1);
      fg.addColorStop(1, col2);
      g.fillStyle = fg;
      g.fill();
      g.strokeStyle = 'rgba(17, 42, 28, 0.72)';
      g.lineWidth = 2.2;
      g.stroke();
      // Top bevel sheen
      g.beginPath();
      g.moveTo(fx - rx * 0.5, fy - ry * 0.72);
      g.lineTo(fx + rx * 0.45, fy - ry * 0.72);
      g.strokeStyle = 'rgba(180, 255, 195, 0.34)';
      g.lineWidth = 1.6;
      g.stroke();
    };

    drawFacet(-24, -4, 15, 13, '#4bb869', '#20633b');
    drawFacet(0, -8, 17, 14, '#5ec975', '#277043');
    drawFacet(22, -2, 14, 12, '#47ad63', '#1d5734');
    drawFacet(-12, 10, 15, 10, '#3a9154', '#18472b');
    drawFacet(12, 10, 15, 10, '#36874e', '#164228');

    // Velvety Moss Patches draped across upper dome!
    g.beginPath();
    g.moveTo(-40, -6);
    g.bezierCurveTo(-36, -26, -12, -35, 12, -28);
    g.bezierCurveTo(22, -23, 22, -13, 12, -12);
    g.quadraticCurveTo(4, -6, -4, -13);
    g.quadraticCurveTo(-14, -4, -24, -12);
    g.quadraticCurveTo(-35, -3, -40, -6);
    g.closePath();
    const mossGrad = g.createLinearGradient(-32, -34, 16, -8);
    mossGrad.addColorStop(0, '#96f274');
    mossGrad.addColorStop(0.55, '#47b854');
    mossGrad.addColorStop(1, '#226e38');
    fillAndInk(g, mossGrad, 2, '#174024');
    g.restore();

    // Sculpted rim scute skirt along lower carapace edge
    for (let i = 0; i < 6; i++) {
      const f = i / 5;
      const sx = -42 + f * 74;
      const sy = 15 + Math.sin(f * Math.PI) * 5.5;
      roundRectPath(g, sx - 7, sy - 4, 14, 8.5, 3.5);
      const rGrad = g.createLinearGradient(sx, sy - 4, sx, sy + 5);
      rGrad.addColorStop(0, '#72c97e');
      rGrad.addColorStop(0.5, '#3b8c52');
      rGrad.addColorStop(1, '#1d4d2e');
      fillAndInk(g, rGrad, 1.9);
    }

    // Re-ink shell crest smoothly
    g.lineWidth = 2.7;
    g.strokeStyle = INK;
    g.beginPath();
    g.moveTo(-48, 16);
    g.bezierCurveTo(-52, -16, -28, -34, -4, -34);
    g.bezierCurveTo(22, -34, 40, -14, 38, 15);
    g.stroke();
    g.restore();
  }

  // 5. Blooming Layered Pink Coral-Anemone Flowers & Glowing Toxic Moss Spore Buds!
  {
    const sway = Math.sin(t * 2.4) * 2;

    // Small decorative pink coral branchlet
    g.beginPath();
    g.moveTo(-34, -18);
    g.quadraticCurveTo(-40, -30, -37 + sway * 0.6, -37);
    g.moveTo(-37, -27);
    g.quadraticCurveTo(-44, -29, -46 + sway * 0.5, -34);
    g.strokeStyle = '#ff7da4';
    g.lineWidth = 4.2;
    g.stroke();
    g.strokeStyle = INK;
    g.lineWidth = 1.4;
    g.stroke();

    // Glowing Neon-Green Toxic Moss Spore Buds (pulse brightly on windup/attack!)
    const drawSporeBud = (bx, by, tx, ty, r) => {
      const gx = tx + sway * 0.8;
      const gy = ty - (sporePulse - 1) * 4;
      // Curved stalk
      g.beginPath();
      g.moveTo(bx, by);
      g.quadraticCurveTo((bx + gx) * 0.5 - 3, (by + gy) * 0.5, gx, gy);
      g.strokeStyle = '#2f8a42';
      g.lineWidth = 3.2;
      g.stroke();

      // Bioluminescent toxic halo
      const haloR = r * 2.2 * sporePulse;
      drawGlowOrb(g, gx, gy, haloR, 'rgba(182,255,115,0.72)', 'rgba(62,245,98,0.28)');

      // Bulb body
      g.beginPath();
      g.ellipse(gx, gy, r * sporePulse, r * 1.15 * sporePulse, 0.12, 0, TAU);
      const budGrad = g.createRadialGradient(gx - r * 0.25, gy - r * 0.3, 0.8, gx, gy, r * 1.2 * sporePulse);
      budGrad.addColorStop(0, '#f2ffba');
      budGrad.addColorStop(0.5, '#68ff74');
      budGrad.addColorStop(1, '#1a8c3c');
      fillAndInk(g, budGrad, 1.8);

      // Tiny white sheen
      g.beginPath();
      g.arc(gx - r * 0.28, gy - r * 0.35, Math.max(1, r * 0.28), 0, TAU);
      g.fillStyle = '#ffffff';
      g.fill();
    };

    drawSporeBud(-22, -26, -26, -42, 5.2);
    drawSporeBud(2, -30, 5, -47, 6.2);
    drawSporeBud(14, -22, 22, -34, 4.6);

    // Blooming Layered Pink Coral-Anemone Flowers!
    const drawCoralFlower = (fx, fy, sc) => {
      g.save();
      g.translate(fx + sway * 0.5, fy);
      g.scale(sc, sc);
      g.rotate(Math.sin(t * 2.1 + fx) * 0.06);

      // Outer petal layer (7 rounded petals)
      for (let i = 0; i < 7; i++) {
        const a = (i * TAU) / 7 - 0.3;
        g.save();
        g.rotate(a);
        g.beginPath();
        g.ellipse(0, -9, 4.8, 7.2, 0, 0, TAU);
        const pg = g.createLinearGradient(0, -16, 0, -2);
        pg.addColorStop(0, '#ffd4e3');
        pg.addColorStop(0.55, '#ff6e9c');
        pg.addColorStop(1, '#bd2b60');
        fillAndInk(g, pg, 1.7);
        g.restore();
      }
      // Inner layered petals
      for (let i = 0; i < 5; i++) {
        const a = (i * TAU) / 5 + 0.2;
        g.save();
        g.rotate(a);
        g.beginPath();
        g.ellipse(0, -5, 3.2, 4.6, 0, 0, TAU);
        g.fillStyle = '#ffb3cc';
        g.fill();
        g.restore();
      }
      // Glowing warm golden stamen center
      g.beginPath();
      g.arc(0, 0, 4.5, 0, TAU);
      const stGrad = g.createRadialGradient(-1, -1, 0.5, 0, 0, 4.8);
      stGrad.addColorStop(0, '#fff9c4');
      stGrad.addColorStop(0.6, '#ffcf48');
      stGrad.addColorStop(1, '#d97b16');
      fillAndInk(g, stGrad, 1.5);
      g.restore();
    };

    drawCoralFlower(-11, -31, 1.04);
    drawCoralFlower(-29, -22, 0.72);

    // Extra active spore release burst on windup / attack!
    if (anim.charge > 0.1 || anim.attackLunge > 0.1) {
      const boost = Math.max(anim.charge, anim.attackLunge);
      for (let i = 0; i < 7; i++) {
        const f = ((t * 2.2 + i * 0.15) % 1);
        const px = -12 + i * 7 + f * (anim.attackLunge > 0.1 ? 48 : 8);
        const py = -38 - f * 26 + Math.sin(i * 2.1 + f * 6) * 8;
        const pr = (2.5 + (i % 3) * 1.4) * (0.75 + 0.45 * boost) * Math.sin(f * Math.PI);
        if (pr <= 0.3) continue;
        drawGlowOrb(g, px, py, pr * 2.6, 'rgba(215,255,140,0.85)', 'rgba(65,245,98,0.35)');
        g.beginPath();
        g.arc(px, py, pr, 0, TAU);
        g.fillStyle = '#d4ff78';
        g.fill();
      }
    }
  }

  // 6. Noble Expressive Turtle Head & Sturdy Armored Chin (facing RIGHT)
  {
    const headBob = Math.sin(t * 2.8 - 0.6) * 1.6;
    g.save();
    g.translate(34, 4 + headBob);
    g.rotate(anim.attackLunge * 0.12 - anim.charge * 0.08);

    // Sturdy muscular neck
    g.beginPath();
    g.moveTo(-10, -5);
    g.quadraticCurveTo(2, -8, 12, -6);
    g.lineTo(12, 12);
    g.quadraticCurveTo(0, 15, -10, 12);
    g.closePath();
    const neckGrad = g.createLinearGradient(0, -8, 0, 14);
    neckGrad.addColorStop(0, '#5ec46d');
    neckGrad.addColorStop(1, '#297042');
    fillAndInk(g, neckGrad, 2.4);

    // Main sculpted turtle head
    g.beginPath();
    g.moveTo(-2, -9);
    g.bezierCurveTo(6, -18, 22, -16, 27, -4);
    g.quadraticCurveTo(30, 3, 25, 8);
    g.quadraticCurveTo(16, 13, 2, 11);
    g.quadraticCurveTo(-5, 6, -2, -9);
    g.closePath();
    const headGrad = g.createRadialGradient(12, -8, 3, 12, 0, 22);
    headGrad.addColorStop(0, '#96eb86');
    headGrad.addColorStop(0.55, '#4eb360');
    headGrad.addColorStop(1, '#246b3e');
    fillAndInk(g, headGrad, 2.6);

    // Sturdy armored chin & lower jaw plate
    g.beginPath();
    g.moveTo(4, 6);
    g.quadraticCurveTo(17, 7, 25, 4);
    g.quadraticCurveTo(24, 12, 13, 13);
    g.quadraticCurveTo(5, 13, 2, 9);
    g.closePath();
    const chinGrad = g.createLinearGradient(6, 4, 18, 14);
    chinGrad.addColorStop(0, '#ebdcae');
    chinGrad.addColorStop(1, '#a68d5b');
    fillAndInk(g, chinGrad, 2);

    // Noble jade forehead brow armor plate
    g.beginPath();
    g.moveTo(0, -9);
    g.quadraticCurveTo(12, -18, 23, -10);
    g.quadraticCurveTo(15, -7, 4, -5);
    g.closePath();
    fillAndInk(g, '#398c4f', 1.9);

    // Warm determined Amber Eye!
    const ex = 14.5;
    const ey = -3.2;
    if (anim.eyeMode === 'pain') {
      g.beginPath();
      g.moveTo(ex - 4, ey - 3);
      g.lineTo(ex + 2, ey);
      g.lineTo(ex - 4, ey + 3);
      g.strokeStyle = INK;
      g.lineWidth = 2.6;
      g.stroke();
    } else if (anim.eyeMode === 'ko') {
      g.beginPath();
      g.moveTo(ex - 3.5, ey - 2.5);
      g.lineTo(ex + 3.5, ey + 2.5);
      g.moveTo(ex + 3.5, ey - 2.5);
      g.lineTo(ex - 3.5, ey + 2.5);
      g.strokeStyle = INK;
      g.lineWidth = 2.4;
      g.stroke();
    } else if (blink > 0.7) {
      g.beginPath();
      g.moveTo(ex - 4.5, ey);
      g.quadraticCurveTo(ex, ey + 2, ex + 4.5, ey);
      g.strokeStyle = INK;
      g.lineWidth = 2.3;
      g.stroke();
    } else {
      // Eye white & almond socket
      g.beginPath();
      g.ellipse(ex, ey, 5.2, 4.6, -0.08, 0, TAU);
      fillAndInk(g, '#fff9eb', 2);
      // Warm amber iris
      g.beginPath();
      g.ellipse(ex + 0.9, ey + 0.2, 3.4, 3.6, 0, 0, TAU);
      const irisGrad = g.createLinearGradient(ex, ey - 3.5, ex, ey + 3.5);
      irisGrad.addColorStop(0, '#9e430b');
      irisGrad.addColorStop(0.55, '#f2931d');
      irisGrad.addColorStop(1, '#ffe77a');
      g.fillStyle = irisGrad;
      g.fill();
      // Pupil
      g.beginPath();
      g.ellipse(ex + 1.1, ey + 0.2, 1.4, 2.2, 0, 0, TAU);
      g.fillStyle = '#1b1124';
      g.fill();
      // Dual catchlights
      g.beginPath();
      g.arc(ex + 2.2, ey - 1.4, 1.35, 0, TAU);
      g.arc(ex - 0.5, ey + 1.4, 0.75, 0, TAU);
      g.fillStyle = '#ffffff';
      g.fill();

      // Determined armored upper eyelid / brow angle
      const browDrop = anim.eyeMode === 'fierce' || anim.eyeMode === 'broadcast' ? 2.6 : anim.eyeMode === 'shield' ? 1.8 : 0.7;
      g.beginPath();
      g.moveTo(ex - 6, ey - 4.5 + browDrop * 0.4);
      g.lineTo(ex + 5.8, ey - 2.6 + browDrop);
      g.strokeStyle = INK;
      g.lineWidth = 2.6;
      g.stroke();
    }

    // Nostril & determined mouth line
    g.beginPath();
    g.arc(24.5, -2.5, 1.1, 0, TAU);
    g.fillStyle = '#19472c';
    g.fill();
    g.beginPath();
    g.moveTo(13, 5.8);
    g.quadraticCurveTo(20, anim.eyeMode === 'fierce' ? 3.5 : 6.4, 26, 3.5);
    g.strokeStyle = INK;
    g.lineWidth = 1.9;
    g.stroke();

    g.restore();
  }

  // 7. Foreground Armored Jade Flippers (heroic sweeping front & rear flippers)
  {
    // Rear foreground flipper
    g.save();
    g.translate(-22, 22);
    g.rotate(-0.15 + paddle * 0.16);
    g.beginPath();
    g.moveTo(8, -5);
    g.bezierCurveTo(-4, 0, -24, 10, -26, 20);
    g.quadraticCurveTo(-10, 24, 8, 12);
    g.closePath();
    const rfGrad = g.createLinearGradient(-22, 4, 8, 20);
    rfGrad.addColorStop(0, '#5ec975');
    rfGrad.addColorStop(1, '#1f5e3b');
    fillAndInk(g, rfGrad, 2.5);
    g.restore();

    // Front foreground heroic flipper
    g.save();
    g.translate(14, 21);
    g.rotate(0.1 - paddle * 0.22 + anim.attackLunge * 0.35);
    g.beginPath();
    g.moveTo(-8, -6);
    g.bezierCurveTo(6, -3, 28, 6, 31, 20);
    g.quadraticCurveTo(14, 27, -6, 12);
    g.closePath();
    const ffGrad = g.createLinearGradient(-6, -4, 28, 22);
    ffGrad.addColorStop(0, '#85e685');
    ffGrad.addColorStop(0.5, '#3da65b');
    ffGrad.addColorStop(1, '#1b5736');
    fillAndInk(g, ffGrad, 2.6);

    // Layered jade armor scute scales on front flipper
    [
      [4, 4, 6.5, 4],
      [14, 10, 6, 3.8],
      [21, 16, 4.5, 3],
    ].forEach(([sx, sy, rx, ry]) => {
      g.beginPath();
      g.ellipse(sx, sy, rx, ry, 0.45, 0, TAU);
      fillAndInk(g, '#52ba6c', 1.6, '#184229');
    });
    g.restore();
  }

  g.restore();
}

// ============================================================================
// HERO 2: G01_CAT — 不好细说的草属性·猫猫 (Emerald Forest Spirit Cat)
// ============================================================================
function drawHeroCat(g, t, anim) {
  const blink = blinkFactor(t, 3.6, 1.4);
  const tailWag = Math.sin(t * 4.4);
  const earTwitch = Math.pow(Math.max(0, Math.sin(t * 2.1 + 0.8)), 18) * 0.24;
  const clawPower = clamp(0.28 + anim.charge * 0.85 + anim.attackLunge * 1.15, 0.28, 1.45);

  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';

  // 1. Long Gracefully Swishing Leafy Tail tipped with glowing lime-venom sparks!
  {
    const tx1 = -24;
    const ty1 = 15;
    const tx2 = -46;
    const ty2 = 2 + tailWag * 7;
    const tipX = -56 + tailWag * 5;
    const tipY = -26 + Math.cos(t * 4.4) * 5;

    // Shaded tail stem
    g.beginPath();
    g.moveTo(tx1, ty1 - 3);
    g.bezierCurveTo(-38, ty1 + 6, tx2 - 8, ty2 + 12, tipX, tipY);
    g.bezierCurveTo(tx2 + 4, ty2 + 4, -32, ty1 - 2, tx1, ty1 + 4);
    g.closePath();
    const tailGrad = g.createLinearGradient(tx1, ty1, tipX, tipY);
    tailGrad.addColorStop(0, '#2b8a47');
    tailGrad.addColorStop(1, '#68e372');
    fillAndInk(g, tailGrad, 2.4);

    // Sculpted emerald leaf plume at tail tip
    g.save();
    g.translate(tipX, tipY);
    g.rotate(-0.65 + tailWag * 0.22);
    g.beginPath();
    g.moveTo(0, 6);
    g.bezierCurveTo(-11, -2, -10, -18, 0, -25);
    g.bezierCurveTo(10, -18, 11, -2, 0, 6);
    g.closePath();
    const leafGrad = g.createLinearGradient(0, -25, 0, 6);
    leafGrad.addColorStop(0, '#d6ff75');
    leafGrad.addColorStop(0.45, '#59e66c');
    leafGrad.addColorStop(1, '#1d753b');
    fillAndInk(g, leafGrad, 2.2);

    // Luminous central leaf vein
    g.beginPath();
    g.moveTo(0, 4);
    g.lineTo(0, -19);
    g.strokeStyle = '#ecffb5';
    g.lineWidth = 1.8;
    g.stroke();

    // Glowing lime-venom sparks trailing off the tail tip!
    const tailBaseAlpha = g.globalAlpha;
    drawGlowOrb(g, 0, -21, 13 * (0.85 + 0.15 * Math.sin(t * 7)), 'rgba(218,255,118,0.75)', 'rgba(84,255,112,0.22)');
    for (let i = 0; i < 3; i++) {
      const f = ((t * 1.9 + i * 0.33) % 1);
      const sx = Math.sin(i * 4.1 + f * 5) * 9;
      const sy = -22 - f * 18;
      g.globalAlpha = tailBaseAlpha * Math.sin(f * Math.PI);
      drawSparkStar(g, sx, sy, 3.8 * (1 - f * 0.4), '#d8ff78', t * 3 + i);
    }
    g.globalAlpha = tailBaseAlpha;
    g.restore();
  }

  // 2. Fluttering Glowing Emerald Vine Scarf (back trailing ribbon)
  {
    const w1 = Math.sin(t * 5.2) * 5;
    const w2 = Math.cos(t * 5.2) * 5;
    g.beginPath();
    g.moveTo(2, 1);
    g.bezierCurveTo(-18, -2 + w1 * 0.5, -34, 8 + w2, -52, 4 + w1);
    g.lineTo(-46, 13 + w1 * 0.8);
    g.bezierCurveTo(-28, 17 + w2 * 0.7, -14, 10 + w1 * 0.4, 2, 11);
    g.closePath();
    const scGrad = g.createLinearGradient(-50, 4, 2, 10);
    scGrad.addColorStop(0, '#5ef57e');
    scGrad.addColorStop(0.55, '#259e4c');
    scGrad.addColorStop(1, '#145930');
    fillAndInk(g, scGrad, 2.2);
    // Glowing vine filament highlight along scarf
    g.beginPath();
    g.moveTo(-2, 6);
    g.bezierCurveTo(-18, 5 + w1 * 0.4, -32, 12 + w2 * 0.8, -48, 8 + w1 * 0.9);
    g.strokeStyle = 'rgba(205, 255, 130, 0.75)';
    g.lineWidth = 1.6;
    g.stroke();
  }

  // 3. Far legs (back hind leg & far front leg)
  {
    // Far hind leg
    g.beginPath();
    g.moveTo(-14, 18);
    g.quadraticCurveTo(-24, 30, -16, 40);
    g.lineTo(-7, 40);
    g.quadraticCurveTo(-10, 30, -5, 20);
    g.closePath();
    fillAndInk(g, '#22703d', 2.3);

    // Far front leg (reaching forward)
    g.save();
    g.translate(18, 16);
    g.rotate(-0.18 - anim.attackLunge * 0.48 + anim.charge * 0.25);
    g.beginPath();
    g.moveTo(-4, 0);
    g.quadraticCurveTo(8, 12, 13, 24);
    g.lineTo(4, 25);
    g.quadraticCurveTo(0, 14, -7, 4);
    g.closePath();
    fillAndInk(g, '#288246', 2.3);
    g.restore();
  }

  // 4. Sleek Poised Feline Torso & Fluffy Cream-Mint Chest
  {
    g.beginPath();
    g.moveTo(-25, 14);
    g.bezierCurveTo(-24, -1, -2, -5, 14, 3);
    g.bezierCurveTo(26, 9, 25, 24, 10, 26);
    g.bezierCurveTo(-8, 28, -26, 25, -25, 14);
    g.closePath();
    const bodyGrad = g.createRadialGradient(4, 5, 4, 0, 14, 30);
    bodyGrad.addColorStop(0, '#8ff592');
    bodyGrad.addColorStop(0.5, '#46bf62');
    bodyGrad.addColorStop(1, '#1e6e39');
    fillAndInk(g, bodyGrad, 2.6);

    // Fluffy pale-mint chest & belly fur
    g.beginPath();
    g.moveTo(6, 5);
    g.quadraticCurveTo(22, 9, 21, 19);
    g.lineTo(15, 18);
    g.lineTo(17, 23);
    g.quadraticCurveTo(5, 26, -4, 23);
    g.quadraticCurveTo(5, 16, 6, 5);
    g.closePath();
    const chestGrad = g.createLinearGradient(4, 5, 18, 24);
    chestGrad.addColorStop(0, '#f2ffe8');
    chestGrad.addColorStop(1, '#a9f0a8');
    fillAndInk(g, chestGrad, 1.8);
  }

  // 5. Near Hind Leg (poised athletic thigh + nimble paw)
  {
    g.beginPath();
    g.moveTo(-22, 12);
    g.bezierCurveTo(-32, 18, -32, 33, -24, 41);
    g.lineTo(-14, 41);
    g.quadraticCurveTo(-18, 34, -12, 26);
    g.quadraticCurveTo(-6, 19, -11, 12);
    g.closePath();
    const legGrad = g.createLinearGradient(-28, 12, -12, 41);
    legGrad.addColorStop(0, '#6be078');
    legGrad.addColorStop(0.6, '#39a856');
    legGrad.addColorStop(1, '#1d6936');
    fillAndInk(g, legGrad, 2.5);
  }

  // 6. Front Vine Scarf Collar & Second Fluttering Leaf Tail
  {
    const w = Math.sin(t * 5.2 + 0.9) * 4.5;
    // Lower fluttering scarf end
    g.beginPath();
    g.moveTo(4, 6);
    g.bezierCurveTo(-12, 11, -24, 20 + w, -40, 22 + w);
    g.lineTo(-33, 29 + w * 0.8);
    g.bezierCurveTo(-18, 27 + w * 0.6, -6, 17, 8, 13);
    g.closePath();
    fillAndInk(g, '#34b85b', 2.1);

    // Braided neck vine collar with glowing leaf clasp
    g.beginPath();
    g.ellipse(10, 4, 15, 6.2, 0.22, 0, TAU);
    const colGrad = g.createLinearGradient(-4, 0, 24, 8);
    colGrad.addColorStop(0, '#258744');
    colGrad.addColorStop(0.5, '#62eb78');
    colGrad.addColorStop(1, '#1c6e38');
    fillAndInk(g, colGrad, 2.2);

    // Tiny glowing leaf jewel at throat
    g.beginPath();
    g.moveTo(19, 4);
    g.lineTo(25, 8);
    g.lineTo(19, 12);
    g.lineTo(15, 8);
    g.closePath();
    fillAndInk(g, '#d6ff75', 1.6);
  }

  // 7. Expressive Anime Feline Head & Twitching Leaf-Tuft Ears
  {
    const headTilt = Math.sin(t * 2.8) * 0.04 + anim.attackLunge * 0.08 - anim.charge * 0.09;
    g.save();
    g.translate(18, -16);
    g.rotate(headTilt);

    // Back Ear (right-side leaf ear)
    g.save();
    g.translate(9, -12);
    g.rotate(0.28 + earTwitch * 0.5);
    g.beginPath();
    g.moveTo(-6, 5);
    g.bezierCurveTo(-5, -10, 2, -21, 9, -24);
    g.bezierCurveTo(13, -12, 11, 2, 3, 8);
    g.closePath();
    const ear2Grad = g.createLinearGradient(0, -24, 6, 8);
    ear2Grad.addColorStop(0, '#22753d');
    ear2Grad.addColorStop(0.55, '#46ba60');
    ear2Grad.addColorStop(1, '#7cf086');
    fillAndInk(g, ear2Grad, 2.4);
    // Inner mint-lime ear
    g.beginPath();
    g.moveTo(-1, 3);
    g.quadraticCurveTo(2, -10, 6.5, -16);
    g.quadraticCurveTo(8, -6, 3, 5);
    g.closePath();
    g.fillStyle = '#c8ff99';
    g.fill();
    g.restore();

    // Sculpted Cat Head with fluffy cheek tufts!
    g.beginPath();
    g.moveTo(-16, -2);
    g.bezierCurveTo(-18, -17, -4, -22, 8, -20);
    g.bezierCurveTo(21, -18, 24, -4, 21, 7);
    g.lineTo(24, 9); // right cheek fur tuft
    g.quadraticCurveTo(16, 15, 4, 15);
    g.quadraticCurveTo(-9, 15, -16, 9);
    g.lineTo(-20, 5); // left cheek fur tuft
    g.lineTo(-15, 2);
    g.closePath();
    const headGrad = g.createRadialGradient(5, -8, 3, 2, -2, 26);
    headGrad.addColorStop(0, '#a6f79c');
    headGrad.addColorStop(0.52, '#54c96b');
    headGrad.addColorStop(1, '#267d43');
    fillAndInk(g, headGrad, 2.6);

    // Cute darker emerald forehead leaf-stripe crest
    g.beginPath();
    g.moveTo(4, -20);
    g.lineTo(10, -10);
    g.lineTo(14, -19);
    g.closePath();
    g.fillStyle = '#247840';
    g.fill();

    // Front Ear (left-side large twitching leaf-tuft ear!)
    g.save();
    g.translate(-9, -12);
    g.rotate(-0.34 - earTwitch);
    g.beginPath();
    g.moveTo(-5, 7);
    g.bezierCurveTo(-14, -6, -12, -22, -4, -26);
    g.bezierCurveTo(6, -19, 9, -6, 6, 6);
    g.closePath();
    const ear1Grad = g.createLinearGradient(-6, -26, 4, 7);
    ear1Grad.addColorStop(0, '#1e6e39');
    ear1Grad.addColorStop(0.5, '#47bf62');
    ear1Grad.addColorStop(1, '#8bf08e');
    fillAndInk(g, ear1Grad, 2.5);
    // Glowing inner leaf-ear + soft fur tuft
    g.beginPath();
    g.moveTo(-2, 4);
    g.quadraticCurveTo(-6, -10, -2.5, -18);
    g.quadraticCurveTo(3, -10, 3, 4);
    g.closePath();
    g.fillStyle = '#c8ff99';
    g.fill();
    g.restore();

    // Luminous Amber-Gold Anime Eyes with crisp vertical slit pupils!
    const drawCatEye = (ex, ey, w, h) => {
      if (anim.eyeMode === 'pain') {
        g.beginPath();
        g.moveTo(ex - w * 0.7, ey - h * 0.5);
        g.lineTo(ex + w * 0.5, ey);
        g.lineTo(ex - w * 0.7, ey + h * 0.5);
        g.strokeStyle = INK;
        g.lineWidth = 2.5;
        g.stroke();
        return;
      }
      if (anim.eyeMode === 'ko') {
        g.beginPath();
        g.moveTo(ex - 3.2, ey - 2.6);
        g.lineTo(ex + 3.2, ey + 2.6);
        g.moveTo(ex + 3.2, ey - 2.6);
        g.lineTo(ex - 3.2, ey + 2.6);
        g.strokeStyle = INK;
        g.lineWidth = 2.3;
        g.stroke();
        return;
      }
      if (blink > 0.68) {
        g.beginPath();
        g.moveTo(ex - w, ey + 1);
        g.quadraticCurveTo(ex, ey - 2.5, ex + w, ey + 1);
        g.strokeStyle = INK;
        g.lineWidth = 2.4;
        g.stroke();
        return;
      }
      const eyeH = h * (1 - blink * 0.7);
      // Crisp almond eye shape
      g.beginPath();
      g.ellipse(ex, ey, w, Math.max(1, eyeH), -0.08, 0, TAU);
      const irisGrad = g.createLinearGradient(ex, ey - eyeH, ex, ey + eyeH);
      irisGrad.addColorStop(0, '#9c3e08');
      irisGrad.addColorStop(0.35, '#ffaa1d');
      irisGrad.addColorStop(0.8, '#ffe761');
      irisGrad.addColorStop(1, '#fff9bd');
      fillAndInk(g, irisGrad, 2);

      // Crisp dark vertical feline slit pupil!
      const slitW = anim.eyeMode === 'fierce' || anim.eyeMode === 'broadcast' ? 1.15 : 1.75;
      g.beginPath();
      g.ellipse(ex + 0.6, ey, slitW, Math.max(0.8, eyeH * 0.78), 0, 0, TAU);
      g.fillStyle = '#1b0f24';
      g.fill();

      // Bright anime white catchlights
      g.beginPath();
      g.arc(ex + w * 0.36, ey - eyeH * 0.36, 1.85, 0, TAU);
      g.arc(ex - w * 0.32, ey + eyeH * 0.34, 0.95, 0, TAU);
      g.fillStyle = '#ffffff';
      g.fill();

      // Bold expressive ink upper lash
      g.beginPath();
      g.moveTo(ex - w - 1.5, ey - eyeH * 0.25);
      g.quadraticCurveTo(ex, ey - eyeH - 2.2, ex + w + 1.5, ey - eyeH * 0.2);
      g.strokeStyle = INK;
      g.lineWidth = 2.8;
      g.stroke();
    };
    drawCatEye(0.5, -1.5, 5.4, 5.8);
    drawCatEye(14.5, -1.8, 4.7, 5.5);

    // Cute coral-pink nose & cheeky/fierce feline mouth
    g.beginPath();
    g.moveTo(7.2, 3.2);
    g.lineTo(10.8, 3.2);
    g.lineTo(9, 5.4);
    g.closePath();
    g.fillStyle = '#ff7ca5';
    g.fill();

    g.beginPath();
    if (anim.eyeMode === 'fierce' || anim.eyeMode === 'broadcast') {
      // Fierce open snarl with tiny white fang!
      g.moveTo(4.5, 7.2);
      g.quadraticCurveTo(9, 5.5, 13.5, 7.2);
      g.quadraticCurveTo(9, 11.8, 4.5, 7.2);
      g.closePath();
      fillAndInk(g, '#a8284e', 1.6);
      g.beginPath();
      g.moveTo(6.2, 6.8);
      g.lineTo(7.2, 9.2);
      g.lineTo(8.2, 6.8);
      g.moveTo(10.4, 6.8);
      g.lineTo(11.4, 9.2);
      g.lineTo(12.2, 6.8);
      g.fillStyle = '#ffffff';
      g.fill();
    } else {
      // Adorable :3 cat smile
      g.moveTo(4.8, 7.2);
      g.quadraticCurveTo(7, 9.6, 9, 7.2);
      g.quadraticCurveTo(11, 9.6, 13.2, 7.2);
      g.strokeStyle = INK;
      g.lineWidth = 1.8;
      g.stroke();
    }
    g.restore();
  }

  // 8. Foreground Raised Slashing Paw + Glowing Razor-Sharp Emerald Energy Claws!
  {
    const pawRot =
      anim.state === 'windup'
        ? -0.75 * anim.charge
        : anim.state === 'attack'
        ? 0.65 * anim.attackLunge
        : Math.sin(t * 3.6) * 0.08;

    g.save();
    g.translate(12, 16);
    g.rotate(pawRot);

    // Nimble shaded front paw
    g.beginPath();
    g.moveTo(-6, -3);
    g.quadraticCurveTo(6, 5, 15, 13);
    g.quadraticCurveTo(18, 21, 9, 22);
    g.quadraticCurveTo(-1, 15, -9, 4);
    g.closePath();
    const pawGrad = g.createLinearGradient(-6, 0, 16, 20);
    pawGrad.addColorStop(0, '#85f08b');
    pawGrad.addColorStop(1, '#319c4f');
    fillAndInk(g, pawGrad, 2.4);

    // Glowing Razor-Sharp Emerald Energy Claws!
    const clawLen = 10 + clawPower * 16;
    const baseClawX = 14;
    const baseClawY = 16;

    // Radiant claw-tip bloom
    drawGlowOrb(
      g,
      baseClawX + clawLen * 0.4,
      baseClawY + 2,
      12 + clawPower * 13,
      'rgba(225,255,155,0.65)',
      'rgba(52,255,112,0.28)'
    );

    [-0.36, 0, 0.36].forEach((spread, idx) => {
      const len = clawLen * (idx === 1 ? 1.16 : 0.92);
      g.save();
      g.translate(baseClawX, baseClawY + (idx - 1) * 3.4);
      g.rotate(spread - 0.15);
      g.beginPath();
      g.moveTo(0, -2.2);
      g.quadraticCurveTo(len * 0.6, -4.2, len, 0);
      g.quadraticCurveTo(len * 0.55, 2.2, 0, 2.2);
      g.closePath();
      const cGrad = g.createLinearGradient(0, 0, len, 0);
      cGrad.addColorStop(0, '#22e362');
      cGrad.addColorStop(0.55, '#adff6b');
      cGrad.addColorStop(1, '#ffffff');
      g.fillStyle = cGrad;
      g.fill();
      g.strokeStyle = 'rgba(18, 128, 56, 0.78)';
      g.lineWidth = 1.2;
      g.stroke();
      g.restore();
    });
    g.restore();
  }

  // 9. Dramatic Sweeping Triple-Claw Emerald Energy Slash Arc on Attack!
  if (anim.attackLunge > 0.12) {
    g.save();
    g.globalAlpha = anim.attackLunge;
    [-10, 0, 10].forEach((offset, idx) => {
      const r = 34 + idx * 4;
      g.beginPath();
      g.arc(24, offset, r, -1.05, 0.88);
      g.strokeStyle = 'rgba(42, 235, 98, 0.45)';
      g.lineWidth = 8.5;
      g.stroke();
      g.strokeStyle = '#9dff70';
      g.lineWidth = 3.8;
      g.stroke();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.6;
      g.stroke();
    });
    drawSparkStar(g, 58, -14, 7, '#e8ff9c', t * 5);
    drawSparkStar(g, 54, 18, 5.5, '#ffffff', -t * 4);
    g.restore();
  }

  g.restore();
}

// ============================================================================
// HERO 3: C01_BUOY — 沉船浮标·滴答 (Shipwreck Relay Buoy Automaton)
// ============================================================================
function drawBuoyRadarRing(g, t, tilt, dir, radiusX, radiusY, half, intensity = 1) {
  const startA = half === 'back' ? Math.PI : 0;
  const endA = half === 'back' ? TAU : Math.PI;
  const rot = t * 2.1 * dir;

  g.save();
  g.translate(0, 4);
  g.rotate(tilt);

  // Soft glowing holographic track
  g.beginPath();
  g.ellipse(0, 0, radiusX, radiusY, 0, startA, endA);
  g.strokeStyle = `rgba(56, 242, 255, ${0.26 * intensity})`;
  g.lineWidth = 6.5;
  g.stroke();

  g.strokeStyle = `rgba(148, 252, 255, ${0.85 * intensity})`;
  g.lineWidth = 2.1;
  g.setLineDash([12, 7]);
  g.lineDashOffset = -t * 28 * dir;
  g.stroke();
  g.setLineDash([]);

  // Orbiting glowing radar data nodes on this half of the 3D ring
  for (let i = 0; i < 3; i++) {
    const a = ((rot + (i * TAU) / 3) % TAU + TAU) % TAU;
    const isBack = a >= Math.PI;
    if ((half === 'back' && !isBack) || (half === 'front' && isBack)) continue;
    const nx = Math.cos(a) * radiusX;
    const ny = Math.sin(a) * radiusY;
    drawGlowOrb(g, nx, ny, 7.5 * intensity, 'rgba(255,255,255,0.92)', 'rgba(56,242,255,0.5)');
    g.beginPath();
    g.arc(nx, ny, 2.8, 0, TAU);
    g.fillStyle = '#ffffff';
    g.fill();
  }
  g.restore();
}

function drawHeroBuoy(g, t, anim) {
  const hoverY = Math.sin(t * 3.1) * 4.5;
  const ringIntensity = 0.85 + anim.charge * 0.55 + anim.attackLunge * 0.6;
  const blink = blinkFactor(t, 3.5, 0.9);

  g.save();
  g.translate(0, hoverY);
  g.lineJoin = 'round';
  g.lineCap = 'round';

  // 1. BACK HALVES of the Two 3D-Tilted Counter-Rotating Holographic Radar Rings
  drawBuoyRadarRing(g, t, -0.26, 1, 52, 16, 'back', ringIntensity);
  drawBuoyRadarRing(g, t, 0.24, -1, 46, 13, 'back', ringIntensity * 0.9);

  // 2. Flickering Amber Underside Hover Thrusters!
  {
    const flick = 0.82 + 0.18 * Math.sin(t * 26);
    const drawThruster = (tx, ty, tilt) => {
      g.save();
      g.translate(tx, ty);
      g.rotate(tilt);

      // Flame cone
      const flameH = (16 + anim.charge * 6 + anim.attackLunge * 7) * flick;
      drawGlowOrb(g, 0, 8, flameH * 0.85, 'rgba(255,232,140,0.65)', 'rgba(255,132,26,0.22)');

      g.beginPath();
      g.moveTo(-6, 2);
      g.quadraticCurveTo(-2, 4 + flameH, 0, 6 + flameH);
      g.quadraticCurveTo(2, 4 + flameH, 6, 2);
      g.closePath();
      const fGrad = g.createLinearGradient(0, 2, 0, 6 + flameH);
      fGrad.addColorStop(0, '#ffffff');
      fGrad.addColorStop(0.35, '#ffe57a');
      fGrad.addColorStop(0.75, '#ff851b');
      fGrad.addColorStop(1, 'rgba(255, 80, 15, 0)');
      g.fillStyle = fGrad;
      g.fill();

      // Bronze thruster bell nozzle
      g.beginPath();
      g.moveTo(-6, -4);
      g.lineTo(6, -4);
      g.lineTo(8.2, 3.5);
      g.lineTo(-8.2, 3.5);
      g.closePath();
      const nozGrad = g.createLinearGradient(-8, 0, 8, 0);
      nozGrad.addColorStop(0, '#6b3b14');
      nozGrad.addColorStop(0.45, '#e09d4c');
      nozGrad.addColorStop(1, '#5c300f');
      fillAndInk(g, nozGrad, 2);
      g.restore();
    };
    drawThruster(-11, 31, 0.18);
    drawThruster(11, 31, -0.18);
  }

  // 3. Tall Radio Antenna Spire crowned by Pulsing Cyan-Gold Energy Core Orb!
  {
    // Stepped bronze antenna base collar
    roundRectPath(g, -9, -29, 18, 7, 3);
    fillAndInk(g, '#b57230', 2.2);

    // Tapered weathered bronze spire mast
    g.beginPath();
    g.moveTo(-3.6, -28);
    g.lineTo(-1.8, -53);
    g.lineTo(1.8, -53);
    g.lineTo(3.6, -28);
    g.closePath();
    const antGrad = g.createLinearGradient(-4, -40, 4, -40);
    antGrad.addColorStop(0, '#f0b662');
    antGrad.addColorStop(0.55, '#995c24');
    antGrad.addColorStop(1, '#542d0d');
    fillAndInk(g, antGrad, 2);

    // Dipole radar cross-bars
    [-38, -45].forEach((cy, idx) => {
      const hw = idx === 0 ? 11 : 7.5;
      g.beginPath();
      g.moveTo(-hw, cy);
      g.lineTo(hw, cy);
      g.strokeStyle = INK;
      g.lineWidth = 3.8;
      g.stroke();
      g.strokeStyle = '#e0a24c';
      g.lineWidth = 1.8;
      g.stroke();
    });

    // Pulsing Cyan-Gold Energy Core Orb at Spire Crown (0, -56)!
    const orbY = -56;
    const orbPulse = 1 + 0.14 * Math.sin(t * 6.2) + anim.charge * 0.35 + anim.attackLunge * 0.45;
    drawGlowOrb(g, 0, orbY, 18 * orbPulse, 'rgba(255,248,195,0.88)', 'rgba(56,242,255,0.42)');

    // Rotating golden gimbal ring around the orb
    g.save();
    g.translate(0, orbY);
    g.rotate(t * 2.4);
    g.strokeStyle = '#ffd65c';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(0, 0, 10.5, 4.2, 0.35, 0, TAU);
    g.stroke();
    g.restore();

    // Glowing orb sphere
    g.beginPath();
    g.arc(0, orbY, 6.8 * Math.min(1.25, orbPulse), 0, TAU);
    const orbGrad = g.createRadialGradient(-2, orbY - 2, 1, 0, orbY, 7.5);
    orbGrad.addColorStop(0, '#ffffff');
    orbGrad.addColorStop(0.42, '#fff08a');
    orbGrad.addColorStop(0.78, '#3ef2ff');
    orbGrad.addColorStop(1, '#0891b2');
    fillAndInk(g, orbGrad, 1.9);

    // Broadcast sonar wave rings radiating from antenna on windup / attack!
    if (anim.charge > 0.1 || anim.attackLunge > 0.1) {
      for (let i = 0; i < 3; i++) {
        const wc = ((t * 2.4 + i * 0.33) % 1);
        const wr = 10 + wc * 38;
        g.strokeStyle = `rgba(92, 246, 255, ${(1 - wc) * 0.85})`;
        g.lineWidth = 2.4;
        g.beginPath();
        g.arc(0, orbY, wr, -0.75, 0.75);
        g.stroke();
        g.beginPath();
        g.arc(0, orbY, wr, Math.PI - 0.75, Math.PI + 0.75);
        g.stroke();
      }
    }
  }

  // 4. Riveted Weathered Bronze-and-Teal Armored Sphere Body
  {
    const r = 29;
    const cy = 4;

    // Side mooring acoustic ear-handle (left side)
    roundRectPath(g, -34, -2, 8, 13, 3);
    fillAndInk(g, '#b57230', 2.2);

    // Main armored sphere
    g.save();
    g.beginPath();
    g.arc(0, cy, r, 0, TAU);
    const sphereGrad = g.createRadialGradient(-10, -8, 4, 0, cy + 2, r * 1.15);
    sphereGrad.addColorStop(0, '#8ae0d8');
    sphereGrad.addColorStop(0.4, '#368d94');
    sphereGrad.addColorStop(0.78, '#1b5461');
    sphereGrad.addColorStop(1, '#0f2f3b');
    fillAndInk(g, sphereGrad, 2.8);

    // Clip paneling, lower bronze armor & equatorial riveted belt cleanly inside sphere
    g.save();
    g.clip();

    // Lower weathered bronze hemisphere armor
    g.beginPath();
    g.rect(-r - 2, cy + 12, r * 2 + 4, r);
    const lowerGrad = g.createLinearGradient(-20, cy + 12, 20, cy + 32);
    lowerGrad.addColorStop(0, '#c4813d');
    lowerGrad.addColorStop(0.55, '#8a4f1f');
    lowerGrad.addColorStop(1, '#4d280d');
    g.fillStyle = lowerGrad;
    g.fill();

    // Specular enamel highlight crescent on upper-left dome
    g.beginPath();
    g.ellipse(-10, -10, 15, 8, -0.5, 0, TAU);
    g.fillStyle = 'rgba(220, 255, 252, 0.25)';
    g.fill();

    // Heavy Riveted Weathered Bronze Equatorial Belt
    g.beginPath();
    g.moveTo(-32, cy + 7);
    g.quadraticCurveTo(0, cy + 15, 32, cy + 7);
    g.lineTo(32, cy + 15);
    g.quadraticCurveTo(0, cy + 23, -32, cy + 15);
    g.closePath();
    const beltGrad = g.createLinearGradient(-26, cy + 8, 26, cy + 20);
    beltGrad.addColorStop(0, '#854b1c');
    beltGrad.addColorStop(0.35, '#f0ba65');
    beltGrad.addColorStop(0.7, '#b56e28');
    beltGrad.addColorStop(1, '#5e3210');
    fillAndInk(g, beltGrad, 1.9);

    // Raised brass rivets along belt
    for (let rx = -22; rx <= 22; rx += 9) {
      const ry = cy + 14.2 - Math.abs(rx) * 0.14;
      g.beginPath();
      g.arc(rx, ry, 1.7, 0, TAU);
      g.fillStyle = '#4f280c';
      g.fill();
      g.beginPath();
      g.arc(rx - 0.4, ry - 0.4, 0.9, 0, TAU);
      g.fillStyle = '#ffefad';
      g.fill();
    }
    g.restore();

    // Re-ink sphere outline
    g.lineWidth = 2.8;
    g.strokeStyle = INK;
    g.stroke();
    g.restore();
  }

  // 5. Glossy Dark Curved Screen Visor & Expressive Animated Cyan Digital Eyes!
  {
    const vx = 7;
    const vy = 1;
    const vw = 20;
    const vh = 13.5;

    // Thick bronze armored visor bezel
    roundRectPath(g, vx - vw - 2.5, vy - vh - 2.5, vw * 2 + 5, vh * 2 + 5, 11);
    const frameGrad = g.createLinearGradient(vx - vw, vy - vh, vx + vw, vy + vh);
    frameGrad.addColorStop(0, '#f2be6b');
    frameGrad.addColorStop(0.5, '#a66424');
    frameGrad.addColorStop(1, '#572f0e');
    fillAndInk(g, frameGrad, 2.3);

    // Glossy dark curved CRT screen
    g.save();
    roundRectPath(g, vx - vw, vy - vh, vw * 2, vh * 2, 9);
    const scrGrad = g.createRadialGradient(vx, vy - 2, 2, vx, vy, vw * 1.15);
    scrGrad.addColorStop(0, '#143052');
    scrGrad.addColorStop(0.7, '#091a30');
    scrGrad.addColorStop(1, '#040b17');
    fillAndInk(g, scrGrad, 1.8);
    g.clip();

    // Faint horizontal CRT scanlines
    g.strokeStyle = 'rgba(72, 224, 255, 0.08)';
    g.lineWidth = 1;
    for (let sy = vy - vh; sy <= vy + vh; sy += 3) {
      g.beginPath();
      g.moveTo(vx - vw, sy);
      g.lineTo(vx + vw, sy);
      g.stroke();
    }

    // Expressive Animated Cyan Digital Eyes!
    const eyeGlow = '#5cf6ff';
    g.strokeStyle = eyeGlow;
    g.fillStyle = eyeGlow;
    const lx = vx - 6.8;
    const rx = vx + 8.6;
    const ey = vy + 0.4;

    if (anim.eyeMode === 'pain') {
      // Adorable digital "> <" wince!
      drawGlowOrb(g, vx + 1, ey, 18, 'rgba(92,246,255,0.28)', 'rgba(56,242,255,0)');
      g.lineWidth = 3.2;
      g.beginPath();
      g.moveTo(lx - 4, ey - 4);
      g.lineTo(lx + 2.5, ey);
      g.lineTo(lx - 4, ey + 4);
      g.moveTo(rx + 4, ey - 4);
      g.lineTo(rx - 2.5, ey);
      g.lineTo(rx + 4, ey + 4);
      g.stroke();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.4;
      g.stroke();
    } else if (anim.eyeMode === 'broadcast') {
      // Glowing bright animated equalizer / broadcast signal bars!
      drawGlowOrb(g, vx + 1, ey, 22, 'rgba(135,255,255,0.45)', 'rgba(56,242,255,0.12)');
      for (let i = 0; i < 7; i++) {
        const bx = vx - 14 + i * 4.8;
        const bh = 5 + Math.abs(Math.sin(t * 18 + i * 1.1)) * 12;
        g.fillStyle = i === 3 ? '#fff3a1' : '#5cf6ff';
        roundRectPath(g, bx - 1.5, ey - bh * 0.5, 3, bh, 1.2);
        g.fill();
      }
    } else if (anim.eyeMode === 'fierce') {
      // Focused targeting lock bars!
      drawGlowOrb(g, vx + 1, ey, 20, 'rgba(130,255,255,0.38)', 'rgba(255,220,90,0.14)');
      [lx, rx].forEach((cx) => {
        g.fillStyle = '#5cf6ff';
        roundRectPath(g, cx - 4.5, ey - 2.4, 9, 4.8, 2);
        g.fill();
        g.fillStyle = '#ffffff';
        g.fillRect(cx - 2.5, ey - 1, 5, 2);
      });
    } else if (anim.eyeMode === 'shield') {
      // Confident braced "^ ^" shield eyes!
      g.lineWidth = 3.2;
      g.beginPath();
      g.moveTo(lx - 4, ey + 2.2);
      g.quadraticCurveTo(lx, ey - 5, lx + 4, ey + 2.2);
      g.moveTo(rx - 4, ey + 2.2);
      g.quadraticCurveTo(rx, ey - 5, rx + 4, ey + 2.2);
      g.stroke();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.4;
      g.stroke();
    } else if (anim.eyeMode === 'ko') {
      // Dim static X X eyes
      g.strokeStyle = 'rgba(120, 210, 235, 0.72)';
      g.lineWidth = 2.6;
      [lx, rx].forEach((cx) => {
        g.beginPath();
        g.moveTo(cx - 3.5, ey - 3.5);
        g.lineTo(cx + 3.5, ey + 3.5);
        g.moveTo(cx + 3.5, ey - 3.5);
        g.lineTo(cx - 3.5, ey + 3.5);
        g.stroke();
      });
    } else {
      // Friendly glowing digital capsule eyes with smooth periodic blink!
      const h = Math.max(1.4, 9.6 * (1 - blink * 0.88));
      drawGlowOrb(g, lx, ey, 10, 'rgba(92,246,255,0.38)', 'rgba(56,242,255,0)');
      drawGlowOrb(g, rx, ey, 10, 'rgba(92,246,255,0.38)', 'rgba(56,242,255,0)');
      [lx, rx].forEach((cx) => {
        g.fillStyle = '#5cf6ff';
        roundRectPath(g, cx - 3.6, ey - h * 0.5, 7.2, h, 3);
        g.fill();
        if (h > 4) {
          g.fillStyle = '#e8ffff';
          roundRectPath(g, cx - 1.8, ey - h * 0.35, 3.6, h * 0.55, 1.5);
          g.fill();
        }
      });
    }

    // Glossy diagonal glass glare across upper-left visor
    g.beginPath();
    g.moveTo(vx - vw - 2, vy - vh + 10);
    g.lineTo(vx - 2, vy - vh - 2);
    g.lineTo(vx + 7, vy - vh - 2);
    g.lineTo(vx - vw + 8, vy - vh + 15);
    g.closePath();
    g.fillStyle = 'rgba(255, 255, 255, 0.22)';
    g.fill();
    g.restore();
  }

  // 6. FRONT HALVES of the Two 3D-Tilted Counter-Rotating Holographic Radar Rings
  drawBuoyRadarRing(g, t, -0.26, 1, 52, 16, 'front', ringIntensity);
  drawBuoyRadarRing(g, t, 0.24, -1, 46, 13, 'front', ringIntensity * 0.9);

  // 7. Forward Broadcast Energy Wave on Attack!
  if (anim.attackLunge > 0.14) {
    g.save();
    for (let i = 0; i < 3; i++) {
      const r = 18 + i * 13 + (1 - anim.attackLunge) * 14;
      g.strokeStyle = `rgba(92, 246, 255, ${anim.attackLunge * (0.9 - i * 0.22)})`;
      g.lineWidth = 3.2 - i * 0.6;
      g.beginPath();
      g.arc(28, 2, r, -0.68, 0.68);
      g.stroke();
    }
    g.restore();
  }

  g.restore();
}

// ============================================================================
// HERO 4: C04_RAY — 量子中继鳐·零一 · 史诗 (Quantum Relay Manta Ray)
// ============================================================================
function drawHeroRay(g, t, anim) {
  const flap = Math.sin(t * 4);
  const farFlap = Math.sin(t * 4 - 0.55);
  const glideY = Math.sin(t * 4 - 0.85) * 3.5;
  const sparkSlice = Math.floor(t * 16);
  const power = 1 + anim.charge * 0.6 + anim.attackLunge * 0.8;

  g.save();
  g.translate(0, glideY);
  g.lineJoin = 'round';
  g.lineCap = 'round';

  // 1. Sleek Electric Whip Tail (undulating ribbon behind body)
  {
    const w1 = Math.sin(t * 5.4) * 6;
    const w2 = Math.sin(t * 5.4 - 1.4) * 9;
    const tipX = -66;
    const tipY = 8 + w2;

    // Outer glowing cyan tail energy aura
    g.beginPath();
    g.moveTo(-22, 4);
    g.bezierCurveTo(-36, 5 + w1, -50, 9 - w1 * 0.6, tipX, tipY);
    g.strokeStyle = 'rgba(62, 242, 255, 0.35)';
    g.lineWidth = 8.5;
    g.stroke();

    // Articulated indigo-silver whip body
    g.beginPath();
    g.moveTo(-20, 0);
    g.bezierCurveTo(-36, 2 + w1, -50, 7 - w1 * 0.6, tipX, tipY);
    g.bezierCurveTo(-50, 12 - w1 * 0.6, -34, 10 + w1, -20, 9);
    g.closePath();
    const tGrad = g.createLinearGradient(-66, 6, -20, 4);
    tGrad.addColorStop(0, '#5ef6ff');
    tGrad.addColorStop(0.45, '#5942b8');
    tGrad.addColorStop(1, '#221754');
    fillAndInk(g, tGrad, 2.1);

    // Pulsing relay nodes along whip tail
    [-34, -48].forEach((nx, idx) => {
      const ny = 6 + (idx === 0 ? w1 * 0.7 : -w1 * 0.3);
      g.beginPath();
      g.arc(nx, ny, 2.3, 0, TAU);
      g.fillStyle = '#a8fbff';
      g.fill();
    });

    // Diamond electric tail prong tip
    g.save();
    g.translate(tipX, tipY);
    g.rotate(w2 * 0.04);
    drawGlowOrb(g, 0, 0, 10 * power, 'rgba(255,244,160,0.85)', 'rgba(62,242,255,0.35)');
    g.beginPath();
    g.moveTo(-6, 0);
    g.lineTo(0, -4.5);
    g.lineTo(5, 0);
    g.lineTo(0, 4.5);
    g.closePath();
    fillAndInk(g, '#ffe670', 1.4);
    g.restore();
  }

  // 2. Far Sweeping Wing (Upper-Back Manta Wing undulating with farFlap)
  {
    const tipX = -10 + farFlap * 5;
    const tipY = -46 + farFlap * 11;
    g.beginPath();
    g.moveTo(-18, -3);
    g.bezierCurveTo(-18, -22, -16, -36, tipX, tipY);
    g.bezierCurveTo(10, -34 + farFlap * 7, 20, -16, 28, -5);
    g.closePath();
    const bwGrad = g.createLinearGradient(tipX, tipY, 22, -4);
    bwGrad.addColorStop(0, '#44328f');
    bwGrad.addColorStop(0.55, '#2b1e66');
    bwGrad.addColorStop(1, '#191142');
    fillAndInk(g, bwGrad, 2.5);

    // Blazing neon-cyan circuit edge on far wingtip!
    g.beginPath();
    g.moveTo(tipX + 2, tipY + 2);
    g.quadraticCurveTo(6, -32 + farFlap * 6, 15, -18 + farFlap * 2);
    g.strokeStyle = '#3ef2ff';
    g.lineWidth = 2.8;
    g.stroke();

    drawGlowOrb(g, tipX, tipY, 12 * power, 'rgba(180,255,255,0.8)', 'rgba(56,242,255,0.28)');

    // Mini crackling lightning arc on far wingtip
    drawLightningArc(
      g,
      tipX - 2,
      tipY + 4,
      tipX + 16,
      tipY + 14,
      sparkSlice * 13 + 7,
      4.5 * power,
      '#4ef2ff',
      1.7,
      5
    );
  }

  // 3. Central Sleek Biomechanical Fuselage & Cephalic Horn Fins
  {
    // Subtle silver-violet underbelly glow
    g.beginPath();
    g.moveTo(-26, 6);
    g.quadraticCurveTo(8, 22, 42, 7);
    g.quadraticCurveTo(12, 12, -26, 6);
    g.closePath();
    fillAndInk(g, '#8e84c9', 2);

    // Main aerodynamic manta body
    g.beginPath();
    g.moveTo(-28, 3);
    g.bezierCurveTo(-16, -15, 16, -18, 39, -5);
    // Upper cephalic stealth horn-fin
    g.lineTo(54, -9);
    g.quadraticCurveTo(46, -1, 44, 3);
    // Lower cephalic horn-fin
    g.lineTo(52, 9);
    g.quadraticCurveTo(36, 14, 18, 13);
    g.bezierCurveTo(-4, 14, -22, 11, -28, 3);
    g.closePath();
    const bodyGrad = g.createLinearGradient(-24, -14, 46, 14);
    bodyGrad.addColorStop(0, '#20164d');
    bodyGrad.addColorStop(0.45, '#463394');
    bodyGrad.addColorStop(0.8, '#6e58c4');
    bodyGrad.addColorStop(1, '#312270');
    fillAndInk(g, bodyGrad, 2.7);

    // Silver-violet layered biomechanical dorsal chevron armor plates!
    const drawChevron = (cx, cy, sc) => {
      g.save();
      g.translate(cx, cy);
      g.scale(sc, sc);
      g.beginPath();
      g.moveTo(-10, -4);
      g.lineTo(4, -7);
      g.lineTo(10, 0);
      g.lineTo(4, 7);
      g.lineTo(-10, 4);
      g.lineTo(-4, 0);
      g.closePath();
      const chGrad = g.createLinearGradient(-8, -7, 10, 7);
      chGrad.addColorStop(0, '#e3deff');
      chGrad.addColorStop(0.5, '#9d90de');
      chGrad.addColorStop(1, '#4c3c94');
      fillAndInk(g, chGrad, 1.8);
      g.restore();
    };
    drawChevron(-8, -2, 0.85);
    drawChevron(7, -3, 1.0);
    drawChevron(22, -2, 0.82);

    // Glowing Sequential Dorsal Relay Nodes!
    [
      [-11, -2],
      [4, -3],
      [19, -2],
    ].forEach(([nx, ny], idx) => {
      const wave = 0.55 + 0.45 * Math.sin(t * 6.5 - idx * 1.05);
      drawGlowOrb(g, nx, ny, 7.5 * wave * power, 'rgba(220,255,255,0.9)', 'rgba(56,242,255,0.38)');
      g.beginPath();
      g.moveTo(nx - 3.2, ny);
      g.lineTo(nx, ny - 2.4);
      g.lineTo(nx + 3.2, ny);
      g.lineTo(nx, ny + 2.4);
      g.closePath();
      g.fillStyle = '#e8ffff';
      g.fill();
    });

    // Piercing Glowing Cyan Cyber-Hunter Eyes!
    const ex = 35;
    const ey = -1.5;
    if (anim.eyeMode === 'pain') {
      g.beginPath();
      g.moveTo(ex - 4, ey - 3);
      g.lineTo(ex + 3, ey);
      g.lineTo(ex - 4, ey + 3);
      g.strokeStyle = '#5cf6ff';
      g.lineWidth = 2.6;
      g.stroke();
    } else if (anim.eyeMode === 'ko') {
      g.beginPath();
      g.moveTo(ex - 4, ey - 2);
      g.lineTo(ex + 4, ey + 2);
      g.strokeStyle = 'rgba(130, 225, 255, 0.6)';
      g.lineWidth = 2.2;
      g.stroke();
    } else {
      drawGlowOrb(g, ex + 1, ey, 11 * power, 'rgba(175,255,255,0.85)', 'rgba(56,242,255,0.32)');
      g.beginPath();
      g.moveTo(ex - 5.5, ey - 2.2);
      g.lineTo(ex + 6.5, ey - 0.4);
      g.lineTo(ex + 2, ey + 3.2);
      g.lineTo(ex - 4.5, ey + 1.4);
      g.closePath();
      fillAndInk(g, '#70f8ff', 1.4, '#151033');
      g.beginPath();
      g.moveTo(ex - 2, ey - 0.6);
      g.lineTo(ex + 4.5, ey - 0.1);
      g.lineTo(ex + 1.5, ey + 1.6);
      g.closePath();
      g.fillStyle = '#ffffff';
      g.fill();
    }
  }

  // 4. Near Sweeping Primary Wing (Grand Undulating Biomechanical Manta Wing!)
  {
    const tipX = -16 - flap * 6;
    const tipY = 47 - flap * 13;

    g.save();
    g.beginPath();
    g.moveTo(-20, 4);
    g.bezierCurveTo(-24, 24, -22, 38, tipX, tipY);
    g.bezierCurveTo(6, 39 - flap * 9, 22, 22, 28, 7);
    g.quadraticCurveTo(4, 12, -20, 4);
    g.closePath();
    const nwGrad = g.createLinearGradient(tipX, tipY, 24, 6);
    nwGrad.addColorStop(0, '#1e164d');
    nwGrad.addColorStop(0.45, '#463394');
    nwGrad.addColorStop(0.85, '#7c67cc');
    nwGrad.addColorStop(1, '#36277a');
    fillAndInk(g, nwGrad, 2.7);

    // Silver-violet layered armored wing panel overlay
    g.beginPath();
    g.moveTo(-12, 10);
    g.quadraticCurveTo(-8, 28 - flap * 5, 2, 27 - flap * 5);
    g.quadraticCurveTo(14, 22 - flap * 3, 21, 10);
    g.closePath();
    const plateGrad = g.createLinearGradient(-12, 10, 20, 26);
    plateGrad.addColorStop(0, '#cfc8f7');
    plateGrad.addColorStop(0.55, '#8676cc');
    plateGrad.addColorStop(1, '#43338a');
    fillAndInk(g, plateGrad, 1.9);

    // Blazing Electric Neon-Cyan Wingtip Circuit Traces!
    g.strokeStyle = 'rgba(56, 242, 255, 0.42)';
    g.lineWidth = 5.5;
    g.beginPath();
    g.moveTo(tipX + 4, tipY - 3);
    g.lineTo(-4, 30 - flap * 8);
    g.lineTo(10, 25 - flap * 6);
    g.stroke();

    g.strokeStyle = '#6cf8ff';
    g.lineWidth = 2.2;
    g.stroke();

    g.beginPath();
    g.moveTo(tipX + 3, tipY - 3);
    g.lineTo(-14, 26 - flap * 7);
    g.lineTo(-6, 17 - flap * 3);
    g.strokeStyle = '#b5fcff';
    g.lineWidth = 1.7;
    g.stroke();

    // Glowing wingtip node & crackling lightning arcs!
    drawGlowOrb(g, tipX + 1, tipY - 2, 14 * power, 'rgba(210,255,255,0.9)', 'rgba(56,242,255,0.34)');
    drawLightningArc(
      g,
      tipX,
      tipY - 2,
      tipX + 22,
      tipY - 14,
      sparkSlice * 17 + 3,
      5.5 * power,
      '#42f5ff',
      2.0,
      6
    );
    if (anim.charge > 0.1 || anim.attackLunge > 0.1) {
      drawLightningArc(
        g,
        tipX + 2,
        tipY - 2,
        46,
        2,
        sparkSlice * 23 + 11,
        9,
        '#6ef8ff',
        2.4,
        7
      );
    }
    g.restore();
  }

  // 5. Floating Rotating Golden Halo Crest (Gold Talent `初动霸体`!)
  {
    const hx = 6;
    const hy = -39 + Math.sin(t * 3.2) * 2.8;
    const hRx = 22;
    const hRy = 7.5;
    const haloGlow = 1 + anim.charge * 0.4 + anim.attackLunge * 0.4 + anim.shieldFlash * 0.5;

    g.save();
    g.translate(hx, hy);
    g.rotate(-0.08);

    // Radiant golden aura bloom
    drawGlowOrb(g, 0, 0, 26 * haloGlow, 'rgba(255,248,185,0.58)', 'rgba(255,192,48,0.22)');

    // Inner rotating dashed golden quantum track
    g.beginPath();
    g.ellipse(0, 0, hRx * 0.72, hRy * 0.72, 0, 0, TAU);
    g.strokeStyle = 'rgba(255, 236, 140, 0.8)';
    g.lineWidth = 1.5;
    g.setLineDash([5, 4]);
    g.lineDashOffset = -t * 16;
    g.stroke();
    g.setLineDash([]);

    // Main sculpted metallic gold halo ring
    g.beginPath();
    g.ellipse(0, 0, hRx, hRy, 0, 0, TAU);
    const haloGrad = g.createLinearGradient(-hRx, -hRy, hRx, hRy);
    haloGrad.addColorStop(0, '#fff7b5');
    haloGrad.addColorStop(0.35, '#ffd040');
    haloGrad.addColorStop(0.7, '#d98916');
    haloGrad.addColorStop(1, '#fff3a8');
    g.strokeStyle = INK;
    g.lineWidth = 5.4;
    g.stroke();
    g.strokeStyle = haloGrad;
    g.lineWidth = 3.2;
    g.stroke();

    // 4 Rotating Golden Diamond Cardinal Runes orbiting the halo!
    for (let i = 0; i < 4; i++) {
      const a = t * 1.9 + (i * TAU) / 4;
      const rx = Math.cos(a) * hRx;
      const ry = Math.sin(a) * hRy;
      const depthScale = 0.75 + 0.35 * ((Math.sin(a) + 1) * 0.5);
      drawSparkStar(g, rx, ry, 6.2 * depthScale, '#fff4a3', a);
      drawSparkStar(g, rx, ry, 3.1 * depthScale, '#ffffff', a);
    }
    g.restore();
  }

  // 6. Forward Quantum Lightning Lance Flare on Attack!
  if (anim.attackLunge > 0.14) {
    g.save();
    g.globalAlpha = anim.attackLunge;
    drawGlowOrb(g, 54, 0, 22, 'rgba(255,255,255,0.9)', 'rgba(62,245,255,0.45)');
    drawLightningArc(g, 42, -6, 74, -2, sparkSlice * 29 + 1, 6, '#5ef8ff', 2.6, 6);
    drawLightningArc(g, 42, 6, 72, 4, sparkSlice * 31 + 5, 6, '#ffe570', 2.2, 6);
    g.restore();
  }

  g.restore();
}

// ============================================================================
// Fallback Hero: Stylized Elemental Sea-Spirit Companion
// ============================================================================
const FALLBACK_THEMES = {
  GRASS: { main: '#4ec968', light: '#a6f79c', dark: '#1e6e39', glow: '#7cff78', accent: '#ffe66d' },
  CYBER: { main: '#4f73d9', light: '#a3c6ff', dark: '#213375', glow: '#4ef2ff', accent: '#ffd859' },
  FIRE: { main: '#e86435', light: '#ffbe78', dark: '#802314', glow: '#ff9c3b', accent: '#fff08a' },
  WATER: { main: '#38a3e0', light: '#a3ebff', dark: '#174c7d', glow: '#66f0ff', accent: '#fff4a8' },
  ABYSS: { main: '#7a45c7', light: '#cfa8ff', dark: '#311561', glow: '#ff5ea0', accent: '#5ef2ff' },
};

function inferElement(code, explicitEl) {
  const e = String(explicitEl || '').toUpperCase();
  if (FALLBACK_THEMES[e]) return e;
  const c = String(code || '').toUpperCase();
  if (c.startsWith('G')) return 'GRASS';
  if (c.startsWith('C')) return 'CYBER';
  if (c.startsWith('F')) return 'FIRE';
  if (c.startsWith('W')) return 'WATER';
  if (c.startsWith('A')) return 'ABYSS';
  return 'WATER';
}

function drawHeroFallback(g, code, t, anim, explicitElement) {
  const elem = inferElement(code, explicitElement);
  const pal = FALLBACK_THEMES[elem];
  const floatY = Math.sin(t * 3.4) * 4;
  const finWave = Math.sin(t * 4.8) * 6;
  const blink = blinkFactor(t, 3.8, 0.5);

  g.save();
  g.translate(0, floatY);
  g.lineJoin = 'round';
  g.lineCap = 'round';

  // Orbiting elemental wisps
  for (let i = 0; i < 3; i++) {
    const a = t * 2.4 + (i * TAU) / 3;
    const wx = Math.cos(a) * 38;
    const wy = Math.sin(a) * 20;
    drawGlowOrb(g, wx, wy, 9, '#ffffff', pal.glow + '88');
  }

  // Flowing ribbon tail fins
  for (let i = -1; i <= 1; i += 2) {
    g.beginPath();
    g.moveTo(-14, i * 6);
    g.bezierCurveTo(-30, i * 16 + finWave * i, -44, i * 8 - finWave * 0.6, -54, i * 14 + finWave * 0.5);
    g.quadraticCurveTo(-36, i * 22, -16, i * 14);
    g.closePath();
    const fGrad = g.createLinearGradient(-52, 0, -14, 0);
    fGrad.addColorStop(0, pal.glow);
    fGrad.addColorStop(1, pal.main);
    fillAndInk(g, fGrad, 2.2);
  }

  // Luminous translucent spirit body
  g.beginPath();
  g.moveTo(-24, 0);
  g.bezierCurveTo(-24, -26, 26, -26, 30, 0);
  g.bezierCurveTo(30, 24, -18, 28, -24, 0);
  g.closePath();
  const bodyGrad = g.createRadialGradient(8, -10, 4, 2, 0, 34);
  bodyGrad.addColorStop(0, pal.light);
  bodyGrad.addColorStop(0.55, pal.main);
  bodyGrad.addColorStop(1, pal.dark);
  fillAndInk(g, bodyGrad, 2.6);

  // Cute sweeping ear-fins
  g.beginPath();
  g.moveTo(-4, -18);
  g.quadraticCurveTo(-18, -36, -6, -42 + finWave * 0.3);
  g.quadraticCurveTo(6, -30, 8, -18);
  g.closePath();
  fillAndInk(g, pal.light, 2.2);

  // Floating elemental crown jewel
  drawGlowOrb(g, 8, -34, 12, '#ffffff', pal.glow + '88');
  drawSparkStar(g, 8, -34, 8.5, pal.accent, t * 1.4);

  // Expressive glowing eyes
  const drawEye = (ex, ey) => {
    if (anim.eyeMode === 'pain') {
      g.beginPath();
      g.moveTo(ex - 3.5, ey - 2.5);
      g.lineTo(ex + 2, ey);
      g.lineTo(ex - 3.5, ey + 2.5);
      g.strokeStyle = INK;
      g.lineWidth = 2.4;
      g.stroke();
    } else if (anim.eyeMode === 'ko') {
      g.beginPath();
      g.moveTo(ex - 3, ey - 2.5);
      g.lineTo(ex + 3, ey + 2.5);
      g.moveTo(ex + 3, ey - 2.5);
      g.lineTo(ex - 3, ey + 2.5);
      g.strokeStyle = INK;
      g.lineWidth = 2.2;
      g.stroke();
    } else if (blink > 0.7) {
      g.beginPath();
      g.moveTo(ex - 3.5, ey);
      g.quadraticCurveTo(ex, ey - 2, ex + 3.5, ey);
      g.strokeStyle = INK;
      g.lineWidth = 2.2;
      g.stroke();
    } else {
      g.beginPath();
      g.ellipse(ex, ey, 3.8, 4.6, 0, 0, TAU);
      fillAndInk(g, '#1b1126', 1.5);
      g.beginPath();
      g.arc(ex + 0.5, ey + 1.2, 2.1, 0, TAU);
      g.fillStyle = pal.accent;
      g.fill();
      g.beginPath();
      g.arc(ex + 1.2, ey - 1.4, 1.4, 0, TAU);
      g.fillStyle = '#ffffff';
      g.fill();
    }
  };
  drawEye(7, -1);
  drawEye(20, -1);

  // Friendly smile
  g.beginPath();
  g.moveTo(11, 6);
  g.quadraticCurveTo(14, 9, 17, 6);
  g.strokeStyle = INK;
  g.lineWidth = 1.8;
  g.stroke();

  g.restore();
}

// ============================================================================
// Public Export: drawHeroPet(g, code, t, pose = {})
// ============================================================================
const HERO_ACCENTS = {
  G04_TURTLE: '#66ff7a',
  G01_CAT: '#7dff6b',
  C01_BUOY: '#4ef2ff',
  C04_RAY: '#52f2ff',
};

export function drawHeroPet(g, code, t = 0, pose = {}) {
  const k = String(code || '').trim().toUpperCase();
  const anim = computePoseAnim(t, pose);
  const accent = HERO_ACCENTS[k] || FALLBACK_THEMES[inferElement(k, pose.element)].glow;

  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';

  // Back grounding shadow & charge/buff aura (anchored lightly to pet center)
  g.save();
  g.translate(anim.tx * 0.45, 0);
  drawBackAura(g, t, anim, accent);
  g.restore();

  // Animated body transform
  g.save();
  g.translate(anim.tx, anim.ty);
  g.rotate(anim.rot);
  g.scale(anim.sx, anim.sy);

  if (anim.koFade > 0.05) {
    g.globalAlpha *= 1 - anim.koFade * 0.42;
  }

  if (k === 'G04_TURTLE') {
    drawHeroTurtle(g, t, anim);
  } else if (k === 'G01_CAT') {
    drawHeroCat(g, t, anim);
  } else if (k === 'C01_BUOY') {
    drawHeroBuoy(g, t, anim);
  } else if (k === 'C04_RAY') {
    drawHeroRay(g, t, anim);
  } else {
    drawHeroFallback(g, k, t, anim, pose.element);
  }

  // Subtle cool-slate desaturation wash on KO
  if (anim.koFade > 0.15) {
    drawGlowOrb(g, 0, 2, 52, `rgba(90, 96, 122, ${0.28 * anim.koFade})`, `rgba(45, 48, 68, ${0.18 * anim.koFade})`);
  }

  g.restore();

  // Front VFX & status overlays (shield dome, melee impact, fire embers, cyber glitch, poison drips, buff sparkles)
  g.save();
  g.translate(anim.tx * 0.6, anim.ty * 0.6);
  drawFrontOverlays(g, t, anim, accent);
  g.restore();

  g.restore();
}
