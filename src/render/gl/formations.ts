import { WORLD, zoneAt } from '../../content/world';
import type { ZoneId } from '../../content/types';
import { TAU, lerp, mulberry32 } from '../../core/math';
import { crystalCrown, type Prim, type ReliefSpec } from './relief';

/**
 * The geology beyond the play field: three depths of seamounts, pagoda corals, basalt organ
 * pipes, drowned colonnades, trench walls and crystal spires. Every formation rises out of the
 * murk below and dissolves back into it, so nothing ever ends in a cut edge.
 */

export type FormationKind =
  | 'seamount'
  | 'arch'
  | 'kelp'
  | 'school'
  | 'pagoda'
  | 'organpipe'
  | 'bigfan'
  | 'basalt'
  | 'hanging'
  | 'drifter'
  | 'colonnade'
  | 'pylon'
  | 'colossus'
  | 'wall'
  | 'smoker'
  | 'spires';

export interface Depth {
  id: number;
  /** Scroll rate and size relative to the play field. */
  f: number;
  scale: number;
  tile: number;
  /** Formations per million square layer units. */
  density: number;
  /** 0..1 how far the water has swallowed it. */
  haze: number;
  /** Softness of its outline in screen pixels: depth of field. */
  soft: number;
  kinds: Record<ZoneId, FormationKind[]>;
}

export const DEPTHS: Depth[] = [
  {
    id: 0, f: 0.16, scale: 0.4, tile: 700, density: 9, haze: 0.74, soft: 3.2,
    kinds: {
      shallows: ['seamount', 'seamount', 'arch'],
      gardens: ['pagoda', 'organpipe', 'seamount', 'pagoda'],
      twilight: ['basalt', 'basalt', 'arch'],
      forgotten: ['pylon', 'colonnade', 'pylon'],
      abyss: ['wall', 'seamount', 'wall'],
      hadal: ['spires', 'spires', 'wall'],
    },
  },
  {
    id: 1, f: 0.3, scale: 0.55, tile: 700, density: 8.5, haze: 0.46, soft: 1.8,
    kinds: {
      shallows: ['seamount', 'kelp', 'arch', 'school', 'seamount'],
      gardens: ['pagoda', 'organpipe', 'pagoda', 'school'],
      twilight: ['basalt', 'hanging', 'basalt', 'school'],
      forgotten: ['colonnade', 'pylon', 'colossus', 'pylon'],
      abyss: ['wall', 'smoker', 'basalt'],
      hadal: ['spires', 'spires'],
    },
  },
  {
    id: 2, f: 0.55, scale: 0.72, tile: 800, density: 5, haze: 0.2, soft: 0.8,
    kinds: {
      shallows: ['kelp', 'kelp', 'school', 'seamount'],
      gardens: ['bigfan', 'organpipe', 'school', 'bigfan'],
      twilight: ['drifter', 'hanging', 'school', 'basalt'],
      forgotten: ['pylon', 'colossus', 'school'],
      abyss: ['drifter', 'smoker', 'basalt'],
      hadal: ['spires', 'drifter'],
    },
  },
];

export interface Formation {
  kind: FormationKind;
  key: string;
  zone: ZoneId;
  x: number;
  y: number;
  seed: number;
  flip: number;
  spec: ReliefSpec;
  /** Height above the root, and depth below it, for culling and the fade into the murk. */
  top: number;
  bottom: number;
  half: number;
  sway: number;
  /** 1 solid; less for jellies and fronds that let water through. */
  alpha: number;
  /** Hangs from above, so it dissolves upward instead. */
  fadeTop?: boolean;
  /** [x, y, size, accent index] lights set into it. */
  lights: [number, number, number, number][];
  fish: number;
}

/** The one small fish every distant school is made of, nose toward +x. */
export const FISH: ReliefSpec = {
  prims: [
    { t: 'p', pts: [15, 0, 8, -4.6, -2, -4.8, -10, -1.4, -17, -6, -14.5, 0, -17, 6, -10, 1.4, -2, 4.8, 8, 4.6] },
    { t: 'p', pts: [3, -4, -4, -8, -6, -3] },
  ],
  style: 'soft', texel: 0.5, melt: 1, bevel: 5, form: 0, warp: 0, seed: 1,
};

