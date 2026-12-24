import { TAU, clamp, mulberry32 } from '../../core/math';

/**
 * Reliefs: a shape described by a handful of primitives, baked into a small field the scene
 * shader lights per pixel. Each texel holds which way the surface faces (R, G), how far the
 * edge is (B, so silhouettes stay crisp at any zoom) and how sheltered the spot is (A).
 * The field is soft and low-resolution on purpose; fine texture is added in the shader.
 */

export type Prim =
  | { t: 'c'; x: number; y: number; r: number }
  /** A tapered limb from one round end to the other. */
  | { t: 'l'; x0: number; y0: number; x1: number; y1: number; r0: number; r1: number }
  | { t: 'b'; x: number; y: number; w: number; h: number; round: number }
  /** A crystal: base at (x, y), growing `len` along `a`, faceted down its length. */
  | { t: 's'; x: number; y: number; a: number; len: number; w: number }
  | { t: 'p'; pts: number[] };

/** How the surface breaks: worn smooth, split into angular faces, laid in courses, or crystal. */
export type ReliefStyle = 'soft' | 'facet' | 'block' | 'shard';

export interface ReliefSpec {
  prims: Prim[];
  style: ReliefStyle;
  /** Local units per texel. */
  texel: number;
  /** How far neighbouring primitives melt into each other. */
  melt: number;
  /** Width of the rounded shoulder at the edge. */
  bevel: number;
  /** How much each round primitive keeps its own volume (0 one mass .. 1 a pile of boulders). */
  form: number;
  /** Large-scale wobble of the outline, in local units. */
  warp: number;
  seed: number;
}

export interface Relief {
  data: Uint8Array;
  w: number;
  h: number;
  /** Local coordinates of the first texel's corner, and the size covered. */
  x0: number;
  y0: number;
  sw: number;
  sh: number;
}

/** The edge channel spans this many local units either side of the outline. */
export const EDGE_RANGE = 24;

const LATTICE = (() => {
  const rng = mulberry32(777);
  return Float32Array.from({ length: 64 * 64 }, () => rng());
})();

/** Smooth noise over the plane, 0..1. */
export function softNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let fx = x - ix;
  let fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = LATTICE[((iy & 63) << 6) | (ix & 63)];
  const b = LATTICE[((iy & 63) << 6) | ((ix + 1) & 63)];
  const c = LATTICE[(((iy + 1) & 63) << 6) | (ix & 63)];
  const d = LATTICE[(((iy + 1) & 63) << 6) | ((ix + 1) & 63)];
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}

