import { TAU, clamp, hexToRgb, mulberry32 } from '../../core/math';
import { css, mixRGB } from '../biomeArt';
import { hullPath } from '../wreck';
import { EDGE_RANGE, type Relief } from './relief';

/**
 * The sunken galleon, painted twice: once in colour and once in height, so the scene can light
 * every plank, spar and gunport. In ship-local units, the same shape the hull collides with.
 */

const TEXEL = 0.8;
const X0 = -400;
const Y0 = -290;
const W = 730;
const H = 400;
/** World units of relief between black and white in the height painting. */
const DEPTH = 26;

const PLANK = hexToRgb('#8a6242');
const PLANK_DARK = hexToRgb('#4a3222');
const PITCH = hexToRgb('#1d1512');
const BRASS = hexToRgb('#d8a24e');
const PALE = hexToRgb('#b8997a');
const MOSS = [hexToRgb('#3f8a68'), hexToRgb('#6fb482'), hexToRgb('#d8707a'), hexToRgb('#e8a858'), hexToRgb('#8f78c0')];

/** Rows of planking: y at the bow, amidships and stern for a strake, so each follows the hull's sheer. */
const strake = (k: number): [number, number, number] => [-40 + k * 10.5, -28 + k * 11, -40 + k * 11.2];

export function paintGalleon(): { color: HTMLCanvasElement; relief: Relief } {
  const rng = mulberry32(1717);
  const w = Math.ceil(W / TEXEL);
  const h = Math.ceil(H / TEXEL);
  const make = () => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.scale(1 / TEXEL, 1 / TEXEL);
    g.translate(-X0, -Y0);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    return g;
  };
  const C = make();
  const Z = make();
  const grey = (v: number) => `rgb(${v},${v},${v})`;
  /** The same shape in both paintings. */
  const both = (draw: (g: CanvasRenderingContext2D, height: boolean) => void) => {
    draw(C, false);
    draw(Z, true);
  };

  /** A round timber: height swells to its centreline, grain runs along it. */
  const spar = (pts: number[], r0: number, r1: number, top: number, color = PLANK_DARK) => {
    const n = pts.length / 2 - 1;
    for (let q = 0; q < 6; q++) {
      const k = 1 - q / 6;
      both((g, z) => {
        g.strokeStyle = z ? grey(top - 70 * k * k) : css(mixRGB(PITCH, color, 0.55 + 0.45 * (1 - k)));
        for (let i = 0; i < n; i++) {
          const a = i / n;
          g.lineWidth = 2 * k * (r0 + (r1 - r0) * a);
          g.beginPath();
          g.moveTo(pts[i * 2], pts[i * 2 + 1]);
          g.lineTo(pts[i * 2 + 2], pts[i * 2 + 3]);
          g.stroke();
        }
      });
    }
  };

  // Masts, bowsprit and yards, behind the hull.
  spar([4, 10, 26, -126, 48, -262], 7, 4.2, 150);
  spar([-154, 0, -166, -62, -178, -120], 6, 4, 140);
  spar([-268, -26, -330, -62, -384, -86], 5.5, 2.6, 150);
  spar([-62, -196, 28, -210, 120, -223], 3.4, 2.4, 170);
  spar([222, -96, 232, -168], 4.4, 2.6, 140);
  // Splintered ends where the fore and mizzen masts broke.
  for (const [x, y] of [[-178, -122], [232, -170]]) {
    for (let i = -2; i <= 2; i++) both((g, z) => {
      g.fillStyle = z ? grey(110 + i * 14) : css(i % 2 ? PALE : PLANK);
      g.beginPath();
      g.moveTo(x + i * 1.8 - 1.6, y + 6);
      g.lineTo(x + i * 2.3, y - 8 - rng() * 9);
      g.lineTo(x + i * 1.8 + 1.6, y + 6);
      g.fill();
    });
  }
  // The crow's nest.
  both((g, z) => {
    g.fillStyle = z ? grey(170) : css(PLANK_DARK);
    g.beginPath();
    g.moveTo(26, -174);
    g.lineTo(56, -178);
    g.lineTo(51, -158);
    g.lineTo(31, -155);
    g.fill();
  });
  spar([24, -175, 58, -180], 2.2, 2.2, 200, PLANK);

  // Slack rigging, with ratlines still knotted to the mainmast.
  C.strokeStyle = css(PITCH, 0.85);
  C.lineWidth = 1.5;
  C.beginPath();
  C.moveTo(44, -240);
  C.quadraticCurveTo(-120, -120, -300, -36);
  C.moveTo(46, -250);
  C.quadraticCurveTo(150, -150, 232, -166);
  C.moveTo(-178, -116);
  C.quadraticCurveTo(-270, -84, -380, -86);
  for (const x of [66, 78, 90]) {
    C.moveTo(x + 18, -30);
    C.lineTo(38 + (x - 66) * 0.2, -170);
  }
  for (let i = 0; i < 8; i++) {
    const k = i / 8;
    C.moveTo(84 - 45 * k, -44 - 130 * k);
    C.quadraticCurveTo(96 - 50 * k, -40 - 130 * k, 108 - 66 * k, -44 - 130 * k);
  }
  C.stroke();

  // The hull, plank by plank.
  both((g, z) => {
    g.save();
    hullPath(g);
    g.clip();
    g.fillStyle = z ? grey(96) : css(PITCH);
    g.fillRect(X0, Y0, W, H);
  });
  for (let k = -7; k < 12; k++) {
    const [a, b, c] = strake(k);
    const [a1, b1, c1] = strake(k + 1);
    let x = -320;
    while (x < 300) {
      const len = 54 + rng() * 74;
      const x1 = Math.min(300, x + len);
      const gone = rng() < 0.035;
      const y = (v: number, p: number, q: number, r: number) => {
        const t = (v + 320) / 620;
        return p * (1 - t) * (1 - t) + 2 * q * t * (1 - t) + r * t * t;
      };
      const lift = rng() * 26;
      const tone = mixRGB(mixRGB(PLANK, PLANK_DARK, clamp((k + 1) / 12, 0, 1) * 0.7), rng() < 0.5 ? PALE : PLANK_DARK, rng() * 0.32);
      if (!gone) {
        both((g, z) => {
          g.fillStyle = z ? grey(120 + lift) : css(tone);
          g.beginPath();
          g.moveTo(x + 0.7, y(x, a, b, c) + 0.8);
          g.lineTo(x1 - 0.7, y(x1, a, b, c) + 0.8);
          g.lineTo(x1 - 0.7, y(x1, a1, b1, c1) - 0.8);
          g.lineTo(x + 0.7, y(x, a1, b1, c1) - 0.8);
          g.fill();
        });
        // Grain, and an iron nail at each end bleeding rust.
        for (let i = 0; i < 4; i++) {
          const gy = y(x, a, b, c) + 2 + rng() * 8;
          C.strokeStyle = css(rng() < 0.6 ? PITCH : PALE, 0.16);
          C.lineWidth = 0.7;
          C.beginPath();
          C.moveTo(x + 3 + rng() * 20, gy);
          C.lineTo(x1 - 3 - rng() * 20, y(x1, a, b, c) + (gy - y(x, a, b, c)));
          C.stroke();
        }
        for (const nx of [x + 3.4, x1 - 3.4]) {
          const ny = y(nx, a, b, c) + 5.4;
          C.fillStyle = 'rgba(150,74,34,0.3)';
          C.fillRect(nx - 0.8, ny, 1.6, 5);
          both((g, z) => {
            g.fillStyle = z ? grey(176) : css(PITCH);
            g.beginPath();
            g.arc(nx, ny, 1, 0, TAU);
            g.fill();
          });
        }
      }
      x = x1;
    }
  }
  // Heavy wales along the hull, and frames standing over the planking.
  for (const k of [1.1, 4.3]) {
    const [a, b, c] = strake(k);
    for (let q = 0; q < 4; q++) both((g, z) => {
      g.strokeStyle = z ? grey(160 + q * 20) : css(mixRGB(PLANK_DARK, PLANK, q * 0.24));
      g.lineWidth = 6 - q * 1.5;
      g.beginPath();
      g.moveTo(-320, a);
      g.quadraticCurveTo(-10, b, 300, c);
      g.stroke();
    });
  }
  // Where the hull gave way: a dark hold, its ribs still standing.
  const hole = [-100, 2, -86, 6, -78, -9, -66, 0, -56, -6, -44, 3, -36, -4, -26, 14, -33, 22, -28, 34, -44, 42, -58, 36, -70, 45, -84, 38, -98, 44, -110, 28, -102, 16];
  const holePath = (g: CanvasRenderingContext2D, grow: number) => {
    g.beginPath();
    for (let i = 0; i < hole.length; i += 2) g.lineTo(-68 + (hole[i] + 68) * grow, 18 + (hole[i + 1] - 18) * grow);
    g.closePath();
  };
  both((g, z) => {
    holePath(g, 1.1);
    g.fillStyle = z ? grey(150) : css(PALE);
    g.fill();
    holePath(g, 1);
    g.fillStyle = z ? grey(6) : '#070a14';
    g.fill();
    g.save();
    holePath(g, 1);
    g.clip();
    for (let i = 0; i < 4; i++) {
      g.strokeStyle = z ? grey(52) : css(mixRGB(PITCH, PLANK_DARK, 0.55));
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(-104 + i * 22, -14);
      g.quadraticCurveTo(-96 + i * 22, 20, -106 + i * 22, 50);
      g.stroke();
    }
    g.restore();
  });
  // Gunports, lids propped open, a cannon still run out of one.
  for (const [i, x] of [-190, -150, 40, 90, 140].entries()) {
    both((g, z) => {
      g.fillStyle = z ? grey(178) : css(PLANK_DARK);
      g.fillRect(x - 10, -8, 20, 20);
      g.fillStyle = z ? grey(20) : '#080b16';
      g.fillRect(x - 7, -5, 14, 14);
      g.fillStyle = z ? grey(210) : css(PLANK);
      g.fillRect(x - 10, -15, 20, 7);
    });
    if (i === 1 || i === 3) {
      spar([x, 3, x - 15, 7], 4.2, 3.4, 235, hexToRgb('#4a5a5c'));
      both((g, z) => {
        g.fillStyle = z ? grey(90) : '#05070c';
        g.beginPath();
        g.arc(x - 16.5, 7.4, 1.9, 0, TAU);
        g.fill();
      });
    }
  }
  // The stern castle: leaded windows between gilded pilasters.
  for (let i = 0; i < 3; i++) both((g, z) => {
    const x = 194 + i * 21;
    g.fillStyle = z ? grey(200) : css(BRASS);
    g.beginPath();
    g.roundRect(x - 2.4, -86, 17.8, 24, [8, 8, 1, 1]);
    g.fill();
    g.fillStyle = z ? grey(110) : '#16343c';
    g.beginPath();
    g.roundRect(x, -83.5, 13, 19, [6, 6, 0, 0]);
    g.fill();
    g.strokeStyle = z ? grey(170) : css(PITCH);
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x + 6.5, -83);
    g.lineTo(x + 6.5, -65);
    g.moveTo(x, -75);
    g.lineTo(x + 13, -75);
    g.stroke();
  });
  for (const y of [-57, -96]) both((g, z) => {
    g.strokeStyle = z ? grey(215) : css(mixRGB(BRASS, PLANK_DARK, 0.25));
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(182, y + 4);
    g.lineTo(276, y - 4);
    g.stroke();
  });
  // Growth: crusts, sponges and coral heads along the ledges and round the breach.
  for (let i = 0; i < 120; i++) {
    const low = rng() < 0.55;
    const x = -290 + rng() * 560;
    const y = low ? 40 + rng() * 44 : -36 + rng() * 16;
    const c = MOSS[Math.floor(rng() * rng() * MOSS.length)];
    const n = 3 + Math.floor(rng() * 6);
    for (let j = 0; j < n; j++) {
      const px = x + (rng() - 0.5) * 20;
      const py = y + (rng() - 0.5) * 8;
      const r = 1.4 + rng() * 3.4;
      for (let q = 0; q < 3; q++) both((g, z) => {
        g.fillStyle = z ? grey(168 + q * 34) : css(mixRGB(mixRGB(c, PITCH, 0.4), c, q / 2));
        g.beginPath();
        g.arc(px, py, r * (1 - q * 0.3), 0, TAU);
        g.fill();
      });
    }
  }
  C.restore();
  Z.restore();

  // Gunwale and deck rail, posts missing here and there.
  spar([-304, -36, -250, -28, -160, -30, 0, -31, 150, -32, 180, -36], 3.2, 3.2, 220, PLANK);
  spar([184, -98, 264, -107], 3.4, 3.4, 225, PLANK);
  for (const x of [-250, -230, -190, -150, -132, -110, -70, 30, 70, 110, 150]) spar([x, -31, x, -47], 1.7, 1.4, 190, PLANK);
  spar([-256, -46, -150, -48], 1.8, 1.8, 210, PLANK);
  spar([-134, -47, -62, -43], 1.8, 1.6, 210, PLANK);
  spar([24, -47, 158, -50], 1.8, 1.8, 210, PLANK);
  for (const x of [192, 212, 236, 256]) spar([x, -100, x, -116], 1.7, 1.4, 190, PLANK);
  spar([188, -115, 260, -120], 1.8, 1.8, 210, PLANK);
  // The figurehead: an octopus, of course, its arms curling back along the bow.
  spar([-300, -30, -318, -44, -330, -40], 5, 4, 200, BRASS);
  both((g, z) => {
    for (let q = 0; q < 4; q++) {
      g.fillStyle = z ? grey(150 + q * 26) : css(mixRGB(PLANK_DARK, BRASS, 0.4 + q * 0.2));
      g.beginPath();
      g.ellipse(-334 - q, -50 - q, 10 - q * 2.2, 13 - q * 2.8, -0.5, 0, TAU);
      g.fill();
    }
  });
  for (const [i, y] of [-36, -26, -16].entries()) spar([-326, -40, -312, y, -290 + i * 5, y + 4, -276 + i * 6, y - 1], 2.8, 1, 215, BRASS);

  return { color: C.canvas, relief: toRelief(C, Z, w, h) };
}