/** The length both giants are modelled at, in their own units. */
export const GIANT = 1000;

/** What passes far off in the dark below the Twilight Drop. It never comes closer. */
export function buildGiant(kind: 'leviathan' | 'great-jelly'): ReliefSpec {
  const prims: Prim[] = [];
  if (kind === 'leviathan') {
    const back = (k: number) => Math.sin(k * 2.6 + 0.4) * 16;
    for (let i = 0; i < 22; i++) {
      const a = i / 22;
      const b = (i + 1) / 22;
      const girth = (k: number) => 6 + 74 * Math.pow(Math.sin(Math.pow(k, 0.62) * Math.PI * 0.94 + 0.1), 1.1);
      prims.push({ t: 'l', x0: -500 + a * 950, y0: back(a), x1: -500 + b * 950, y1: back(b), r0: girth(a), r1: girth(b) });
    }
    // Head, flukes, long flippers and a low ridge of fins.
    prims.push({ t: 'p', pts: [-470, 6, -600, -92, -560, 0, -610, 78] }, { t: 'p', pts: [210, 50, 60, 190, 20, 196, 110, 50] }, { t: 'p', pts: [330, 40, 262, 118, 240, 116, 280, 40] });
    for (let i = 0; i < 9; i++) prims.push({ t: 'p', pts: [-300 + i * 52, -36 - Math.sin(i * 0.36) * 26, -326 + i * 52, -72 - Math.sin(i * 0.36) * 34, -268 + i * 52, -34 - Math.sin(i * 0.36) * 26] });
  } else {
    for (let i = 0; i <= 12; i++) {
      const a = Math.PI + (i / 12) * Math.PI;
      prims.push({ t: 'c', x: Math.cos(a) * 270, y: Math.sin(a) * 150, r: 92 });
    }
    prims.push({ t: 'c', x: 0, y: -60, r: 190 });
    for (let i = 0; i < 11; i++) {
      const x = (i - 5) * 56;
      const len = 420 + ((i * 97) % 260);
      prims.push({ t: 'l', x0: x, y0: 20, x1: x + Math.sin(i * 2.1) * 60, y1: len * 0.5, r0: 17, r1: 11 }, { t: 'l', x0: x + Math.sin(i * 2.1) * 60, y0: len * 0.5, x1: x + Math.sin(i * 1.3) * 90, y1: len, r0: 11, r1: 3 });
    }
  }
  return { prims, style: 'soft', texel: 5, melt: 16, bevel: 60, form: 0.3, warp: 4, seed: 9 };
}

type Built = Pick<Formation, 'spec' | 'sway' | 'alpha' | 'lights' | 'fish' | 'fadeTop'>;