function cell(n: number, m: number, k: number): number {
  const v = Math.sin(n * 127.1 + m * 311.7 + k * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

/** Signed distance to one primitive: negative inside. */
export function primDistance(p: Prim, x: number, y: number): number {
  switch (p.t) {
    case 'c':
      return Math.hypot(x - p.x, y - p.y) - p.r;
    case 'l': {
      const dx = p.x1 - p.x0;
      const dy = p.y1 - p.y0;
      const k = clamp(((x - p.x0) * dx + (y - p.y0) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      return Math.hypot(x - p.x0 - dx * k, y - p.y0 - dy * k) - (p.r0 + (p.r1 - p.r0) * k);
    }
    case 'b': {
      const qx = Math.abs(x - p.x) - p.w / 2 + p.round;
      const qy = Math.abs(y - p.y) - p.h / 2 + p.round;
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - p.round;
    }
    case 's': {
      const [u, v] = shardFrame(p, x, y);
      // Half-width: narrow at the root, full by a fifth of the way, cut to a point over the last quarter.
      const half = shardHalf(p, v);
      return Math.max(Math.abs(u) - half, v - p.len, -v);
    }
    case 'p': {
      const q = p.pts;
      let d = Infinity;
      let inside = false;
      for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) {
        const ex = q[j] - q[i];
        const ey = q[j + 1] - q[i + 1];
        const wx = x - q[i];
        const wy = y - q[i + 1];
        const k = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey || 1), 0, 1);
        d = Math.min(d, Math.hypot(wx - ex * k, wy - ey * k));
        if (q[i + 1] > y !== q[j + 1] > y && x < ((q[j] - q[i]) * (y - q[i + 1])) / (q[j + 1] - q[i + 1]) + q[i]) inside = !inside;
      }
      return inside ? -d : d;
    }
  }
}

type Shard = Extract<Prim, { t: 's' }>;

/** A point in a shard's own frame: across it, and along it from the root. */
function shardFrame(p: Shard, x: number, y: number): [number, number] {
  const c = Math.cos(p.a);
  const s = Math.sin(p.a);
  const dx = x - p.x;
  const dy = y - p.y;
  return [-dx * s + dy * c, dx * c + dy * s];
}

function shardHalf(p: Shard, v: number): number {
  const k = clamp(v / p.len, 0, 1);
  return p.w * 0.5 * (k < 0.2 ? 0.7 + k * 1.5 : k > 0.74 ? Math.max(0, (1 - k) / 0.26) : 1);
}

function bounds(prims: Prim[]): [number, number, number, number] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const add = (x: number, y: number, r: number) => {
    x0 = Math.min(x0, x - r);
    y0 = Math.min(y0, y - r);
    x1 = Math.max(x1, x + r);
    y1 = Math.max(y1, y + r);
  };
  for (const p of prims) {
    if (p.t === 'c') add(p.x, p.y, p.r);
    else if (p.t === 'l') {
      add(p.x0, p.y0, p.r0);
      add(p.x1, p.y1, p.r1);
    } else if (p.t === 'b') {
      add(p.x - p.w / 2, p.y - p.h / 2, 0);
      add(p.x + p.w / 2, p.y + p.h / 2, 0);
    } else if (p.t === 's') {
      add(p.x, p.y, p.w / 2);
      add(p.x + Math.cos(p.a) * p.len, p.y + Math.sin(p.a) * p.len, p.w / 4);
    } else for (let i = 0; i < p.pts.length; i += 2) add(p.pts[i], p.pts[i + 1], 0);
  }
  return [x0, y0, x1, y1];
}

/** Texels along one side of a patch. */
const PATCH = 16;

/** Courses of masonry for the ruins. */
const COURSE = 25;
const BLOCK = 46;

