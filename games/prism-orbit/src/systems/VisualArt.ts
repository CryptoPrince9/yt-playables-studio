import Phaser from 'phaser';

/**
 * Refractive Celestial Observatory palette for Prism Orbit.
 * All primary foreground accents exceed WCAG AA contrast against bgDeep (#070B18).
 */
export const PALETTE = {
  bgDeep: 0x070b18,
  bgMid: 0x101935,
  cyan: 0x2cf6ff,
  cyanHex: '#2CF6FF',
  amber: 0xffb830,
  amberHex: '#FFB830',
  violet: 0x9b5cff,
  violetHex: '#9B5CFF',
  gold: 0xffe066,
  goldHex: '#FFE066',
  danger: 0xff4d6d,
  dangerHex: '#FF4D6D',
  white: 0xf4f7ff,
  whiteHex: '#F4F7FF',
  textMuted: '#9FB3D8',
  panelBg: 0x0e1730,
  panelBorder: 0x2d4678,
} as const;

export const TEXTURE_KEYS = {
  core: 'tex_core',
  satCyan: 'tex_sat_cyan',
  satAmber: 'tex_sat_amber',
  moteCyan: 'tex_mote_cyan',
  moteAmber: 'tex_mote_amber',
  hazardCyan: 'tex_haz_cyan',
  hazardAmber: 'tex_haz_amber',
  hazardVoid: 'tex_haz_void',
  spark: 'tex_spark',
  shield: 'tex_shield',
} as const;

interface Point {
  x: number;
  y: number;
}

function createCanvasTexture(
  scene: Phaser.Scene,
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): void {
  if (scene.textures.exists(key)) return;
  const canvasTex = scene.textures.createCanvas(key, width, height);
  if (!canvasTex) return;
  const ctx = canvasTex.getContext();
  ctx.clearRect(0, 0, width, height);
  ctx.save();
  draw(ctx, width, height);
  ctx.restore();
  canvasTex.refresh();
}

function tracePoly(ctx: CanvasRenderingContext2D, pts: readonly Point[]): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
}

function regularPoly(
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  rotationRad = 0
): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rotationRad + (i * Math.PI * 2) / sides;
    pts.push({ x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius });
  }
  return pts;
}

