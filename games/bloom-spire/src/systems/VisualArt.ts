import Phaser from 'phaser';

export const PALETTE = {
  skyTop: 0x7fd2d8,
  skyMid: 0xcff0ec,
  skyBottom: 0xfaf3e4,
  limestoneHex: '#FAF3E4',
  terracotta: 0xc97b53,
  terracottaDark: 0x8f4f32,
  terracottaHex: '#8F4F32',
  soilWell: 0x7b4831,
  soilLight: 0xa66343,
  emerald: 0x2d9e64,
  emeraldDark: 0x1d6f45,
  emeraldHex: '#216F4A',
  gold: 0xf6b926,
  goldDeep: 0xd48b0c,
  goldHex: '#B87400',
  coral: 0xe85d75,
  coralHex: '#C93A56',
  slate: 0x1f2e2e,
  slateHex: '#1F2E2E',
  slateMutedHex: '#425959',
  glassTint: 0xdbf6f5,
  white: 0xffffff,
  whiteHex: '#FFFFFF',
  panelBg: 0xfdf8ee,
  panelBorder: 0xc98a5b,
} as const;

export function getTierTextureKey(tier: number): string {
  return `bloom_tier_${Math.max(1, Math.min(10, tier))}`;
}

export const TEXTURE_KEYS = {
  nectarDrop: 'tex_nectar_drop',
  spark: 'tex_bloom_spark',
  bee: 'tex_conservatory_bee',
} as const;

function drawBadge(ctx: CanvasRenderingContext2D, cx: number, cy: number, tier: number): void {
  const bx = cx + 28;
  const by = cy + 28;
  ctx.save();
  ctx.beginPath();
  ctx.arc(bx, by, 13, 0, Math.PI * 2);
  ctx.fillStyle = tier === 10 ? '#F6B926' : '#1F2E2E';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#FAF3E4';
  ctx.stroke();

  ctx.fillStyle = tier === 10 ? '#1F2E2E' : '#FAF3E4';
  ctx.font = '800 13px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(tier === 10 ? '★' : String(tier), bx, by + 0.5);
  ctx.restore();
}

function drawRadialPetals(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  count: number,
  dist: number,
  rx: number,
  ry: number,
  fill: string,
  stroke: string,
  angleOffset = 0
): void {
  for (let i = 0; i < count; i++) {
    const a = angleOffset + (i * Math.PI * 2) / count;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = stroke;
    ctx.stroke();
    ctx.restore();
  }
}

