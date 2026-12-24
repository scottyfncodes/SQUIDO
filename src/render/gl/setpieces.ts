import type { ZoneId } from '../../content/types';
import { zoneAt } from '../../content/world';
import { hexToRgb, lerp, mulberry32 } from '../../core/math';
import { WRECK_HULL, type CoralCluster, type World } from '../../sim/world';
import type { RGB } from '../biomeArt';
import { paintGalleon } from './galleon';
import { bakeRelief, crystalCrown, type Prim, type Relief, type ReliefSpec } from './relief';

/** One of a kind scenery, solid enough to be lit: the galleon, the landmarks' bones and stone, the vents. */
export interface SetPiece {
  key: string;
  make: () => { relief: Relief; color?: HTMLCanvasElement };
  x: number;
  y: number;
  rot: number;
  flip: number;
  /** Reach from its origin, for culling. */
  half: number;
  base: RGB;
  lit: RGB;
  tip: RGB;
  /** How brightly living light shows on it, and how much of it life has covered. */
  glow: number;
  cover: number;
  edge: number;
  grain: number;
  crystal: boolean;
  /** One of the landmarks every ocean has: made ahead of time and kept. */
  great: boolean;
}

export interface SetPieces {
  pieces: SetPiece[];
  /** Ground the pieces rest on: ordinary reef, grown over like any other. */
  ground: CoralCluster[];
}

function piece(key: string, x: number, y: number, half: number, spec: ReliefSpec, look: Partial<SetPiece>): SetPiece {
  return {
    key, x, y, half, rot: 0, flip: 1,
    make: () => ({ relief: bakeRelief(spec) }),
    base: [80, 90, 110], lit: [200, 205, 215], tip: [140, 220, 200], glow: 0, cover: 0, edge: 0, grain: 0.3, crystal: false, great: true,
    ...look,
  };
}

/** A bank of rock under something, from circles in that thing's own frame. */
function bank(x: number, y: number, rot: number, circles: readonly (readonly [number, number, number])[], hue: number, seed: number, zone?: ZoneId): CoralCluster {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const cs = circles.map(([lx, ly, r]) => ({ x: x + lx * c - ly * s, y: y + lx * s + ly * c, r }));
  return {
    circles: cs,
    minX: Math.min(...cs.map((q) => q.x - q.r)),
    minY: Math.min(...cs.map((q) => q.y - q.r)),
    maxX: Math.max(...cs.map((q) => q.x + q.r)),
    maxY: Math.max(...cs.map((q) => q.y + q.r)),
    hue, seed, zone: zone ?? zoneAt(y).id,
  };
}

const BONE = { base: hexToRgb('#8c8fa8'), lit: hexToRgb('#f2ecdc'), tip: hexToRgb('#ff9fd8'), glow: 0.7, cover: 0.22, grain: 0.22, edge: 1.2 };

function whaleFall(): ReliefSpec {
  const prims: Prim[] = [];
  const limb = (x0: number, y0: number, x1: number, y1: number, r0: number, r1: number) => prims.push({ t: 'l', x0, y0, x1, y1, r0, r1 });
  // Skull: a domed cranium drawn out into a long, tapering beak.
  prims.push({ t: 'c', x: -300, y: 26, r: 34 }, { t: 'c', x: -334, y: 18, r: 30 });
  limb(-330, 16, -392, 30, 26, 15);
  limb(-392, 30, -452, 66, 15, 6);
  // The jaw, fallen open.
  limb(-296, 62, -390, 80, 9, 10);
  limb(-390, 80, -470, 104, 10, 7);
  limb(-470, 104, -532, 94, 7, 4);
  for (let i = 0; i < 14; i++) {
    const k = i / 13;
    const x = -262 + i * 43;
    const y = 40 - Math.sin(k * Math.PI) * 12;
    const r = lerp(15, 7, k);
    limb(x - r * 0.7, y, x + r * 0.7, y, r * 0.78, r * 0.78);
    limb(x, y - r * 0.6, x + 8, y - r - 18 * (1 - k * 0.6), 4.6, 2.2);
    limb(x, y + r * 0.5, x + 5, y + r + 7 * (1 - k), 3.6, 2);
  }
  // Ribs arching up over what lies between them.
  for (let r = 0; r < 7; r++) {
    const bx = -176 + r * 54;
    const tall = 158 - Math.abs(r - 2.5) * 13;
    let px = bx;
    let py = 32;
    for (let j = 1; j <= 7; j++) {
      const q = j / 7;
      const x = bx + Math.sin(q * 1.7) * 44;
      const y = 32 - q * tall;
      limb(px, py, x, y, lerp(7, 3, (j - 1) / 7), lerp(7, 3, q));
      px = x;
      py = y;
    }
  }
  return { prims, style: 'soft', texel: 1.4, melt: 5, bevel: 9, form: 0.55, warp: 1.5, seed: 7 };
}

function drownedGate(): ReliefSpec {
  const prims: Prim[] = [];
  const box = (x: number, y: number, w: number, h: number, round = 3) => prims.push({ t: 'b', x: x + w / 2, y: y + h / 2, w, h, round });
  box(-280, 58, 560, 44);
  box(-258, 40, 516, 19);
  box(-240, 22, 480, 19);
  for (const x of [-150, 150]) {
    // Fluted drums, stacked, with a flared base and capital.
    for (let i = -2; i <= 2; i++) prims.push({ t: 'l', x0: x + i * 15.4, y0: 6, x1: x + i * 14.6, y1: -262, r0: 8.6, r1: 8 });
    box(x - 48, 4, 96, 20, 4);
    box(x - 46, -278, 92, 15, 5);
    box(x - 54, -300, 108, 24);
  }
  box(-204, -338, 408, 40);
  box(-222, -350, 444, 14);
  // A broken pediment above.
  prims.push({ t: 'p', pts: [-206, -350, -40, -404, -18, -378, -4, -392, 8, -350] }, { t: 'p', pts: [64, -350, 76, -388, 96, -380, 206, -350] });
  return { prims, style: 'soft', texel: 1.6, melt: 0, bevel: 8, form: 0.35, warp: 1.4, seed: 31 };
}

