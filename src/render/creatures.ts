import type { SpeciesDef } from '../content/types';
import type { SkinDef } from '../content/unlocks';
import type { Tiers } from '../content/evolutions';
import type { FormId } from '../content/forms';
import { TAU, hexToRgb, rgba } from '../core/math';
import { css, mixRGB, type RGB } from './biomeArt';
import { drawGlow } from './sprites';
import { drawOctopus, proceduralArms, type OctoLook } from './octopus';

export interface Look {
  body: string;
  accent: string;
  glow: string;
  /** Silhouette mode: flat fill, no light. Used for undiscovered Field Guide entries. */
  flat: boolean;
}

export function lookFor(def: SpeciesDef, silhouette?: string): Look {
  if (silhouette) return { body: silhouette, accent: silhouette, glow: silhouette, flat: true };
  return { body: def.colors.body, accent: def.colors.accent, glow: def.colors.glow, flat: false };
}

export interface Pose {
  r: number;
  t: number;
  /** 0 calm, 1 alert/attacking. */
  alert: number;
  puffed: number;
  /** 0..1 shut in its shell (crabs, clams). */
  shut?: number;
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0): void {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, TAU);
}

const NIGHT: RGB = [10, 14, 44];
const PALE: RGB = [255, 255, 250];

/**
 * A body's own shading: dark along the back, a sheen high on the flank, pale underneath, the way
 * open-water animals are really coloured. `span` is half its height. Silhouettes stay flat.
 */
function skin(ctx: CanvasRenderingContext2D, look: Look, span: number, alpha = 1): void {
  if (look.flat) {
    ctx.fillStyle = look.body;
    return;
  }
  const c = hexToRgb(look.body);
  const g = ctx.createLinearGradient(0, -span, 0, span);
  g.addColorStop(0, css(mixRGB(c, NIGHT, 0.5), alpha));
  g.addColorStop(0.26, css(c, alpha));
  g.addColorStop(0.4, css(mixRGB(c, PALE, 0.42), alpha));
  g.addColorStop(0.56, css(c, alpha));
  g.addColorStop(0.8, css(mixRGB(c, PALE, 0.3), alpha));
  g.addColorStop(1, css(mixRGB(c, NIGHT, 0.34), alpha));
  ctx.fillStyle = g;
}

/** Thin fin membrane: body colour thinning out from its root at (x, y) to its edge. */
function membrane(ctx: CanvasRenderingContext2D, look: Look, x: number, y: number, reach: number): void {
  if (look.flat) {
    ctx.fillStyle = look.body;
    return;
  }
  const c = hexToRgb(look.body);
  const g = ctx.createRadialGradient(x, y, 0, x, y, reach);
  g.addColorStop(0, css(mixRGB(c, NIGHT, 0.32), 0.95));
  g.addColorStop(1, css(mixRGB(c, PALE, 0.3), 0.5));
  ctx.fillStyle = g;
}

/** A wet eye: ring, iris, pupil and a catch-light. Hunters' eyes take a slit pupil. */
function eye(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, iris: string, slit = false): void {
  ctx.fillStyle = 'rgba(8,10,30,0.75)';
  ellipse(ctx, x, y, r * 1.22, r * 1.22);
  ctx.fill();
  ctx.fillStyle = iris;
  ellipse(ctx, x, y, r, r);
  ctx.fill();
  ctx.fillStyle = '#080a1c';
  ellipse(ctx, x + r * 0.12, y, slit ? r * 0.26 : r * 0.58, slit ? r * 0.82 : r * 0.62);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ellipse(ctx, x - r * 0.2, y - r * 0.36, r * 0.27, r * 0.27);
  ctx.fill();
}

/** Fine ribs across a fin, from a root out to a run of points. */
function rays(ctx: CanvasRenderingContext2D, look: Look, r: number, lines: number[][]): void {
  if (look.flat) return;
  ctx.strokeStyle = css(mixRGB(hexToRgb(look.body), NIGHT, 0.5), 0.45);
  ctx.lineWidth = Math.max(0.35, r * 0.03);
  ctx.beginPath();
  for (const [x0, y0, x1, y1] of lines) {
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
  }
  ctx.stroke();
}

/**
 * Draws a creature centered at the origin facing +x, sized from its collision radius.
 * Jellies are handled by drawJelly.
 */