export function buildFormation(kind: FormationKind, seed: number): Built {
  const rng = mulberry32(Math.floor(seed * 7919) + 1);
  const prims: Prim[] = [];
  const lights: [number, number, number, number][] = [];
  const spec: ReliefSpec = { prims, style: 'soft', texel: 3, melt: 16, bevel: 26, form: 0.35, warp: 9, seed: Math.floor(seed) };
  const out: Built = { spec, sway: 0, alpha: 1, lights, fish: 0 };
  const limb = (x0: number, y0: number, x1: number, y1: number, r0: number, r1: number) => prims.push({ t: 'l', x0, y0, x1, y1, r0, r1 });
  const accent = () => Math.floor(rng() * 3);
  switch (kind) {
    case 'seamount': {
      // A stack of worn boulders with ledges, crowned with small corals.
      const h = 210 + rng() * 230;
      const w = 46 + rng() * 34;
      const n = Math.round(h / 38);
      let x = 0;
      for (let i = 0; i <= n; i++) {
        const k = i / n;
        x += (rng() - 0.5) * w * 0.5;
        const r = w * lerp(1.25, 0.5, Math.pow(k, 0.8)) * (0.85 + rng() * 0.3);
        prims.push({ t: 'c', x, y: -h * k, r });
        if (rng() < 0.62) {
          const side = rng() < 0.5 ? -1 : 1;
          const lx = x + side * r * 0.7;
          const ly = -h * k - r * 0.2;
          const len = 24 + rng() * 30;
          limb(lx, ly, lx + side * len, ly - 3, 12, 7);
          for (let j = 0; j < 3; j++) limb(lx + side * len * (0.4 + j * 0.3), ly - 6, lx + side * len * (0.4 + j * 0.3) + (rng() - 0.5) * 12, ly - 20 - rng() * 14, 3.4, 2.4);
        }
      }
      for (let j = 0; j < 6; j++) limb(x + (j - 2.5) * w * 0.14, -h - w * 0.2, x + (j - 2.5) * w * 0.3, -h - w * 0.55 - rng() * 22, 4.4, 2.8);
      break;
    }
    case 'arch': {
      const R = 74 + rng() * 44;
      const legs = 120 + rng() * 110;
      for (let i = 0; i <= 9; i++) {
        const a = Math.PI + (i / 9) * Math.PI;
        prims.push({ t: 'c', x: Math.cos(a) * R, y: -legs + Math.sin(a) * R * 0.75, r: 22 + rng() * 14 + (i < 2 || i > 7 ? 8 : 0) });
      }
      for (const s of [-1, 1]) for (let i = 0; i < 5; i++) prims.push({ t: 'c', x: s * (R + 4 + rng() * 14), y: -legs * (1 - i / 4), r: 28 + rng() * 14 + i * 5 });
      break;
    }
    case 'kelp': {
      const n = 4 + Math.floor(rng() * 4);
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * 25 + (rng() - 0.5) * 14;
        const h = 260 + rng() * 230;
        const seg = 9;
        const bend = (rng() - 0.5) * 60;
        const at = (k: number) => x + Math.sin(k * 3 + i) * 9 + bend * k * k;
        for (let j = 0; j < seg; j++) {
          const a = j / seg;
          const b = (j + 1) / seg;
          limb(at(a), -h * a, at(b), -h * b, 3.4 - a * 1.2, 3.4 - b * 1.4);
          if (j) {
            const side = (i + j) % 2 ? 1 : -1;
            limb(at(a), -h * a, at(a) + side * 19, -h * a - 17 - rng() * 8, 4, 1);
            limb(at(a), -h * a - 9, at(a) - side * 16, -h * a - 25, 3.6, 0.9);
          }
        }
      }
      Object.assign(spec, { texel: 2, melt: 2, bevel: 4, form: 0, warp: 3 });
      out.sway = 0.75;
      break;
    }
    case 'school':
      out.fish = 22 + Math.floor(rng() * 20);
      prims.push({ t: 'c', x: 0, y: 0, r: 4 });
      break;
    case 'pagoda': {
      // Plate corals stacked like pagoda roofs, each rim strung with lights.
      const h = 230 + rng() * 240;
      const n = Math.round(h / 36);
      const lean = (rng() - 0.5) * 50;
      limb(0, 30, lean, -h, 17, 7);
      for (let i = 1; i <= n; i++) {
        const k = i / n;
        const y = -h * k;
        const x = lean * k;
        const w = lerp(66, 20, k) * (0.75 + rng() * 0.45);
        const tilt = (rng() - 0.5) * 9;
        limb(x - w, y + 3 - tilt, x, y - 6, 4.5, 8);
        limb(x, y - 6, x + w, y + 3 + tilt, 8, 4.5);
        lights.push([x - w, y + 1 - tilt, 15, i % 3], [x + w, y + 1 + tilt, 15, i % 3]);
      }
      Object.assign(spec, { melt: 7, bevel: 10, form: 0.4, warp: 5, texel: 2.5 });
      break;
    }
    case 'organpipe': {
      const n = 6 + Math.floor(rng() * 5);
      for (let i = 0; i < n; i++) {
        const k = i / (n - 1) - 0.5;
        const h = 130 + rng() * 210 * (1 - Math.abs(k));
        const x = k * 130;
        limb(x * 0.7, 20, x, -h, 9, 12);
        limb(x - 8, -h - 3, x + 8, -h - 3, 6, 6);
        lights.push([x, -h - 5, 22, accent()]);
      }
      Object.assign(spec, { melt: 3, bevel: 11, form: 0.5, warp: 4, texel: 2.5 });
      break;
    }
    case 'bigfan': {
      const c = accent();
      const grow = (x: number, y: number, a: number, len: number, r: number, d: number) => {
        const x1 = x + Math.cos(a) * len;
        const y1 = y + Math.sin(a) * len;
        limb(x, y, x1, y1, r, r * 0.78);
        if (d === 0) {
          if (rng() < 0.55) lights.push([x1, y1, 9, c]);
          return;
        }
        grow(x1, y1, a - 0.27 - rng() * 0.17, len * 0.83, r * 0.76, d - 1);
        grow(x1, y1, a + 0.27 + rng() * 0.17, len * 0.83, r * 0.76, d - 1);
      };
      grow(0, 20, -Math.PI / 2 + (rng() - 0.5) * 0.3, 50, 6, 4);
      Object.assign(spec, { melt: 2, bevel: 4, form: 0, warp: 2, texel: 2 });
      out.sway = 0.14;
      break;
    }
    case 'basalt': {
      // Organ pipes of basalt, broken off at different heights.
      const n = 5 + Math.floor(rng() * 5);
      const w = 25 + rng() * 9;
      const h = 230 + rng() * 260;
      for (let i = 0; i < n; i++) {
        const k = 1 - Math.abs(i / (n - 1) - 0.42);
        const hh = h * k * k * (0.7 + rng() * 0.45) + 40;
        prims.push({ t: 'b', x: (i - (n - 1) / 2) * w, y: -hh / 2 + 30, w: w - 1.5, h: hh + 60, round: 3 });
        if (rng() < 0.3) lights.push([(i - (n - 1) / 2) * w, -hh * (0.3 + rng() * 0.6), 11, accent()]);
      }
      Object.assign(spec, { style: 'facet', melt: 0, bevel: 9, form: 0, warp: 1.5, texel: 2.5 });
      break;
    }
    case 'hanging': {
      // Rock reaching down from somewhere above, trailing roots.
      const h = 190 + rng() * 170;
      for (let i = 0; i < 6; i++) prims.push({ t: 'c', x: (rng() - 0.5) * 40 * (1 - i / 6), y: (h * i) / 6, r: lerp(58, 13, i / 5) });
      for (let i = 0; i < 7; i++) {
        const x = (i - 3) * 13;
        const y = h * (0.35 + 0.1 * (3 - Math.abs(i - 3)));
        limb(x, y, x + (rng() - 0.5) * 20, y + 50 + rng() * 70, 2.6, 1);
        lights.push([x + (rng() - 0.5) * 10, y + 30 + rng() * 60, 8, accent()]);
      }
      Object.assign(spec, { style: 'facet', melt: 12, bevel: 16 });
      out.fadeTop = true;
      break;
    }
    case 'drifter': {
      // A giant jelly far off: a ribbed bell, long arms, a string of lights round the rim.
      const r = 46 + rng() * 26;
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI + (i / 8) * Math.PI;
        prims.push({ t: 'c', x: Math.cos(a) * r * 0.62, y: Math.sin(a) * r * 0.5, r: r * 0.36 });
        lights.push([Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.62 + 6, 11, i % 3]);
      }
      prims.push({ t: 'c', x: 0, y: -r * 0.2, r: r * 0.6 });
      for (let i = 0; i < 9; i++) {
        const x = (i - 4) * r * 0.2;
        const len = r * (2 + rng() * 2.1);
        limb(x, 0, x + (rng() - 0.5) * 30, len * 0.5, 3.2, 2.2);
        limb(x, len * 0.45, x + (rng() - 0.5) * 50, len, 2.2, 0.7);
      }
      Object.assign(spec, { melt: 5, bevel: r * 0.6, form: 0.1, warp: 2, texel: 2 });
      out.alpha = 0.55;
      break;
    }
    case 'colonnade': {
      const n = 3 + Math.floor(rng() * 3);
      const gap = 58;
      const h = 170 + rng() * 60;
      const broken = Math.floor(rng() * n);
      const span = (n - 1) * gap;
      for (let i = 0; i < n; i++) {
        const x = i * gap - span / 2;
        const hh = i === broken ? h * (0.3 + rng() * 0.35) : h;
        prims.push({ t: 'b', x, y: -hh / 2, w: 23, h: hh, round: 3 });
        if (i !== broken) prims.push({ t: 'b', x, y: -hh + 3, w: 35, h: 11, round: 2 });
        lights.push([x, -hh * 0.55, 12, 0]);
      }
      prims.push({ t: 'b', x: 0, y: 9, w: span + 70, h: 20, round: 2 }, { t: 'b', x: 0, y: 34, w: span + 104, h: 34, round: 2 });
      const a = broken > (n - 1) / 2 ? 0 : broken + 1;
      const b = broken > (n - 1) / 2 ? broken - 1 : n - 1;
      if (b > a) {
        const x0 = a * gap - span / 2 - 24;
        const x1 = b * gap - span / 2 + 24;
        prims.push({ t: 'b', x: (x0 + x1) / 2, y: -h - 11, w: x1 - x0, h: 22, round: 2 }, { t: 'p', pts: [x0 + 4, -h - 22, (x0 + x1) / 2, -h - 54, x1 - 4, -h - 22] });
      }
      Object.assign(spec, { melt: 0, bevel: 8, form: 0, warp: 1.6, texel: 2 });
      break;
    }
    case 'pylon': {
      // A leaning carved tower with a niche of light.
      const h = 230 + rng() * 210;
      const w = 48 + rng() * 26;
      const lean = (rng() - 0.5) * 34;
      prims.push({ t: 'p', pts: [-w * 0.72, 60, -w * 0.5 + lean, -h, w * 0.5 + lean, -h, w * 0.72, 60] });
      prims.push({ t: 'b', x: lean, y: -h - 6, w: w * 1.34, h: 16, round: 2 }, { t: 'b', x: lean, y: -h - 22, w: w * 0.9, h: 18, round: 2 });
      for (let i = 0; i < 3; i++) lights.push([lean * (0.8 - i * 0.24), -h * (0.8 - i * 0.24), 17, 0]);
      Object.assign(spec, { melt: 0, bevel: 11, form: 0, warp: 2.4, texel: 2.2 });
      break;
    }
    case 'colossus': {
      // A stone face, half sunk, its eye still faintly lit.
      prims.push({ t: 'p', pts: [-80, 80, -86, -80, -78, -122, -52, -148, -10, -158, 30, -150, 52, -126, 57, -96, 62, -84, 78, -56, 62, -48, 66, -33, 56, -26, 57, -8, 42, 2, 30, 34, 34, 80] });
      prims.push({ t: 'b', x: -14, y: -132, w: 128, h: 15, round: 4 });
      lights.push([39, -86, 20, 0]);
      Object.assign(spec, { melt: 7, bevel: 30, form: 0, warp: 3, texel: 2 });
      break;
    }
    case 'wall': {
      const h = 520 + rng() * 260;
      for (let i = 0; i < 13; i++) {
        const y = 60 - (h * i) / 12;
        prims.push({ t: 'c', x: Math.sin(i * 1.3 + seed) * 34 - 34, y, r: 62 + rng() * 44 });
        if (rng() < 0.6) lights.push([20 + rng() * 40, y, 9, accent()]);
      }
      Object.assign(spec, { style: 'facet', texel: 4, melt: 22, bevel: 32 });
      break;
    }
    case 'smoker': {
      const h = 150 + rng() * 130;
      for (let i = 0; i <= 8; i++) {
        const k = i / 8;
        prims.push({ t: 'c', x: Math.sin(i * 1.9 + seed) * 6, y: 20 - (h + 20) * k, r: lerp(42, 13, Math.pow(k, 0.6)) + rng() * 5 });
      }
      limb(24, 0, 34, -h * 0.5, 14, 8);
      lights.push([0, -h - 10, 34, 9], [34, -h * 0.5 - 8, 20, 9]);
      Object.assign(spec, { melt: 6, bevel: 15, warp: 5, texel: 2.4 });
      break;
    }
    case 'spires': {
      const n = 4 + Math.floor(rng() * 3);
      for (let i = 0; i < n; i++) {
        const x = (rng() - 0.5) * 110;
        const len = 150 + rng() * 250;
        prims.push({ t: 's', x, y: 50, a: -Math.PI / 2 + x * 0.004 + (rng() - 0.5) * 0.24, len, w: 26 + rng() * 30 });
        lights.push([x * 1.2, 40 - len * 0.72, 26, i % 3]);
      }
      crystalCrown(0, 30, 58, Math.floor(seed), prims);
      Object.assign(spec, { style: 'shard', melt: 0, warp: 0, texel: 1.8 });
      break;
    }
  }
  return out;
}