function crystalHeart(): ReliefSpec {
  const prims: Prim[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.2;
    prims.push({ t: 's', x: Math.cos(a) * 24, y: Math.sin(a) * 24, a, len: 88 + ((i * 41) % 60), w: 42 });
  }
  crystalCrown(0, 0, 100, 5, prims);
  crystalCrown(0, 0, 62, 23, prims);
  return { prims, style: 'shard', texel: 1.1, melt: 0, bevel: 10, form: 0, warp: 0, seed: 3 };
}

function chimney(h: number, seed: number): ReliefSpec {
  const rng = mulberry32(Math.floor(seed * 997));
  const prims: Prim[] = [];
  for (let i = 0; i <= 11; i++) {
    const q = i / 11;
    prims.push({ t: 'c', x: Math.sin(i * 1.9 + seed) * 5, y: 24 - q * (h + 24), r: lerp(37, 13, q) + rng() * 5 });
    if (i > 1 && i < 10 && rng() < 0.55) {
      // Mineral flanges, where hot water leaked and set.
      const side = rng() < 0.5 ? -1 : 1;
      const w = lerp(37, 13, q);
      prims.push({ t: 'l', x0: side * w * 0.6, y0: 24 - q * (h + 24), x1: side * (w + 11 + rng() * 9), y1: 20 - q * (h + 24), r0: 6, r1: 3 });
    }
  }
  return { prims, style: 'soft', texel: 1.4, melt: 6, bevel: 14, form: 0.5, warp: 5, seed: Math.floor(seed) % 997 };
}

/**
 * The reef the menus stand on: a dip in the middle where the buttons sit, rising to either side.
 * Its origin is the middle of the bottom of the screen.
 */
export const MENU_REEF: CoralCluster = bank(0, 0, 0, Array.from({ length: 35 }, (_, i) => {
  const x = (i - 17) * 19;
  const rise = Math.pow(Math.min(1, Math.abs(x) / 95), 2.2);
  return [x + ((i * 7) % 5) - 2, 24 - rise * 27 - ((i * 13) % 7), 25 + ((i * 11) % 9)] as const;
}), 0.05, 2203, 'shallows');

const cache = new WeakMap<World, SetPieces>();

/** Every set piece in this dive's ocean. They never move, so this is worked out once. */
export function setPieces(world: World): SetPieces {
  let out = cache.get(world);
  if (out) return out;
  out = { pieces: [], ground: [] };
  cache.set(world, out);
  const { pieces, ground } = out;
  const wr = world.wreck;
  pieces.push(piece('galleon', wr.x, wr.y, 420, { prims: [], style: 'soft', texel: 1, melt: 0, bevel: 1, form: 0, warp: 0, seed: 0 }, { make: paintGalleon, rot: wr.tilt, grain: 0.1 }));
  ground.push(bank(wr.x, wr.y, wr.tilt, WRECK_HULL.filter(([, y]) => y > 100), 0.3, 4021));
  for (const lm of world.landmarks) {
    switch (lm.def.id) {
      case 'whale-fall':
        ground.push(bank(lm.x, lm.y, 0, Array.from({ length: 13 }, (_, i) => [-390 + i * 65, 148 + Math.abs(i - 6) * 6 + ((i * 37) % 11), 62 - Math.abs(i - 6) * 3] as const), 0.1, 611));
        pieces.push(piece('whale-fall', lm.x, lm.y, 560, whaleFall(), { ...BONE, flip: lm.side }));
        break;
      case 'drowned-gate':
        ground.push(bank(lm.x, lm.y, 0, Array.from({ length: 9 }, (_, i) => [-290 + i * 72, 152 + ((i * 29) % 13), 56] as const), 0.2, 877));
        pieces.push(piece('drowned-gate', lm.x, lm.y, 430, drownedGate(), { base: hexToRgb('#3c5258'), lit: hexToRgb('#b4bca6'), tip: hexToRgb('#4a9a78'), cover: 0.55, glow: 0.4, edge: 2 }));
        break;
      case 'lantern-grove':
        ground.push(bank(lm.x, lm.y, 0, Array.from({ length: 7 }, (_, i) => [-138 + i * 46, 104 + Math.abs(i - 3) * 5, 46 - Math.abs(i - 3) * 4] as const), 0, 353));
        break;
      case 'vent-field':
        ground.push(bank(lm.x, lm.y, 0, Array.from({ length: 13 }, (_, i) => [-318 + i * 53, 96 + ((i * 31) % 17), 48 - Math.abs(i - 6) * 2] as const), 0.7, 499));
        break;
      case 'crystal-heart':
        pieces.push(piece('crystal-heart', lm.x, lm.y, 200, crystalHeart(), { base: hexToRgb('#4a1048'), lit: hexToRgb('#e0609c'), tip: hexToRgb('#ffc0dc'), glow: 1.6, crystal: true, grain: 0 }));
        break;
      default:
        break;
    }
  }
  for (const v of world.vents) {
    pieces.push(piece(`vent:${Math.round(v.x)}:${Math.round(v.y)}`, v.x, v.y, v.h + 60, chimney(v.h, v.seed), { base: hexToRgb('#2a1f2a'), lit: hexToRgb('#94705c'), tip: hexToRgb('#ff8a3a'), glow: 1, cover: 0.4, edge: 5, grain: 0.42, great: false }));
  }
  return out;
}