export function drawCreatureShape(ctx: CanvasRenderingContext2D, def: SpeciesDef, look: Look, pose: Pose): void {
  const { r, t } = pose;
  const a = (alpha: number) => (look.flat ? 1 : alpha);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (def.shape) {
    case 'krill': {
      // A glassy, jointed body curled round its lunch, swimming legs beating in a wave.
      const curl = Math.sin(t * 6) * 0.1;
      ctx.strokeStyle = rgba(look.accent, a(0.75));
      ctx.lineWidth = Math.max(0.5, r * 0.12);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const x = -r * 0.9 + i * r * 0.36;
        const k = Math.sin(t * 14 - i * 0.9) * r * 0.3;
        ctx.moveTo(x, r * 0.25);
        ctx.quadraticCurveTo(x - r * 0.05, r * 0.65, x - r * 0.25 + k * 0.6, r * 0.95);
      }
      ctx.moveTo(r * 1.3, -r * 0.2);
      ctx.quadraticCurveTo(r * 2, -r * 0.7, r * 2.3, -r * 0.2 + curl * r);
      ctx.stroke();
      skin(ctx, look, r * 0.62, a(0.92));
      ctx.beginPath();
      ctx.moveTo(r * 1.5, -r * 0.05);
      ctx.quadraticCurveTo(r * 0.9, -r * 0.62, 0, -r * 0.6);
      ctx.quadraticCurveTo(-r * 1.0, -r * 0.5, -r * 1.45, r * (0.05 + curl));
      ctx.lineTo(-r * 1.9, -r * (0.2 - curl));
      ctx.lineTo(-r * 1.75, r * (0.45 + curl));
      ctx.lineTo(-r * 1.3, r * (0.3 + curl));
      ctx.quadraticCurveTo(-r * 0.4, r * 0.5, r * 0.4, r * 0.48);
      ctx.quadraticCurveTo(r * 1.2, r * 0.4, r * 1.5, -r * 0.05);
      ctx.fill();
      if (!look.flat) {
        rays(ctx, look, r * 1.6, [0, 1, 2, 3].map((i) => [-r * (0.05 + i * 0.32), -r * 0.52, -r * (0.18 + i * 0.32), r * 0.4]));
        ctx.fillStyle = rgba(look.glow, 0.5);
        ellipse(ctx, r * 0.25, 0, r * 0.36, r * 0.22);
        ctx.fill();
        eye(ctx, r * 1.0, -r * 0.16, r * 0.24, '#fff6e8');
      }
      break;
    }
    case 'shrimp': {
      const flick = Math.sin(t * 8) * 0.15;
      ctx.strokeStyle = rgba(look.accent, a(0.8));
      ctx.lineWidth = Math.max(0.45, r * 0.06);
      ctx.beginPath();
      ctx.moveTo(r * 1.1, -r * 0.2);
      ctx.quadraticCurveTo(r * 2.4, -r * 1.2, r * 3.2, -r * 0.6 + Math.sin(t * 3) * r * 0.3);
      ctx.moveTo(r * 1.1, -r * 0.1);
      ctx.quadraticCurveTo(r * 2.2, -r * 0.4, r * 3, r * 0.2 + Math.sin(t * 3 + 1) * r * 0.3);
      for (let i = 0; i < 7; i++) {
        const x = r * (0.75 - i * 0.28);
        const k = Math.sin(t * 9 - i * 0.8) * r * 0.16;
        ctx.moveTo(x, r * (0.28 + i * 0.05));
        ctx.quadraticCurveTo(x + r * 0.08, r * (0.62 + i * 0.05), x - r * 0.12 + k, r * (0.82 + i * 0.05));
      }
      ctx.stroke();
      // Tail fan, then plates overlapping forward to the head.
      membrane(ctx, look, -r * 1.2, r * 0.45, r * 0.95);
      for (const f of [-0.75, 0, 0.75]) {
        ellipse(ctx, -r * 1.55, r * (0.45 + flick + f * 0.28), r * 0.46, r * 0.17, Math.PI + f * 0.55);
        ctx.fill();
      }
      for (let i = 4; i >= 0; i--) {
        const x = r * 0.55 - i * r * 0.42;
        const y = Math.sin(i * 0.7 + flick) * r * 0.15 + i * i * r * 0.026;
        const rx = r * (0.62 - i * 0.07);
        const ry = r * (0.52 - i * 0.065);
        ctx.save();
        ctx.translate(x, y);
        skin(ctx, look, ry, a(0.96));
        ellipse(ctx, 0, 0, i ? rx : rx * 1.12, ry, i * 0.1);
        ctx.fill();
        if (!look.flat && i) {
          ctx.strokeStyle = rgba('#2a0a18', 0.22);
          ctx.lineWidth = Math.max(0.4, r * 0.05);
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, i * 0.1, -1.1, 1.1);
          ctx.stroke();
        }
        ctx.restore();
      }
      skin(ctx, look, r * 0.4);
      ctx.beginPath();
      ctx.moveTo(r * 0.9, -r * 0.42);
      ctx.lineTo(r * 1.75, -r * 0.34);
      ctx.lineTo(r * 1.05, -r * 0.05);
      ctx.fill();
      if (!look.flat) eye(ctx, r * 0.98, -r * 0.2, r * 0.17, '#3a1a3c');
      break;
    }
    case 'butterfly': {
      // A sea butterfly: two rowing wings, thin as breath, either side of a coiled shell.
      const flap = Math.sin(t * 5);
      for (const side of [-1, 1]) {
        const lift = flap * side;
        ctx.save();
        ctx.translate(-r * 0.02, side * r * 0.2);
        ctx.rotate(side * (0.42 - flap * 0.26));
        const len = r * (1.62 - lift * 0.22);
        if (look.flat) ctx.fillStyle = look.accent;
        else {
          const g = ctx.createLinearGradient(0, 0, 0, side * len);
          g.addColorStop(0, rgba(look.accent, 0.75));
          g.addColorStop(0.7, rgba(look.accent, 0.3));
          g.addColorStop(1, rgba('#ffffff', 0.55));
          ctx.fillStyle = g;
        }
        ctx.beginPath();
        ctx.moveTo(r * 0.14, 0);
        ctx.bezierCurveTo(r * 0.75, side * len * 0.35, r * 0.6, side * len, r * 0.02, side * len);
        ctx.bezierCurveTo(-r * 0.6, side * len * 0.95, -r * 0.5, side * len * 0.35, -r * 0.14, 0);
        ctx.fill();
        if (!look.flat) {
          ctx.strokeStyle = rgba('#ffffff', 0.3);
          ctx.lineWidth = Math.max(0.35, r * 0.035);
          ctx.beginPath();
          for (const k of [-0.24, 0, 0.24]) {
            ctx.moveTo(0, side * r * 0.1);
            ctx.quadraticCurveTo(r * k * 1.4, side * len * 0.5, r * k * 1.3, side * len * 0.88);
          }
          ctx.stroke();
        }
        ctx.restore();
      }
      if (look.flat) ctx.fillStyle = look.body;
      else {
        const g = ctx.createRadialGradient(r * 0.02, -r * 0.2, r * 0.05, r * 0.15, 0, r * 0.56);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.45, look.body);
        g.addColorStop(1, css(mixRGB(hexToRgb(look.body), hexToRgb(look.accent), 0.75)));
        ctx.fillStyle = g;
      }
      ellipse(ctx, r * 0.15, 0, r * 0.5, r * 0.5);
      ctx.fill();
      if (!look.flat) {
        ctx.strokeStyle = css(mixRGB(hexToRgb(look.accent), NIGHT, 0.45), 0.55);
        ctx.lineWidth = Math.max(0.45, r * 0.06);
        ctx.beginPath();
        for (let k = 0; k <= 22; k++) {
          const ang = k * 0.42 - 0.6;
          const rr = r * 0.045 * Math.exp(ang * 0.235);
          ctx.lineTo(r * 0.15 + Math.cos(ang) * rr, Math.sin(ang) * rr);
        }
        ctx.stroke();
      }
      break;
    }
    case 'fry':
    case 'minnow': {
      const long = def.shape === 'minnow' ? 1.25 : 1;
      const wag = Math.sin(t * (def.shape === 'minnow' ? 12 : 10)) * 0.35;
      const tail = -r * 0.8 * long;
      // Forked tail and fins first, so the body sits over their roots.
      membrane(ctx, look, tail, 0, r * 0.95);
      ctx.beginPath();
      ctx.moveTo(tail + r * 0.12, -r * 0.13);
      ctx.quadraticCurveTo(tail - r * 0.35, -r * 0.2 + wag * r * 0.2, tail - r * 0.82, -r * 0.62 + wag * r * 0.45);
      ctx.quadraticCurveTo(tail - r * 0.5, wag * r * 0.3, tail - r * 0.82, r * 0.62 + wag * r * 0.45);
      ctx.quadraticCurveTo(tail - r * 0.35, r * 0.2 + wag * r * 0.2, tail + r * 0.12, r * 0.13);
      ctx.moveTo(r * 0.42, -r * 0.36);
      ctx.quadraticCurveTo(r * 0.05, -r * 0.82, -r * 0.42, -r * 0.68);
      ctx.lineTo(-r * 0.34, -r * 0.26);
      ctx.moveTo(-r * 0.05, r * 0.3);
      ctx.lineTo(-r * 0.5, r * 0.6);
      ctx.lineTo(-r * 0.5, r * 0.2);
      ctx.fill();
      skin(ctx, look, r * 0.44, a(0.98));
      ctx.beginPath();
      ctx.moveTo(r * 1.2 * long, r * 0.02);
      ctx.bezierCurveTo(r * 0.85 * long, -r * 0.42, r * 0.1, -r * 0.5, tail, -r * 0.13);
      ctx.lineTo(tail, r * 0.13);
      ctx.bezierCurveTo(r * 0.1, r * 0.48, r * 0.85 * long, r * 0.42, r * 1.2 * long, r * 0.02);
      ctx.fill();
      if (def.shape === 'minnow') {
        ctx.strokeStyle = rgba(look.accent, a(0.9));
        ctx.lineWidth = Math.max(0.6, r * 0.09);
        ctx.beginPath();
        ctx.moveTo(r * 0.72, r * 0.02);
        ctx.quadraticCurveTo(0, -r * 0.06, -r * 0.95, 0);
        ctx.stroke();
      } else if (!look.flat) {
        for (let i = 0; i < 4; i++) {
          drawGlow(ctx, look.accent, r * 0.35 - i * r * 0.34, r * 0.17, r * 0.24, 0.55);
          ctx.fillStyle = rgba(look.accent, 0.98);
          ellipse(ctx, r * 0.35 - i * r * 0.34, r * 0.17, r * 0.075, r * 0.075);
          ctx.fill();
        }
      }
      if (!look.flat) {
        // Gill cover, a paddling fin, and the eye.
        ctx.strokeStyle = css(mixRGB(hexToRgb(look.body), NIGHT, 0.55), 0.5);
        ctx.lineWidth = Math.max(0.4, r * 0.05);
        ctx.beginPath();
        ctx.arc(r * 0.72 * long, 0, r * 0.34, Math.PI * 0.72, Math.PI * 1.3);
        ctx.stroke();
        ctx.fillStyle = css(mixRGB(hexToRgb(look.body), PALE, 0.45), 0.75);
        ellipse(ctx, r * 0.1, r * 0.16, r * 0.26, r * 0.1, 0.5 + Math.sin(t * 9) * 0.3);
        ctx.fill();
        eye(ctx, r * 0.76 * long, -r * 0.1, r * 0.15, '#f4f0d8');
      }
      break;
    }
    case 'puffer': {
      const pr = r * 0.95;
      ctx.strokeStyle = rgba(look.accent, a(0.9));
      ctx.lineWidth = Math.max(0.8, r * 0.07);
      ctx.beginPath();
      const spikes = 16;
      const len = r * (0.12 + pose.puffed * 0.22);
      for (let i = 0; i < spikes; i++) {
        const ang = (i / spikes) * TAU;
        ctx.moveTo(Math.cos(ang) * pr, Math.sin(ang) * pr);
        ctx.lineTo(Math.cos(ang) * (pr + len), Math.sin(ang) * (pr + len));
      }
      ctx.stroke();
      skin(ctx, look, pr, a(0.98));
      ellipse(ctx, 0, 0, pr, pr * (0.9 + pose.puffed * 0.1));
      ctx.fill();
      if (!look.flat) {
        ctx.fillStyle = rgba('#fff4d6', 0.75);
        ellipse(ctx, r * 0.1, r * 0.35, pr * 0.6, pr * 0.42);
        ctx.fill();
        ctx.fillStyle = rgba(look.accent, 0.5);
        for (let i = 0; i < 5; i++) {
          ellipse(ctx, -r * 0.4 + i * r * 0.2, -r * 0.35 + (i % 2) * r * 0.12, r * 0.07, r * 0.07);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ellipse(ctx, -r * 0.12, -r * 0.55, r * 0.38, r * 0.12, -0.15);
        ctx.fill();
        eye(ctx, r * 0.52, -r * 0.2, r * 0.19, '#ffe9a8');
        ctx.fillStyle = css(mixRGB(hexToRgb(look.body), PALE, 0.4), 0.85);
        ellipse(ctx, -r * 0.05, r * 0.08, r * 0.24, r * 0.13, 0.4 + Math.sin(t * 9) * 0.4);
        ctx.fill();
      }
      ctx.fillStyle = rgba(look.accent, a(0.8));
      ellipse(ctx, -pr * 1.05, 0, r * 0.2, r * (0.3 + Math.sin(t * 9) * 0.08));
      ctx.fill();
      break;
    }
    case 'squid': {
      const pulse = Math.sin(t * 4);
      ctx.strokeStyle = rgba(look.body, a(0.5));
      ctx.lineWidth = Math.max(0.8, r * 0.07);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const y0 = (i - 2.5) * r * 0.12;
        ctx.moveTo(-r * 0.7, y0);
        ctx.quadraticCurveTo(-r * 1.4, y0 * 2 + Math.sin(t * 5 + i) * r * 0.2, -r * (1.9 + (i % 2) * 0.3), y0 * 2.6 + Math.sin(t * 4 + i) * r * 0.3);
      }
      ctx.stroke();
      membrane(ctx, look, r * 0.6, 0, r);
      ctx.beginPath();
      ctx.moveTo(r * 1.05, -r * 0.1);
      ctx.quadraticCurveTo(r * 0.75, -r * (0.95 + pulse * 0.08), r * 0.25, -r * 0.4);
      ctx.lineTo(r * 0.25, r * 0.4);
      ctx.quadraticCurveTo(r * 0.75, r * (0.95 + pulse * 0.08), r * 1.05, r * 0.1);
      ctx.fill();
      skin(ctx, look, r * 0.5, a(0.78));
      ctx.beginPath();
      ctx.moveTo(r * 1.3, 0);
      ctx.quadraticCurveTo(r * 0.6, -r * (0.55 + pulse * 0.05), -r * 0.75, -r * 0.32);
      ctx.lineTo(-r * 0.75, r * 0.32);
      ctx.quadraticCurveTo(r * 0.6, r * (0.55 + pulse * 0.05), r * 1.3, 0);
      ctx.fill();
      ctx.strokeStyle = rgba(look.accent, a(0.55));
      ctx.lineWidth = Math.max(0.6, r * 0.05);
      ctx.stroke();
      if (!look.flat) {
        // Colour cells along the mantle, opening and closing.
        ctx.fillStyle = rgba(look.accent, 0.7);
        for (let i = 0; i < 9; i++) {
          const k = r * (0.035 + 0.025 * Math.sin(t * 2.5 + i * 1.7));
          ellipse(ctx, r * (0.85 - i * 0.16), Math.sin(i * 2.4) * r * 0.2, k, k);
          ctx.fill();
        }
        eye(ctx, -r * 0.55, -r * 0.2, r * 0.16, look.glow);
        eye(ctx, -r * 0.55, r * 0.2, r * 0.16, look.glow);
      }
      break;
    }
    case 'needlefin': {
      const wag = Math.sin(t * 7) * 0.25 * (1 - pose.alert * 0.7);
      skin(ctx, look, r * 0.44);
      ctx.beginPath();
      ctx.moveTo(r * 1.9, 0);
      ctx.lineTo(r * 1.2, -r * 0.16);
      ctx.quadraticCurveTo(r * 0.2, -r * 0.42, -r * 1.2, -r * 0.18);
      ctx.lineTo(-r * 1.7, -r * 0.5 + wag * r * 0.5);
      ctx.lineTo(-r * 1.5, wag * r * 0.3);
      ctx.lineTo(-r * 1.7, r * 0.5 + wag * r * 0.5);
      ctx.lineTo(-r * 1.2, r * 0.18);
      ctx.quadraticCurveTo(r * 0.2, r * 0.38, r * 1.2, r * 0.12);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-r * 0.3, -r * 0.34);
      ctx.lineTo(-r * 0.8, -r * 0.72);
      ctx.lineTo(-r * 0.75, -r * 0.24);
      ctx.fill();
      if (!look.flat) {
        ctx.fillStyle = rgba(look.accent, 0.55);
        ctx.beginPath();
        ctx.moveTo(r * 1.5, r * 0.02);
        ctx.quadraticCurveTo(r * 0.2, r * 0.3, -r * 1.2, r * 0.08);
        ctx.quadraticCurveTo(r * 0.2, r * 0.16, r * 1.5, r * 0.02);
        ctx.fill();
        ctx.strokeStyle = rgba('#ffffff', 0.35);
        ctx.lineWidth = Math.max(0.5, r * 0.03);
        ctx.beginPath();
        for (let i = 0; i < 5; i++) {
          const x = r * 0.6 - i * r * 0.32;
          ctx.moveTo(x, -r * 0.3);
          ctx.lineTo(x - r * 0.1, -r * 0.02);
        }
        ctx.stroke();
        ctx.strokeStyle = css(NIGHT, 0.5);
        ctx.lineWidth = Math.max(0.5, r * 0.025);
        ctx.beginPath();
        ctx.moveTo(r * 1.86, r * 0.01);
        ctx.lineTo(r * 1.15, r * 0.05);
        ctx.stroke();
        eye(ctx, r * 1.05, -r * 0.08, r * 0.11, pose.alert > 0.1 ? '#ff5d5d' : '#f2f6ff', true);
      }
      break;
    }
    case 'eel': {
      const open = 0.25 + pose.alert * 0.55 + Math.sin(t * 2) * 0.05;
      // Tail as a tapering sine ribbon.
      skin(ctx, look, r * 0.55);
      ctx.beginPath();
      const segs = 14;
      const len = r * 3.4;
      for (let i = 0; i <= segs; i++) {
        const k = i / segs;
        const x = -r * 0.4 - k * len;
        const y = Math.sin(t * 3 - k * 5) * r * 0.35 * k - r * 0.2 * (1 - k);
        if (i === 0) ctx.moveTo(x, y - r * 0.25);
        else ctx.lineTo(x, y - r * 0.25 * (1 - k) - 0.5);
      }
      for (let i = segs; i >= 0; i--) {
        const k = i / segs;
        const x = -r * 0.4 - k * len;
        const y = Math.sin(t * 3 - k * 5) * r * 0.35 * k + r * 0.2 * (1 - k);
        ctx.lineTo(x, y + r * 0.25 * (1 - k) + 0.5);
      }
      ctx.fill();
      // Head with a huge hinged jaw.
      ctx.beginPath();
      ctx.moveTo(-r * 0.6, -r * 0.45);
      ctx.quadraticCurveTo(r * 0.4, -r * (0.7 + open * 0.3), r * 1.05, -r * (0.15 + open * 0.55));
      ctx.lineTo(r * 0.05, 0);
      ctx.lineTo(r * 1.0, r * (0.15 + open * 0.55));
      ctx.quadraticCurveTo(r * 0.4, r * (0.7 + open * 0.3), -r * 0.6, r * 0.45);
      ctx.closePath();
      ctx.fill();
      if (!look.flat) {
        ctx.fillStyle = rgba('#5a1f3f', 0.85);
        ctx.beginPath();
        ctx.moveTo(r * 0.95, -r * (0.12 + open * 0.5));
        ctx.lineTo(r * 0.1, 0);
        ctx.lineTo(r * 0.9, r * (0.12 + open * 0.5));
        ctx.quadraticCurveTo(r * 0.5, 0, r * 0.95, -r * (0.12 + open * 0.5));
        ctx.fill();
        // Needle teeth along both jaws.
        ctx.fillStyle = '#f2e8ff';
        for (const side of [-1, 1]) {
          for (let i = 1; i <= 4; i++) {
            const k = i / 5;
            const jx = r * 0.1 + k * r * 0.85;
            const jy = side * r * (0.12 + open * 0.5) * k;
            ctx.beginPath();
            ctx.moveTo(jx - r * 0.04, jy);
            ctx.lineTo(jx + r * 0.04, jy);
            ctx.lineTo(jx, jy - side * r * 0.1);
            ctx.fill();
          }
        }
        eye(ctx, r * 0.3, -r * 0.42, r * 0.1, pose.alert > 0.1 ? '#ff6b8a' : '#b6c0ff', true);
        ctx.fillStyle = rgba(look.glow, 0.9);
        ellipse(ctx, -len - r * 0.4, Math.sin(t * 3 - 5) * r * 0.35, r * 0.1, r * 0.1);
        ctx.fill();
      }
      break;
    }
    case 'angler': {
      const open = 0.15 + pose.alert * 0.5;
      skin(ctx, look, r * 0.9);
      ellipse(ctx, -r * 0.1, 0, r * 0.95, r * 0.85);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-r * 0.9, 0);
      ctx.lineTo(-r * 1.5, -r * 0.45 + Math.sin(t * 4) * r * 0.1);
      ctx.lineTo(-r * 1.5, r * 0.45 + Math.sin(t * 4) * r * 0.1);
      ctx.fill();
      // Jaw
      ctx.fillStyle = rgba('#0b0816', a(1));
      ctx.beginPath();
      ctx.moveTo(r * 0.85, -r * 0.1 - open * r * 0.3);
      ctx.lineTo(r * 0.1, r * 0.1);
      ctx.lineTo(r * 0.85, r * 0.3 + open * r * 0.3);
      ctx.closePath();
      ctx.fill();
      if (!look.flat) {
        ctx.fillStyle = '#efe6ff';
        for (let i = 0; i < 5; i++) {
          const x = r * 0.35 + i * r * 0.12;
          ctx.beginPath();
          ctx.moveTo(x, -r * 0.02 - open * r * 0.2 * (i / 4));
          ctx.lineTo(x + r * 0.04, r * 0.12);
          ctx.lineTo(x + r * 0.08, -r * 0.02 - open * r * 0.2 * (i / 4));
          ctx.fill();
        }
        // Warts and old scars over the hide, and a small paddling fin.
        ctx.fillStyle = css(mixRGB(hexToRgb(look.body), PALE, 0.32), 0.45);
        for (let i = 0; i < 9; i++) {
          const k = r * (0.03 + ((i * 7) % 5) * 0.009);
          ellipse(ctx, r * (-0.72 + ((i * 37) % 80) / 100), r * (-0.5 + ((i * 53) % 95) / 100), k, k);
          ctx.fill();
        }
        membrane(ctx, look, -r * 0.35, r * 0.25, r * 0.5);
        ellipse(ctx, -r * 0.5, r * 0.32, r * 0.3, r * 0.15, 0.5 + Math.sin(t * 5) * 0.3);
        ctx.fill();
        eye(ctx, r * 0.3, -r * 0.45, r * 0.13, pose.alert > 0.1 ? '#ff8a6b' : '#f7f2c8');
      }
      // Lure stalk
      ctx.strokeStyle = rgba(look.body, a(1));
      ctx.lineWidth = Math.max(1, r * 0.05);
      const lx = r * 1.25 + Math.sin(t * 1.3) * r * 0.1;
      const ly = -r * 0.95 + Math.cos(t * 1.7) * r * 0.08;
      ctx.beginPath();
      ctx.moveTo(r * 0.1, -r * 0.75);
      ctx.quadraticCurveTo(r * 0.6, -r * 1.6, lx, ly);
      ctx.stroke();
      ctx.fillStyle = rgba(look.accent, a(1));
      ellipse(ctx, lx, ly, r * 0.12, r * 0.12);
      ctx.fill();
      break;
    }
    case 'seahorse': {
      // Always upright, armoured in rings from crown to curled tail, its colours sliding along them.
      const hueAt = (k: number, l: number) => (look.flat ? look.body : `hsl(${(t * 40 + k * 130) % 360},88%,${l}%)`);
      ctx.save();
      ctx.rotate(Math.sin(t * 1.5) * 0.08);
      const spine: [number, number, number][] = [];
      for (let i = 0; i <= 26; i++) {
        const k = i / 26;
        // Down the belly's curve, then round and round into the tail.
        if (k < 0.55) {
          const q = k / 0.55;
          spine.push([r * (0.05 + Math.sin(q * Math.PI) * 0.2 - q * 0.12), r * (-0.72 + q * 1.5), r * (0.24 + Math.sin(Math.min(1, q * 1.25) * Math.PI) * 0.2 - q * 0.06)]);
        } else {
          const q = (k - 0.55) / 0.45;
          const ang = Math.PI + 0.1 - q * 5.4;
          const rad = r * 0.4 * (1 - q * 0.68);
          spine.push([r * 0.33 + Math.cos(ang) * rad, r * (0.86 + q * 0.12) - Math.sin(ang) * rad, r * (0.17 - q * 0.11)]);
        }
      }
      membrane(ctx, look, -r * 0.2, -r * 0.1, r * 0.7);
      ctx.beginPath();
      ctx.moveTo(-r * 0.1, -r * 0.35);
      ctx.quadraticCurveTo(-r * 0.85, -r * 0.45 + Math.sin(t * 14) * r * 0.08, -r * 0.6, r * 0.12);
      ctx.lineTo(-r * 0.08, r * 0.22);
      ctx.fill();
      for (let i = spine.length - 1; i >= 0; i--) {
        const [x, y, w] = spine[i];
        const k = i / 26;
        ctx.fillStyle = hueAt(k, 42);
        ellipse(ctx, x, y, w * 1.08, w);
        ctx.fill();
        if (look.flat) continue;
        ctx.fillStyle = hueAt(k, 68);
        ellipse(ctx, x + w * 0.12, y - w * 0.1, w * 0.78, w * 0.66);
        ctx.fill();
        ctx.fillStyle = hueAt(k, 86);
        ellipse(ctx, x + w * 0.24, y - w * 0.24, w * 0.34, w * 0.24);
        ctx.fill();
      }
      // Head: crest, cheek and a long pipe of a snout.
      ctx.fillStyle = hueAt(0.02, 52);
      ctx.beginPath();
      ctx.moveTo(-r * 0.3, -r * 0.95);
      ctx.lineTo(-r * 0.36, -r * 1.42);
      ctx.lineTo(-r * 0.12, -r * 1.24);
      ctx.lineTo(r * 0.0, -r * 1.5);
      ctx.lineTo(r * 0.16, -r * 1.2);
      ctx.lineTo(r * 0.3, -r * 0.95);
      ctx.fill();
      ctx.fillStyle = hueAt(0, 66);
      ctx.beginPath();
      ctx.moveTo(-r * 0.28, -r * 0.7);
      ctx.bezierCurveTo(-r * 0.42, -r * 1.3, r * 0.2, -r * 1.36, r * 0.42, -r * 1.02);
      ctx.lineTo(r * 1.02, -r * 0.86);
      ctx.lineTo(r * 1.0, -r * 0.68);
      ctx.lineTo(r * 0.4, -r * 0.72);
      ctx.quadraticCurveTo(r * 0.12, -r * 0.46, -r * 0.28, -r * 0.7);
      ctx.fill();
      if (!look.flat) eye(ctx, r * 0.16, -r * 0.98, r * 0.15, '#fff2c8');
      ctx.restore();
      break;
    }
    case 'nautilus': {
      ctx.strokeStyle = rgba(look.accent, a(0.8));
      ctx.lineWidth = Math.max(0.6, r * 0.06);
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const y0 = (i - 3.5) * r * 0.08;
        ctx.moveTo(r * 0.6, y0);
        ctx.quadraticCurveTo(r * 1.1, y0 * 2 + Math.sin(t * 3 + i) * r * 0.1, r * 1.35, y0 * 3);
      }
      ctx.stroke();
      skin(ctx, look, r * 0.9);
      ellipse(ctx, -r * 0.1, 0, r * 0.9, r * 0.9);
      ctx.fill();
      if (!look.flat) {
        ctx.strokeStyle = rgba('#8a5a1f', 0.65);
        ctx.lineWidth = Math.max(0.8, r * 0.1);
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const ang = -Math.PI / 2 + i * 0.5;
          ctx.moveTo(-r * 0.1 + Math.cos(ang) * r * 0.25, Math.sin(ang) * r * 0.25);
          ctx.lineTo(-r * 0.1 + Math.cos(ang) * r * 0.85, Math.sin(ang) * r * 0.85);
        }
        ctx.stroke();
        ctx.strokeStyle = rgba(look.accent, 0.9);
        ctx.lineWidth = Math.max(0.8, r * 0.08);
        ctx.beginPath();
        let rr = r * 0.12;
        let ang = 0;
        ctx.moveTo(-r * 0.1, 0);
        for (let i = 0; i < 30; i++) {
          ang += 0.35;
          rr *= 1.07;
          ctx.lineTo(-r * 0.1 + Math.cos(ang) * rr, Math.sin(ang) * rr);
        }
        ctx.stroke();
        eye(ctx, r * 0.58, -r * 0.22, r * 0.13, '#ffe2a3');
      }
      break;
    }
    case 'ray': {
      const flap = Math.sin(t * 1.6);
      if (look.flat) ctx.fillStyle = look.body;
      else {
        // Thick through the middle, thinning to glass at the wingtips.
        const g = ctx.createLinearGradient(0, -r * 1.4, 0, r * 1.4);
        const c = hexToRgb(look.body);
        g.addColorStop(0, css(c, 0.4));
        g.addColorStop(0.36, css(mixRGB(c, NIGHT, 0.3), 0.85));
        g.addColorStop(0.47, css(mixRGB(c, PALE, 0.35), 0.95));
        g.addColorStop(0.6, css(mixRGB(c, NIGHT, 0.35), 0.85));
        g.addColorStop(1, css(c, 0.4));
        ctx.fillStyle = g;
      }
      ctx.beginPath();
      ctx.moveTo(r * 0.9, 0);
      ctx.quadraticCurveTo(r * 0.3, -r * 0.3, -r * 0.1, -r * (1.3 + flap * 0.25));
      ctx.quadraticCurveTo(-r * 0.4, -r * 0.4, -r * 0.8, 0);
      ctx.quadraticCurveTo(-r * 0.4, r * 0.4, -r * 0.1, r * (1.3 - flap * 0.25));
      ctx.quadraticCurveTo(r * 0.3, r * 0.3, r * 0.9, 0);
      ctx.fill();
      ctx.strokeStyle = rgba(look.accent, a(0.6));
      ctx.lineWidth = Math.max(1, r * 0.03);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.75, 0);
      ctx.quadraticCurveTo(-r * 1.5, Math.sin(t * 2) * r * 0.2, -r * 2.2, Math.sin(t * 2 + 1) * r * 0.3);
      ctx.stroke();
      if (!look.flat) {
        rays(ctx, look, r, [-1, 1].flatMap((side) => [0.3, 0.55, 0.8].map((k) => [r * 0.35, side * r * 0.12, -r * (0.42 - k * 0.42), side * r * 1.15 * k])));
        ctx.fillStyle = rgba(look.accent, 0.7);
        for (let i = 0; i < 10; i++) {
          const side = i % 2 ? 1 : -1;
          ellipse(ctx, r * (0.3 - (i % 5) * 0.13), side * r * (0.26 + ((i * 3) % 5) * 0.14), r * 0.035, r * 0.035);
          ctx.fill();
        }
        ctx.fillStyle = rgba(look.accent, 0.95);
        ellipse(ctx, r * 0.6, -r * 0.18, r * 0.05, r * 0.05);
        ctx.fill();
        ellipse(ctx, r * 0.6, r * 0.18, r * 0.05, r * 0.05);
        ctx.fill();
      }
      break;
    }
    case 'siphonophore': {
      // Portrait version; the world draws the full chain.
      for (let i = 0; i < 6; i++) {
        const x = r * 1.2 - i * r * 0.5;
        const y = Math.sin(t * 2 + i * 0.8) * r * 0.25;
        ctx.fillStyle = rgba(i % 2 ? look.accent : look.body, a(0.8));
        ellipse(ctx, x, y, r * 0.3, r * 0.22);
        ctx.fill();
      }
      break;
    }
    case 'moray': {
      // Thick spotted body trailing back into the reef, big hinged jaw up front.
      const open = 0.12 + pose.alert * 0.45 + Math.sin(t * 1.6) * 0.04;
      skin(ctx, look, r * 0.52);
      ctx.beginPath();
      const segs = 10;
      const len = r * 2.6;
      for (let i = 0; i <= segs; i++) {
        const k = i / segs;
        const x = -r * 0.2 - k * len;
        const y = Math.sin(t * 2 - k * 4) * r * 0.18 * k;
        if (i === 0) ctx.moveTo(x, y - r * 0.42);
        else ctx.lineTo(x, y - r * 0.42 * (1 - k * 0.5));
      }
      for (let i = segs; i >= 0; i--) {
        const k = i / segs;
        const x = -r * 0.2 - k * len;
        const y = Math.sin(t * 2 - k * 4) * r * 0.18 * k;
        ctx.lineTo(x, y + r * 0.42 * (1 - k * 0.5));
      }
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-r * 0.3, -r * 0.45);
      ctx.quadraticCurveTo(r * 0.5, -r * 0.55, r * 1.05, -r * (0.08 + open * 0.4));
      ctx.lineTo(r * 0.25, r * 0.02);
      ctx.lineTo(r * 0.95, r * (0.12 + open * 0.35));
      ctx.quadraticCurveTo(r * 0.45, r * 0.5, -r * 0.3, r * 0.45);
      ctx.closePath();
      ctx.fill();
      if (!look.flat) {
        ctx.fillStyle = rgba(look.accent, 0.55);
        for (let i = 0; i < 9; i++) {
          const k = i / 9;
          ellipse(ctx, r * 0.4 - k * r * 2.6, ((i % 3) - 1) * r * 0.18 + Math.sin(t * 2 - k * 4) * r * 0.18 * k, r * 0.08, r * 0.06);
          ctx.fill();
        }
        ctx.fillStyle = '#3a1020';
        ctx.beginPath();
        ctx.moveTo(r * 1.0, -r * (0.06 + open * 0.38));
        ctx.lineTo(r * 0.3, r * 0.02);
        ctx.lineTo(r * 0.9, r * (0.1 + open * 0.33));
        ctx.fill();
        ctx.fillStyle = '#f7f2d0';
        for (let i = 1; i <= 3; i++) {
          const jx = r * 0.3 + i * r * 0.18;
          ctx.beginPath();
          ctx.moveTo(jx, -r * open * 0.3 * (i / 3) - r * 0.02);
          ctx.lineTo(jx + r * 0.05, r * 0.08);
          ctx.lineTo(jx + r * 0.1, -r * open * 0.3 * (i / 3) - r * 0.02);
          ctx.fill();
        }
        eye(ctx, r * 0.55, -r * 0.3, r * 0.11, pose.alert > 0.1 ? '#ff5d5d' : '#f2f6c8', true);
      }
      break;
    }
    case 'razorfin': {
      const wag = Math.sin(t * 13) * 0.3;
      skin(ctx, look, r * 0.62);
      ctx.beginPath();
      ctx.moveTo(r * 1.2, r * 0.05);
      ctx.lineTo(r * 0.7, -r * 0.4);
      ctx.lineTo(r * 0.3, -r * 0.85);
      ctx.lineTo(r * 0.1, -r * 0.45);
      ctx.lineTo(-r * 0.2, -r * 0.75);
      ctx.lineTo(-r * 0.4, -r * 0.35);
      ctx.lineTo(-r * 0.9, -r * 0.1);
      ctx.lineTo(-r * 1.4, -r * 0.55 + wag * r * 0.4);
      ctx.lineTo(-r * 1.25, wag * r * 0.2);
      ctx.lineTo(-r * 1.4, r * 0.55 + wag * r * 0.4);
      ctx.lineTo(-r * 0.9, r * 0.15);
      ctx.quadraticCurveTo(r * 0.1, r * 0.75, r * 1.2, r * 0.05);
      ctx.fill();
      if (!look.flat) {
        ctx.fillStyle = rgba(look.accent, 0.7);
        ctx.beginPath();
        ctx.moveTo(r * 1.05, r * 0.15);
        ctx.quadraticCurveTo(r * 0.2, r * 0.6, -r * 0.8, r * 0.18);
        ctx.quadraticCurveTo(r * 0.2, r * 0.3, r * 1.05, r * 0.15);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.moveTo(r * 1.15, r * 0.08);
        ctx.lineTo(r * 1.0, r * 0.22);
        ctx.lineTo(r * 0.9, r * 0.1);
        ctx.fill();
        rays(ctx, look, r * 1.4, [[r * 0.32, -r * 0.4, r * 0.29, -r * 0.76], [-r * 0.16, -r * 0.36, -r * 0.19, -r * 0.66], [-r * 0.95, 0, -r * 1.32, -r * 0.42 + wag * r * 0.4], [-r * 0.95, 0, -r * 1.32, r * 0.42 + wag * r * 0.4]]);
        ctx.strokeStyle = css(NIGHT, 0.45);
        ctx.lineWidth = Math.max(0.5, r * 0.04);
        ctx.beginPath();
        ctx.arc(r * 0.72, 0, r * 0.4, Math.PI * 0.75, Math.PI * 1.25);
        ctx.stroke();
        eye(ctx, r * 0.7, -r * 0.1, r * 0.13, pose.alert > 0.1 ? '#ffe066' : '#dfe6f4', true);
      }
      break;
    }
    case 'shark': {
      const wag = Math.sin(t * 5) * 0.2 * (1 - pose.alert * 0.6);
      skin(ctx, look, r * 0.5);
      ctx.beginPath();
      ctx.moveTo(r * 1.4, r * 0.05);
      ctx.quadraticCurveTo(r * 1.1, -r * 0.4, r * 0.2, -r * 0.42);
      ctx.lineTo(-r * 0.05, -r * 0.95);
      ctx.lineTo(-r * 0.35, -r * 0.4);
      ctx.quadraticCurveTo(-r * 1.0, -r * 0.3, -r * 1.3, -r * 0.08);
      ctx.lineTo(-r * 1.85, -r * 0.7 + wag * r);
      ctx.lineTo(-r * 1.65, r * 0.05 + wag * r * 0.5);
      ctx.lineTo(-r * 1.8, r * 0.45 + wag * r);
      ctx.lineTo(-r * 1.3, r * 0.12);
      ctx.quadraticCurveTo(-r * 0.4, r * 0.42, r * 0.1, r * 0.4);
      ctx.lineTo(-r * 0.2, r * 0.75);
      ctx.lineTo(r * 0.4, r * 0.38);
      ctx.quadraticCurveTo(r * 1.1, r * 0.35, r * 1.4, r * 0.05);
      ctx.fill();
      if (!look.flat) {
        // Belly photophores.
        ctx.fillStyle = rgba(look.accent, 0.95);
        for (let i = 0; i < 8; i++) {
          ellipse(ctx, r * 0.9 - i * r * 0.28, r * 0.28 - Math.abs(i - 3) * r * 0.02, r * 0.045, r * 0.045);
          ctx.fill();
        }
        ctx.strokeStyle = rgba('#000000', 0.35);
        ctx.lineWidth = Math.max(0.6, r * 0.03);
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          ctx.moveTo(r * (0.55 - i * 0.1), -r * 0.2);
          ctx.lineTo(r * (0.5 - i * 0.1), r * 0.15);
        }
        ctx.stroke();
        // A near fin over the flank, and the long mouth.
        ctx.fillStyle = css(mixRGB(hexToRgb(look.body), NIGHT, 0.35));
        ctx.beginPath();
        ctx.moveTo(r * 0.42, r * 0.14);
        ctx.quadraticCurveTo(r * 0.12, r * 0.3, -r * 0.18, r * 0.78);
        ctx.quadraticCurveTo(r * 0.02, r * 0.4, r * 0.1, r * 0.18);
        ctx.fill();
        ctx.strokeStyle = css(NIGHT, 0.6);
        ctx.lineWidth = Math.max(0.6, r * 0.03);
        ctx.beginPath();
        ctx.moveTo(r * 1.24, r * 0.16);
        ctx.quadraticCurveTo(r * 1.0, r * 0.14, r * 0.8, r * 0.24);
        ctx.stroke();
        eye(ctx, r * 0.92, -r * 0.13, r * 0.085, pose.alert > 0.1 ? '#ff5d5d' : '#cfe8ff', true);
      }
      break;
    }
    case 'comb': {
      // Comb jelly: a glassy lobe, its eight comb rows breaking light into travelling rainbows.
      if (look.flat) ctx.fillStyle = look.body;
      else {
        const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 1.25);
        g.addColorStop(0, rgba('#ffffff', 0.4));
        g.addColorStop(0.5, rgba(look.body, 0.16));
        g.addColorStop(1, rgba(look.body, 0.55));
        ctx.fillStyle = g;
      }
      ellipse(ctx, 0, 0, r * 1.25, r * 0.85);
      ctx.fill();
      ctx.strokeStyle = rgba(look.body, a(0.55));
      ctx.lineWidth = Math.max(0.5, r * 0.06);
      ctx.stroke();
      if (look.flat) break;
      for (let row = 0; row < 4; row++) {
        const yy = (row - 1.5) * r * 0.36;
        const span = r * 1.15 * Math.sqrt(1 - Math.pow((row - 1.5) / 2.2, 2));
        for (let k = 0; k < 7; k++) {
          const f = k / 6;
          const x = -span + f * span * 2;
          const hue = (t * 160 - k * 40 + row * 50) % 360;
          ctx.fillStyle = `hsla(${hue}, 95%, 72%, 0.9)`;
          ellipse(ctx, x, yy, r * 0.09, r * 0.05);
          ctx.fill();
        }
      }
      ctx.fillStyle = rgba(look.accent, 0.5);
      ellipse(ctx, r * 0.9, 0, r * 0.18, r * 0.3);
      ctx.fill();
      break;
    }
    case 'whale': {
      // A great whale: a long, gentle body with pleated throat, long pectoral fins and a lit flank.
      const beat = Math.sin(t * 0.9);
      const tail = beat * r * 0.12;
      skin(ctx, look, r * 0.52);
      ctx.beginPath();
      ctx.moveTo(r * 1.35, r * 0.05);
      ctx.bezierCurveTo(r * 1.3, -r * 0.42, r * 0.4, -r * 0.5, -r * 0.4, -r * 0.3);
      ctx.bezierCurveTo(-r * 0.9, -r * 0.18, -r * 1.25, -r * 0.08 + tail * 0.4, -r * 1.45, tail);
      ctx.bezierCurveTo(-r * 1.25, r * 0.1 + tail * 0.4, -r * 0.9, r * 0.22, -r * 0.4, r * 0.3);
      ctx.bezierCurveTo(r * 0.4, r * 0.48, r * 1.2, r * 0.4, r * 1.35, r * 0.05);
      ctx.fill();
      // Flukes.
      ctx.beginPath();
      ctx.moveTo(-r * 1.4, tail);
      ctx.quadraticCurveTo(-r * 1.6, tail - r * 0.35, -r * 1.85, tail - r * 0.38 + beat * r * 0.05);
      ctx.quadraticCurveTo(-r * 1.7, tail, -r * 1.85, tail + r * 0.38 + beat * r * 0.05);
      ctx.quadraticCurveTo(-r * 1.6, tail + r * 0.35, -r * 1.4, tail);
      ctx.fill();
      // Long pectoral fin, sweeping slowly.
      ctx.beginPath();
      ctx.moveTo(r * 0.55, r * 0.28);
      ctx.quadraticCurveTo(r * 0.25, r * (0.75 + beat * 0.08), -r * 0.25, r * (0.95 + beat * 0.1));
      ctx.quadraticCurveTo(r * 0.15, r * 0.6, r * 0.3, r * 0.3);
      ctx.fill();
      if (!look.flat) {
        // Pale pleated belly.
        ctx.strokeStyle = rgba(look.accent, 0.35);
        ctx.lineWidth = Math.max(0.8, r * 0.015);
        ctx.beginPath();
        for (let i = 0; i < 7; i++) {
          const yy = r * (0.12 + i * 0.04);
          ctx.moveTo(r * 1.2 - i * r * 0.03, yy);
          ctx.quadraticCurveTo(r * 0.5, yy + r * 0.06, -r * 0.1, yy + r * 0.02);
        }
        ctx.stroke();
        // A row of lights along the flank.
        for (let i = 0; i < 11; i++) {
          const f = i / 10;
          const x = r * 1.0 - f * r * 2.1;
          const y = -r * 0.06 + Math.sin(f * Math.PI) * r * 0.06 + (f > 0.7 ? tail * (f - 0.7) : 0);
          const tw = 0.55 + 0.45 * Math.sin(t * 1.4 - i * 0.5);
          drawGlow(ctx, look.glow, x, y, r * 0.16, tw);
          ctx.fillStyle = rgba('#eaffff', 0.9);
          ellipse(ctx, x, y, r * 0.02, r * 0.02);
          ctx.fill();
        }
        eye(ctx, r * 0.95, -r * 0.05, r * 0.036, '#9fc4d8');
      }
      break;
    }
    case 'crab': {
      // A hermit crab: borrowed spiral shell on its back, legs ticking along, claws up front.
      const shut = pose.shut ?? 0;
      const walk = t * 10;
      if (shut < 0.9) {
        ctx.strokeStyle = rgba(look.body, a(1));
        ctx.lineWidth = Math.max(0.6, r * 0.14);
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const lx = r * (0.1 + i * 0.28);
          const k = Math.sin(walk + i * 2) * r * 0.18;
          ctx.moveTo(lx, r * 0.25);
          ctx.lineTo(lx + r * 0.2 + k, r * 0.75);
          ctx.lineTo(lx + r * 0.32 + k, r * 0.95);
        }
        ctx.stroke();
        skin(ctx, look, r * 0.4);
        ellipse(ctx, r * 0.55, r * 0.1, r * 0.38, r * 0.28);
        ctx.fill();
        // Claws.
        ctx.beginPath();
        ctx.ellipse(r * 1.0, -r * 0.05, r * 0.26, r * 0.18, -0.3, 0, TAU);
        ctx.ellipse(r * 0.95, r * 0.3, r * 0.2, r * 0.14, 0.3, 0, TAU);
        ctx.fill();
        if (!look.flat) {
          eye(ctx, r * 0.8, -r * 0.24, r * 0.1, '#ffe9c8');
          eye(ctx, r * 0.62, -r * 0.26, r * 0.09, '#ffe9c8');
        }
      }
      // The shell.
      const g = look.flat ? look.body : ctx.createRadialGradient(-r * 0.4, -r * 0.4, r * 0.1, -r * 0.2, -r * 0.1, r * 1.1);
      if (typeof g !== 'string') {
        g.addColorStop(0, '#fff2dc');
        g.addColorStop(0.5, look.accent);
        g.addColorStop(1, '#8a5a3a');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(r * 0.4, r * 0.35);
      ctx.quadraticCurveTo(-r * 1.3, r * 0.6, -r * 0.9, -r * 0.5);
      ctx.quadraticCurveTo(-r * 0.2, -r * 1.05, r * 0.45, -r * 0.2);
      ctx.closePath();
      ctx.fill();
      if (!look.flat) {
        ctx.strokeStyle = rgba('#8a5a3a', 0.7);
        ctx.lineWidth = Math.max(0.5, r * 0.07);
        ctx.beginPath();
        for (let k = 0; k <= 24; k++) {
          const ang = k * 0.4;
          const rr = r * 0.06 * Math.exp(ang * 0.17);
          const x = -r * 0.35 + Math.cos(ang) * rr;
          const y = -r * 0.2 + Math.sin(ang) * rr;
          if (k === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      break;
    }
    case 'clam': {
      // A giant clam: two fluted shells; open, a glowing wavy mantle and a glint of pearl.
      const shut = pose.shut ?? 0;
      const gape = (1 - shut) * 0.42;
      const shell = (dir: number) => {
        ctx.save();
        ctx.rotate(dir * gape);
        const g = look.flat ? look.body : ctx.createLinearGradient(-r, 0, r, 0);
        if (typeof g !== 'string') {
          g.addColorStop(0, '#d8d0e8');
          g.addColorStop(1, '#a89ac0');
        }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-r * 0.9, 0);
        for (let k = 0; k <= 5; k++) {
          const x = -r * 0.9 + (k / 5) * r * 2;
          const y = dir * (r * 0.62 * Math.sin((k / 5) * Math.PI * 0.95 + 0.1) + (k % 2 ? r * 0.08 : 0));
          ctx.lineTo(x, y);
        }
        ctx.lineTo(r * 1.1, 0);
        ctx.closePath();
        ctx.fill();
        if (!look.flat) {
          ctx.strokeStyle = 'rgba(90,70,120,0.5)';
          ctx.lineWidth = Math.max(0.5, r * 0.05);
          ctx.beginPath();
          for (let k = 1; k < 5; k++) {
            ctx.moveTo(-r * 0.85, 0);
            ctx.lineTo(-r * 0.9 + (k / 5) * r * 2, dir * r * 0.6 * Math.sin((k / 5) * Math.PI * 0.95 + 0.1));
          }
          ctx.stroke();
        }
        ctx.restore();
      };
      if (gape > 0.03 && !look.flat) {
        ctx.fillStyle = rgba(look.body, 0.95);
        ctx.beginPath();
        ctx.moveTo(-r * 0.8, 0);
        for (let k = 0; k <= 10; k++) {
          const x = -r * 0.8 + (k / 10) * r * 1.85;
          ctx.lineTo(x, Math.sin(k * 1.4 + t * 3) * r * 0.06 - gape * r * 0.5 * Math.sin((k / 10) * Math.PI));
        }
        for (let k = 10; k >= 0; k--) {
          const x = -r * 0.8 + (k / 10) * r * 1.85;
          ctx.lineTo(x, Math.sin(k * 1.4 + t * 3 + 1) * r * 0.06 + gape * r * 0.5 * Math.sin((k / 10) * Math.PI));
        }
        ctx.fill();
        drawGlow(ctx, look.accent, r * 0.1, 0, r * 0.9 * gape * 2, 0.6);
        ctx.fillStyle = '#fff6fc';
        ellipse(ctx, r * 0.2, 0, r * 0.13, r * 0.13);
        ctx.fill();
      }
      shell(-1);
      shell(1);
      break;
    }
    case 'octopus': {
      // Drawn upright (portraits); in play the renderer turns it to its heading.
      ctx.translate(0, -r * 0.8);
      const lk: OctoLook = look.flat
        ? { skin: look.body, spots: look.body, arm: look.body, rim: look.body, glow: look.body }
        : { skin: look.body, spots: look.accent, arm: look.body, rim: '#ffe2d2', glow: look.glow };
      drawOctopus(ctx, lk, { r, t, squeeze: 0.2, mutations: [], forms: [], armsLost: 0, regrow: 1, lookX: 0.2, lookY: 0.2, open: 1, mood: 'calm', camo: 0, camoColor: '#000000', alarm: 0, lum: 0, personality: null, flat: look.flat }, proceduralArms(r, t, [], 0.2, null));
      break;
    }
    case 'jelly':
      break;
  }
}