function starPoly(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points: number,
  rotationRad = -Math.PI / 2
): Point[] {
  const pts: Point[] = [];
  const total = points * 2;
  for (let i = 0; i < total; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = rotationRad + (i * Math.PI) / points;
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return pts;
}

function drawSpecularFlare(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  armLen: number,
  waist: number,
  color: string,
  alpha = 0.95
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  const pts = starPoly(cx, cy, armLen, waist, 4, 0);
  tracePoly(ctx, pts);
  ctx.fill();
  ctx.restore();
}

function drawPrismCore(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cx = w / 2;
  const cy = h / 2;

  // Ambient refractive celestial aura
  const aura = ctx.createRadialGradient(cx, cy, 8, cx, cy, 62);
  aura.addColorStop(0, 'rgba(244, 247, 255, 0.55)');
  aura.addColorStop(0.32, 'rgba(44, 246, 255, 0.34)');
  aura.addColorStop(0.62, 'rgba(155, 92, 255, 0.24)');
  aura.addColorStop(0.84, 'rgba(255, 184, 48, 0.08)');
  aura.addColorStop(1, 'rgba(7, 11, 24, 0)');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, w, h);

  // Precision astrolabe outer filigree ring
  ctx.save();
  ctx.strokeStyle = 'rgba(244, 247, 255, 0.36)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.arc(cx, cy, 55, 0, Math.PI * 2);
  ctx.stroke();

  // Inner dashed celestial degree ring
  ctx.setLineDash([4, 5]);
  ctx.strokeStyle = 'rgba(44, 246, 255, 0.42)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(cx, cy, 48.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // 12 precision observatory compass ticks
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const isCardinal = i % 3 === 0;
    const r0 = isCardinal ? 47 : 51.5;
    const r1 = isCardinal ? 59.5 : 56.5;
    ctx.strokeStyle = isCardinal
      ? i % 6 === 0
        ? 'rgba(44, 246, 255, 0.92)'
        : 'rgba(255, 224, 102, 0.92)'
      : 'rgba(244, 247, 255, 0.45)';
    ctx.lineWidth = isCardinal ? 2 : 1.1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }
  ctx.restore();

  // Dark obsidian jewel bezel setting for crisp edge contrast
  const bezelPts = regularPoly(cx, cy, 42.5, 8, Math.PI / 8);
  tracePoly(ctx, bezelPts);
  ctx.fillStyle = '#070B18';
  ctx.fill();
  ctx.strokeStyle = 'rgba(155, 92, 255, 0.65)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // 8 individually shaded refractive dispersion facets
  const outerOct = regularPoly(cx, cy, 39.5, 8, Math.PI / 8);
  const innerOct = regularPoly(cx, cy, 18.5, 8, Math.PI / 8);
  const facetStops: ReadonlyArray<readonly [string, string]> = [
    ['#FFE89E', '#FFB830'], // bottom-right warm solar
    ['#FFB830', '#C45BFF'], // lower dispersion transition
    ['#9B5CFF', '#4E2A9E'], // deep amethyst
    ['#687BFF', '#1888BA'], // indigo-cerulean
    ['#A6FCFF', '#2CF6FF'], // bright electric cyan
    ['#F4F7FF', '#7AF8FF'], // top-left ice specular
    ['#FFFFFF', '#FFE68C'], // top crown gold-white
    ['#8CFBFF', '#2CF6FF'], // upper-right cyan glint
  ];

  for (let i = 0; i < 8; i++) {
    const next = (i + 1) % 8;
    const quad = [outerOct[i], outerOct[next], innerOct[next], innerOct[i]];
    const grad = ctx.createLinearGradient(
      outerOct[i].x,
      outerOct[i].y,
      innerOct[next].x,
      innerOct[next].y
    );
    grad.addColorStop(0, facetStops[i][0]);
    grad.addColorStop(1, facetStops[i][1]);

    tracePoly(ctx, quad);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = 'rgba(244, 247, 255, 0.52)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Crisp outer gem rim highlight
  tracePoly(ctx, outerOct);
  ctx.strokeStyle = 'rgba(244, 247, 255, 0.88)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Inner prismatic crown table
  const crownGrad = ctx.createRadialGradient(cx - 4, cy - 4, 2, cx, cy, 20);
  crownGrad.addColorStop(0, '#FFFFFF');
  crownGrad.addColorStop(0.42, '#E2FDFF');
  crownGrad.addColorStop(0.76, '#84ECFF');
  crownGrad.addColorStop(1, '#B388FF');
  tracePoly(ctx, innerOct);
  ctx.fillStyle = crownGrad;
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Internal crystal cut diamond lines
  ctx.strokeStyle = 'rgba(16, 25, 53, 0.25)';
  ctx.lineWidth = 1;
  const innerDiamond = regularPoly(cx, cy, 18.5, 4, 0);
  tracePoly(ctx, innerDiamond);
  ctx.stroke();

  // Blinding heart star flare
  drawSpecularFlare(ctx, cx, cy, 15, 3, '#FFFFFF', 0.96);
  drawSpecularFlare(ctx, cx, cy, 9, 2.2, '#FFE066', 0.55);
}

