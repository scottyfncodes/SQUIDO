import type { CoralCluster } from '../../sim/world';
import type { ZoneId } from '../../content/types';
import { TAU, clamp, hexToRgb, mulberry32 } from '../../core/math';
import { zoneAt } from '../../content/world';
import { mixRGB, waterColor, type Palette, type RGB } from '../biomeArt';
import { DETAIL_SIZE, causticDetail, growthDetail, rockDetail } from './detail';
import { DEPTHS, FISH, GIANT, buildGiant, formationTile, type Depth, type Formation } from './formations';
import { FLORA_VARIANTS, buildFlora, plantCluster, type FloraKind, type FloraShape, type Planted } from './flora';
import { bakeRelief, crystalCrown, type Prim, type Relief, type ReliefSpec, type ReliefStyle } from './relief';
import { MENU_REEF, type SetPiece } from './setpieces';
import { FULL_VERT, GLOW_FRAG, GLOW_VERT, MAX_LIGHTS, RELIEF_FRAG, RELIEF_VERT, WATER_FRAG } from './shaders';

/** A light in the world, in screen pixels. */
export interface SceneLight {
  x: number;
  y: number;
  r: number;
  a: number;
  color: RGB;
}

export interface SceneFrame {
  camX: number;
  camY: number;
  zoom: number;
  time: number;
  pal: Palette;
  dark: number;
  darkColor: RGB;
  lights: SceneLight[];
  corals: Iterable<CoralCluster>;
  /** Rock under the set pieces, drawn like any other reef. */
  ground: CoralCluster[];
  pieces: SetPiece[];
  /** 0..1: how far the menu reef has risen into view along the bottom of the screen. */
  menuReef: number;
  /** Bake everything in view right now instead of a little each frame. */
  prime: boolean;
  /** Fewer layers and no caustics on slow devices. */
  lean: boolean;
}

interface Baked {
  relief: Relief;
  tex: WebGLTexture;
  color?: WebGLTexture;
  born: number;
  used: number;
  /** Too slow to make again mid-dive, so never let go. */
  keep?: boolean;
}

interface Program {
  p: WebGLProgram;
  u: (name: string) => WebGLUniformLocation | null;
}

const STRIDE = 20;
const MAX_INSTANCES = 512;

/** Bare stone in each biome, and how its reef is built. Living cover takes its colours from LIVING. */
const STONE: Record<ZoneId, { style: ReliefStyle; base: RGB; lit: RGB; cover: number; glow: number }> = {
  shallows: { style: 'soft', base: hexToRgb('#34545c'), lit: hexToRgb('#94987f'), cover: 1, glow: 0 },
  gardens: { style: 'soft', base: hexToRgb('#1c3163'), lit: hexToRgb('#5a7cb4'), cover: 1, glow: 1 },
  twilight: { style: 'facet', base: hexToRgb('#1d2152'), lit: hexToRgb('#5a64a8'), cover: 0.6, glow: 0.8 },
  forgotten: { style: 'block', base: hexToRgb('#33484c'), lit: hexToRgb('#a2ae9c'), cover: 0.72, glow: 0.6 },
  abyss: { style: 'facet', base: hexToRgb('#1a1e36'), lit: hexToRgb('#525b80'), cover: 0.45, glow: 0.8 },
  hadal: { style: 'shard', base: hexToRgb('#4a1048'), lit: hexToRgb('#e0609c'), cover: 0, glow: 1 },
};

