import type { ZoneId } from '../../content/types';
import type { Coral } from '../../sim/world';
import { TAU, lerp, mulberry32 } from '../../core/math';
import type { Prim, ReliefSpec } from './relief';

/**
 * What grows on the reef. Each species is a small set of limbs and domes rooted at (0, 0) and
 * growing toward -y, about 60 units tall; the scene bakes a few variants of each and plants
 * them along the crowns of every reef cluster, swaying with the swell.
 */

export type FloraKind = 'staghorn' | 'table' | 'brain' | 'tubes' | 'fan' | 'anemone' | 'grass' | 'fingers' | 'grapes' | 'plume';

export interface FloraShape extends ReliefSpec {
  /** 0 rigid .. 1 as limp as grass. */
  sway: number;
  /** Points that glow where the biome does: [x, y, size]. */
  tips: [number, number, number][];
}

export const FLORA_VARIANTS = 2;

/** Which species colonise each biome; repeats weight the pick. Bare biomes stay bare. */
export const FLORA_BY_ZONE: Record<ZoneId, { kinds: FloraKind[]; density: number }> = {
  shallows: { kinds: ['staghorn', 'table', 'brain', 'tubes', 'fan', 'anemone', 'grass', 'grass', 'fingers', 'brain'], density: 1 },
  gardens: { kinds: ['anemone', 'tubes', 'fan', 'grapes', 'anemone', 'fingers', 'table', 'plume'], density: 0.95 },
  twilight: { kinds: ['fan', 'plume', 'tubes', 'grapes'], density: 0.5 },
  forgotten: { kinds: ['grass', 'fan', 'grapes'], density: 0.4 },
  abyss: { kinds: ['plume', 'plume', 'tubes'], density: 0.34 },
  hadal: { kinds: [], density: 0 },
};

export function buildFlora(kind: FloraKind, variant: number): FloraShape {
  const rng = mulberry32(variant * 977 + kind.length * 131 + kind.charCodeAt(0) * 17);
  const prims: Prim[] = [];
  const tips: [number, number, number][] = [];
  const limb = (x0: number, y0: number, x1: number, y1: number, r0: number, r1: number) => prims.push({ t: 'l', x0, y0, x1, y1, r0, r1 });
  let sway = 0;
  let melt = 3;
  let bevel = 7;
  let form = 0.5;
  switch (kind) {
    case 'staghorn': {
      const grow = (x: number, y: number, a: number, len: number, r: number, d: number) => {
        const x1 = x + Math.cos(a) * len;
        const y1 = y + Math.sin(a) * len;
        limb(x, y, x1, y1, r, r * 0.78);
        if (d === 0) {
          tips.push([x1, y1, 7]);
          return;
        }
        const fork = 0.34 + rng() * 0.28;
        grow(x1, y1, a - fork, len * (0.72 + rng() * 0.16), r * 0.78, d - 1);
        grow(x1, y1, a + fork + rng() * 0.12, len * (0.7 + rng() * 0.18), r * 0.78, d - 1);
      };
      for (const a of [-2.2, -1.62, -1.02]) grow((a + 1.6) * 9, 4, a + (rng() - 0.5) * 0.2, 17 + rng() * 5, 4.6, 2);
      bevel = 4;
      melt = 2;
      break;
    }
    case 'table': {
      // Broad plates on a short foot, each edge turned up, the lower ones shaded by those above.
      limb(0, 10, 2, -30, 11, 6);
      for (const [w, y, x] of [[26, -8, 14], [31, -19, -11], [40, -32, 3]] as const) {
        limb(x - w, y - 4, x, y, 2.6, 5);
        limb(x, y, x + w, y - 4 - rng() * 3, 5, 2.6);
        const n = Math.round(w / 5);
        for (let i = 0; i <= n; i++) {
          const px = x - w + (i / n) * w * 2;
          limb(px, y - 4, px + (rng() - 0.5) * 2, y - 7 - rng() * 3.5, 2.5, 1.9);
        }
      }
      bevel = 5;
      break;
    }
    case 'brain': {
      prims.push({ t: 'c', x: 0, y: -2, r: 25 + rng() * 5 });
      if (variant % 2) prims.push({ t: 'c', x: 24, y: 6, r: 15 });
      else prims.push({ t: 'c', x: -23, y: 4, r: 17 });
      bevel = 22;
      form = 0.4;
      melt = 3;
      break;
    }
    case 'tubes': {
      const n = 4 + variant;
      for (let i = 0; i < n; i++) {
        const k = i / (n - 1) - 0.5;
        const h = 34 + rng() * 34;
        const x1 = k * 52 + (rng() - 0.5) * 6;
        limb(k * 24, 6, x1, -h, 5.4, 8.2);
        // The flared lip.
        limb(x1 - 5, -h - 3, x1 + 5, -h - 3, 4.4, 4.4);
        tips.push([x1, -h - 3, 11]);
      }
      melt = 1.5;
      bevel = 8;
      break;
    }
    case 'fan': {
      const grow = (x: number, y: number, a: number, len: number, r: number, d: number) => {
        const x1 = x + Math.cos(a) * len;
        const y1 = y + Math.sin(a) * len;
        limb(x, y, x1, y1, r, r * 0.8);
        if (d === 0) {
          if (rng() < 0.4) tips.push([x1, y1, 5]);
          return;
        }
        grow(x1, y1, a - 0.26 - rng() * 0.18, len * 0.82, r * 0.78, d - 1);
        grow(x1, y1, a + 0.26 + rng() * 0.18, len * 0.82, r * 0.78, d - 1);
      };
      grow(0, 4, -Math.PI / 2 + (variant ? 0.14 : -0.1), 17, 2.8, 4);
      sway = 0.28;
      melt = 1;
      bevel = 2.4;
      break;
    }
    case 'anemone': {
      limb(-6, 9, 6, 9, 15, 15);
      limb(0, 6, 0, -8, 14, 10);
      for (let i = 0; i < 17; i++) {
        const k = i / 16 - 0.5;
        const a = -Math.PI / 2 + k * 2.5 + (rng() - 0.5) * 0.12;
        const len = 24 + rng() * 15;
        const x0 = k * 19;
        const mx = x0 + Math.cos(a) * len * 0.55;
        const my = -13 + Math.sin(a) * len * 0.55;
        const b = a + (rng() - 0.5) * 0.8;
        const x1 = mx + Math.cos(b) * len * 0.5;
        const y1 = my + Math.sin(b) * len * 0.5;
        limb(x0, -13, mx, my, 2.7, 2.2);
        limb(mx, my, x1, y1, 2.2, 2.5);
        if (i % 2 === 0) tips.push([x1, y1, 6]);
      }
      sway = 0.5;
      melt = 1.2;
      bevel = 4;
      break;
    }
    case 'grass': {
      for (let i = 0; i < 9; i++) {
        const x = (i - 4) * 4.6;
        const h = 36 + rng() * 34;
        const lean = (i - 4) * 3 + (rng() - 0.5) * 16;
        limb(x, 6, x + lean * 0.3, -h * 0.5, 2.9, 2.5);
        limb(x + lean * 0.3, -h * 0.5, x + lean, -h, 2.5, 0.7);
      }
      sway = 1;
      melt = 0;
      bevel = 2.4;
      break;
    }
    case 'fingers': {
      for (let i = 0; i < 8; i++) {
        const k = i / 7 - 0.5;
        const h = 26 + rng() * 24 - Math.abs(k) * 12;
        limb(k * 34, 6, k * 54, -h, 6, 6.6);
        tips.push([k * 54, -h, 8]);
      }
      melt = 2;
      bevel = 7;
      break;
    }
    case 'grapes': {
      for (let i = 0; i < 19; i++) {
        const a = rng() * TAU;
        const d = Math.sqrt(rng()) * 23;
        const c = { x: Math.cos(a) * d * 1.2, y: -10 + Math.sin(a) * d * 0.75, r: 6 + rng() * 4.5 };
        prims.push({ t: 'c', ...c });
        if (i % 3 === 0) tips.push([c.x, c.y, 10]);
      }
      melt = 0.6;
      bevel = 8;
      form = 0.8;
      break;
    }
    case 'plume': {
      // Feather-duster worms: a stiff tube each, with a crown of fine plumes.
      for (let i = 0; i < 4; i++) {
        const x = (i - 1.5) * 15 + (rng() - 0.5) * 6;
        const h = 24 + rng() * 26;
        limb(x * 0.6, 6, x, -h, 3.2, 3);
        for (let j = 0; j < 9; j++) {
          const a = -Math.PI / 2 + (j - 4) * 0.27;
          limb(x, -h, x + Math.cos(a) * 15, -h + Math.sin(a) * 16, 1.5, 0.8);
        }
        tips.push([x, -h - 8, 12]);
      }
      sway = 0.3;
      melt = 0.8;
      bevel = 3;
      break;
    }
  }
  return { prims, tips, sway, melt, bevel, form, style: 'soft', texel: 0.85, warp: 0, seed: variant * 13 + 5 };
}