export function generateBloomTextures(scene: Phaser.Scene): void {
  // 10 unmistakable procedural Canvas2D botanical tiers (96x96 each)
  for (let tier = 1; tier <= 10; tier++) {
    const key = getTierTextureKey(tier);
    if (scene.textures.exists(key)) continue;
    const canvasTex = scene.textures.createCanvas(key, 96, 96);
    if (!canvasTex) continue;
    const ctx = canvasTex.getContext();
    const cx = 48;
    const cy = 48;

    // Soft sunlit shadow pad
    ctx.fillStyle = 'rgba(31, 46, 46, 0.16)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 28, 22, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    switch (tier) {
      case 1: {
        // Tier 1: Dewdrop — translucent turquoise crystal drop
        const grad = ctx.createRadialGradient(cx - 7, cy - 8, 3, cx, cy + 6, 30);
        grad.addColorStop(0, '#D4FCFF');
        grad.addColorStop(0.5, '#3CD3D8');
        grad.addColorStop(1, '#178896');
        ctx.beginPath();
        ctx.moveTo(cx, cy - 28);
        ctx.bezierCurveTo(cx + 22, cy - 2, cx + 24, cy + 24, cx, cy + 26);
        ctx.bezierCurveTo(cx - 24, cy + 24, cx - 22, cy - 2, cx, cy - 28);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#125E69';
        ctx.stroke();
        // Specular crescent
        ctx.beginPath();
        ctx.ellipse(cx - 7, cy - 2, 4.5, 9, -0.3, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fill();
        break;
      }
      case 2: {
        // Tier 2: Twin Sprout — perky emerald twin-leaf seedling
        ctx.strokeStyle = '#1A633E';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx, cy + 24);
        ctx.quadraticCurveTo(cx - 2, cy + 4, cx, cy - 8);
        ctx.stroke();
        // Left leaf
        ctx.save();
        ctx.translate(cx - 14, cy - 8);
        ctx.rotate(-0.45);
        ctx.beginPath();
        ctx.ellipse(0, 0, 17, 10, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#2D9E64';
        ctx.fill();
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = '#165232';
        ctx.stroke();
        ctx.restore();
        // Right leaf
        ctx.save();
        ctx.translate(cx + 15, cy - 12);
        ctx.rotate(0.45);
        ctx.beginPath();
        ctx.ellipse(0, 0, 18, 10.5, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#52C482';
        ctx.fill();
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = '#165232';
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 3: {
        // Tier 3: Clover Cup — tri-lobed shamrock with luminous pearl
        drawRadialPetals(ctx, cx, cy, 3, 15, 16, 14, '#44B97B', '#185A38', -Math.PI / 2);
        ctx.beginPath();
        ctx.arc(cx, cy + 1, 9, 0, Math.PI * 2);
        ctx.fillStyle = '#FFF9E8';
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = '#298B5A';
        ctx.stroke();
        break;
      }
      case 4: {
        // Tier 4: Marigold Bud — ruffled radial golden-orange blossom
        drawRadialPetals(ctx, cx, cy, 8, 16, 13, 9, '#F4A226', '#A65B08', 0);
        drawRadialPetals(ctx, cx, cy, 8, 10, 10, 7, '#FFD25A', '#C2740F', Math.PI / 8);
        ctx.beginPath();
        ctx.arc(cx, cy, 10, 0, Math.PI * 2);
        ctx.fillStyle = '#C95A18';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#FFF3C4';
        ctx.stroke();
        break;
      }
      case 5: {
        // Tier 5: Terracotta Fern — gilded pot + fanned jade fern fronds
        drawRadialPetals(ctx, cx, cy - 6, 5, 16, 18, 7.5, '#26945E', '#134D30', -Math.PI * 0.85);
        // Terracotta pot base
        ctx.beginPath();
        ctx.moveTo(cx - 18, cy + 6);
        ctx.lineTo(cx + 18, cy + 6);
        ctx.lineTo(cx + 13, cy + 28);
        ctx.lineTo(cx - 13, cy + 28);
        ctx.closePath();
        ctx.fillStyle = '#C97B53';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#7C3E22';
        ctx.stroke();
        ctx.fillStyle = '#F6B926';
        ctx.fillRect(cx - 19, cy + 3, 38, 6);
        break;
      }
      case 6: {
        // Tier 6: Lantern Lotus — coral-rose multi-petal lotus + golden lantern core
        drawRadialPetals(ctx, cx, cy + 2, 6, 17, 15, 10, '#E85D75', '#8C2338', Math.PI / 6);
        drawRadialPetals(ctx, cx, cy, 6, 11, 12, 7.5, '#FF99AC', '#A8334A', 0);
        ctx.beginPath();
        ctx.arc(cx, cy, 10, 0, Math.PI * 2);
        ctx.fillStyle = '#FFE37D';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#B86E00';
        ctx.stroke();
        break;
      }
      case 7: {
        // Tier 7: Sunburst Bonsai — copper-bark trunk + golden-emerald tiered canopy
        ctx.strokeStyle = '#7E4220';
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - 2, cy + 26);
        ctx.quadraticCurveTo(cx + 10, cy + 8, cx - 4, cy - 8);
        ctx.stroke();
        const puffs: Array<[number, number, number, string]> = [
          [cx - 16, cy - 6, 15, '#2A9D60'],
          [cx + 16, cy - 4, 14, '#2A9D60'],
          [cx, cy - 17, 18, '#F6B926'],
          [cx, cy - 20, 11, '#FFE680'],
        ];
        for (const [px, py, pr, col] of puffs) {
          ctx.beginPath();
          ctx.arc(px, py, pr, 0, Math.PI * 2);
          ctx.fillStyle = col;
          ctx.fill();
          ctx.lineWidth = 2.4;
          ctx.strokeStyle = '#185A38';
          ctx.stroke();
        }
        break;
      }
      case 8: {
        // Tier 8: Amber Orchid — dramatic 5-pointed star royal orchid
        drawRadialPetals(ctx, cx, cy, 5, 17, 19, 9.5, '#B84A98', '#631B50', -Math.PI / 2);
        drawRadialPetals(ctx, cx, cy, 5, 9, 10, 6, '#F6B926', '#8E5206', -Math.PI / 2 + Math.PI / 5);
        ctx.beginPath();
        ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
        ctx.fillStyle = '#FFF9E5';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#75255F';
        ctx.stroke();
        break;
      }
      case 9: {
        // Tier 9: Crystal Grove — faceted turquoise-and-gold crystal cluster
        const shards: Array<[number, number, number, number, string]> = [
          [cx - 14, cy + 16, -0.35, 34, '#32C5C9'],
          [cx + 14, cy + 16, 0.35, 34, '#24A8C4'],
          [cx, cy + 18, 0, 44, '#7FF5F8'],
        ];
        for (const [sx, sy, rot, h, col] of shards) {
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(rot);
          ctx.beginPath();
          ctx.moveTo(0, -h);
          ctx.lineTo(12, -h * 0.55);
          ctx.lineTo(9, 4);
          ctx.lineTo(-9, 4);
          ctx.lineTo(-12, -h * 0.55);
          ctx.closePath();
          ctx.fillStyle = col;
          ctx.fill();
          ctx.lineWidth = 2.6;
          ctx.strokeStyle = '#135E70';
          ctx.stroke();
          ctx.restore();
        }
        // Golden vine ring
        ctx.beginPath();
        ctx.arc(cx, cy + 4, 21, 0.15, Math.PI - 0.15);
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#F6B926';
        ctx.stroke();
        break;
      }
      case 10: {
        // Tier 10: Solar World-Tree — radiant crowned golden-emerald canopy + halo
        ctx.beginPath();
        ctx.arc(cx, cy - 2, 34, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(246, 185, 38, 0.28)';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#F6B926';
        ctx.stroke();
        // Trunk
        ctx.fillStyle = '#8F4F32';
        ctx.beginPath();
        ctx.moveTo(cx - 7, cy + 28);
        ctx.lineTo(cx - 4, cy);
        ctx.lineTo(cx + 4, cy);
        ctx.lineTo(cx + 7, cy + 28);
        ctx.closePath();
        ctx.fill();
        // Crowned radiant foliage
        drawRadialPetals(ctx, cx, cy - 8, 7, 15, 14, 11, '#2D9E64', '#165232', -Math.PI / 2);
        drawRadialPetals(ctx, cx, cy - 8, 7, 9, 10, 7, '#FFD95A', '#B57308', 0);
        ctx.beginPath();
        ctx.arc(cx, cy - 8, 9, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        break;
      }
    }

    drawBadge(ctx, cx, cy, tier);
    canvasTex.refresh();
  }

  // Nectar Drop bubble texture
  if (!scene.textures.exists(TEXTURE_KEYS.nectarDrop)) {
    const tex = scene.textures.createCanvas(TEXTURE_KEYS.nectarDrop, 44, 44);
    if (tex) {
      const ctx = tex.getContext();
      const grad = ctx.createRadialGradient(18, 16, 3, 22, 22, 18);
      grad.addColorStop(0, '#FFF8CC');
      grad.addColorStop(0.55, '#F6B926');
      grad.addColorStop(1, '#D4820C');
      ctx.beginPath();
      ctx.arc(22, 22, 16, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
      tex.refresh();
    }
  }

  // Golden Pollen Spark texture
  if (!scene.textures.exists(TEXTURE_KEYS.spark)) {
    const tex = scene.textures.createCanvas(TEXTURE_KEYS.spark, 28, 28);
    if (tex) {
      const ctx = tex.getContext();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(14, 1);
      ctx.quadraticCurveTo(15, 13, 27, 14);
      ctx.quadraticCurveTo(15, 15, 14, 27);
      ctx.quadraticCurveTo(13, 15, 1, 14);
      ctx.quadraticCurveTo(13, 13, 14, 1);
      ctx.fill();
      tex.refresh();
    }
  }

  // Conservatory Auto-Harvester Bee texture
  if (!scene.textures.exists(TEXTURE_KEYS.bee)) {
    const tex = scene.textures.createCanvas(TEXTURE_KEYS.bee, 36, 36);
    if (tex) {
      const ctx = tex.getContext();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.ellipse(14, 11, 7, 5, -0.4, 0, Math.PI * 2);
      ctx.ellipse(22, 11, 7, 5, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F6B926';
      ctx.beginPath();
      ctx.ellipse(18, 20, 10, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1F2E2E';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(15, 14);
      ctx.lineTo(15, 26);
      ctx.moveTo(21, 14);
      ctx.lineTo(21, 26);
      ctx.stroke();
      tex.refresh();
    }
  }
}