export interface JellyStyle {
  bell: string;
  rim: string;
  organ: string;
  tentacle: string;
  glow: string;
}

export function jellyStyleForSpecies(def: SpeciesDef): JellyStyle {
  return { bell: def.colors.body, rim: '#ffffff', organ: def.colors.accent, tentacle: def.colors.body, glow: def.colors.glow };
}

export function jellyStyleForSkin(skin: SkinDef): JellyStyle {
  return skin;
}

/** How well fed the jelly is: drives body development and the after-meal swell. */
export interface JellyBody {
  /** 0..1 long-term development from everything eaten this run. */
  maturity: number;
  /** 0..1 fades out after each meal. */
  gulp: number;
  /** Glow color of the last meal, seen through the bell while it digests. */
  gut: string;
  /** 0..1 contraction of the margin, trailing the crown's so each pulse ripples down the bell. */
  rimLag?: number;
  /** Sideways lean of the crown into a turn, as a fraction of the bell's height. */
  lean?: number;
  /** The caller draws the marginal tentacles itself (as trailing chains in world space). */
  trailing?: boolean;
  /** 0..1 inner bioluminescence: brighter in dark water. */
  lum?: number;
  /** 0..1 a fright: the bell flushes and clenches when a hunter locks on. */
  startle?: number;
  /** 0..1 the thrill of a catch: arms and bell brighten while an arm holds prey. */
  hunt?: number;
}

