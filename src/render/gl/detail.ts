import { clamp, lerp, mulberry32 } from '../../core/math';

/**
 * Surface detail, generated once at start-up instead of downloaded: tileable maps the scene
 * shader lays over every rock, wall and coral. Each texel packs a normal (R, G), a height (B)
 * and a cavity or cell value (A).
 */

export const DETAIL_SIZE = 256;

/** Value noise that repeats every `period` cells, so the maps tile without a seam. */
export function tileNoise(seed: number, period: number): (x: number, y: number) => number {
  const rng = mulberry32(seed);
  const lattice = new Float32Array(period * period);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rng();
  const at = (ix: number, iy: number) => lattice[(((iy % period) + period) % period) * period + (((ix % period) + period) % period)];
  return (x, y) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    return lerp(lerp(at(ix, iy), at(ix + 1, iy), u), lerp(at(ix, iy + 1), at(ix + 1, iy + 1), u), v);
  };
}

/** Packs a height field into normal, height and an extra channel. */
function pack(h: Float32Array, extra: Float32Array, strength: number): Uint8Array {
  const N = DETAIL_SIZE;
  const out = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const o = y * N + x;
      const dx = (h[y * N + ((x + 1) % N)] - h[y * N + ((x + N - 1) % N)]) * strength;
      const dy = (h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x]) * strength;
      const m = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      out[o * 4] = clamp(-dx * m * 127 + 128, 0, 255);
      out[o * 4 + 1] = clamp(-dy * m * 127 + 128, 0, 255);
      out[o * 4 + 2] = clamp(h[o], 0, 1) * 255;
      out[o * 4 + 3] = clamp(extra[o], 0, 1) * 255;
    }
  }
  return out;
}

/** Distance to the nearest border between tiling random cells: long, angular fractures. */
function fractures(seed: number, G: number): (u: number, v: number) => number {
  const rng = mulberry32(seed);
  const pts = Array.from({ length: G * G }, () => [rng(), rng()]);
  return (u, v) => {
    const gx = u * G;
    const gy = v * G;
    const cx = Math.floor(gx);
    const cy = Math.floor(gy);
    let a = 9;
    let b = 9;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const p = pts[(((cy + j) % G + G) % G) * G + (((cx + i) % G + G) % G)];
        const d = Math.hypot(cx + i + p[0] - gx, cy + j + p[1] - gy);
        if (d < a) {
          b = a;
          a = d;
        } else if (d < b) b = d;
      }
    }
    return b - a;
  };
}

/** Weathered stone: soft lumps cut by fine cracks. A holds the cracks (0 deep in one, 1 open face). */
export function rockDetail(): Uint8Array {
  const N = DETAIL_SIZE;
  const octaves = [4, 8, 16, 32, 64].map((p, i) => ({ p, f: tileNoise(11 + i * 7, p), a: 0.5 ** i }));
  const warp = tileNoise(91, 4);
  const major = fractures(131, 4);
  const minor = fractures(137, 9);
  const worn = tileNoise(149, 5);
  const h = new Float32Array(N * N);
  const cavity = new Float32Array(N * N);
  let lo = Infinity;
  let hi = -Infinity;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const v = y / N;
      const w = (warp(u * 4, v * 4) - 0.5) * 0.09;
      let s = 0;
      for (const o of octaves) s += o.a * o.f((u + w) * o.p, (v - w) * o.p);
      // Cracks open and heal along their length, so they never read as a net.
      const age = worn(u * 5, v * 5);
      const rough = (octaves[3].f(u * 32, v * 32) - 0.5) * 0.02;
      const cr = Math.min(
        lerp(1, clamp(major(u + w + rough, v - w + rough) / 0.09, 0, 1), clamp(age * 2.4 - 0.6, 0, 1)),
        lerp(1, clamp(minor(u - w + rough, v + w - rough) / 0.14, 0, 1), clamp(1.1 - age * 1.8, 0, 0.7)),
      );
      const o = y * N + x;
      h[o] = s + cr * 0.26;
      cavity[o] = cr;
      lo = Math.min(lo, h[o]);
      hi = Math.max(hi, h[o]);
    }
  }
  for (let i = 0; i < h.length; i++) h[i] = (h[i] - lo) / (hi - lo);
  return pack(h, cavity, 9);
}

/** Polyps: a crowd of small domes, no two alike. A holds each dome's own random value. */
export function growthDetail(): Uint8Array {
  const N = DETAIL_SIZE;
  const G = 15;
  const rng = mulberry32(4242);
  const cells: [number, number, number, number][] = [];
  for (let i = 0; i < G * G; i++) cells.push([rng(), rng(), 0.6 + rng() * 0.6, rng()]);
  const h = new Float32Array(N * N);
  const id = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const gx = (x / N) * G;
      const gy = (y / N) * G;
      const cx = Math.floor(gx);
      const cy = Math.floor(gy);
      let best = 9;
      let val = 0;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const c = cells[((cy + j + G) % G) * G + ((cx + i + G) % G)];
          const d = Math.hypot(cx + i + c[0] - gx, cy + j + c[1] - gy) / c[2];
          if (d < best) {
            best = d;
            val = c[3];
          }
        }
      }
      const o = y * N + x;
      h[o] = Math.sqrt(Math.max(0, 1 - best * best * 1.5));
      id[o] = val;
    }
  }
  return pack(h, id, 3.2);
}

/** One tile of water caustics: bright, sharp-edged webs of light (in every channel). */
export function causticDetail(time = 1.9): Uint8Array {
  const N = DETAIL_SIZE;
  const out = new Uint8Array(N * N * 4);
  const inten = 0.005;
  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const x0 = (px / N) * Math.PI * 2 - 250;
      const y0 = (py / N) * Math.PI * 2 - 250;
      let ix = x0;
      let iy = y0;
      let col = 1;
      for (let n = 0; n < 4; n++) {
        const t = time * (1 - 3.5 / (n + 1));
        const nx = x0 + Math.cos(t - ix) + Math.sin(t + iy);
        const ny = y0 + Math.sin(t - iy) + Math.cos(t + ix);
        ix = nx;
        iy = ny;
        col += 1 / Math.hypot(x0 / (Math.sin(ix + t) / inten), y0 / (Math.cos(iy + t) / inten));
      }
      const c = 1.17 - Math.pow(col / 4, 1.4);
      const v = clamp(Math.pow(Math.abs(c), 6) * 1.5, 0, 1) * 255;
      out.fill(v, (py * N + px) * 4, (py * N + px) * 4 + 4);
    }
  }
  return out;
}
