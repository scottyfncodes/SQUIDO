import type { ZoneId } from '../../content/types';
import { clamp, hexToRgb } from '../../core/math';
import { BIOME_ART, mixRGB } from '../biomeArt';
import { formationTile, type Depth, type Formation } from './formations';
import { bakeRelief, EDGE_RANGE } from './relief';

/**
 * What passes between you and the lens: the same formations as the far ocean, close up, dark and
 * far out of focus. They only ever frame the edges of the view, never cross the octopus.
 */
const NEAR: Depth = {
  id: 3, f: 1.45, scale: 1.7, tile: 900, density: 2.6, haze: 0, soft: 0,
  kinds: {
    shallows: ['kelp', 'kelp', 'bigfan'],
    gardens: ['bigfan', 'organpipe', 'bigfan'],
    twilight: ['basalt', 'hanging'],
    forgotten: ['pylon', 'colonnade'],
    abyss: ['basalt', 'hanging', 'smoker'],
    hadal: ['spires'],
  },
};

interface Sprite {
  img: HTMLCanvasElement;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Eases 0..1, holding flat beyond either end. */
const smooth = (v: number): number => {
  const k = clamp(v, 0, 1);
  return k * k * (3 - 2 * k);
};

const sprites = new Map<string, Sprite>();

/** A blurred silhouette, a little light still catching its upper edges. */
function sprite(el: Formation, zone: ZoneId): Sprite {
  const key = `${el.key}:${zone}`;
  let s = sprites.get(key);
  if (s) return s;
  const b = bakeRelief({ ...el.spec, texel: 5, warp: Math.min(el.spec.warp, 4) });
  const img = document.createElement('canvas');
  img.width = b.w;
  img.height = b.h;
  const g = img.getContext('2d')!;
  const d = g.createImageData(b.w, b.h);
  const dark = hexToRgb(BIOME_ART[zone].fore);
  const lit = mixRGB(dark, hexToRgb(BIOME_ART[zone].farLit), 0.42);
  for (let i = 0; i < b.w * b.h; i++) {
    const sd = ((b.data[i * 4 + 2] - 128) / 127) * EDGE_RANGE;
    const up = Math.max(0, -(b.data[i * 4 + 1] - 128) / 127);
    const foot = 1 - smooth(Math.floor(i / b.w) / b.h / 0.5 - 1);
    const head = el.kind === 'hanging' ? smooth(Math.floor(i / b.w) / b.h / 0.4) : 1;
    const c = mixRGB(dark, lit, up);
    d.data.set([c[0], c[1], c[2], 255 * smooth(0.62 - sd / 11) * foot * head], i * 4);
  }
  g.putImageData(d, 0, 0);
  s = { img, x: b.x0, y: b.y0, w: b.sw, h: b.sh };
  if (sprites.size > 60) sprites.clear();
  sprites.set(key, s);
  return s;
}

export function drawForeground(ctx: CanvasRenderingContext2D, camX: number, camY: number, zoom: number, w: number, h: number, time: number): void {
  const z = zoom * NEAR.scale;
  const cx = camX * NEAR.f;
  const cy = camY * NEAR.f;
  const hh = h / 2 / z;
  // The middle of the view stays clear: a shape shows only as far as its body keeps out of it.
  const clear = w * 0.27;
  let baked = false;
  for (let i = Math.floor((cy - hh - 700) / NEAR.tile); i <= Math.floor((cy + hh + 700) / NEAR.tile); i++) {
    for (const el of formationTile(NEAR, i)) {
      const sx = (el.x - cx) * z + w / 2;
      const sy = (el.y - cy) * z + h / 2;
      const off = Math.abs(sx - w / 2);
      const inner = off - (el.half - 40) * z * 0.8;
      if (inner < clear || off > w / 2 + el.half * z || sy - el.top * z > h || sy + el.bottom * z < 0) continue;
      const known = sprites.has(`${el.key}:${el.zone}`);
      // One new silhouette a frame at most, so nothing stalls.
      if (!known && baked) continue;
      baked ||= !known;
      const s = sprite(el, el.zone);
      ctx.save();
      ctx.globalAlpha = 0.9 * smooth((inner - clear) / (w * 0.16));
      ctx.translate(sx, sy);
      ctx.scale(el.flip * z, z);
      if (el.sway) ctx.transform(1, 0, Math.sin(time * 0.5 + el.seed) * 0.06 * el.sway, 1, 0, 0);
      ctx.drawImage(s.img, s.x, s.y, s.w, s.h);
      ctx.restore();
    }
  }
}
