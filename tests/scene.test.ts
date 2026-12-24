import { describe, expect, it } from 'vitest';
import { Governor } from '../src/render/governor';
import { DETAIL_SIZE, growthDetail, rockDetail, tileNoise } from '../src/render/gl/detail';
import { plantCluster } from '../src/render/gl/flora';
import { DEPTHS, formationTile } from '../src/render/gl/formations';
import { EDGE_RANGE, bakeRelief, type ReliefSpec } from '../src/render/gl/relief';
import { rockSpec } from '../src/render/gl/scene';
import { World } from '../src/sim/world';

const spec = (over: Partial<ReliefSpec> = {}): ReliefSpec => ({ prims: [{ t: 'c', x: 0, y: 0, r: 40 }], style: 'soft', texel: 1, melt: 0, bevel: 20, form: 0, warp: 0, seed: 1, ...over });

describe('surface detail', () => {
  it('repeats without a seam', () => {
    const f = tileNoise(5, 6);
    for (const [x, y] of [[0.3, 2.7], [4.1, 5.9]]) {
      expect(f(x + 6, y)).toBeCloseTo(f(x, y), 6);
      expect(f(x, y - 6)).toBeCloseTo(f(x, y), 6);
    }
    // Neighbours across the edge differ no more than neighbours elsewhere.
    for (const map of [rockDetail(), growthDetail()]) {
      expect(map.length).toBe(DETAIL_SIZE * DETAIL_SIZE * 4);
      let edge = 0;
      let inner = 0;
      for (let y = 0; y < DETAIL_SIZE; y++) {
        const at = (x: number) => map[(y * DETAIL_SIZE + x) * 4 + 2];
        edge += Math.abs(at(0) - at(DETAIL_SIZE - 1));
        inner += Math.abs(at(100) - at(101));
      }
      expect(edge).toBeLessThan(inner * 2 + DETAIL_SIZE * 4);
    }
  });
});

describe('baked reliefs', () => {
  const read = (s: ReliefSpec) => {
    const b = bakeRelief(s);
    return (x: number, y: number) => {
      const o = (Math.floor((y - b.y0) / s.texel) * b.w + Math.floor((x - b.x0) / s.texel)) * 4;
      return { nx: (b.data[o] - 128) / 127, ny: (b.data[o + 1] - 128) / 127, dist: ((b.data[o + 2] - 128) / 127) * EDGE_RANGE };
    };
  };

  it('holds the true distance to the edge and faces outward', () => {
    const at = read(spec());
    // Within a texel of the real distance, which is all the byte encoding and sampling can promise.
    expect(Math.abs(at(0, -30).dist + 10)).toBeLessThan(1);
    expect(at(0, -44).dist).toBeGreaterThan(2);
    expect(at(-34, 0).nx).toBeLessThan(-0.3);
    expect(at(34, 0).nx).toBeGreaterThan(0.3);
    expect(at(0, -34).ny).toBeLessThan(-0.3);
  });

  it('comes out the same however many far-off shapes share it', () => {
    const lone = read(spec({ melt: 8 }));
    const crowd = read(spec({ melt: 8, prims: [{ t: 'c', x: 0, y: 0, r: 40 }, { t: 'c', x: 400, y: 30, r: 40 }, { t: 'l', x0: 300, y0: 200, x1: 350, y1: 250, r0: 9, r1: 3 }] }));
    for (const [x, y] of [[0, 0], [-30, 10], [38, 2], [12, -41]]) expect(crowd(x, y).dist).toBeCloseTo(lone(x, y).dist, 1);
  });

  it('keeps every reef close to the circles it collides with', () => {
    const world = new World({ demo: true });
    let checked = 0;
    const seen = new Set<string>();
    for (const cl of world.corals) {
      if (seen.has(cl.zone)) continue;
      seen.add(cl.zone);
      const at = read(rockSpec(cl, 0, 0));
      for (const c of cl.circles) {
        expect(at(c.x, c.y).dist).toBeLessThan(0);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(2);
  });
});

describe('planting', () => {
  const circles = [{ x: 0, y: 0, r: 60 }, { x: 70, y: 0, r: 60 }];
  it('is the same every time, and never grows inside a neighbour', () => {
    const a = plantCluster(circles, 'shallows', 12);
    expect(a).toEqual(plantCluster(circles, 'shallows', 12));
    expect(a.length).toBeGreaterThan(3);
    for (const p of a) if (!p.front) expect(circles.some((c) => Math.hypot(p.x - c.x, p.y - c.y) < c.r * 0.9)).toBe(false);
  });
  it('leaves the crystal deep bare', () => {
    expect(plantCluster(circles, 'hadal', 12)).toEqual([]);
  });
});

describe('distant formations', () => {
  it('stand below the surface, the same on every visit', () => {
    for (const D of DEPTHS) {
      for (let i = 0; i < 4; i++) {
        const tile = formationTile(D, i);
        expect(formationTile(D, i)).toEqual(tile);
        for (const el of tile) if (!el.fish) expect((el.y - el.top) / D.f).toBeGreaterThan(200);
      }
    }
  });
});

describe('adaptive quality', () => {
  const run = (g: Governor, seconds: number, frame: (level: number) => number) => {
    for (let t = 0; t < seconds; ) {
      const dt = frame(g.level);
      g.frame(dt);
      t += dt;
    }
  };
  it('leaves a smooth device alone', () => {
    const g = new Governor(0, 5);
    run(g, 20, () => 1 / 60);
    expect(g.level).toBe(0);
  });
  it('steps down until frames keep up', () => {
    const g = new Governor(0, 5);
    run(g, 30, (level) => [1 / 20, 1 / 30, 1 / 58][Math.min(2, level)]);
    expect(g.level).toBe(2);
  });
  it('takes the step back when the browser is holding frames to 30', () => {
    const g = new Governor(0, 5);
    run(g, 40, () => 1 / 30);
    expect(g.level).toBe(0);
  });
  it('goes all the way down on a device that never keeps up', () => {
    const g = new Governor(0, 5);
    run(g, 40, () => 1 / 12);
    expect(g.level).toBe(5);
  });
});