function drawSatelliteCyan(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cx = w / 2;
  const cy = h / 2;

  // Soft electric cyan bloom
  const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 31);
  glow.addColorStop(0, 'rgba(44, 246, 255, 0.52)');
  glow.addColorStop(0.55, 'rgba(44, 246, 255, 0.16)');
  glow.addColorStop(1, 'rgba(44, 246, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Acute Cyan Diamond silhouette (colorblind dual-coded shape for Inner Ring)
  const top: Point = { x: cx, y: 4 };
  const right: Point = { x: cx + 19, y: cy };
  const bottom: Point = { x: cx, y: h - 4 };
  const left: Point = { x: cx - 19, y: cy };
  const center: Point = { x: cx, y: cy };
  const outerDiamond = [top, right, bottom, left];

  // Crisp dark bezel for contrast against bright beams/rings
  tracePoly(ctx, outerDiamond);
  ctx.lineWidth = 4.5;
  ctx.lineJoin = 'miter';
  ctx.strokeStyle = '#070B18';
  ctx.stroke();

  // Four faceted crystal planes
  const planes: ReadonlyArray<{ pts: Point[]; c0: string; c1: string }> = [
    { pts: [top, left, center], c0: '#ECFEFF', c1: '#5DF8FF' },
    { pts: [top, right, center], c0: '#9EFCFF', c1: '#2CF6FF' },
    { pts: [left, bottom, center], c0: '#1BC7E0', c1: '#0D78A6' },
    { pts: [right, bottom, center], c0: '#149BC4', c1: '#0A4B78' },
  ];

  for (const p of planes) {
    const grad = ctx.createLinearGradient(p.pts[0].x, p.pts[0].y, p.pts[2].x, p.pts[2].y);
    grad.addColorStop(0, p.c0);
    grad.addColorStop(1, p.c1);
    tracePoly(ctx, p.pts);
    ctx.fillStyle = grad;
    ctx.fill();
  }

  // Facet ridge lines
  ctx.strokeStyle = 'rgba(244, 247, 255, 0.72)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.lineTo(bottom.x, bottom.y);
  ctx.moveTo(left.x, left.y);
  ctx.lineTo(right.x, right.y);
  ctx.stroke();

  // Luminous inner diamond core table
  const innerDiamond: Point[] = [
    { x: cx, y: 15 },
    { x: cx + 10, y: cy },
    { x: cx, y: h - 15 },
    { x: cx - 10, y: cy },
  ];
  const coreGrad = ctx.createRadialGradient(cx - 2, cy - 4, 1, cx, cy, 14);
  coreGrad.addColorStop(0, '#FFFFFF');
  coreGrad.addColorStop(0.55, '#B8FDFF');
  coreGrad.addColorStop(1, '#2CF6FF');
  tracePoly(ctx, innerDiamond);
  ctx.fillStyle = coreGrad;
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Crisp outer diamond rim highlight
  tracePoly(ctx, outerDiamond);
  ctx.strokeStyle = '#D8FEFF';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  drawSpecularFlare(ctx, cx, cy - 5, 7, 1.5, '#FFFFFF', 0.9);
}

function drawSatelliteAmber(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cx = w / 2;
  const cy = h / 2;

  // Warm golden corona glow
  const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 31);
  glow.addColorStop(0, 'rgba(255, 184, 48, 0.54)');
  glow.addColorStop(0.55, 'rgba(255, 184, 48, 0.16)');
  glow.addColorStop(1, 'rgba(255, 184, 48, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Bold Amber Hexagon silhouette (colorblind dual-coded shape for Outer Ring)
  const outerHex = regularPoly(cx, cy, 24.5, 6, 0);
  const innerHex = regularPoly(cx, cy, 13, 6, 0);

  // Dark bezel contrast border
  tracePoly(ctx, outerHex);
  ctx.lineWidth = 4.5;
  ctx.lineJoin = 'miter';
  ctx.strokeStyle = '#070B18';
  ctx.stroke();

  // 6 individually shaded solar-amber bevel facets
  const bevelColors: ReadonlyArray<readonly [string, string]> = [
    ['#FFD466', '#E58A00'], // right-lower
    ['#D97706', '#8C3B00'], // bottom
    ['#E58E17', '#A64B00'], // left-lower
    ['#FFE89E', '#FFB830'], // left-upper
    ['#FFF7D6', '#FFE066'], // top specular
    ['#FFE066', '#FFB830'], // right-upper
  ];

  for (let i = 0; i < 6; i++) {
    const next = (i + 1) % 6;
    const quad = [outerHex[i], outerHex[next], innerHex[next], innerHex[i]];
    const grad = ctx.createLinearGradient(
      outerHex[i].x,
      outerHex[i].y,
      innerHex[next].x,
      innerHex[next].y
    );
    grad.addColorStop(0, bevelColors[i][0]);
    grad.addColorStop(1, bevelColors[i][1]);
    tracePoly(ctx, quad);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 246, 214, 0.58)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Luminous inner hexagonal plate
  const plateGrad = ctx.createRadialGradient(cx - 2, cy - 3, 1, cx, cy, 14);
  plateGrad.addColorStop(0, '#FFFFFF');
  plateGrad.addColorStop(0.5, '#FFF0B3');
  plateGrad.addColorStop(1, '#FFB830');
  tracePoly(ctx, innerHex);
  ctx.fillStyle = plateGrad;
  ctx.fill();
  ctx.strokeStyle = '#FFF8DC';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Double-stroke outer bold hexagon rim
  tracePoly(ctx, outerHex);
  ctx.strokeStyle = '#FFE9A8';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  drawSpecularFlare(ctx, cx, cy, 6.5, 1.6, '#FFFFFF', 0.88);
}