/** Living colours: [deep, body, tip]. Reef clusters each lead with one of them. */
const LIVING: Record<ZoneId, [RGB, RGB, RGB][]> = (() => {
  const c = (a: string, b: string, d: string): [RGB, RGB, RGB] => [hexToRgb(a), hexToRgb(b), hexToRgb(d)];
  return {
    shallows: [c('#8a3550', '#d8607a', '#ffc2b0'), c('#a85a1e', '#e8a040', '#ffe9a8'), c('#5a3a90', '#a070c8', '#f0c0ff'), c('#1f7a6a', '#4cc0a0', '#d0ffd8'), c('#8a2f6a', '#d070b8', '#ffd8f0')],
    gardens: [c('#0f6a6a', '#2fae98', '#9dffd0'), c('#6a2a80', '#c058b0', '#ffb0e8'), c('#2a4aa0', '#5a90d8', '#b8f0ff'), c('#8a5a20', '#d0a050', '#ffeab0')],
    twilight: [c('#2a2f7a', '#5a62c0', '#c0b8ff'), c('#1f4a7a', '#4a90c0', '#a8f0ff'), c('#4a2a7a', '#8a5ac0', '#e0c0ff')],
    forgotten: [c('#1f5a48', '#4a9a78', '#a8ffd8'), c('#4a5a2a', '#8a9a50', '#e0ffb0')],
    abyss: [c('#2a3560', '#5a70a0', '#b0e8ff'), c('#5a1f4a', '#a04a88', '#ffb0e8'), c('#7a2030', '#c04050', '#ffc0b0')],
    hadal: [c('#4a1048', '#e0609c', '#ffc0dc')],
  };
})();

const EMBER = hexToRgb('#ff8a3a');

/**
 * The lit ocean, drawn with WebGL under the game's own canvas: open water, three depths of
 * geology, the reef and everything growing on it. Shapes are baked once into small reliefs and
 * lit every frame, so the same rock answers the sun in the shallows and your own glow in the dark.
 */
export class Scene {
  private gl: WebGL2RenderingContext;
  private water: Program;
  private relief: Program;
  private glow: Program;
  private vaoFull: WebGLVertexArrayObject;
  private vaoRelief: WebGLVertexArrayObject;
  private vaoGlow: WebGLVertexArrayObject;
  private instances: WebGLBuffer;
  private data = new Float32Array(MAX_INSTANCES * STRIDE);
  private rock: WebGLTexture;
  private growth: WebGLTexture;
  private caustic: WebGLTexture;
  private baked = new Map<string, Baked>();
  private plants = new WeakMap<CoralCluster, Planted[]>();
  private keys = new WeakMap<CoralCluster, string>();
  private shapes = new Map<string, FloraShape>();
  private batches = new Map<string, number[]>();
  private beads: number[] = [];
  private frame = 0;
  private budget = 0;
  private w = 1;
  private h = 1;
  private scale = 1;
  private f!: SceneFrame;
  private lightPos = new Float32Array(MAX_LIGHTS * 4);
  private lightCol = new Float32Array(MAX_LIGHTS * 3);

