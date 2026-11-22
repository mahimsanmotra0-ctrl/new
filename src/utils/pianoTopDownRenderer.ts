import { PianoKeyboardLayout, PianoKeySkinId, getPianoKeysPresetBySkin } from './pianoKeysStage';

export interface ActiveStageNoteVisual {
  velocity: number;
  source: 'user' | 'timeline' | 'midi';
  sustained?: boolean;
}

export interface InstrumentLayoutMetrics {
  stageX: number;
  stageY: number;
  stageW: number;
  stageH: number;
  keyboardX: number;
  keyboardY: number;
  keyboardW: number;
  keyboardH: number;
  stringZoneTopY: number;
  stringZoneBottomY: number;
}

export function computeInstrumentStageMetrics(
  skinId: PianoKeySkinId,
  width: number,
  height: number
): InstrumentLayoutMetrics {
  const padX = Math.max(12, Math.min(28, width * 0.025));
  const padY = Math.max(8, Math.min(18, height * 0.04));
  const maxStageW = Math.min(width - padX * 2, 1180);
  const stageW = Math.max(320, maxStageW);
  const stageH = Math.max(165, height - padY * 2);
  const stageX = Math.round((width - stageW) * 0.5);
  const stageY = Math.round((height - stageH) * 0.5);

  const keyboardH = Math.round(Math.max(76, Math.min(138, stageH * 0.41)));

  // Clavinet & Rhodes have left cheek control blocks; grands have small wooden cheek blocks
  const leftCheekW =
    skinId === 'clavinet'
      ? Math.round(Math.max(76, stageW * 0.115))
      : skinId === 'fm_dx7'
      ? Math.round(Math.max(66, stageW * 0.095))
      : Math.round(Math.max(16, stageW * 0.022));
  const rightCheekW = Math.round(Math.max(16, stageW * 0.022));

  const keyboardX = stageX + leftCheekW;
  const keyboardW = Math.max(200, stageW - leftCheekW - rightCheekW);
  const keyboardY = stageY + stageH - keyboardH - Math.round(Math.max(8, stageH * 0.035));

  return {
    stageX,
    stageY,
    stageW,
    stageH,
    keyboardX,
    keyboardY,
    keyboardW,
    keyboardH,
    stringZoneTopY: stageY + Math.round(stageH * 0.08),
    stringZoneBottomY: keyboardY - 8,
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawRotaryHardwareKnob(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  angleRad: number,
  label: string,
  style: 'chrome' | 'dark'
) {
  // Subtle recessed drop shadow
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath();
  ctx.arc(cx, cy + 2, radius + 1.5, 0, Math.PI * 2);
  ctx.fill();

  const grad = ctx.createRadialGradient(cx - radius * 0.3, cy - radius * 0.3, 1, cx, cy, radius);
  if (style === 'chrome') {
    grad.addColorStop(0, '#f3f6f8');
    grad.addColorStop(0.55, '#a8b2bc');
    grad.addColorStop(1, '#58616b');
  } else {
    grad.addColorStop(0, '#5a5f66');
    grad.addColorStop(0.65, '#2b2f35');
    grad.addColorStop(1, '#17191c');
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = style === 'chrome' ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Inner cap
  ctx.fillStyle = style === 'chrome' ? '#23282e' : '#14171a';
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.62, 0, Math.PI * 2);
  ctx.fill();

  // Pointer indicator line
  ctx.strokeStyle = style === 'chrome' ? '#f8fafc' : '#e5d4b3';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(angleRad) * (radius * 0.18), cy + Math.sin(angleRad) * (radius * 0.18));
  ctx.lineTo(cx + Math.cos(angleRad) * (radius * 0.85), cy + Math.sin(angleRad) * (radius * 0.85));
  ctx.stroke();

  if (label) {
    ctx.fillStyle = 'rgba(226, 234, 230, 0.72)';
    ctx.font = '600 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(label, cx, cy + radius + 4);
  }
  ctx.restore();
}

function drawGrandPianoStatic(
  ctx: CanvasRenderingContext2D,
  m: InstrumentLayoutMetrics,
  variant: 'concert_grand' | 'bright_pop'
) {
  const isBright = variant === 'bright_pop';
  const { stageX: sx, stageY: sy, stageW: sw, stageH: sh, keyboardX: kx, keyboardY: ky, keyboardW: kw, keyboardH: kh } = m;

  // 1. Subtle outer drop shadow under piano case
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;

  // Overhead Grand Piano Case Silhouette (bass tail sweeps back-left, treble S-curve sweeps center-right down to cheek)
  const backRimY = sy + 4;
  const tailLeftX = sx + sw * 0.04;
  const tailRightX = sx + sw * 0.44;
  const trebleShoulderX = sx + sw * 0.96;
  const rimCurveMidY = sy + sh * 0.36;

  ctx.beginPath();
  ctx.moveTo(sx + 6, ky + kh + 6);
  ctx.lineTo(sx + 6, sy + 18);
  ctx.quadraticCurveTo(sx + 6, backRimY, tailLeftX + 18, backRimY);
  ctx.lineTo(tailRightX, backRimY);
  ctx.bezierCurveTo(
    sx + sw * 0.56,
    backRimY + sh * 0.02,
    sx + sw * 0.62,
    rimCurveMidY,
    trebleShoulderX,
    ky - 34
  );
  ctx.quadraticCurveTo(sx + sw, ky - 20, sx + sw, ky + kh + 4);
  ctx.quadraticCurveTo(sx + sw, ky + kh + 10, sx + sw - 10, ky + kh + 10);
  ctx.lineTo(sx + 14, ky + kh + 10);
  ctx.quadraticCurveTo(sx + 6, ky + kh + 10, sx + 6, ky + kh + 6);
  ctx.closePath();

  const bodyGrad = ctx.createLinearGradient(sx, sy, sx + sw, ky + kh);
  if (isBright) {
    bodyGrad.addColorStop(0, '#eef2f6');
    bodyGrad.addColorStop(0.5, '#dde3ea');
    bodyGrad.addColorStop(1, '#c7d0da');
  } else {
    bodyGrad.addColorStop(0, '#1c1f24');
    bodyGrad.addColorStop(0.45, '#101216');
    bodyGrad.addColorStop(1, '#090a0d');
  }
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.restore();

  // Lacquer Rim Border
  ctx.strokeStyle = isBright ? 'rgba(148, 163, 184, 0.7)' : 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Clip interior harp & soundboard region inside the rim wall
  ctx.save();
  const wallT = 10;
  ctx.beginPath();
  ctx.moveTo(sx + wallT + 4, ky - 4);
  ctx.lineTo(sx + wallT + 4, sy + wallT + 6);
  ctx.lineTo(tailRightX - 4, sy + wallT + 6);
  ctx.bezierCurveTo(
    sx + sw * 0.54,
    sy + wallT + 8,
    sx + sw * 0.60,
    rimCurveMidY + 4,
    sx + sw - wallT - 6,
    ky - 22
  );
  ctx.lineTo(sx + sw - wallT - 6, ky - 4);
  ctx.closePath();
  ctx.clip();

  // Soundboard Spruce Wood Warm Backdrop
  const spruceGrad = ctx.createLinearGradient(sx, sy, sx + sw, ky);
  if (isBright) {
    spruceGrad.addColorStop(0, '#785a3a');
    spruceGrad.addColorStop(0.55, '#937049');
    spruceGrad.addColorStop(1, '#684c2f');
  } else {
    spruceGrad.addColorStop(0, '#4f351e');
    spruceGrad.addColorStop(0.5, '#684729');
    spruceGrad.addColorStop(1, '#3d2815');
  }
  ctx.fillStyle = spruceGrad;
  ctx.fillRect(sx, sy, sw, ky - sy);

  // Subtle Spruce Soundboard Ribs
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 8; i++) {
    const rx = sx + 30 + i * (sw * 0.11);
    ctx.beginPath();
    ctx.moveTo(rx, sy);
    ctx.lineTo(rx - 40, ky);
    ctx.stroke();
  }

  // Cast-Iron Harp Plate (Brushed Gold for Concert Grand, Satin Silver-Gold for Bright Pop)
  const harpGrad = ctx.createLinearGradient(sx, sy, sx + sw * 0.75, ky);
  if (isBright) {
    harpGrad.addColorStop(0, '#d8d0bd');
    harpGrad.addColorStop(0.5, '#bcae8e');
    harpGrad.addColorStop(1, '#9b8d6e');
  } else {
    harpGrad.addColorStop(0, '#cfa24d');
    harpGrad.addColorStop(0.45, '#b68635');
    harpGrad.addColorStop(1, '#8c6222');
  }

  // Harp struts & curved iron rim
  ctx.strokeStyle = harpGrad;
  ctx.lineWidth = 6.5;
  ctx.lineCap = 'round';
  const harpBaseY = ky - 14;
  for (const frac of [0.16, 0.36, 0.58, 0.79]) {
    ctx.beginPath();
    ctx.moveTo(kx + kw * frac, harpBaseY);
    ctx.lineTo(kx + kw * (frac * 0.62 + 0.04), sy + 16);
    ctx.stroke();
  }

  // Circular cast-iron soundholes in upper plate
  ctx.fillStyle = 'rgba(20, 14, 10, 0.75)';
  for (let i = 0; i < 4; i++) {
    const hx = sx + sw * (0.14 + i * 0.08);
    const hy = sy + sh * 0.14 + i * 3;
    ctx.beginPath();
    ctx.arc(hx, hy, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = harpGrad;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  // Diagonal Copper Bass Strings (Left-to-Center Overstrung Fan)
  const bassCount = 26;
  for (let i = 0; i < bassCount; i++) {
    const t = i / (bassCount - 1);
    const xBottom = kx + 10 + t * (kw * 0.38);
    const xTop = sx + 22 + t * (sw * 0.36);
    ctx.strokeStyle = isBright ? 'rgba(218, 165, 92, 0.85)' : 'rgba(214, 134, 72, 0.88)';
    ctx.lineWidth = 1.25 - t * 0.3;
    ctx.beginPath();
    ctx.moveTo(xBottom, ky - 10);
    ctx.lineTo(xTop, sy + 14);
    ctx.stroke();
  }

  // Treble Bright Steel Strings (Center-to-Right Fan)
  const trebleCount = 46;
  for (let i = 0; i < trebleCount; i++) {
    const t = i / (trebleCount - 1);
    const xBottom = kx + kw * 0.39 + t * (kw * 0.59);
    const xTop = sx + sw * 0.28 + t * (sw * 0.62);
    const yTop = sy + 14 + Math.pow(t, 1.35) * (ky - sy - 42);
    ctx.strokeStyle = isBright ? 'rgba(241, 247, 255, 0.78)' : 'rgba(212, 224, 236, 0.65)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(xBottom, ky - 10);
    ctx.lineTo(xTop, yTop);
    ctx.stroke();
  }

  // Cast-iron Gold Tuning Pin Bar across hammer line
  ctx.fillStyle = harpGrad;
  ctx.fillRect(kx - 4, ky - 24, kw + 8, 9);

  // Felt Damper Strip (Crimson red for Concert Grand, Cool Sapphire-Slate for Bright Pop)
  ctx.fillStyle = isBright ? '#3b82f6' : '#9f1d28';
  ctx.fillRect(kx, ky - 15, kw, 5);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(kx, ky - 15, kw, 1.2);

  // Open Folded Lid Edge on Far Left Edge
  ctx.fillStyle = isBright ? 'rgba(248, 250, 252, 0.92)' : 'rgba(18, 20, 24, 0.94)';
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx + 20, sy);
  ctx.lineTo(sx + 13, ky);
  ctx.lineTo(sx, ky);
  ctx.closePath();
  ctx.fill();

  // Diagonal Studio Gloss Sheen Across Body
  const gloss = ctx.createLinearGradient(sx, sy, sx + sw * 0.7, ky);
  gloss.addColorStop(0, 'rgba(255,255,255,0.12)');
  gloss.addColorStop(0.35, 'rgba(255,255,255,0.02)');
  gloss.addColorStop(0.55, 'rgba(255,255,255,0.09)');
  gloss.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gloss;
  ctx.fillRect(sx, sy, sw, ky - sy);
  ctx.restore();

  // Fallboard Name Plate & Keybed Rim
  drawRoundedRectPath(ctx, kx - 4, ky - 11, kw + 8, 9, 2);
  ctx.fillStyle = isBright ? '#d8e0e8' : '#14171c';
  ctx.fill();

  // Cheek block nameplate crisp centered inside fallboard bevel
  ctx.save();
  ctx.fillStyle = isBright ? '#334155' : '#d4a359';
  ctx.font = '700 8px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(isBright ? 'STUDIO C7 GRAND' : 'STEINWAY CONCERT D', kx + kw * 0.5, ky - 6.5);
  ctx.restore();
}

function drawSoftFeltUprightStatic(ctx: CanvasRenderingContext2D, m: InstrumentLayoutMetrics) {
  const { stageX: sx, stageY: sy, stageW: sw, stageH: sh, keyboardX: kx, keyboardY: ky, keyboardW: kw, keyboardH: kh } = m;

  // Outer Walnut Upright Cabinet
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  drawRoundedRectPath(ctx, sx, sy, sw, sh, 8);
  const walnutGrad = ctx.createLinearGradient(sx, sy, sx + sw, sy + sh);
  walnutGrad.addColorStop(0, '#5a3a26');
  walnutGrad.addColorStop(0.5, '#472d1d');
  walnutGrad.addColorStop(1, '#352014');
  ctx.fillStyle = walnutGrad;
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = 'rgba(229, 184, 123, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Subtle horizontal walnut wood-grain lines
  ctx.save();
  drawRoundedRectPath(ctx, sx + 2, sy + 2, sw - 4, sh - 4, 6);
  ctx.clip();
  ctx.strokeStyle = 'rgba(26, 14, 7, 0.35)';
  ctx.lineWidth = 1;
  for (let y = sy + 6; y < sy + sh; y += 5) {
    ctx.beginPath();
    ctx.moveTo(sx, y);
    ctx.bezierCurveTo(
      sx + sw * 0.3,
      y + Math.sin(y * 0.2) * 2.5,
      sx + sw * 0.7,
      y - Math.cos(y * 0.15) * 2.5,
      sx + sw,
      y
    );
    ctx.stroke();
  }

  // Recessed Upright String Chamber
  const chX = kx - 2;
  const chY = sy + 14;
  const chW = kw + 4;
  const chH = ky - chY - 6;
  drawRoundedRectPath(ctx, chX, chY, chW, chH, 4);
  ctx.fillStyle = '#241811';
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Upright Acoustic Strings (angled copper bass crossing steel treble)
  for (let i = 0; i < 58; i++) {
    const t = i / 57;
    const x1 = chX + 12 + t * (chW - 24);
    const x2 = x1 + (t < 0.38 ? 28 : -14);
    ctx.strokeStyle = t < 0.38 ? 'rgba(202, 128, 66, 0.78)' : 'rgba(212, 220, 228, 0.56)';
    ctx.lineWidth = t < 0.38 ? 1.2 : 0.85;
    ctx.beginPath();
    ctx.moveTo(x1, chY + 4);
    ctx.lineTo(x2, chY + chH - 4);
    ctx.stroke();
  }

  // Visible Soft Grey Felt Mute Rail Across Strings!
  const feltY = chY + chH * 0.54;
  const feltH = Math.max(12, chH * 0.24);
  ctx.fillStyle = '#737980';
  ctx.fillRect(chX + 6, feltY, chW - 12, feltH);
  // Wool felt weave texture
  ctx.strokeStyle = 'rgba(235, 240, 245, 0.16)';
  ctx.lineWidth = 1;
  for (let fx = chX + 10; fx < chX + chW - 10; fx += 6) {
    ctx.beginPath();
    ctx.moveTo(fx, feltY + 1);
    ctx.lineTo(fx + 3, feltY + feltH - 1);
    ctx.stroke();
  }
  // Brass Mute Rail Brackets
  ctx.fillStyle = '#c49a52';
  for (const bxFrac of [0.06, 0.5, 0.94]) {
    ctx.fillRect(chX + chW * bxFrac - 5, feltY - 3, 10, feltH + 6);
  }

  // Warm Amber Studio Lamp Overhead Radial Glow
  const lampGlow = ctx.createRadialGradient(
    sx + sw * 0.52,
    sy + sh * 0.16,
    12,
    sx + sw * 0.52,
    sy + sh * 0.34,
    sw * 0.52
  );
  lampGlow.addColorStop(0, 'rgba(255, 206, 128, 0.28)');
  lampGlow.addColorStop(0.5, 'rgba(240, 165, 76, 0.11)');
  lampGlow.addColorStop(1, 'rgba(240, 165, 76, 0)');
  ctx.fillStyle = lampGlow;
  ctx.fillRect(sx, sy, sw, ky - sy);
  ctx.restore();

  // Soft Felt Fallboard Label crisp above felt keybed strip
  ctx.fillStyle = '#241811';
  ctx.fillRect(kx - 2, ky - 12, kw + 4, 10);
  ctx.fillStyle = '#e5c99b';
  ctx.font = '700 8px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FELT RAIL UPRIGHT · WARM WALNUT', kx + kw * 0.5, ky - 7);
}