const cache = new Map<number, Formation[]>();

/** Formations of one tile of a layer: the same every time, so the ocean's backdrop is a place. */
export function formationTile(D: Depth, i: number): Formation[] {
  const key = D.id * 1e6 + i;
  let list = cache.get(key);
  if (list) return list;
  if (cache.size > 200) cache.clear();
  list = [];
  const worldY = ((i + 0.5) * D.tile) / D.f;
  if (worldY > 0) {
    const rng = mulberry32((Math.imul(i + 7919, 2654435761) ^ (D.id * 97531)) >>> 0);
    const margin = 420;
    const x0 = -margin;
    const x1 = WORLD.width * D.f + margin;
    const n = Math.max(2, Math.round((D.density * (x1 - x0) * D.tile) / 1e6));
    for (let k = 0; k < n; k++) {
      // One formation per column of a jittered grid, so they spread out instead of piling up.
      const x = lerp(x0, x1, (k + 0.15 + rng() * 0.7) / n);
      const y = (i + rng()) * D.tile;
      const zone = zoneAt(Math.max(0, y / D.f)).id;
      const kinds = D.kinds[zone];
      const kind = kinds[Math.floor(rng() * kinds.length)];
      // A dozen of each shape is plenty: sharing them keeps the bakes few.
      const seed = Math.floor(rng() * 6) + kind.length * 10;
      const b = buildFormation(kind, seed);
      let top = 0;
      let bottom = 0;
      let half = 0;
      for (const p of b.spec.prims) {
        const ys = p.t === 'l' ? [p.y0, p.y1] : p.t === 'p' ? p.pts.filter((_, q) => q % 2) : p.t === 'b' ? [p.y - p.h / 2, p.y + p.h / 2] : p.t === 's' ? [p.y, p.y + Math.sin(p.a) * p.len] : [p.y - p.r, p.y + p.r];
        const xs = p.t === 'l' ? [p.x0, p.x1] : p.t === 'p' ? p.pts.filter((_, q) => !(q % 2)) : p.t === 'b' ? [p.x - p.w / 2, p.x + p.w / 2] : p.t === 's' ? [p.x, p.x + Math.cos(p.a) * p.len] : [p.x - p.r, p.x + p.r];
        for (const v of ys) {
          top = Math.max(top, -v);
          bottom = Math.max(bottom, v);
        }
        for (const v of xs) half = Math.max(half, Math.abs(v));
      }
      // Nothing breaks the surface.
      if (kind !== 'school' && (y - top) / D.f < 330) continue;
      list.push({ kind, key: `${kind}:${seed}`, zone, x, y, seed: seed + rng() * TAU, flip: rng() < 0.5 ? -1 : 1, top: top + 30, bottom: bottom + 30, half: half + 40, ...b });
    }
  }
  cache.set(key, list);
  return list;
}