/**
 * Bell half-width and height. The crown follows the contraction; the margin follows `rimLag`,
 * which trails it, so the bell squeezes from the top down instead of shrinking as one piece.
 */
export function bellSize(r: number, contraction: number, body: JellyBody | null): { w: number; h: number } {
  const m = body?.maturity ?? 0;
  const gulp = body?.gulp ?? 0;
  const rim = body?.rimLag ?? contraction;
  return {
    w: r * (1.06 - 0.26 * rim) * (1 + 0.06 * m + 0.1 * gulp),
    h: r * (0.78 + 0.26 * contraction) * (1 + 0.14 * m + 0.06 * gulp),
  };
}

/** How many marginal tentacles a jelly carries and how long they run. */
export function marginalTentacles(r: number, tiers: Tiers | null, maturity: number): { count: number; lenBase: number } {
  return {
    count: 7 + Math.floor(maturity * 10) + (tiers?.sting ?? 0) * 2,
    lenBase: r * (2.8 + (tiers?.surge ?? 0) * 0.5) * (1 + 0.5 * maturity),
  };
}

/** Length of marginal tentacle i, so every caller gives each tentacle the same length. */
export function marginalLength(lenBase: number, i: number): number {
  return lenBase * (0.7 + 0.3 * Math.sin(i * 2.3 + 1));
}