export interface Planted {
  kind: FloraKind;
  variant: number;
  x: number;
  y: number;
  scale: number;
  rot: number;
  flip: number;
  phase: number;
  /** Index into the biome's living colours. */
  hue: number;
  /** Rooted on the face of the rock rather than behind its skyline. */
  front: boolean;
}

function noise(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Plants a cluster: along every exposed crown, leaning out from the rock, never inside a neighbour. */
export function plantCluster(circles: readonly Coral[], zone: ZoneId, seed: number): Planted[] {
  const { kinds, density } = FLORA_BY_ZONE[zone];
  const out: Planted[] = [];
  if (!kinds.length) return out;
  circles.forEach((c, i) => {
    const n = Math.min(9, Math.round((c.r / 13) * density));
    for (let k = 0; k < n; k++) {
      const s = seed + i * 31 + k * 7.7;
      const a = -Math.PI / 2 + ((k + 0.5) / n - 0.5) * 2.3 + (noise(s) - 0.5) * 0.3;
      const front = noise(s + 3) < 0.42;
      const root = c.r * (front ? 0.5 + noise(s + 4) * 0.32 : 0.93);
      const x = c.x + Math.cos(a) * root;
      const y = c.y + Math.sin(a) * root;
      if (!front && circles.some((o) => o !== c && Math.hypot(x - o.x, y - o.y) < o.r * 0.92)) continue;
      const kind = kinds[Math.floor(noise(s + 1) * kinds.length)];
      out.push({
        kind,
        variant: noise(s + 2) < 0.5 ? 0 : 1,
        x,
        y,
        scale: lerp(0.3, 0.66, noise(s + 5)) * (front ? 0.72 : 1),
        rot: (a + Math.PI / 2) * (kind === 'table' ? 0.15 : front ? 0.35 : 0.6),
        flip: noise(s + 6) < 0.5 ? -1 : 1,
        phase: noise(s + 7) * TAU,
        hue: Math.floor(noise(s + 8) * 97),
        front,
      });
    }
  });
  return out;
}