export function bakeRelief(spec: ReliefSpec): Relief {
  const { prims, texel, melt, bevel, form, warp, seed, style } = spec;
  const [bx0, by0, bx1, by1] = bounds(prims);
  const pad = 8 + warp + (style === 'block' ? 12 : 0);
  const x0 = bx0 - pad;
  const y0 = by0 - pad;
  const w = Math.max(4, Math.ceil((bx1 - bx0 + pad * 2) / texel));
  const h = Math.max(4, Math.ceil((by1 - by0 + pad * 2) / texel));
  const dist = new Float32Array(w * h);
  const height = new Float32Array(w * h);
  const facing = new Float32Array(style === 'soft' ? 0 : w * h * 2);
  const seam = new Float32Array(w * h).fill(1);
  const sx = (seed % 61) * 1.7;
  const sy = (seed % 37) * 2.3;

  // Only shapes close to a patch can touch it, so each patch keeps its own short list.
  const reach = EDGE_RANGE + melt + warp + (style === 'block' ? BLOCK : 0);
  const boxes = prims.map((p) => bounds([p]));
  let near = prims;
  const gather = (i: number, j: number) => {
    const px0 = x0 + i * texel - reach;
    const py0 = y0 + j * texel - reach;
    const px1 = px0 + PATCH * texel + reach * 2;
    const py1 = py0 + PATCH * texel + reach * 2;
    near = prims.filter((_, k) => boxes[k][0] < px1 && boxes[k][2] > px0 && boxes[k][1] < py1 && boxes[k][3] > py0);
  };

  /** Melted union of every primitive, and the height their own volumes add. */
  let bulge = 0;
  const union = (x: number, y: number): number => {
    let d = 1e9;
    bulge = 0;
    for (const p of near) {
      const e = primDistance(p, x, y);
      if (e < d + melt && melt > 0) {
        const k = clamp(0.5 + (0.5 * (d - e)) / melt, 0, 1);
        d = d + (e - d) * k - melt * k * (1 - k);
      } else if (e < d) d = e;
      if (form > 0 && e < 0) {
        const r = p.t === 'c' ? p.r : p.t === 'l' ? Math.max(p.r0, p.r1) : bevel;
        const t = clamp(-e / r, 0, 1);
        bulge = Math.max(bulge, r * Math.sqrt(t * (2 - t)));
      }
    }
    return d;
  };

  for (let pj = 0; pj < h; pj += PATCH) for (let pi = 0; pi < w; pi += PATCH) {
    gather(pi, pj);
    for (let j = pj; j < Math.min(h, pj + PATCH); j++) for (let i = pi; i < Math.min(w, pi + PATCH); i++) {
      const o = j * w + i;
      let x = x0 + (i + 0.5) * texel;
      let y = y0 + (j + 0.5) * texel;
      if (warp > 0) {
        x += (softNoise(x / 34 + sx, y / 34 + sy) - 0.5) * warp * 2;
        y += (softNoise(x / 34 + sy + 9, y / 34 + sx) - 0.5) * warp * 2;
      }
      if (style === 'block') {
        // Whole stones only: a block stands if its middle is inside the shape, each a little out of true.
        const row = Math.floor(y / COURSE);
        const shift = (row & 1) * BLOCK * 0.5 + cell(row, 3, seed % 97) * 14;
        const col = Math.floor((x + shift) / BLOCK);
        const cx = (col + 0.5) * BLOCK - shift;
        const cy = (row + 0.5) * COURSE;
        const r1 = cell(col, row, seed % 97);
        const inside = union(cx, cy) < 3 + (r1 - 0.5) * 12;
        const lean = (r1 - 0.5) * 0.09;
        const lx = x - cx - (y - cy) * lean;
        const ly = y - cy + (x - cx) * lean;
        const d = primDistance({ t: 'b', x: 0, y: 0, w: BLOCK - 2, h: COURSE - 1.6, round: 4 }, lx, ly);
        const core = union(x, y) + 9;
        const own = inside ? d : 1e3;
        dist[o] = Math.min(own, core);
        const edge = clamp(-own / 6, 0, 1);
        height[o] = inside ? 10 * Math.sqrt(edge * (2 - edge)) + r1 * 5 : 0;
        facing[o * 2] = (r1 - 0.5) * 0.35;
        facing[o * 2 + 1] = (cell(row, col, 5) - 0.6) * 0.3;
        seam[o] = inside ? 0.35 + 0.65 * edge : 0.25;
        continue;
      }
      const d = union(x, y);
      dist[o] = d;
      if (style === 'shard') {
        // The last crystal drawn here is the nearest one; its facets are flat, with hard edges between.
        for (let k = near.length - 1; k >= 0; k--) {
          const p = near[k];
          if (p.t !== 's' || primDistance(p, x, y) > texel * 0.5) continue;
          const [u, v] = shardFrame(p, x, y);
          const q = clamp(u / (shardHalf(p, v) || 1), -1, 1);
          const split = 0.18 + (cell(prims.indexOf(p), 2, seed % 53) - 0.5) * 0.5;
          const tip = v / p.len > 0.74 ? 0.45 : 0;
          const across = q < split - 0.62 ? -0.82 : q < split ? -0.18 : 0.66;
          facing[o * 2] = -Math.sin(p.a) * across + Math.cos(p.a) * tip;
          facing[o * 2 + 1] = Math.cos(p.a) * across + Math.sin(p.a) * tip;
          const ridge = Math.min(Math.abs(q - split), Math.abs(q - split + 0.62));
          seam[o] = (0.2 + 0.55 * Math.pow(clamp(v / p.len, 0, 1), 1.6)) * (ridge < 0.09 ? 1.7 : 1);
          break;
        }
        continue;
      }
      const t = clamp(-d / bevel, 0, 1);
      let hgt = bevel * 0.85 * Math.sqrt(t * (2 - t)) + bulge * form;
      hgt += (softNoise(x / 19 + sx, y / 19 + sy) - 0.5) * Math.min(9, bevel * 0.4) * t;
      if (style === 'facet') {
        // Angular rock: cells of a coarse, leaning lattice, each face tilted its own way.
        const S = 30;
        const gx = Math.floor(x / S);
        const gy = Math.floor(y / (S * 1.7));
        let best = 1e9;
        let next = 1e9;
        let bi = 0;
        let bj = 0;
        for (let jj = -1; jj <= 1; jj++) {
          for (let ii = -1; ii <= 1; ii++) {
            const cx = (gx + ii + cell(gx + ii, gy + jj, 1)) * S;
            const cy = (gy + jj + cell(gx + ii, gy + jj, 2)) * S * 1.7;
            const dd = Math.hypot(x - cx, (y - cy) * 0.6);
            if (dd < best) {
              next = best;
              best = dd;
              bi = gx + ii;
              bj = gy + jj;
            } else if (dd < next) next = dd;
          }
        }
        facing[o * 2] = (cell(bi, bj, 3) - 0.5) * 1.6;
        facing[o * 2 + 1] = (cell(bi, bj, 4) - 0.55) * 1.2;
        seam[o] = 0.45 + 0.55 * clamp((next - best) / 3.5, 0, 1);
        hgt += cell(bi, bj, 6) * 5 * t;
      }
      height[o] = hgt;
    }
  }

  if (style === 'shard') {
    // Flat facets meet in hard steps; a pass of smoothing keeps their edges from stair-stepping.
    blur(facing, w, h, 2);
    blur(seam, w, h, 1);
  }
  const data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const o = j * w + i;
      const l = height[j * w + Math.max(0, i - 1)];
      const r = height[j * w + Math.min(w - 1, i + 1)];
      const u = height[Math.max(0, j - 1) * w + i];
      const d = height[Math.min(h - 1, j + 1) * w + i];
      let nx = -(r - l) / (2 * texel);
      let ny = -(d - u) / (2 * texel);
      if (style === 'shard') {
        nx = facing[o * 2];
        ny = facing[o * 2 + 1];
      } else if (facing.length) {
        nx += facing[o * 2];
        ny += facing[o * 2 + 1];
      }
      const m = style === 'shard' ? 1 : 1 / Math.sqrt(nx * nx + ny * ny + 1);
      // Hollows between lumps gather shade; so does the band just inside the edge.
      const hollow = clamp((l + r + u + d - 4 * height[o]) / (texel * 3), 0, 1);
      data[o * 4] = clamp(nx * m * 127 + 128, 0, 255);
      data[o * 4 + 1] = clamp(ny * m * 127 + 128, 0, 255);
      data[o * 4 + 2] = clamp(dist[o] / EDGE_RANGE, -1, 1) * 127 + 128;
      data[o * 4 + 3] = clamp(seam[o] * (1 - hollow * 0.75), 0, 1) * 255;
    }
  }
  return { data, w, h, x0, y0, sw: w * texel, sh: h * texel };
}