/**
 * Draws a jellyfish with its bell facing local -y (callers rotate so the bell leads).
 * `contraction` 0..1 squeezes the bell; `tiers` add evolution features; `body` adds
 * the growth that comes from feeding (fuller bell, more tentacles, canals, longer arms);
 * `forms` add the parts it took from remarkable meals.
 */
export function drawJelly(
  ctx: CanvasRenderingContext2D,
  r: number,
  t: number,
  contraction: number,
  style: JellyStyle,
  tiers: Tiers | null,
  flat: boolean,
  sway = 0,
  body: JellyBody | null = null,
  forms: readonly FormId[] | null = null,
): void {
  const m = body?.maturity ?? 0;
  const gulp = body?.gulp ?? 0;
  // A well-fed bell domes higher; a fresh meal makes it bulge for a moment.
  const { w, h } = bellSize(r, contraction, body);
  const rim = body?.rimLag ?? contraction;
  const rimY = r * 0.2;
  const glow = tiers?.glow ?? 0;
  const surge = tiers?.surge ?? 0;
  const sting = tiers?.sting ?? 0;
  const al = (v: number) => (flat ? 1 : v);
  const has = (id: FormId) => !flat && !!forms && forms.includes(id);

  if (!flat) {
    drawGlow(ctx, style.glow, 0, -r * 0.2, r * (2.6 + glow * 0.5), 0.28 + glow * 0.08);
    if (glow >= 2) drawGlow(ctx, '#ffd27a', 0, -r * 0.2, r * 3.6, 0.12 + (glow - 2) * 0.08);
  }
  // Lean: the soft crown drags behind a turn (x shifts in proportion to height above the rim).
  const lean = body?.lean ?? 0;
  if (lean) {
    ctx.save();
    ctx.transform(1, 0, lean, 1, -lean * rimY, 0);
  }

  if (has('aurora')) {
    // Aurora Curtain: broad shimmering veils trailing among the tentacles.
    for (let i = 0; i < 3; i++) {
      const x0 = (i - 1) * w * 0.55;
      const len = r * (3.2 + 0.4 * i) * (1 + 0.3 * m);
      const color = i === 1 ? '#c59bff' : '#7dffb9';
      const g = ctx.createLinearGradient(0, rimY, 0, rimY + len);
      g.addColorStop(0, rgba(color, 0.32 + 0.12 * Math.sin(t * 2 + i)));
      g.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x0 - r * 0.22, rimY);
      for (let j = 0; j <= 8; j++) {
        const f = j / 8;
        ctx.lineTo(x0 - r * 0.22 * (1 - f * 0.5) + Math.sin(t * 1.6 + i * 2 - f * 4) * r * 0.4 * f + sway * r * f * f, rimY + len * f);
      }
      for (let j = 8; j >= 0; j--) {
        const f = j / 8;
        ctx.lineTo(x0 + r * 0.22 * (1 - f * 0.5) + Math.sin(t * 1.6 + i * 2 - f * 4) * r * 0.4 * f + sway * r * f * f, rimY + len * f);
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  // Tentacles stream behind the bell as long, flowing ribbons. A travelling wave runs down
  // each one, growing toward the tip, and turns bend the tips furthest (sway).
  // Feeding sprouts more and longer marginal tentacles.
  const { count, lenBase } = marginalTentacles(r, tiers, m);
  const tentColor = sting > 0 && !flat ? '#c59bff' : style.tentacle;
  const drawMargin = !body?.trailing;
  const tentX = (i: number, x0: number, f: number) => {
    const ph = t * 2.2 + i * 0.9;
    const wave = Math.sin(ph - f * 5.5) * r * 0.34 + Math.sin(ph * 1.6 - f * 9 + i) * r * 0.1;
    return x0 * (1 - f * 0.35) + wave * Math.pow(f, 0.8) + sway * r * 1.2 * f * f;
  };
  const SEGS = flat ? 5 : 10;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (drawMargin) {
    ctx.strokeStyle = rgba(tentColor, al(0.5));
    ctx.lineWidth = Math.max(0.6, r * (0.055 + sting * 0.008));
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const k = count === 1 ? 0.5 : i / (count - 1);
      const x0 = (k - 0.5) * w * 1.7;
      const len = marginalLength(lenBase, i);
      ctx.moveTo(x0, rimY);
      for (let j = 1; j <= SEGS; j++) {
        const f = j / SEGS;
        ctx.lineTo(tentX(i, x0, f), rimY + len * f * (1 - 0.1 * Math.abs(sway) * f));
      }
    }
    ctx.stroke();
  }

  if (sting > 0 && !flat && drawMargin) {
    // Barbed nettles along the tentacles.
    ctx.fillStyle = rgba('#e3ccff', 0.85);
    for (let i = 0; i < count; i += 2) {
      const k = i / (count - 1);
      const x0 = (k - 0.5) * w * 1.7;
      const len = marginalLength(lenBase, i);
      for (let j = 1; j <= 2 + sting; j++) {
        const f = j / (3 + sting);
        ctx.beginPath();
        ctx.arc(tentX(i, x0, f), rimY + len * f, Math.max(0.6, r * 0.05), 0, TAU);
        ctx.fill();
      }
    }
  }

  // Oral arms: frilly ribbons under the bell, growing long and ruffled with feeding.
  const armLen = r * (0.9 + surge * 0.2 + 0.8 * m);
  ctx.strokeStyle = rgba(style.organ, al(0.55));
  ctx.lineWidth = Math.max(1, r * (0.14 + 0.05 * m));
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const x0 = (i - 1.5) * r * 0.18;
    const s = Math.sin(t * 2 + i * 1.7) * r * 0.15 + sway * r * 0.7;
    ctx.moveTo(x0, rimY - r * 0.05);
    ctx.quadraticCurveTo(x0 + s, rimY + armLen * 0.5, x0 * 1.3 + s * 1.5, rimY + armLen);
  }
  ctx.stroke();
  if (m > 0.4 && !flat) {
    // Ruffled frills along mature oral arms.
    ctx.strokeStyle = rgba(style.organ, 0.3 * Math.min(1, (m - 0.4) * 3));
    ctx.lineWidth = Math.max(0.6, r * 0.05);
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const x0 = (i - 1.5) * r * 0.18;
      const s = Math.sin(t * 2 + i * 1.7) * r * 0.15 + sway * r * 0.7;
      for (let k = 0; k <= 8; k++) {
        const f = k / 8;
        const x = x0 + s * f * 1.4 + Math.sin(f * 14 + t * 3 + i) * r * 0.12 * f + (i < 2 ? -1 : 1) * r * 0.06;
        const y = rimY + armLen * f * 0.95;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  }

  if (surge > 0 && !flat) {
    // Streamlined side vanes.
    ctx.fillStyle = rgba('#5ee0d0', 0.35 + surge * 0.1);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * w * 0.9, rimY - r * 0.1);
      ctx.quadraticCurveTo(side * w * (1.4 + surge * 0.15), rimY + r * 0.2, side * w * (0.9 + surge * 0.1), rimY + r * (0.8 + surge * 0.25));
      ctx.quadraticCurveTo(side * w * 1.0, rimY + r * 0.3, side * w * 0.9, rimY - r * 0.1);
      ctx.fill();
    }
  }

  if (has('needle')) {
    // Needle Crown: a slender silver spear leading from the crown of the bell.
    ctx.fillStyle = rgba('#e8f1ff', 0.9);
    ctx.beginPath();
    ctx.moveTo(-r * 0.09, -h * 0.85);
    ctx.lineTo(0, -h - r * 1.05);
    ctx.lineTo(r * 0.09, -h * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = rgba('#6f86a8', 0.8);
    ctx.lineWidth = Math.max(0.6, r * 0.03);
    ctx.stroke();
  }
  const lureX = r * 0.42 + Math.sin(t * 1.7) * r * 0.08;
  const lureY = -h - r * 0.75 + Math.cos(t * 2.1) * r * 0.06;
  if (has('lure')) {
    // Angler Lure: a stalk arching up off the bell, dangling a warm bulb ahead.
    ctx.strokeStyle = rgba('#2a2440', 0.9);
    ctx.lineWidth = Math.max(1, r * 0.07);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-w * 0.3, -h * 0.82);
    ctx.bezierCurveTo(-w * 0.35, -h - r * 0.9, lureX - r * 0.1, -h - r * 1.25, lureX, lureY);
    ctx.stroke();
  }

  // Bell
  // Relaxed, the margin flares out; squeezed, it tucks in under the crown.
  const flare = 1.04 + 0.14 * (1 - rim);
  const rimDrop = r * 0.06 * (1 - rim);
  ctx.beginPath();
  ctx.moveTo(-w, rimY - rimDrop);
  ctx.bezierCurveTo(-w * flare, -h * 0.5, -w * 0.55, -h, 0, -h);
  ctx.bezierCurveTo(w * 0.55, -h, w * flare, -h * 0.5, w, rimY - rimDrop);
  // Scalloped margin: more, finer lobes as the bell matures, each fluttering on its own.
  const lobes = 8 + 2 * Math.floor(m * 5);
  for (let i = lobes - 1; i >= 0; i--) {
    const xa = -w + ((i + 0.5) / lobes) * w * 2;
    const xb = -w + (i / lobes) * w * 2;
    const flutter = flat ? 0 : Math.sin(t * 4.2 - i * 0.9) * r * 0.04;
    const yb = i === 0 ? rimY - rimDrop : rimY + Math.sin(t * 3 - i * 1.3) * r * 0.015;
    ctx.quadraticCurveTo(xa, rimY + r * 0.12 + flutter, xb, yb);
  }
  ctx.closePath();
  if (flat) {
    ctx.fillStyle = style.bell;
    ctx.fill();
  } else {
    // Translucent bell: a bright crown fading to a clear margin, with a second, inner layer
    // (the subumbrella) seen through it, so the body reads as glassy and layered.
    const startle = body?.startle ?? 0;
    const lum = body?.lum ?? 0;
    const g = ctx.createRadialGradient(-w * 0.25, -h * 0.55, r * 0.05, 0, -h * 0.2, r * 1.2);
    g.addColorStop(0, rgba('#ffffff', 0.7 + 0.2 * startle));
    g.addColorStop(0.35, rgba(style.bell, 0.5 + 0.15 * startle));
    g.addColorStop(1, rgba(style.bell, 0.16));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    ctx.clip();
    // Fresnel rim: the edges of a glass bell catch more light than its face.
    const fr = ctx.createRadialGradient(0, rimY * 0.5, Math.max(0.1, Math.min(w, h) * 0.55), 0, rimY * 0.5, Math.max(w, h) * 1.12);
    fr.addColorStop(0, rgba(style.rim, 0));
    fr.addColorStop(0.75, rgba(style.rim, 0.06));
    fr.addColorStop(1, rgba(style.rim, 0.42 + 0.2 * startle));
    ctx.fillStyle = fr;
    ctx.fillRect(-w * 1.3, -h * 1.2, w * 2.6, h * 1.6);
    // The subumbrella: an inner dome that squeezes a beat after the crown.
    ctx.fillStyle = rgba(style.organ, 0.1 + 0.05 * lum);
    ctx.beginPath();
    ctx.ellipse(0, rimY - r * 0.04, w * (0.72 - 0.08 * contraction), h * (0.62 + 0.1 * rim), 0, Math.PI, 0);
    ctx.fill();
    ctx.restore();
    if (has('prism')) {
      // Prism Bell: colors slide around the rim as it swims.
      const pg = ctx.createLinearGradient(-w, 0, w, 0);
      for (let k = 0; k <= 4; k++) pg.addColorStop(k / 4, `hsla(${(t * 70 + k * 80) % 360}, 95%, 76%, 0.95)`);
      ctx.strokeStyle = pg;
      ctx.lineWidth = Math.max(1, r * 0.09);
    } else {
      ctx.strokeStyle = rgba(style.rim, 0.5);
      ctx.lineWidth = Math.max(0.7, r * 0.045);
    }
    ctx.stroke();

    const cy = -h * 0.38;
    if (m >= 0.2) {
      // Radial canals branch through the bell as it matures: 4, then 8, then 16.
      const canals = m >= 0.85 ? 16 : m >= 0.5 ? 8 : 4;
      ctx.strokeStyle = rgba(style.organ, 0.18 + 0.25 * m);
      ctx.lineWidth = Math.max(0.6, r * 0.035);
      ctx.beginPath();
      for (let i = 0; i < canals; i++) {
        const k = (i + 0.5) / canals;
        const ex = -w + k * w * 2;
        const ey = rimY - Math.sin(k * Math.PI) * r * 0.08;
        ctx.moveTo(ex * 0.18, cy);
        ctx.quadraticCurveTo(ex * 0.6, cy + (ey - cy) * 0.35 - Math.sin(k * Math.PI) * h * 0.25, ex * 0.94, ey);
      }
      ctx.stroke();
    }
    if (m >= 0.35) {
      // Ring canal: a thick band just inside the margin.
      ctx.strokeStyle = rgba(style.organ, 0.2 + 0.3 * m);
      ctx.lineWidth = Math.max(0.8, r * (0.03 + 0.04 * m));
      ctx.beginPath();
      ctx.moveTo(-w * 0.93, rimY - r * 0.04);
      ctx.bezierCurveTo(-w * 0.75, rimY - r * 0.12, w * 0.75, rimY - r * 0.12, w * 0.93, rimY - r * 0.04);
      ctx.stroke();
    }

    if (has('moray')) {
      // Moray Mottle: olive and gold blotches across the bell.
      const spots: [number, number, number][] = [[-0.5, -0.45, 0.13], [0.32, -0.62, 0.1], [0.55, -0.2, 0.12], [-0.2, -0.78, 0.08], [-0.66, -0.12, 0.09], [0.1, -0.3, 0.07]];
      spots.forEach(([sx, sy, sr], i) => {
        ctx.fillStyle = rgba(i % 2 ? '#e8f07a' : '#7f8f3a', 0.55);
        ctx.beginPath();
        ctx.ellipse(sx * w, sy * h, sr * r * 1.3, sr * r, sx, 0, TAU);
        ctx.fill();
      });
    }
    if (has('gilded')) {
      // Gilded Spiral: a nautilus coil worked in gold into the crown.
      ctx.strokeStyle = rgba('#ffd27a', 0.85);
      ctx.lineWidth = Math.max(0.8, r * 0.05);
      ctx.beginPath();
      for (let k = 0; k <= 40; k++) {
        const a = k * 0.32;
        const rr = r * 0.03 * Math.exp(a * 0.2);
        const x = Math.cos(a + t * 0.4) * rr;
        const y = -h * 0.62 + Math.sin(a + t * 0.4) * rr * 0.75;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Inner light: a soft core that brightens on each contraction and in dark water,
    // with the glow travelling out along the canals.
    const hunt = body?.hunt ?? 0;
    const core = (0.25 + 0.55 * lum) * (0.55 + 0.45 * contraction) + 0.35 * hunt + 0.6 * startle;
    if (core > 0.03) {
      drawGlow(ctx, style.glow, 0, cy, r * (0.75 + 0.35 * lum), Math.min(1, core));
      if (lum > 0.2) {
        const wave = (t * 0.9) % 1;
        ctx.strokeStyle = rgba(style.glow, 0.35 * lum * (1 - wave));
        ctx.lineWidth = Math.max(0.6, r * 0.05);
        ctx.beginPath();
        ctx.ellipse(0, cy + r * 0.05, w * (0.25 + wave * 0.65), h * (0.18 + wave * 0.45), 0, Math.PI * 1.05, Math.PI * 1.95);
        ctx.stroke();
      }
    }

    if (gulp > 0.02 && body) {
      // The last meal glows through the bell while it digests.
      drawGlow(ctx, body.gut, 0, cy + r * 0.05, r * (0.5 + 0.5 * gulp), 0.7 * gulp);
    }

    // Four-leaf gonads, the moon jelly signature: fuller and filled in on a well-fed jelly.
    const gr = r * (0.15 + 0.06 * m);
    ctx.strokeStyle = rgba(style.organ, 0.8);
    ctx.lineWidth = Math.max(0.8, r * (0.09 + 0.03 * m));
    ctx.fillStyle = rgba(style.organ, 0.4 * m);
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * TAU + Math.PI / 4;
      const ox = Math.cos(ang) * r * (0.24 + 0.04 * m);
      const oy = Math.sin(ang) * r * (0.16 + 0.03 * m);
      ctx.beginPath();
      ctx.arc(ox, cy + oy, gr, ang + 0.6, ang + TAU - 0.6);
      if (m > 0.05) ctx.fill();
      ctx.stroke();
    }

    if (glow > 0) {
      // Bioluminescent rim spots.
      const spots = 6 + glow * 3;
      for (let i = 0; i < spots; i++) {
        const k = i / (spots - 1);
        const ang = Math.PI + k * Math.PI;
        const x = Math.cos(ang) * w * 0.88;
        const y = Math.sin(ang) * h * 0.9 + rimY * (1 - Math.abs(Math.sin(ang)));
        const tw = 0.6 + 0.4 * Math.sin(t * 3 + i * 1.3);
        drawGlow(ctx, '#ffd27a', x, y * 0.92, r * (0.22 + glow * 0.05), tw);
      }
    }

    if (has('lantern')) {
      // Lantern Belt: a band of blue photophores, like the Lanternshark's belly lights.
      const n = 9;
      for (let i = 0; i < n; i++) {
        const k = i / (n - 1);
        const x = (k - 0.5) * w * 1.7;
        const y = rimY - r * 0.2 - Math.sin(k * Math.PI) * h * 0.2;
        const tw = 0.65 + 0.35 * Math.sin(t * 2.4 - i * 0.7);
        drawGlow(ctx, '#7fe3ff', x, y, r * 0.24, tw);
        ctx.fillStyle = rgba('#e8fbff', 0.9);
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0.5, r * 0.04), 0, TAU);
        ctx.fill();
      }
    }
    if (has('razor')) {
      // Razor Fringe: red barbs along the margin.
      const lobesR = 8 + 2 * Math.floor(m * 5);
      ctx.fillStyle = rgba('#ff6b6b', 0.85);
      ctx.beginPath();
      for (let i = 0; i <= lobesR; i++) {
        const x = -w + (i / lobesR) * w * 2;
        const out = Math.sign(x) * r * 0.06;
        ctx.moveTo(x - r * 0.06, rimY);
        ctx.lineTo(x + out, rimY + r * 0.26);
        ctx.lineTo(x + r * 0.06, rimY);
      }
      ctx.fill();
    }
    if (has('maw')) {
      // Gulper Maw: the margin flushes into wide, ruffled pink lips.
      ctx.strokeStyle = rgba('#ff7a9c', 0.75);
      ctx.lineWidth = Math.max(1, r * 0.12);
      ctx.beginPath();
      for (let i = 0; i <= 16; i++) {
        const k = i / 16;
        const x = (k - 0.5) * w * 1.85;
        const y = rimY + r * 0.06 + Math.sin(k * Math.PI * 6 + t * 3) * r * 0.035;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      drawGlow(ctx, '#ff5c8a', 0, rimY + r * 0.2, r * 0.6, 0.45);
    }

    // Specular highlight.
    ctx.strokeStyle = rgba('#ffffff', 0.55);
    ctx.lineWidth = Math.max(0.8, r * 0.07);
    ctx.beginPath();
    ctx.arc(-w * 0.1, -h * 0.25, r * 0.6, Math.PI * 1.15, Math.PI * 1.45);
    ctx.stroke();
  }

  if (has('lure')) {
    drawGlow(ctx, '#ffe07a', lureX, lureY, r * 0.9, 0.8 + 0.2 * Math.sin(t * 4));
    ctx.fillStyle = '#fff4c2';
    ctx.beginPath();
    ctx.arc(lureX, lureY, Math.max(0.8, r * 0.11), 0, TAU);
    ctx.fill();
  }
  if (lean) ctx.restore();
}
