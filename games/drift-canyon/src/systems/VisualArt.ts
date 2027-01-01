import Phaser from 'phaser';

export const PALETTE = {
  canyonSand: 0xc95f32,
  canyonDark: 0x7f351a,
  mesaShadow: 0x5c2310,
  asphalt: 0x2a2730,
  asphaltEdge: 0x3f3a47,
  laneMark: 0xffd147,
  flame: 0xff5e2b,
  flameHex: '#FF5E2B',
  mint: 0x2bf2b5,
  mintHex: '#2BF2B5',
  gold: 0xffd147,
  goldHex: '#FFD147',
  cobalt: 0x2d74c4,
  cream: 0xfff6ea,
  creamHex: '#FFF6EA',
  slate: 0x1b1921,
  slateHex: '#1B1921',
  panelBg: 0x241d26,
  panelBorder: 0xe68443,
  danger: 0xff3b5c,
  dangerHex: '#FF3B5C',
} as const;

export function getCarTextureKey(chassisTier: number): string {
  return `car_chassis_${Math.max(1, Math.min(5, chassisTier))}`;
}

export const TEXTURE_KEYS = {
  boulder: 'tex_canyon_boulder',
  barricade: 'tex_wood_barricade',
  rover: 'tex_traffic_rover',
  convoy: 'tex_convoy_rig',
  oil: 'tex_oil_slick',
  turboPad: 'tex_turbo_pad',
  coin: 'tex_fuel_cell',
  spark: 'tex_drift_spark',
} as const;

const CHASSIS_STYLES = [
  { body: '#FF6B35', stripe: '#FFF6EA', wing: '#2BF2B5' }, // 1: Dune Buggy
  { body: '#E63946', stripe: '#FFD147', wing: '#FFF6EA' }, // 2: Baja Interceptor
  { body: '#2B9DF2', stripe: '#FFD147', wing: '#FF5E2B' }, // 3: Canyon Muscle
  { body: '#FFD147', stripe: '#1B1921', wing: '#2BF2B5' }, // 4: Solar Prototype
  { body: '#2BF2B5', stripe: '#FF5E2B', wing: '#FFD147' }, // 5: Hyper-Apex GT
];