/** Averages each value with its neighbours, in place. */
function blur(a: Float32Array, w: number, h: number, channels: number): void {
  const src = a.slice();
  for (let j = 1; j < h - 1; j++) {
    for (let i = 1; i < w - 1; i++) {
      for (let c = 0; c < channels; c++) {
        let sum = 0;
        for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) sum += src[((j + y) * w + i + x) * channels + c] * (x && y ? 1 : x || y ? 2 : 4);
        a[(j * w + i) * channels + c] = sum / 16;
      }
    }
  }
}

/** Crystals filling one round of collision: a crown of shards that reaches the circle's edge. */
export function crystalCrown(x: number, y: number, r: number, seed: number, out: Prim[]): void {
  const rng = mulberry32(seed);
  const n = 7 + Math.floor(rng() * 4);
  const turn = rng() * TAU;
  // Side shards first, upright ones last, so the tall ones stand in front.
  const list = Array.from({ length: n }, (_, i) => turn + (i / n) * TAU + (rng() - 0.5) * 0.35).sort((a, b) => Math.sin(b) - Math.sin(a));
  for (const a of list) {
    const len = r * (0.86 + rng() * 0.26);
    out.push({ t: 's', x: x - Math.cos(a) * r * 0.12, y: y - Math.sin(a) * r * 0.12, a, len: len + r * 0.12, w: r * (0.5 + rng() * 0.22) });
  }
}