  /** Null when this browser has no WebGL2; the renderer then paints the ocean itself. */
  static create(canvas: HTMLCanvasElement): Scene | null {
    try {
      const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
      return gl ? new Scene(gl) : null;
    } catch (err) {
      console.warn('SQUIDO: drawing without the lit scene.', err);
      return null;
    }
  }

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.water = this.program(FULL_VERT, WATER_FRAG);
    this.relief = this.program(RELIEF_VERT, RELIEF_FRAG);
    this.glow = this.program(GLOW_VERT, GLOW_FRAG);
    const corners = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    this.instances = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    const vao = (prog: Program, slots: number, stride: number) => {
      const v = gl.createVertexArray()!;
      gl.bindVertexArray(v);
      gl.bindBuffer(gl.ARRAY_BUFFER, corners);
      const c = gl.getAttribLocation(prog.p, 'aCorner');
      gl.enableVertexAttribArray(c);
      gl.vertexAttribPointer(c, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
      for (let i = 0; i < slots; i++) {
        const loc = gl.getAttribLocation(prog.p, `i${i}`);
        if (loc < 0) continue;
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, stride * 4, i * 16);
        gl.vertexAttribDivisor(loc, 1);
      }
      return v;
    };
    this.vaoFull = vao(this.water, 0, 0);
    this.vaoRelief = vao(this.relief, 5, STRIDE);
    this.vaoGlow = vao(this.glow, 2, 8);
    this.rock = this.texture(DETAIL_SIZE, DETAIL_SIZE, rockDetail(), true);
    this.growth = this.texture(DETAIL_SIZE, DETAIL_SIZE, growthDetail(), true);
    this.caustic = this.texture(DETAIL_SIZE, DETAIL_SIZE, causticDetail(), true);
    gl.enable(gl.BLEND);
  }

  private program(vert: string, frag: string): Program {
    const gl = this.gl;
    const p = gl.createProgram()!;
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vert],
      [gl.FRAGMENT_SHADER, frag],
    ] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const log = gl.getAttachedShaders(p)?.map((s) => gl.getShaderInfoLog(s)).join('\n');
      throw new Error(`Scene shader failed: ${gl.getProgramInfoLog(p)}\n${log}`);
    }
    const cache = new Map<string, WebGLUniformLocation | null>();
    return {
      p,
      u: (name) => {
        let loc = cache.get(name);
        if (loc === undefined) cache.set(name, (loc = gl.getUniformLocation(p, name)));
        return loc;
      },
    };
  }

  private texture(w: number, h: number, data: Uint8Array | HTMLCanvasElement, tile: boolean): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    const painted = !(data instanceof Uint8Array);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, painted);
    if (painted) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    const wrap = tile ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, tile || painted ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (tile || painted) gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }

  /** `density` is the drawing resolution per CSS pixel. */
  resize(w: number, h: number, density: number): void {
    this.w = w;
    this.h = h;
    this.scale = density;
    const c = this.gl.canvas;
    c.width = Math.max(1, Math.round(w * density));
    c.height = Math.max(1, Math.round(h * density));
  }

  // ------------------------------------------------------------------ baking

  /** A baked relief, made now if there is time this frame; null means it isn't ready yet. */
  private bake(key: string, make: SetPiece['make'], cost: number): Baked | null {
    let b = this.baked.get(key);
    if (!b) {
      if (!this.f.prime && this.budget < cost) return null;
      this.budget -= cost;
      const { relief, color } = make();
      b = {
        relief,
        tex: this.texture(relief.w, relief.h, relief.data, false),
        color: color && this.texture(0, 0, color, false),
        born: this.f.prime ? -1e3 : this.f.time,
        used: this.frame,
      };
      this.baked.set(key, b);
    }
    b.used = this.frame;
    return b;
  }

  /** Lets go of reliefs nobody has seen for a while. */
  private sweep(): void {
    if (this.frame % 240 || this.baked.size < 90) return;
    for (const [k, b] of this.baked) {
      if (b.keep || this.frame - b.used < 600) continue;
      this.gl.deleteTexture(b.tex);
      if (b.color) this.gl.deleteTexture(b.color);
      this.baked.delete(k);
    }
  }

  // ------------------------------------------------------------------ frame

  render(f: SceneFrame): void {
    const gl = this.gl;
    if (gl.isContextLost()) return;
    this.f = f;
    this.frame++;
    this.budget = 1;
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    this.packLights();
    this.drawWater();
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.relief.p);
    this.common(this.relief);
    this.samplers();
    for (const D of DEPTHS) {
      if (!(f.lean && D.id === 0)) this.drawDepth(D);
      if (D.id === 0) this.drawGiant();
    }
    this.drawPlayField();
    this.sweep();
  }

  /** The strongest lights on screen, packed for the shaders. */
  private packLights(): void {
    const mid = { x: this.w / 2, y: this.h / 2 };
    const list = this.f.lights
      .filter((l) => l.a > 0.02 && l.x > -l.r && l.y > -l.r && l.x < this.w + l.r && l.y < this.h + l.r)
      .sort((a, b) => b.a * b.r - Math.hypot(b.x - mid.x, b.y - mid.y) * 0.4 - (a.a * a.r - Math.hypot(a.x - mid.x, a.y - mid.y) * 0.4))
      .slice(0, MAX_LIGHTS);
    this.lightCount = list.length;
    list.forEach((l, i) => {
      this.lightPos.set([l.x, l.y, Math.max(1, l.r), l.a], i * 4);
      this.lightCol.set([l.color[0] / 255, l.color[1] / 255, l.color[2] / 255], i * 3);
    });
  }
  private lightCount = 0;

  private rgb(p: Program, name: string, c: RGB, k = 1 / 255): void {
    this.gl.uniform3f(p.u(name), c[0] * k, c[1] * k, c[2] * k);
  }

  private common(p: Program): void {
    const { gl, f } = this;
    gl.uniform2f(p.u('uRes'), this.w, this.h);
    gl.uniform2f(p.u('uCam'), f.camX, f.camY);
    gl.uniform1f(p.u('uZoom'), f.zoom);
    gl.uniform1f(p.u('uTime'), f.time % 3600);
    gl.uniform1f(p.u('uDark'), f.dark);
    this.rgb(p, 'uDarkCol', f.darkColor);
    gl.uniform1i(p.u('uCount'), this.lightCount);
    gl.uniform4fv(p.u('uL'), this.lightPos);
    gl.uniform3fv(p.u('uLC'), this.lightCol);
    this.rgb(p, 'uSunCol', f.pal.sun);
    gl.uniform1f(p.u('uSun'), f.pal.sunK * clamp(1 - f.camY / 6000, 0, 1));
  }

  private bind(unit: number, t: WebGLTexture): void {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(this.gl.TEXTURE_2D, t);
  }

  private drawWater(): void {
    const { gl, f, water } = this;
    gl.disable(gl.BLEND);
    gl.useProgram(water.p);
    this.common(water);
    const hh = this.h / 2 / f.zoom;
    this.rgb(water, 'uTop', waterColor(Math.max(0, f.camY - hh)));
    this.rgb(water, 'uMid', waterColor(Math.max(0, f.camY)));
    this.rgb(water, 'uBottom', waterColor(f.camY + hh));
    const here = zoneAt(f.camY);
    const ahead = zoneAt(f.camY + 1400);
    this.rgb(water, 'uNext', hexToRgb(ahead.color));
    gl.uniform1f(water.u('uNear'), ahead === here ? 0.02 : 0.02 + 0.16 * clamp(1 - (here.bottom - f.camY) / 1400, 0, 1));
    gl.uniform1i(water.u('uRock'), 1);
    gl.uniform1i(water.u('uCaustic'), 3);
    this.bind(1, this.rock);
    this.bind(3, this.caustic);
    gl.bindVertexArray(this.vaoFull);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.BLEND);
  }

  private samplers(): void {
    const { gl, relief: r } = this;
    gl.uniform1i(r.u('uRelief'), 0);
    gl.uniform1i(r.u('uRock'), 1);
    gl.uniform1i(r.u('uGrowth'), 2);
    gl.uniform1i(r.u('uCaustic'), 3);
    gl.uniform1i(r.u('uAlbedo'), 4);
    this.bind(2, this.growth);
    this.bind(4, this.rock);
  }

  /** Writes one instance; colours are 0..255. */
  private put(out: number[], x: number, y: number, scale: number, rot: number, flip: number, phase: number, sway: number, alpha: number, base: RGB, glow: number, lit: RGB, haze: number, tip: RGB, seed: number): void {
    out.push(x, y, scale, rot, flip, phase, sway, alpha, base[0] / 255, base[1] / 255, base[2] / 255, glow, lit[0] / 255, lit[1] / 255, lit[2] / 255, haze, tip[0] / 255, tip[1] / 255, tip[2] / 255, seed);
  }

  private flush(b: Baked, list: number[], surf: [number, number, number, number], kind: [number, number, number, number]): void {
    const { gl, relief: r } = this;
    const n = Math.min(MAX_INSTANCES, list.length / STRIDE);
    if (!n) return;
    gl.bindVertexArray(this.vaoRelief);
    this.data.set(n * STRIDE === list.length ? list : list.slice(0, n * STRIDE));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, n * STRIDE);
    gl.uniform4f(r.u('uBox'), b.relief.x0, b.relief.y0, b.relief.sw, b.relief.sh);
    gl.uniform4fv(r.u('uSurf'), surf);
    gl.uniform4fv(r.u('uKind'), kind);
    this.bind(0, b.tex);
    if (b.color) this.bind(4, b.color);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  }

  /** Lights strung on scenery: added over whatever has been drawn so far. */
  private flushBeads(): void {
    const { gl, beads } = this;
    const n = Math.min((MAX_INSTANCES * STRIDE) / 8, beads.length / 8);
    if (n > 0) {
      this.data.set(n * 8 === beads.length ? beads : beads.slice(0, n * 8));
      gl.useProgram(this.glow.p);
      gl.uniform2f(this.glow.u('uRes'), this.w, this.h);
      gl.bindVertexArray(this.vaoGlow);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, n * 8);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      gl.useProgram(this.relief.p);
    }
    beads.length = 0;
  }

  private bead(x: number, y: number, r: number, a: number, c: RGB): void {
    if (x < -r || y < -r || x > this.w + r || y > this.h + r || a < 0.02) return;
    this.beads.push(x, y, r, a, c[0] / 255, c[1] / 255, c[2] / 255, 1);
  }

  private setDepth(play: boolean): void {
    const { gl, relief: r, f } = this;
    gl.uniform1f(r.u('uPlay'), play ? 1 : 0);
    gl.uniform1f(r.u('uCaust'), f.lean ? 0 : f.pal.caustics * clamp(1 - f.camY / 3000, 0, 1) * (play ? 1 : 0.35));
    this.rgb(r, 'uWater', f.pal.water);
    this.rgb(r, 'uHaze', mixRGB(f.pal.haze, f.pal.water, 0.4));
  }

  // ------------------------------------------------------------------ distance

  private drawDepth(D: Depth): void {
    const { f } = this;
    const z = f.zoom * D.scale;
    const cx = f.camX * D.f;
    const cy = f.camY * D.f;
    const hw = this.w / 2 / z;
    const hh = this.h / 2 / z;
    this.setDepth(false);
    const base = D.id === 2 ? f.pal.mid : f.pal.far;
    const lit = D.id === 2 ? f.pal.midLit : f.pal.farLit;
    // Look a little past the view, so a formation is baked before it drifts in.
    const ahead = 160;
    for (let i = Math.floor((cy - hh - 800) / D.tile); i <= Math.floor((cy + hh + 800) / D.tile); i++) {
      for (const el of formationTile(D, i)) {
        if (el.x + el.half < cx - hw - ahead || el.x - el.half > cx + hw + ahead || el.y + el.bottom < cy - hh - ahead || el.y - el.top > cy + hh + ahead) continue;
        let sx = (el.x - cx) * z + this.w / 2;
        let sy = (el.y - cy) * z + this.h / 2;
        if (el.fish) {
          this.drawSchool(el, sx, sy, z, base, lit, D);
          continue;
        }
        if (el.kind === 'drifter') {
          sx += Math.sin(f.time * 0.05 + el.seed) * 150 * z * el.flip;
          sy += Math.sin(f.time * 0.17 + el.seed) * 24 * z;
        }
        const b = this.bake(el.key, () => ({ relief: bakeRelief(el.spec) }), 1);
        if (!b) continue;
        const list: number[] = [];
        const a = el.alpha * clamp((f.time - b.born) / 0.6, 0, 1);
        const crystal = el.kind === 'spires';
        const accents = f.pal.accents;
        this.put(list, sx, sy, z, 0, el.flip, el.seed, el.sway, a, base, crystal ? 0.8 : 0, lit, D.haze, crystal ? hexToRgb(accents[0]) : lit, el.seed);
        const soft = el.kind === 'kelp' || el.kind === 'bigfan' || el.kind === 'drifter';
        const stone = el.kind === 'colonnade' || el.kind === 'pylon' || el.kind === 'colossus';
        this.flush(b, list, [crystal || soft ? 0 : stone ? 3 : 9, crystal || soft ? 0 : 0.34, 0, D.soft * 2], [0, crystal ? 1 : 0, el.kind === 'drifter' ? 0.45 : el.fadeTop ? 0 : 0.5, el.fadeTop ? 0.4 : 0]);
        for (const [lx, ly, r, c] of el.lights) {
          const tw = 0.55 + 0.45 * Math.sin(f.time * 1.3 + el.seed + lx * 0.7 + ly * 0.11);
          const col = c === 9 ? EMBER : hexToRgb(accents[c % accents.length]);
          this.bead(sx + lx * el.flip * z, sy + ly * z, r * z * 1.25, tw * (1 - D.haze * 0.8) * a * (0.35 + 0.65 * f.dark) * (f.pal.sunK > 0.8 ? 0 : 1), col);
        }
      }
    }
    this.flushBeads();
  }

  /**
   * Below the Twilight Drop, something enormous is always passing far off in the dark, strung with
   * lights: a leviathan, or in the Hadal Dream a jelly the size of the sky.
   */
  private drawGiant(): void {
    const { f } = this;
    if (f.camY < 6800) return;
    const hadal = f.camY > 14600;
    const len = Math.min(this.w, this.h) * (hadal ? 0.95 : 1.25);
    const span = this.w + len * 1.4;
    const lap = Math.floor((f.time * 22) / span);
    const dir = lap % 2 ? -1 : 1;
    const along = ((f.time * 22) / span - lap) * span - len * 0.7;
    const x = dir > 0 ? along : this.w - along;
    const y = this.h * (0.25 + mulberry32(lap + 1)() * 0.5) + Math.sin(f.time * 0.2) * 20;
    const kind = hadal ? 'great-jelly' : 'leviathan';
    const b = this.bake(kind, () => ({ relief: bakeRelief(buildGiant(kind)) }), 1);
    if (!b) return;
    this.setDepth(false);
    const z = len / GIANT;
    const k = clamp((f.camY - 6800) / 1200, 0, 1) * clamp((f.time - b.born) / 2, 0, 1);
    const list: number[] = [];
    this.put(list, x, y, z, Math.sin(f.time * 0.13) * 0.06, dir, 0, 0, k * (hadal ? 0.75 : 0.95), mixRGB(f.pal.far, [0, 0, 0], 0.25), 0, f.pal.farLit, 0.42, f.pal.farLit, 3);
    this.flush(b, list, [0, 0.16, 0, 3], [0, 0, hadal ? 0.4 : 0, 0]);
    const lamp = hexToRgb(zoneAt(f.camY).color);
    for (let i = 0; i < 12; i++) {
      const q = i / 11;
      const lx = hadal ? (q - 0.5) * 640 : -400 + q * 800;
      const ly = hadal ? 30 - Math.sin(q * Math.PI) * 26 : 14 + Math.sin(i * 0.9) * 12;
      this.bead(x + lx * dir * z, y + ly * z, 26 * z + 3, k * (0.45 + 0.35 * Math.sin(f.time * 1.5 + i)), lamp);
    }
    this.flushBeads();
  }

  /** A bait ball: dozens of small fish wheeling as one. */
  private drawSchool(el: Formation, sx: number, sy: number, z: number, base: RGB, lit: RGB, D: Depth): void {
    const { f } = this;
    const b = this.bake('fish', () => ({ relief: bakeRelief(FISH) }), 0);
    if (!b) return;
    const rng = mulberry32(Math.floor(el.seed * 100));
    const list: number[] = [];
    const drift = Math.sin(f.time * 0.09 + el.seed) * 70;
    const body = mixRGB(base, lit, 0.45);
    for (let i = 0; i < el.fish; i++) {
      const rad = 14 + rng() * 74;
      const a = rng() * TAU + f.time * (0.42 - rad * 0.002) * el.flip;
      const lift = rng() * TAU;
      const x = drift + Math.cos(a) * rad * 1.7;
      const y = Math.sin(a) * rad * 0.62 + Math.sin(f.time * 1.3 + lift) * 4;
      const dir = Math.atan2(Math.cos(a) * 0.62 * el.flip, -Math.sin(a) * 1.7 * el.flip);
      // Each fish flashes silver as it turns through the light.
      const flash = Math.pow(0.5 + 0.5 * Math.sin(a * 2 + lift), 6);
      this.put(list, sx + x * z, sy + y * z, z * (0.42 + rng() * 0.3), dir, 1, 0, 0, 0.92, body, 0, mixRGB(lit, [255, 255, 255], 0.55 * flash * (0.3 + f.pal.sunK)), D.haze * 0.8, lit, 0);
    }
    this.flush(b, list, [0, 0, 0, D.soft * 1.4], [0, 0, 0, 0]);
  }

  // ------------------------------------------------------------------ the reef

  private drawPlayField(): void {
    const { f, gl } = this;
    if (f.menuReef > 0.9 && this.frame % 30 === 0) {
      // The menus are a quiet moment to make the great set pieces, so meeting one never stalls a dive.
      const next = f.pieces.find((p) => p.great && !this.baked.has(p.key));
      const b = next && this.bake(next.key, next.make, 1);
      if (b) b.keep = true;
    }
    const hw = this.w / 2 / f.zoom;
    const hh = this.h / 2 / f.zoom;
    const pad = 90;
    this.setDepth(true);
    const near: CoralCluster[] = [];
    for (const set of [f.corals, f.ground]) {
      for (const cl of set) {
        if (cl.maxX < f.camX - hw - pad || cl.minX > f.camX + hw + pad || cl.maxY < f.camY - hh - pad || cl.minY > f.camY + hh + pad) continue;
        near.push(cl);
      }
    }
    this.drawReef(near);
    for (const p of f.pieces) {
      if (Math.abs(p.x - f.camX) > hw + p.half || Math.abs(p.y - f.camY) > hh + p.half) continue;
      const b = this.bake(p.key, p.make, 1);
      if (!b) continue;
      const list: number[] = [];
      this.put(list, (p.x - f.camX) * f.zoom + this.w / 2, (p.y - f.camY) * f.zoom + this.h / 2, f.zoom, p.rot, p.flip, 0, 0, clamp((f.time - b.born) / 0.35, 0, 1), p.base, p.glow, p.lit, 0.06, p.tip, 1);
      this.flush(b, list, [p.edge, p.grain, p.cover, 1.3 / this.scale], [b.color ? 1 : 0, p.crystal ? 1 : 0, 0, 0]);
      if (b.color) this.bind(4, this.rock);
    }
    if (f.menuReef > 0.01) {
      // Drawn as though the camera sat just above it, so it stays put while the ocean drifts behind.
      this.flushBeads();
      this.f = { ...f, camX: 0, camY: -hh - (1 - f.menuReef) * 90 };
      this.drawReef([MENU_REEF]);
      this.f = f;
    }
    this.flushBeads();
    gl.bindVertexArray(null);
  }

  /** Reef clusters and everything growing on them: what stands behind the skyline, the rock, then its face. */
  private drawReef(near: CoralCluster[]): void {
    const { f } = this;
    this.plant(near, false);
    for (const cl of near) {
      const stone = STONE[cl.zone];
      let key = this.keys.get(cl);
      if (!key) this.keys.set(cl, (key = `reef:${cl.seed}:${Math.round(cl.minX)}:${Math.round(cl.minY)}`));
      const ox = (cl.minX + cl.maxX) / 2;
      const oy = (cl.minY + cl.maxY) / 2;
      const b = this.bake(key, () => ({ relief: bakeRelief(rockSpec(cl, ox, oy)) }), 1);
      if (!b) continue;
      const living = LIVING[cl.zone];
      const lead = living[Math.floor(cl.hue * living.length) % living.length];
      const list: number[] = [];
      this.put(list, (ox - f.camX) * f.zoom + this.w / 2, (oy - f.camY) * f.zoom + this.h / 2, f.zoom, 0, 1, 0, 0, clamp((f.time - b.born) / 0.35, 0, 1), stone.base, stone.glow, stone.lit, 0.05, lead[stone.style === 'shard' ? 2 : 1], (cl.seed % 977) / 97);
      const shard = stone.style === 'shard';
      this.flush(b, list, [shard ? 0 : stone.style === 'block' ? 2.4 : 6, shard ? 0 : 0.42, stone.cover, 1.3 / this.scale], [0, shard ? 1 : 0, 0, 0]);
    }
    this.plant(near, true);
  }

  /** Everything growing on the reef clusters in view, one draw per species. */
  private plant(near: CoralCluster[], front: boolean): void {
    const { f, batches } = this;
    for (const l of batches.values()) l.length = 0;
    for (const cl of near) {
      let list = this.plants.get(cl);
      if (!list) this.plants.set(cl, (list = plantCluster(cl.circles, cl.zone, cl.seed)));
      const living = LIVING[cl.zone];
      const glow = STONE[cl.zone].glow;
      for (const p of list) {
        if (p.front !== front) continue;
        const x = (p.x - f.camX) * f.zoom + this.w / 2;
        const y = (p.y - f.camY) * f.zoom + this.h / 2;
        const z = p.scale * f.zoom;
        if (x < -80 * z || x > this.w + 80 * z || y < -40 * z || y > this.h + 90 * z) continue;
        const key = `${p.kind}:${p.variant % FLORA_VARIANTS}`;
        let batch = batches.get(key);
        if (!batch) batches.set(key, (batch = []));
        // Mostly the cluster's own colour, with a stranger here and there.
        const hue = p.hue % 5 < 3 ? Math.floor(cl.hue * living.length) + (p.hue % 5 === 2 ? 1 : 0) : p.hue;
        const c = p.kind === 'grass' && cl.zone !== 'gardens' ? GRASS : living[hue % living.length];
        const shape = this.floraShape(p.kind, p.variant);
        this.put(batch, x, y, z, p.rot, p.flip, p.phase, shape.sway, 1, c[0], 0, c[1], front ? 0.03 : 0.12, c[2], p.phase);
        if (glow > 0) {
          const cos = Math.cos(p.rot);
          const sin = Math.sin(p.rot);
          for (const [tx, ty, r] of shape.tips) {
            const hgt = clamp(-ty / 60, 0, 1);
            const bx = (tx + shape.sway * hgt * hgt * 12 * Math.sin(f.time * 0.85 + p.phase - hgt * 2.4)) * p.flip * z;
            const by = ty * z;
            const wave = 0.5 + 0.5 * Math.sin(f.time * 0.9 - p.x * 0.012 - p.y * 0.019 + tx * 0.1);
            this.bead(x + bx * cos - by * sin, y + bx * sin + by * cos, r * z * 1.15, glow * (0.16 + 0.5 * wave), c[2]);
          }
        }
      }
    }
    for (const [key, list] of batches) {
      if (!list.length) continue;
      const [kind, variant] = key.split(':');
      const b = this.bake(`flora:${key}`, () => ({ relief: bakeRelief(this.floraShape(kind as FloraKind, Number(variant))) }), 1);
      if (b) this.flush(b, list, [0, 0.12, 0, 1.3 / this.scale], [0, 0, 0, 0]);
    }
  }

  private floraShape(kind: FloraKind, variant: number): FloraShape {
    const key = `${kind}:${variant}`;
    let s = this.shapes.get(key);
    if (!s) this.shapes.set(key, (s = buildFlora(kind, variant)));
    return s;
  }
}

const GRASS: [RGB, RGB, RGB] = [hexToRgb('#1f5a48'), hexToRgb('#4c9a68'), hexToRgb('#b4dc8c')];

/** A reef cluster's stone, built from the same circles it collides with. */
export function rockSpec(cl: CoralCluster, ox: number, oy: number): ReliefSpec {
  const style = STONE[cl.zone].style;
  const prims: Prim[] = [];
  cl.circles.forEach((c, i) => {
    const x = c.x - ox;
    const y = c.y - oy;
    if (style === 'shard') crystalCrown(x, y, c.r, cl.seed + i, prims);
    else prims.push({ t: 'c', x, y, r: c.r - (style === 'block' ? 2 : 1) });
  });
  const big = Math.max(cl.maxX - cl.minX, cl.maxY - cl.minY) > 420;
  return { prims, style, texel: style === 'shard' ? 1.5 : big ? 3 : 2.2, melt: style === 'shard' ? 0 : 13, bevel: 30, form: 0.45, warp: style === 'soft' ? 6 : style === 'facet' ? 3 : 0, seed: cl.seed % 1009 };
}