export function generateDriftTextures(scene: Phaser.Scene): void {
  // 5 Evolving Top-Down Rally Chassis (64x104)
  for (let tier = 1; tier <= 5; tier++) {
    const key = getCarTextureKey(tier);
    if (scene.textures.exists(key)) continue;
    const tex = scene.textures.createCanvas(key, 64, 104);
    if (!tex) continue;
    const ctx = tex.getContext();
    const st = CHASSIS_STYLES[tier - 1];

    // Drop shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.roundRect(10, 14, 44, 82, 12);
    ctx.fill();

    // 4 Wide Rally Tires
    ctx.fillStyle = '#151318';
    ctx.fillRect(6, 18, 9, 22);
    ctx.fillRect(49, 18, 9, 22);
    ctx.fillRect(5, 64, 10, 24);
    ctx.fillRect(49, 64, 10, 24);

    // Sculpted Chassis Body
    ctx.fillStyle = st.body;
    ctx.strokeStyle = '#1B1921';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(12, 10, 40, 82, tier >= 4 ? 16 : 11);
    ctx.fill();
    ctx.stroke();

    // Twin Center Racing Stripe
    ctx.fillStyle = st.stripe;
    ctx.fillRect(28, 12, 8, 78);

    // Tinted Cockpit Windshield
    ctx.fillStyle = '#1B2A3E';
    ctx.beginPath();
    ctx.roundRect(18, 32, 28, 22, 6);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(21, 35, 22, 5);

    // Headlight Beams
    ctx.fillStyle = '#FFF9C4';
    ctx.fillRect(16, 11, 8, 5);
    ctx.fillRect(40, 11, 8, 5);

    // Tier 2+ Rear Aero Spoiler
    if (tier >= 2) {
      ctx.fillStyle = st.wing;
      ctx.strokeStyle = '#1B1921';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(9, 82, 46, 10, 4);
      ctx.fill();
      ctx.stroke();
    }

    // Tier 4+ Front Splitter & Hood Louvers
    if (tier >= 4) {
      ctx.fillStyle = st.wing;
      ctx.fillRect(14, 7, 36, 4);
    }
    tex.refresh();
  }

  // Red-Rock Canyon Boulder (72x72)
  if (!scene.textures.exists(TEXTURE_KEYS.boulder)) {
    const tex = scene.textures.createCanvas(TEXTURE_KEYS.boulder, 72, 72);
    if (tex) {
      const ctx = tex.getContext();
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(38, 44, 28, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#B84B24';
      ctx.strokeStyle = '#4A1B0C';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(36, 8);
      ctx.lineTo(60, 20);
      ctx.lineTo(64, 46);
      ctx.lineTo(44, 64);
      ctx.lineTo(16, 58);
      ctx.lineTo(8, 34);
      ctx.lineTo(20, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Sunlit top facet
      ctx.fillStyle = '#E07A48';
      ctx.beginPath();
      ctx.moveTo(36, 12);
      ctx.lineTo(54, 22);
      ctx.lineTo(38, 34);
      ctx.lineTo(18, 24);
      ctx.closePath();
      ctx.fill();
      tex.refresh();
    }
  }

  // Smashable Wooden Barricade (96x34)
  if (!scene.textures.exists(TEXTURE_KEYS.barricade)) {
    const tex = scene.textures.createCanvas(TEXTURE_KEYS.barricade, 96, 34);
    if (tex) {
      const ctx = tex.getContext();
      ctx.fillStyle = '#D98A2B';
      ctx.strokeStyle = '#3B1E08';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(4, 6, 88, 22, 5);
      ctx.fill();
      ctx.stroke();
      // High-contrast hazard chevrons
      ctx.fillStyle = '#241B18';
      for (let x = 14; x < 84; x += 22) {
        ctx.beginPath();
        ctx.moveTo(x, 7);
        ctx.lineTo(x + 10, 7);
        ctx.lineTo(x + 2, 27);
        ctx.lineTo(x - 8, 27);
        ctx.closePath();
        ctx.fill();
      }
      tex.refresh();
    }
  }

  // Traffic Rover (56x88)
  if (!scene.textures.exists(TEXTURE_KEYS.rover)) {
    const tex = scene.textures.createCanvas(TEXTURE_KEYS.rover, 56, 88);
    if (tex) {
      const ctx = tex.getContext();
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.roundRect(8, 10, 42, 72, 10);
      ctx.fill();
      ctx.fillStyle = '#586A85';
      ctx.strokeStyle = '#1B1921';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(8, 6, 40, 74, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#222F42';
      ctx.beginPath();
      ctx.roundRect(14, 24, 28, 22, 5);
      ctx.fill();
      // Taillights
      ctx.fillStyle = '#FF3B5C';
      ctx.fillRect(12, 74, 10, 4);
      ctx.fillRect(34, 74, 10, 4);
      tex.refresh();
    }
  }

  // Heavy Convoy Rig (66x138)
  if (!scene.textures.exists(TEXTURE_KEYS.convoy)) {
    const tex = scene.textures.createCanvas(TEXTURE_KEYS.convoy, 66, 138);
    if (tex) {
      const ctx = tex.getContext();
      ctx.fillStyle = '#3B4254';
      ctx.strokeStyle = '#14131A';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(8, 6, 50, 124, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#D9534F';
      ctx.fillRect(12, 10, 42, 26);
      ctx.fillStyle = '#8793AB';
      ctx.fillRect(13, 42, 40, 82);
      ctx.fillStyle = '#FF3B5C';
      ctx.fillRect(14, 124, 12, 4);
      ctx.fillRect(40, 124, 12, 4);
      tex.refresh();
    }
  }

  // Oil Slick (72x56)
  if (!scene.textures.exists(TEXTURE_KEYS.oil)) {
    const tex = scene.textures.createCanvas(TEXTURE_KEYS.oil, 72, 56);
    if (tex) {
      const ctx = tex.getContext();
      ctx.fillStyle = 'rgba(20, 16, 30, 0.85)';
      ctx.beginPath();
      ctx.ellipse(36, 28, 30, 20, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6E4AC9';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = 'rgba(43, 242, 181, 0.35)';
      ctx.beginPath();
      ctx.ellipse(28, 22, 12, 6, -0.2, 0, Math.PI * 2);
      ctx.fill();
      tex.refresh();
    }
  }

  // Electric Mint Turbo Chevron Pad (66x76)
  if (!scene.textures.exists(TEXTURE_KEYS.turboPad)) {
    const tex = scene.textures.createCanvas(TEXTURE_KEYS.turboPad, 66, 76);
    if (tex) {
      const ctx = tex.getContext();
      ctx.fillStyle = 'rgba(43, 242, 181, 0.2)';
      ctx.beginPath();
      ctx.roundRect(6, 4, 54, 68, 8);
      ctx.fill();
      ctx.strokeStyle = '#2BF2B5';
      ctx.lineWidth = 5.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const oy of [24, 48]) {
        ctx.beginPath();
        ctx.moveTo(15, oy + 12);
        ctx.lineTo(33, oy - 8);
        ctx.lineTo(51, oy + 12);
        ctx.stroke();
      }
      tex.refresh();
    }
  }

  // Golden Rally Fuel Cell / Coin (42x42)
  if (!scene.textures.exists(TEXTURE_KEYS.coin)) {
    const tex = scene.textures.createCanvas(TEXTURE_KEYS.coin, 42, 42);
    if (tex) {
      const ctx = tex.getContext();
      ctx.fillStyle = '#FFD147';
      ctx.strokeStyle = '#9E5A00';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(21, 21, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFF9D6';
      ctx.beginPath();
      ctx.moveTo(21, 10);
      ctx.lineTo(28, 21);
      ctx.lineTo(21, 32);
      ctx.lineTo(14, 21);
      ctx.closePath();
      ctx.fill();
      tex.refresh();
    }
  }

  // Spark particle (24x24)
  if (!scene.textures.exists(TEXTURE_KEYS.spark)) {
    const tex = scene.textures.createCanvas(TEXTURE_KEYS.spark, 24, 24);
    if (tex) {
      const ctx = tex.getContext();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(12, 12, 8, 0, Math.PI * 2);
      ctx.fill();
      tex.refresh();
    }
  }
}