function drawClassicRhodesStatic(ctx: CanvasRenderingContext2D, m: InstrumentLayoutMetrics) {
  const { stageX: sx, stageY: sy, stageW: sw, stageH: sh, keyboardX: kx, keyboardY: ky, keyboardW: kw } = m;

  // Vintage Black Tolex Body
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  drawRoundedRectPath(ctx, sx, sy, sw, sh, 10);
  ctx.fillStyle = '#17191c';
  ctx.fill();
  ctx.restore();

  // Tolex leatherette subtle grain dots
  ctx.save();
  drawRoundedRectPath(ctx, sx + 2, sy + 2, sw - 4, sh - 4, 8);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let gx = sx + 8; gx < sx + sw - 6; gx += 9) {
    for (let gy = sy + 8; gy < ky - 4; gy += 9) {
      if ((gx + gy) % 18 === 0) {
        ctx.fillRect(gx, gy, 2, 2);
      }
    }
  }

  // Molded Tolex Rear Top Hood
  const hoodH = Math.max(26, (ky - sy) * 0.48);
  const hoodGrad = ctx.createLinearGradient(sx, sy, sx, sy + hoodH);
  hoodGrad.addColorStop(0, '#272b30');
  hoodGrad.addColorStop(0.7, '#1d2024');
  hoodGrad.addColorStop(1, '#121417');
  drawRoundedRectPath(ctx, sx + 12, sy + 10, sw - 24, hoodH, 12);
  ctx.fillStyle = hoodGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Brushed Aluminum Control Nameplate Strip
  const plateY = sy + hoodH + 14;
  const plateH = Math.max(28, ky - plateY - 6);
  const alumGrad = ctx.createLinearGradient(sx, plateY, sx + sw, plateY + plateH);
  alumGrad.addColorStop(0, '#9aa4af');
  alumGrad.addColorStop(0.35, '#cfd6dd');
  alumGrad.addColorStop(0.65, '#aeb8c2');
  alumGrad.addColorStop(1, '#7f8994');
  ctx.fillStyle = alumGrad;
  ctx.fillRect(kx - 2, plateY, kw + 4, plateH);

  // Horizontal Brushed Aluminum Hairlines
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 0.7;
  for (let y = plateY + 3; y < plateY + plateH; y += 3) {
    ctx.beginPath();
    ctx.moveTo(kx, y);
    ctx.lineTo(kx + kw, y);
    ctx.stroke();
  }

  // Black Anodized Center Name Escutcheon Strip
  ctx.fillStyle = '#141619';
  ctx.fillRect(kx + kw * 0.24, plateY + 5, kw * 0.52, plateH - 10);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('RHODES · MARK I STAGE 73', kx + kw * 0.5, plateY + plateH * 0.5);

  // Chrome Bass Boost & Vibrato Knobs (left side of brushed rail, centered with clear label room)
  const knobY = plateY + Math.max(12, plateH * 0.36);
  drawRotaryHardwareKnob(ctx, kx + 34, knobY, 8, -1.9, 'VOL', 'chrome');
  drawRotaryHardwareKnob(ctx, kx + 70, knobY, 8, -0.7, 'BASS', 'chrome');
  drawRotaryHardwareKnob(ctx, kx + 106, knobY, 8, -1.1, 'VIB', 'chrome');

  // Warm Faceted Ruby-Red Jewel Power Light (right side of brushed rail)
  const jewelX = kx + kw - 34;
  const jewelGlow = ctx.createRadialGradient(jewelX, knobY, 1, jewelX, knobY, 14);
  jewelGlow.addColorStop(0, 'rgba(255, 72, 72, 0.95)');
  jewelGlow.addColorStop(0.45, 'rgba(220, 38, 38, 0.45)');
  jewelGlow.addColorStop(1, 'rgba(220, 38, 38, 0)');
  ctx.fillStyle = jewelGlow;
  ctx.beginPath();
  ctx.arc(jewelX, knobY, 14, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(jewelX, knobY, 5.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fecaca';
  ctx.beginPath();
  ctx.arc(jewelX - 1.4, knobY - 1.4, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Brushed Chrome Tolex Corner Brackets
  ctx.fillStyle = '#b4bec7';
  const cSize = 14;
  ctx.fillRect(sx, sy, cSize, 4);
  ctx.fillRect(sx, sy, 4, cSize);
  ctx.fillRect(sx + sw - cSize, sy, cSize, 4);
  ctx.fillRect(sx + sw - 4, sy, 4, cSize);
  ctx.restore();
}

function drawWurlitzerStatic(ctx: CanvasRenderingContext2D, m: InstrumentLayoutMetrics) {
  const { stageX: sx, stageY: sy, stageW: sw, stageH: sh, keyboardX: kx, keyboardY: ky, keyboardW: kw } = m;

  // Dark Charcoal Molded Lower Skirt
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  drawRoundedRectPath(ctx, sx, sy, sw, sh, 12);
  ctx.fillStyle = '#202327';
  ctx.fill();
  ctx.restore();

  // Retro Warm-Beige / Cream Molded Top Lid Casing
  const lidH = Math.max(48, ky - sy - 14);
  const lidGrad = ctx.createLinearGradient(sx, sy, sx, sy + lidH);
  lidGrad.addColorStop(0, '#d8ceb9');
  lidGrad.addColorStop(0.55, '#c6baa2');
  lidGrad.addColorStop(1, '#aea187');
  drawRoundedRectPath(ctx, sx + 10, sy + 8, sw - 20, lidH, 10);
  ctx.fillStyle = lidGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Dual Silver Perforated Speaker Grilles on Left & Right Edges
  const grilleW = Math.round(Math.max(84, sw * 0.2));
  const grilleH = Math.round(lidH * 0.56);
  const grilleY = sy + 14;
  for (const gx of [sx + 24, sx + sw - 24 - grilleW]) {
    drawRoundedRectPath(ctx, gx, grilleY, grilleW, grilleH, 6);
    ctx.fillStyle = '#26292d';
    ctx.fill();
    ctx.strokeStyle = '#9aa3ac';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Crisp perforated silver mesh dots
    ctx.fillStyle = 'rgba(218, 224, 232, 0.6)';
    for (let dx = gx + 7; dx < gx + grilleW - 5; dx += 6) {
      for (let dy = grilleY + 6; dy < grilleY + grilleH - 5; dy += 6) {
        ctx.fillRect(dx, dy, 2, 2);
      }
    }
  }

  // Center Nameplate & Dark Charcoal Control Rail Above Keys
  const railY = sy + lidH - 24;
  ctx.fillStyle = '#1b1d21';
  ctx.fillRect(kx - 2, railY, kw + 4, 26);
  ctx.fillStyle = '#e5dcc8';
  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('WURLITZER · 200A ELECTRONIC PIANO', kx + kw * 0.5, railY + 13);

  // Tactile Vibrato / Volume Knobs on Left Front Rail with clean right-side labels
  drawRotaryHardwareKnob(ctx, kx + 28, railY + 13, 7.5, -1.6, '', 'chrome');
  drawRotaryHardwareKnob(ctx, kx + 82, railY + 13, 7.5, -0.8, '', 'chrome');
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 7.5px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('VOL', kx + 40, railY + 13);
  ctx.fillText('VIB', kx + 94, railY + 13);

  // Amber Rocker Power Tab
  ctx.fillStyle = '#d97706';
  ctx.fillRect(kx + kw - 48, railY + 8, 16, 10);
}

function drawFmDx7Static(ctx: CanvasRenderingContext2D, m: InstrumentLayoutMetrics) {
  const { stageX: sx, stageY: sy, stageW: sw, stageH: sh, keyboardX: kx, keyboardY: ky, keyboardW: kw } = m;
  const preset = getPianoKeysPresetBySkin('fm_dx7');

  // 1980s Dark Charcoal-Brown Synth Chassis
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  drawRoundedRectPath(ctx, sx, sy, sw, sh, 8);
  const dxGrad = ctx.createLinearGradient(sx, sy, sx, sy + sh);
  dxGrad.addColorStop(0, '#332824');
  dxGrad.addColorStop(0.55, '#261d1a');
  dxGrad.addColorStop(1, '#1a1412');
  ctx.fillStyle = dxGrad;
  ctx.fill();
  ctx.restore();

  // Left Pitch & Mod Wheel Cheek Block
  const wheelBoxX = sx + 14;
  const wheelBoxY = ky + 10;
  for (let w = 0; w < 2; w++) {
    const wx = wheelBoxX + w * 22;
    drawRoundedRectPath(ctx, wx, wheelBoxY, 14, 62, 3);
    ctx.fillStyle = '#0d0f11';
    ctx.fill();
    drawRoundedRectPath(ctx, wx + 2, wheelBoxY + 18, 10, 26, 2);
    ctx.fillStyle = '#2d3338';
    ctx.fill();
    // Subtle center detent ridge
    ctx.fillStyle = '#57d99f';
    ctx.fillRect(wx + 3, wheelBoxY + 30, 8, 2);
  }

  // Iconic Thin Teal/Bronze Accent Rule Across Top Panel
  const panelH = ky - sy - 14;
  ctx.fillStyle = '#57d99f';
  ctx.fillRect(sx + 14, sy + 12, sw - 28, 2);
  ctx.fillStyle = '#a86b42';
  ctx.fillRect(sx + 14, sy + 16, sw - 28, 1.5);

  // Retro Backlit Green LCD Screen (Top Center-Left)
  const lcdW = Math.round(Math.min(280, sw * 0.3));
  const lcdH = Math.round(Math.max(30, panelH * 0.56));
  const lcdX = kx + kw * 0.34;
  const lcdY = sy + 24;
  drawRoundedRectPath(ctx, lcdX - 3, lcdY - 3, lcdW + 6, lcdH + 6, 4);
  ctx.fillStyle = '#0e1310';
  ctx.fill();

  drawRoundedRectPath(ctx, lcdX, lcdY, lcdW, lcdH, 2);
  const lcdGrad = ctx.createLinearGradient(lcdX, lcdY, lcdX, lcdY + lcdH);
  lcdGrad.addColorStop(0, '#22492a');
  lcdGrad.addColorStop(1, '#17361d');
  ctx.fillStyle = lcdGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(124, 245, 155, 0.3)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // LCD Matrix Patch Text
  ctx.fillStyle = '#8ef9a9';
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`01 ${preset.lcdPatchName}`, lcdX + 10, lcdY + 6);
  ctx.fillStyle = 'rgba(142, 249, 169, 0.72)';
  ctx.font = '600 8px "JetBrains Mono", monospace';
  ctx.fillText('FM 6-OP · B8:P5 · POLY', lcdX + 10, lcdY + Math.max(20, lcdH - 14));

  // Thin Mint-Green / Teal Membrane Switch Matrix (1..16 x 2 rows)
  const btnCols = 12;
  const btnRows = 2;
  const btnStartX = lcdX + lcdW + 18;
  const btnAreaW = Math.max(120, kx + kw - btnStartX - 10);
  const btnGap = 4;
  const btnW = Math.max(10, (btnAreaW - btnGap * (btnCols - 1)) / btnCols);
  const btnH = Math.max(10, (lcdH - 6) / btnRows);

  for (let r = 0; r < btnRows; r++) {
    for (let c = 0; c < btnCols; c++) {
      const bx = btnStartX + c * (btnW + btnGap);
      const by = lcdY + r * (btnH + 4);
      const isActiveMembrane = r === 0 && c === 0;
      drawRoundedRectPath(ctx, bx, by, btnW, btnH, 2);
      ctx.fillStyle = isActiveMembrane ? '#57d99f' : '#2f7a5b';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  }

  // Left Data Slider & Teal Edit Buttons
  const sliderTrackX = kx + 14;
  ctx.fillStyle = '#110e0d';
  ctx.fillRect(sliderTrackX, lcdY + 8, Math.max(60, lcdX - sliderTrackX - 24), 6);
  ctx.fillStyle = '#57d99f';
  ctx.fillRect(sliderTrackX + 26, lcdY + 4, 10, 14);
  ctx.fillStyle = '#d6c6ba';
  ctx.font = '700 8px "JetBrains Mono", monospace';
  ctx.fillText('DX7 · DIGITAL FM', sliderTrackX, lcdY + 24);
}

function drawClavinetStatic(ctx: CanvasRenderingContext2D, m: InstrumentLayoutMetrics) {
  const { stageX: sx, stageY: sy, stageW: sw, stageH: sh, keyboardX: kx, keyboardY: ky, keyboardW: kw } = m;

  // Compact Vintage Walnut Wood & Black Funk Case
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  drawRoundedRectPath(ctx, sx, sy, sw, sh, 6);
  const woodGrad = ctx.createLinearGradient(sx, sy, sx + sw, sy + sh);
  woodGrad.addColorStop(0, '#6a4429');
  woodGrad.addColorStop(0.5, '#54341e');
  woodGrad.addColorStop(1, '#3f2514');
  ctx.fillStyle = woodGrad;
  ctx.fill();
  ctx.restore();

  // Black Anodized Top Deck Plate
  const lidH = Math.max(36, ky - sy - 14);
  drawRoundedRectPath(ctx, kx - 4, sy + 10, kw + 4, lidH, 4);
  ctx.fillStyle = '#181a1d';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Metallic Heat/String Louver Grooves across Top Deck
  ctx.fillStyle = '#2b3036';
  for (let vx = kx + 18; vx < kx + kw - 24; vx += 18) {
    ctx.fillRect(vx, sy + 18, 10, lidH - 28);
  }
  // Amber/Gold D6 Badge aligned left clear of right-side Sustain indicator
  ctx.fillStyle = '#eab308';
  ctx.font = '700 9px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('CLAVINET D6 · FUNK PICKUP', kx + 14, ky - 11);

  // Tactile Vintage Rocker Switches on Left Cheek Block!
  const cheekX = sx + 12;
  const cheekW = Math.max(48, kx - sx - 20);
  const switchLabels = ['BRIL', 'TREB', 'MED', 'SOFT', 'A/B', 'MUTE'];
  const switchStartY = sy + 18;
  const switchStepY = Math.min(26, (sh - 34) / switchLabels.length);

  switchLabels.forEach((lbl, idx) => {
    const syPos = switchStartY + idx * switchStepY;
    const isAmber = idx >= 4;
    const isActive = idx === 0 || idx === 1 || idx === 4;
    drawRoundedRectPath(ctx, cheekX, syPos, Math.min(26, cheekW * 0.48), Math.max(12, switchStepY - 6), 2);
    ctx.fillStyle = isAmber ? (isActive ? '#d97706' : '#78350f') : isActive ? '#e5e7eb' : '#9ca3af';
    ctx.fill();
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Rocker shadow split line
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(cheekX + 2, syPos + Math.max(4, (switchStepY - 6) * 0.45), Math.min(22, cheekW * 0.4), 2);

    ctx.fillStyle = 'rgba(243, 232, 212, 0.82)';
    ctx.font = '700 7.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl, cheekX + Math.min(30, cheekW * 0.54), syPos + Math.max(6, (switchStepY - 6) * 0.5));
  });
}

export function renderStaticInstrumentBodyToCanvas(
  canvas: HTMLCanvasElement,
  skinId: PianoKeySkinId,
  width: number,
  height: number,
  dpr: number
): InstrumentLayoutMetrics {
  const safeW = Math.max(320, Math.floor(width));
  const safeH = Math.max(165, Math.floor(height));
  const safeDpr = Math.max(1, Math.min(3, dpr || 1));

  canvas.width = Math.round(safeW * safeDpr);
  canvas.height = Math.round(safeH * safeDpr);

  const ctx = canvas.getContext('2d');
  const metrics = computeInstrumentStageMetrics(skinId, safeW, safeH);
  if (!ctx) return metrics;

  ctx.save();
  ctx.scale(safeDpr, safeDpr);
  ctx.clearRect(0, 0, safeW, safeH);

  // Subtle ambient vignette stage floor
  const bg = ctx.createRadialGradient(
    safeW * 0.5,
    safeH * 0.45,
    40,
    safeW * 0.5,
    safeH * 0.5,
    Math.max(safeW, safeH) * 0.72
  );
  bg.addColorStop(0, 'rgba(30, 36, 33, 0.48)');
  bg.addColorStop(1, 'rgba(10, 12, 11, 0.92)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, safeW, safeH);

  switch (skinId) {
    case 'concert_grand':
      drawGrandPianoStatic(ctx, metrics, 'concert_grand');
      break;
    case 'bright_pop':
      drawGrandPianoStatic(ctx, metrics, 'bright_pop');
      break;
    case 'soft_felt':
      drawSoftFeltUprightStatic(ctx, metrics);
      break;
    case 'classic_rhodes':
      drawClassicRhodesStatic(ctx, metrics);
      break;
    case 'wurlitzer':
      drawWurlitzerStatic(ctx, metrics);
      break;
    case 'fm_dx7':
      drawFmDx7Static(ctx, metrics);
      break;
    case 'clavinet':
      drawClavinetStatic(ctx, metrics);
      break;
  }

  // Keybed Recessed Housing Frame (crimson red felt strip above keys on grands/uprights)
  ctx.fillStyle = '#070809';
  ctx.fillRect(metrics.keyboardX - 2, metrics.keyboardY - 2, metrics.keyboardW + 4, metrics.keyboardH + 4);
  if (skinId === 'concert_grand' || skinId === 'bright_pop' || skinId === 'soft_felt') {
    ctx.fillStyle = skinId === 'bright_pop' ? '#1e40af' : '#88131d';
    ctx.fillRect(metrics.keyboardX, metrics.keyboardY - 2, metrics.keyboardW, 3);
  }

  ctx.restore();
  return metrics;
}

export function renderDynamicKeyboardAndShimmer(
  ctx: CanvasRenderingContext2D,
  staticBgCanvas: HTMLCanvasElement,
  skinId: PianoKeySkinId,
  width: number,
  height: number,
  metrics: InstrumentLayoutMetrics,
  layout: PianoKeyboardLayout,
  activeNotes: Map<number, ActiveStageNoteVisual>,
  sustainPedalHeld: boolean,
  accentHex: string,
  showQwertyLabels: boolean,
  timeMs: number
) {
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(staticBgCanvas, 0, 0, width, height);

  const isCreamVintage = skinId === 'classic_rhodes' || skinId === 'wurlitzer';
  const showStringsShimmer =
    skinId === 'concert_grand' ||
    skinId === 'bright_pop' ||
    skinId === 'soft_felt';

  // 1. Real-Time Hammer / String / Tine Shimmer when notes are active
  if (activeNotes.size > 0) {
    const pulse = 0.72 + 0.28 * Math.sin(timeMs * 0.045);
    ctx.save();
    activeNotes.forEach((info, midi) => {
      const keyGeom = layout.allKeysByMidi.get(midi);
      if (!keyGeom) return;
      const cx = keyGeom.x + keyGeom.width * 0.5;
      const velAlpha = Math.max(0.28, Math.min(1, info.velocity / 127));

      if (showStringsShimmer) {
        // Vertical / Slightly Angled String Vibration & Damper Lift Flash
        const topY = metrics.stringZoneTopY + 12;
        const botY = metrics.keyboardY - 12;
        ctx.strokeStyle =
          skinId === 'bright_pop'
            ? `rgba(125, 211, 252, ${0.42 * velAlpha * pulse})`
            : `rgba(244, 198, 114, ${0.48 * velAlpha * pulse})`;
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.moveTo(cx, botY);
        ctx.lineTo(cx - (cx - metrics.keyboardX) * 0.14, topY);
        ctx.stroke();

        // Subtle hammer strike glow on damper line
        ctx.fillStyle = `rgba(255, 224, 156, ${0.55 * velAlpha * pulse})`;
        ctx.beginPath();
        ctx.arc(cx, botY - 5, 4.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Subtle tine/pickup contact glow shimmer right above key rail
        ctx.fillStyle = `${accentHex}55`;
        ctx.fillRect(cx - 8, metrics.keyboardY - 8, 16, 4);
      }
    });
    ctx.restore();
  }

  // 2. White Keys (with depressed downward depth & inner contact shadow)
  for (let i = 0; i < layout.whiteKeys.length; i++) {
    const k = layout.whiteKeys[i];
    const active = activeNotes.get(k.midi);
    const depressed = Boolean(active);
    const pressOffsetY = depressed ? 3 : 0;

    // White key recessed slot when depressed
    if (depressed) {
      ctx.fillStyle = '#0c0e11';
      ctx.fillRect(k.x + 0.5, k.y, k.width - 1, k.height);
    }

    const baseFill = depressed
      ? isCreamVintage
        ? '#d9cdb3'
        : '#d7e0dc'
      : isCreamVintage
      ? '#f1ead8'
      : '#f4f6f5';

    const keyY = k.y + pressOffsetY;
    const keyH = k.height - pressOffsetY;

    ctx.fillStyle = baseFill;
    ctx.fillRect(k.x + 0.75, keyY, k.width - 1.5, keyH - 1);

    // Subtle key lip bevel at bottom
    ctx.fillStyle = depressed ? 'rgba(0,0,0,0.28)' : 'rgba(0,0,0,0.16)';
    ctx.fillRect(k.x + 0.75, keyY + keyH - 5, k.width - 1.5, 4);

    // Side shadow when pressed (left/right adjacent wall shadow)
    if (depressed) {
      ctx.fillStyle = 'rgba(0,0,0,0.24)';
      ctx.fillRect(k.x + 0.75, keyY, 2.2, keyH - 5);
      ctx.fillRect(k.x + k.width - 2.95, keyY, 2.2, keyH - 5);

      // Theme-colored subtle contact glow at top keybed & lower touch point
      ctx.fillStyle = accentHex;
      ctx.globalAlpha = active?.sustained ? 0.45 : 0.78;
      ctx.fillRect(k.x + 1.5, keyY + 1, k.width - 3, 4);
      ctx.globalAlpha = 0.16;
      ctx.fillRect(k.x + 1, keyY + 5, k.width - 2, keyH - 10);
      ctx.globalAlpha = 1;
    }

    // Subtle C-note label & optional QWERTY keycap label
    const isC = k.midi % 12 === 0;
    if (showQwertyLabels && k.qwertyLabel) {
      ctx.fillStyle = depressed ? '#0f1714' : '#33413b';
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(k.qwertyLabel, k.x + k.width * 0.5, keyY + keyH - 7);
    } else if (isC) {
      ctx.fillStyle = depressed ? '#14532d' : 'rgba(64, 76, 70, 0.72)';
      ctx.font = '700 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(k.noteName, k.x + k.width * 0.5, keyY + keyH - 7);
    }
  }

  // 3. Black Keys (layered cleanly above white keys with 3D bevels)
  for (let i = 0; i < layout.blackKeys.length; i++) {
    const k = layout.blackKeys[i];
    const active = activeNotes.get(k.midi);
    const depressed = Boolean(active);
    const pressOffsetY = depressed ? 2.5 : 0;
    const keyY = k.y + pressOffsetY;
    const keyH = k.height - pressOffsetY;

    // Drop shadow cast onto white keys below
    if (!depressed) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.fillRect(k.x - 1, keyY + 2, k.width + 2, keyH + 2.5);
    }

    drawRoundedRectPath(ctx, k.x, keyY, k.width, keyH, 2.5);
    ctx.fillStyle = depressed ? '#2a322e' : '#121518';
    ctx.fill();

    // Specular ebony key-top chamfer
    ctx.fillStyle = depressed ? accentHex : 'rgba(255, 255, 255, 0.14)';
    ctx.globalAlpha = depressed ? (active?.sustained ? 0.55 : 0.85) : 1;
    ctx.fillRect(k.x + 2, keyY + 2, Math.max(2, k.width - 4), keyH - 9);
    ctx.globalAlpha = 1;

    // Front black key lip slope
    ctx.fillStyle = depressed ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.08)';
    ctx.fillRect(k.x + 1.5, keyY + keyH - 6, Math.max(2, k.width - 3), 4);

    if (showQwertyLabels && k.qwertyLabel) {
      ctx.fillStyle = depressed ? '#0c110f' : '#d1ddd7';
      ctx.font = '700 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(k.qwertyLabel, k.x + k.width * 0.5, keyY + keyH - 8);
    }
  }

  // 4. Subtle Sustain Pedal indicator badge on bottom-right keybed edge if held
  if (sustainPedalHeld) {
    ctx.save();
    ctx.fillStyle = 'rgba(14, 20, 17, 0.86)';
    drawRoundedRectPath(ctx, metrics.keyboardX + metrics.keyboardW - 86, metrics.keyboardY - 22, 82, 16, 4);
    ctx.fill();
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = accentHex;
    ctx.font = '700 8.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SUSTAIN ON', metrics.keyboardX + metrics.keyboardW - 45, metrics.keyboardY - 14);
    ctx.restore();
  }
}