function drawMoteCyan(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cx = w / 2;
  const cy = h / 2;

  const halo = ctx.createRadialGradient(cx, cy, 1, cx, cy, 19);
  halo.addColorStop(0, 'rgba(244, 247, 255, 0.92)');
  halo.addColorStop(0.35, 'rgba(44, 246, 255, 0.62)');
  halo.addColorStop(0.7, 'rgba(44, 246, 255, 0.16)');
  halo.addColorStop(1, 'rgba(44, 246, 255, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  // 4-point refractive diamond-star mote
  const star = starPoly(cx, cy, 14.5, 5.2, 4, -Math.PI / 2);
  const grad = ctx.createLinearGradient(cx - 10, cy - 12, cx + 10, cy + 12);
  grad.addColorStop(0, '#FFFFFF');
  grad.addColorStop(0.45, '#7EFCFF');
  grad.addColorStop(1, '#0EA5C6');
  tracePoly(ctx, star);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#F4F7FF';
  ctx.lineWidth = 1.15;
  ctx.stroke();

  // Crisp inner diamond heart
  const core = regularPoly(cx, cy, 4.8, 4, 0);
  tracePoly(ctx, core);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
}

function drawMoteAmber(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cx = w / 2;
  const cy = h / 2;

  const halo = ctx.createRadialGradient(cx, cy, 1, cx, cy, 19);
  halo.addColorStop(0, 'rgba(255, 250, 224, 0.92)');
  halo.addColorStop(0.38, 'rgba(255, 224, 102, 0.64)');
  halo.addColorStop(0.72, 'rgba(255, 184, 48, 0.18)');
  halo.addColorStop(1, 'rgba(255, 184, 48, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  // 6-pointed solar-hexagon starburst mote
  const star = starPoly(cx, cy, 13.8, 7.6, 6, 0);
  const grad = ctx.createLinearGradient(cx - 10, cy - 10, cx + 10, cy + 10);
  grad.addColorStop(0, '#FFFDF0');
  grad.addColorStop(0.45, '#FFE066');
  grad.addColorStop(1, '#E07B00');
  tracePoly(ctx, star);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#FFF6D6';
  ctx.lineWidth = 1.15;
  ctx.stroke();

  // Gleaming inner hexagonal core
  const core = regularPoly(cx, cy, 5.2, 6, 0);
  tracePoly(ctx, core);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
}

function drawHazardCyan(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cx = w / 2;
  const cy = h / 2;

  // Polarized cyan-violet tension glow
  const glow = ctx.createRadialGradient(cx, cy, 6, cx, cy, 31);
  glow.addColorStop(0, 'rgba(155, 92, 255, 0.36)');
  glow.addColorStop(0.55, 'rgba(44, 246, 255, 0.28)');
  glow.addColorStop(1, 'rgba(44, 246, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Aggressive 4-blade notched diamond crystal (clearly hazardous + Cyan Diamond polarity)
  const blades = starPoly(cx, cy, 29, 13.5, 4, -Math.PI / 2);

  tracePoly(ctx, blades);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#070B18';
  ctx.stroke();

  // Split-bevel razor blades
  for (let i = 0; i < 4; i++) {
    const tip = blades[i * 2];
    const leftNotch = blades[(i * 2 + 7) % 8];
    const rightNotch = blades[(i * 2 + 1) % 8];

    // Bright cutting half
    tracePoly(ctx, [{ x: cx, y: cy }, leftNotch, tip]);
    ctx.fillStyle = '#2CF6FF';
    ctx.fill();

    // Shadow bevel half
    tracePoly(ctx, [{ x: cx, y: cy }, tip, rightNotch]);
    ctx.fillStyle = '#0E6B94';
    ctx.fill();
  }

  // Razor edge highlights
  tracePoly(ctx, blades);
  ctx.strokeStyle = '#D0FEFF';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Armored dark obsidian diamond core
  const coreDiamond = regularPoly(cx, cy, 13.5, 4, -Math.PI / 2);
  tracePoly(ctx, coreDiamond);
  ctx.fillStyle = '#080D22';
  ctx.fill();
  ctx.strokeStyle = '#2CF6FF';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Inner hollow diamond resonance pip
  const innerGlyph = regularPoly(cx, cy, 6, 4, -Math.PI / 2);
  tracePoly(ctx, innerGlyph);
  ctx.fillStyle = '#9B5CFF';
  ctx.fill();
  ctx.strokeStyle = '#F4F7FF';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawHazardAmber(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cx = w / 2;
  const cy = h / 2;

  // Warm solar-amber threat aura
  const glow = ctx.createRadialGradient(cx, cy, 6, cx, cy, 31);
  glow.addColorStop(0, 'rgba(255, 77, 109, 0.25)');
  glow.addColorStop(0.55, 'rgba(255, 184, 48, 0.3)');
  glow.addColorStop(1, 'rgba(255, 184, 48, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Armored 6-tooth hexagonal obstacle (clearly hazardous + Amber Hexagon polarity)
  const teeth = starPoly(cx, cy, 29, 17.5, 6, 0);

  tracePoly(ctx, teeth);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#070B18';
  ctx.stroke();

  // Split-bevel armored hexagonal teeth
  for (let i = 0; i < 6; i++) {
    const tip = teeth[i * 2];
    const leftNotch = teeth[(i * 2 + 11) % 12];
    const rightNotch = teeth[(i * 2 + 1) % 12];

    tracePoly(ctx, [{ x: cx, y: cy }, leftNotch, tip]);
    ctx.fillStyle = '#FFB830';
    ctx.fill();

    tracePoly(ctx, [{ x: cx, y: cy }, tip, rightNotch]);
    ctx.fillStyle = '#9A4206';
    ctx.fill();
  }

  // Razor golden edge outline
  tracePoly(ctx, teeth);
  ctx.strokeStyle = '#FFF0B8';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Dark armored hexagonal center plate
  const coreHex = regularPoly(cx, cy, 14.5, 6, 0);
  tracePoly(ctx, coreHex);
  ctx.fillStyle = '#120A1E';
  ctx.fill();
  ctx.strokeStyle = '#FFB830';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Inner hexagon emblem
  const innerGlyph = regularPoly(cx, cy, 6.8, 6, 0);
  tracePoly(ctx, innerGlyph);
  ctx.fillStyle = '#FFE066';
  ctx.fill();
  ctx.strokeStyle = '#120A1E';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawHazardVoid(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cx = w / 2;
  const cy = h / 2;

  // Lethal crimson-violet danger bloom
  const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 31.5);
  glow.addColorStop(0, 'rgba(255, 77, 109, 0.56)');
  glow.addColorStop(0.5, 'rgba(255, 59, 107, 0.24)');
  glow.addColorStop(0.82, 'rgba(155, 92, 255, 0.12)');
  glow.addColorStop(1, 'rgba(255, 77, 109, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Jagged 6-spiked Void Crystal silhouette (unmistakable lethal mine)
  const spikes = starPoly(cx, cy, 30, 12, 6, -Math.PI / 6);

  tracePoly(ctx, spikes);
  ctx.lineWidth = 3.5;
  ctx.lineJoin = 'miter';
  ctx.strokeStyle = '#09030E';
  ctx.stroke();

  // Razor split-bevel crimson spikes
  for (let i = 0; i < 6; i++) {
    const tip = spikes[i * 2];
    const leftValley = spikes[(i * 2 + 11) % 12];
    const rightValley = spikes[(i * 2 + 1) % 12];

    const brightGrad = ctx.createLinearGradient(tip.x, tip.y, cx, cy);
    brightGrad.addColorStop(0, '#FFD6E0');
    brightGrad.addColorStop(0.32, '#FF4D6D');
    brightGrad.addColorStop(1, '#9E143B');
    tracePoly(ctx, [{ x: cx, y: cy }, leftValley, tip]);
    ctx.fillStyle = brightGrad;
    ctx.fill();

    const darkGrad = ctx.createLinearGradient(tip.x, tip.y, cx, cy);
    darkGrad.addColorStop(0, '#CC1F4B');
    darkGrad.addColorStop(1, '#3D0720');
    tracePoly(ctx, [{ x: cx, y: cy }, tip, rightValley]);
    ctx.fillStyle = darkGrad;
    ctx.fill();
  }

  // High-contrast #FFD6E0 razor rim (WCAG AA readability against dark background)
  tracePoly(ctx, spikes);
  ctx.strokeStyle = '#FFD6E0';
  ctx.lineWidth = 1.35;
  ctx.stroke();

  // Abyssal void core with unstable crimson fracture lines
  const core = regularPoly(cx, cy, 11, 6, 0);
  tracePoly(ctx, core);
  ctx.fillStyle = '#140412';
  ctx.fill();
  ctx.strokeStyle = '#FF4D6D';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Unstable fracture veins
  ctx.strokeStyle = '#FFD6E0';
  ctx.lineWidth = 1.1;
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 6 + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * 9.5, cy + Math.sin(a) * 9.5);
    ctx.stroke();
  }

  // Piercing danger heart dot
  ctx.beginPath();
  ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = '#FFD6E0';
  ctx.fill();
}

function drawSpark(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cx = w / 2;
  const cy = h / 2;

  // Soft white radial bloom (tints cleanly to any PALETTE color in Phaser)
  const glow = ctx.createRadialGradient(cx, cy, 0.5, cx, cy, 15.5);
  glow.addColorStop(0, 'rgba(255, 255, 255, 1)');
  glow.addColorStop(0.28, 'rgba(244, 247, 255, 0.72)');
  glow.addColorStop(0.65, 'rgba(244, 247, 255, 0.18)');
  glow.addColorStop(1, 'rgba(244, 247, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Crisp refractive 4-point star glint so particles shimmer like prism flecks
  drawSpecularFlare(ctx, cx, cy, 13.5, 2.5, '#FFFFFF', 0.96);
}

function drawShield(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cx = w / 2;
  const cy = h / 2;

  // Hollow annular energy glow (keeps center transparent for Prism Core)
  const ringGlow = ctx.createRadialGradient(cx, cy, 36, cx, cy, 63);
  ringGlow.addColorStop(0, 'rgba(44, 246, 255, 0)');
  ringGlow.addColorStop(0.45, 'rgba(44, 246, 255, 0.12)');
  ringGlow.addColorStop(0.75, 'rgba(180, 253, 255, 0.42)');
  ringGlow.addColorStop(0.9, 'rgba(44, 246, 255, 0.16)');
  ringGlow.addColorStop(1, 'rgba(44, 246, 255, 0)');
  ctx.fillStyle = ringGlow;
  ctx.fillRect(0, 0, w, h);

  // Subtle translucent hexagonal lattice ring
  const hexPts = regularPoly(cx, cy, 55, 6, -Math.PI / 6);
  tracePoly(ctx, hexPts);
  ctx.strokeStyle = 'rgba(204, 253, 255, 0.28)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Continuous luminous outer energy ring
  ctx.beginPath();
  ctx.arc(cx, cy, 56, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(232, 254, 255, 0.9)';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Segmented inner observatory aegis arcs
  ctx.strokeStyle = 'rgba(44, 246, 255, 0.78)';
  ctx.lineWidth = 1.8;
  for (let i = 0; i < 6; i++) {
    const start = i * (Math.PI / 3) + 0.14;
    const end = (i + 1) * (Math.PI / 3) - 0.14;
    ctx.beginPath();
    ctx.arc(cx, cy, 49, start, end);
    ctx.stroke();
  }

  // 6 crystalline shield anchor nodes along perimeter
  for (const pt of hexPts) {
    const nodeDiamond = regularPoly(pt.x, pt.y, 4.5, 4, 0);
    tracePoly(ctx, nodeDiamond);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#2CF6FF';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
}

/**
 * Generates all crisp, high-contrast procedural Refractive Celestial Observatory
 * textures for Prism Orbit via HTML5 Canvas2D. Safe to invoke multiple times
 * (each texture checks scene.textures.exists(key) for idempotency).
 */
export function generatePrismTextures(scene: Phaser.Scene): void {
  createCanvasTexture(scene, TEXTURE_KEYS.core, 128, 128, drawPrismCore);
  createCanvasTexture(scene, TEXTURE_KEYS.satCyan, 64, 64, drawSatelliteCyan);
  createCanvasTexture(scene, TEXTURE_KEYS.satAmber, 64, 64, drawSatelliteAmber);
  createCanvasTexture(scene, TEXTURE_KEYS.moteCyan, 40, 40, drawMoteCyan);
  createCanvasTexture(scene, TEXTURE_KEYS.moteAmber, 40, 40, drawMoteAmber);
  createCanvasTexture(scene, TEXTURE_KEYS.hazardCyan, 64, 64, drawHazardCyan);
  createCanvasTexture(scene, TEXTURE_KEYS.hazardAmber, 64, 64, drawHazardAmber);
  createCanvasTexture(scene, TEXTURE_KEYS.hazardVoid, 64, 64, drawHazardVoid);
  createCanvasTexture(scene, TEXTURE_KEYS.spark, 32, 32, drawSpark);
  createCanvasTexture(scene, TEXTURE_KEYS.shield, 128, 128, drawShield);
}