/** Turns the two paintings into one relief: normals and shade from the height, solid where there is paint. */
function toRelief(C: CanvasRenderingContext2D, Z: CanvasRenderingContext2D, w: number, h: number): Relief {
  const alpha = C.getImageData(0, 0, w, h).data;
  const src = Z.getImageData(0, 0, w, h).data;
  const height = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const y = Y0 + (Math.floor(i / w) + 0.5) * TEXEL;
    const x = X0 + ((i % w) + 0.5) * TEXEL;
    // The hull's own roundness, too gentle for the painting to hold.
    const hull = y > -34 || (x > 186 && y > -100);
    const v = clamp((y + 20) / 104, -1, 1);
    const u = clamp(Math.abs(x + 15) / 300, 0, 1);
    height[i] = (src[i * 4] / 255) * DEPTH + (hull ? 34 * Math.sqrt(1 - v * v * 0.96) + 30 * Math.sqrt(1 - u * u * u * 0.98) : 0);
  }
  const at = (x: number, y: number) => height[clamp(y, 0, h - 1) * w + clamp(x, 0, w - 1)];
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = y * w + x;
      const nx = (at(x - 1, y) - at(x + 1, y)) / (2 * TEXEL);
      const ny = (at(x, y - 1) - at(x, y + 1)) / (2 * TEXEL);
      const m = 1 / Math.hypot(nx, ny, 1.4);
      const hollow = (at(x - 4, y) + at(x + 4, y) + at(x, y - 4) + at(x, y + 4)) / 4 - height[o];
      data[o * 4] = clamp(nx * m * 127 + 128, 0, 255);
      data[o * 4 + 1] = clamp(ny * m * 127 + 128, 0, 255);
      data[o * 4 + 2] = alpha[o * 4 + 3] ? 128 - 127 * Math.min(1, 8 / EDGE_RANGE) : 255;
      data[o * 4 + 3] = clamp(1 - hollow * 0.16, 0.2, 1) * 255;
    }
  }
  return { data, w, h, x0: X0, y0: Y0, sw: w * TEXEL, sh: h * TEXEL };
}
