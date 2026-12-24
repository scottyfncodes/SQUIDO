/** Lights the shaders can hold at once; the nearest and brightest win. */
export const MAX_LIGHTS = 10;

const COMMON = `
precision highp float;
uniform vec2 uRes;
uniform vec2 uCam;
uniform float uZoom;
uniform float uTime;
uniform float uDark;
uniform vec3 uDarkCol;
uniform int uCount;
uniform vec4 uL[${MAX_LIGHTS}];
uniform vec3 uLC[${MAX_LIGHTS}];
// A light's reach: full at its heart, gone at its radius.
float reach(vec4 l, vec2 p) {
  float k = distance(l.xy, p) / l.z;
  float f = max(0.0, 1.0 - k * k);
  return f * sqrt(f) * l.w;
}
float dither(vec2 p) {
  return (fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
}
`;

export const FULL_VERT = `#version 300 es
in vec2 aCorner;
uniform vec2 uRes;
out vec2 vS;
void main() {
  vS = aCorner * uRes;
  gl_Position = vec4(aCorner.x * 2.0 - 1.0, 1.0 - aCorner.y * 2.0, 0.0, 1.0);
}`;

/** Open water: its colour, shafts of sun, the underside of the surface, and light scattered from living things. */
export const WATER_FRAG = `#version 300 es
${COMMON}
in vec2 vS;
out vec4 o;
uniform sampler2D uRock;
uniform sampler2D uCaustic;
uniform vec3 uTop;
uniform vec3 uMid;
uniform vec3 uBottom;
uniform vec3 uSunCol;
uniform float uSun;
uniform vec3 uNext;
uniform float uNear;
void main() {
  vec2 q = vS / uRes;
  vec2 w = uCam + (vS - uRes * 0.5) / uZoom;
  vec3 col = q.y < 0.5 ? mix(uTop, uMid, q.y * 2.0) : mix(uMid, uBottom, q.y * 2.0 - 1.0);
  // Slow, vast unevenness in the water itself.
  float murk = textureLod(uRock, (uCam * 0.14 + (vS - uRes * 0.5) / uZoom * 0.3) / 900.0 + uTime * 0.0012, 2.0).b;
  col *= 0.88 + murk * 0.24;
  vec3 sunlit = vec3(0.0);
  vec3 sunTint = mix(uSunCol, normalize(uMid + 0.02) * 1.5, 0.45);
  // The sun is somewhere up and to the left.
  vec2 src = vec2(uRes.x * 0.34, -uRes.y * 0.55);
  vec2 d = vS - src;
  float fall = exp(-q.y * 1.5);
  sunlit += sunTint * uSun * 0.42 * exp(-dot((q - vec2(0.36, -0.12)) * vec2(1.5, 1.7), (q - vec2(0.36, -0.12)) * vec2(1.5, 1.7)) * 1.4);
  if (uSun > 0.02) {
    float a = d.x / d.y;
    float drift = uCam.x * 0.00006;
    float n1 = textureLod(uRock, vec2(a * 0.42 + drift + uTime * 0.0035, 0.21 + uTime * 0.0045), 1.5).b;
    float n2 = textureLod(uRock, vec2(a * 1.15 - drift - uTime * 0.005, 0.68 + uTime * 0.003), 1.5).b;
    float shaft = smoothstep(0.42, 0.86, n1 * 0.62 + n2 * 0.5);
    sunlit += sunTint * uSun * shaft * fall * 0.42;
  }
  // Light added to bright water saturates softly, and never washes out to grey.
  col = 1.0 - (1.0 - col) * exp(-sunlit);
  // Thicker and dimmer below, so down always reads as deeper.
  col = mix(col, uBottom * 0.42, mix(0.55, 0.36, max(uSun, uDark)) * smoothstep(0.35, 1.05, q.y));
  // The next biome glows up through the floor of this one.
  col += uNext * uNear * exp(-(1.0 - q.y) * 3.2);
  if (w.y < 420.0) {
    float line = sin(w.x * 0.045 + uTime * 1.6) * 3.0 + sin(w.x * 0.11 - uTime * 2.3) * 1.6;
    float dep = w.y - line;
    if (dep > 0.0) {
      // The surface from beneath, seen in perspective: ripples crowd together toward the horizon.
      float k = 1.0 / (dep * 0.02 + 0.34);
      vec2 p = vec2((w.x - uCam.x) * 0.0045 * k + uCam.x * 0.0045, k * 1.3);
      float r1 = texture(uCaustic, p * 0.8 + vec2(uTime * 0.02, uTime * 0.03)).r;
      float r2 = texture(uCaustic, p * 1.3 - vec2(uTime * 0.03, uTime * 0.012)).r;
      float sheet = exp(-dep / 64.0);
      vec3 pour = (vec3(0.45, 0.85, 0.82) * sheet * 0.5 + vec3(0.6, 1.0, 0.95) * min(r1, r2) * 1.7 * exp(-dep / 110.0)) * uSun;
      col = 1.0 - (1.0 - col) * exp(-pour);
      col += vec3(0.85, 1.0, 0.97) * exp(-dep / 5.0) * 0.6;
    } else {
      col = mix(vec3(0.72, 0.95, 0.96), vec3(0.95, 1.0, 0.98), clamp(-dep / 60.0, 0.0, 1.0));
    }
  }
  float rem = 1.0;
  vec3 scatter = vec3(0.0);
  for (int i = 0; i < uCount; i++) {
    float f = reach(uL[i], vS);
    rem *= 1.0 - min(f, 1.0);
    scatter += uLC[i] * f * f;
  }
  col = mix(col, uDarkCol, uDark * rem);
  col += scatter * uDark * 0.13;
  o = vec4(col + dither(gl_FragCoord.xy), 1.0);
}`;

export const RELIEF_VERT = `#version 300 es
in vec2 aCorner;
in vec4 i0; // screen x, y, scale, rotation
in vec4 i1; // flip, phase, sway, alpha
in vec4 i2; // base colour, glow
in vec4 i3; // lit colour, haze
in vec4 i4; // accent colour, seed
uniform vec2 uRes;
uniform vec4 uBox; // local x, y, w, h
out vec2 vL;
out vec2 vS;
flat out vec4 vA;
flat out vec4 vB;
flat out vec4 v2;
flat out vec4 v3;
flat out vec4 v4;
void main() {
  vec2 l = uBox.xy + aCorner * uBox.zw;
  float c = cos(i0.w);
  float s = sin(i0.w);
  vec2 p = vec2(l.x * i1.x, l.y) * i0.z;
  vS = i0.xy + vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  vL = l;
  vA = i1;
  vB = vec4(c, s, i0.z, 0.0);
  v2 = i2;
  v3 = i3;
  v4 = i4;
  gl_Position = vec4(vS.x / uRes.x * 2.0 - 1.0, 1.0 - vS.y / uRes.y * 2.0, 0.0, 1.0);
}`;

/** Everything solid: stone, coral, wood and bone, lit by the sun, by you, and by whatever glows. */
export const RELIEF_FRAG = `#version 300 es
${COMMON}
in vec2 vL;
in vec2 vS;
flat in vec4 vA;
flat in vec4 vB;
flat in vec4 v2;
flat in vec4 v3;
flat in vec4 v4;
out vec4 o;
uniform vec4 uBox;
uniform sampler2D uRelief;
uniform sampler2D uRock;
uniform sampler2D uGrowth;
uniform sampler2D uCaustic;
uniform sampler2D uAlbedo;
uniform vec4 uSurf;  // edge roughness, grain, living cover, softness in px
uniform vec4 uKind;  // painted, crystal, fade at the foot, fade at the head
uniform vec3 uWater; // the water around it
uniform vec3 uHaze;
uniform vec3 uSunCol;
uniform float uSun;
uniform float uCaust;
uniform float uPlay; // 1 in the play field, 0 in the distance
void main() {
  vec2 l = vL;
  float hgt = clamp(-l.y / max(1.0, -uBox.y), 0.0, 1.0);
  float bend = vA.z * hgt * hgt * -uBox.y * 0.2;
  l.x -= bend * (sin(uTime * 0.85 + vA.y - hgt * 2.4) + 0.4 * sin(uTime * 1.7 + vA.y * 2.0 - hgt * 4.0));
  vec2 uv = (l - uBox.xy) / uBox.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) discard;
  vec4 R = texture(uRelief, uv);
  vec2 dp = l + v4.w * 37.0;
  vec4 rk = texture(uRock, dp / 118.0);
  float px = 1.0 / vB.z;
  vec4 paint = vec4(0.0);
  float a;
  if (uKind.x > 0.5) {
    paint = texture(uAlbedo, uv);
    a = paint.a;
  } else {
    float sd = (R.b * 2.0 - 1.0) * 24.0 + (rk.b - 0.5) * uSurf.x;
    a = 1.0 - smoothstep(-0.75 * uSurf.w * px, 0.75 * uSurf.w * px, sd);
  }
  a *= vA.w;
  if (uKind.z > 0.0) a *= smoothstep(uBox.y + uBox.w, uBox.y + uBox.w * (1.0 - uKind.z), l.y);
  if (uKind.w > 0.0) a *= smoothstep(uBox.y, uBox.y + uBox.w * uKind.w, l.y);
  if (a < 0.006) discard;

  vec2 nb = (R.rg * 2.0 - 1.0);
  vec4 rk2 = texture(uRock, dp / 41.0 + 0.37);
  vec2 n2 = nb + ((rk.rg * 2.0 - 1.0) + (rk2.rg * 2.0 - 1.0) * 0.6) * uSurf.y;
  // Life settles where light falls: crowns, ledges and the lips of cracks.
  float up = -(n2.y * vB.x + n2.x * vA.x * vB.y);
  float g = 0.0;
  vec4 gr = vec4(0.0);
  if (uSurf.z > 0.0) {
    gr = texture(uGrowth, dp / 52.0);
    float patchy = textureLod(uRock, dp / 330.0 + 0.61, 2.0).b;
    g = smoothstep(0.3, 0.62, up * 0.75 + (patchy - 0.5) * 1.5 + 0.16) * uSurf.z * smoothstep(0.12, 0.4, gr.b + 0.2);
    n2 += (gr.rg * 2.0 - 1.0) * g * 0.8;
  }
  n2 = clamp(n2, -0.98, 0.98);
  vec3 n = normalize(vec3(n2, sqrt(max(0.06, 1.0 - dot(n2, n2)))));
  n.xy = vec2(n.x * vA.x * vB.x - n.y * vB.y, n.x * vA.x * vB.y + n.y * vB.x);

  float occ = R.a * mix(1.0, 0.45 + 0.55 * rk.a, min(1.0, uSurf.y * 2.0));
  vec3 alb = uKind.x > 0.5 ? paint.rgb / max(paint.a, 0.01) : mix(v2.rgb, v3.rgb, clamp(rk.b * 0.75 + rk2.b * 0.35 - 0.08, 0.0, 1.0));
  if (uSurf.z > 0.0) {
    vec3 living = v4.rgb * mix(vec3(0.62, 0.7, 0.86), vec3(1.08, 1.02, 0.94), gr.a);
    alb = mix(alb, living * (0.34 + 0.72 * gr.b), g * 0.92);
  } else if (uKind.x < 0.5 && uKind.y < 0.5) {
    // Coral branches pale toward their growing tips.
    alb = mix(alb, v4.rgb, smoothstep(0.35, 1.0, hgt) * 0.75 * uPlay);
  }

  // Sun from up and to the left, sky light from above, water light from everywhere else.
  float sunD = max(0.0, dot(n, normalize(vec3(-0.42, -0.78, 0.46))));
  float sky = 0.5 - 0.5 * n.y;
  vec3 amb = mix(uWater * 0.42, mix(uWater, uSunCol, 0.25) * 1.15, sky) + 0.1;
  float web = 0.0;
  if (uCaust > 0.01) {
    vec2 w = mod(uCam, 4096.0) + (vS - uRes * 0.5) / uZoom + n.xy * 9.0;
    float c1 = texture(uCaustic, w / 150.0 + vec2(uTime * 0.018, uTime * 0.011)).r;
    float c2 = texture(uCaustic, w / 190.0 - vec2(uTime * 0.014, -uTime * 0.016)).r;
    web = min(c1, c2) * 2.6 * uCaust * smoothstep(-0.25, 0.75, -n.y);
  }
  vec3 light = amb * occ + uSunCol * uSun * (sunD * 0.78 + web) * (0.35 + 0.65 * occ);
  // Edges turned away from us catch the light in the water behind them.
  float rim = pow(1.0 - n.z, 2.2);
  vec3 col = alb * light + mix(uWater, uSunCol, 0.35 * uSun) * rim * sky * (0.3 + 0.5 * uSun);

  float rem = 1.0;
  vec3 spots = vec3(0.0);
  for (int i = 0; i < uCount; i++) {
    float f = reach(uL[i], vS);
    rem *= 1.0 - min(f, 1.0);
    if (uPlay > 0.5) {
      vec3 dir = normalize(vec3(uL[i].xy - vS, uL[i].z * 0.24));
      float nl = max(0.0, dot(n, dir));
      vec3 hv = normalize(dir + vec3(0.0, 0.0, 1.0));
      spots += uLC[i] * f * (nl * 1.25 + pow(max(0.0, dot(n, hv)), 24.0) * 0.35);
    }
  }
  float hz = v3.w;
  col = mix(col, uHaze, hz);
  if (uPlay > 0.5) {
    col = mix(col, uDarkCol + alb * uWater * 0.28 * occ, uDark * mix(0.96, 0.62, 1.0 - rem));
    col += alb * spots * (0.35 + 0.65 * occ) * uDark * 1.5;
  } else {
    col = mix(col, uDarkCol, uDark * (0.42 + 0.5 * rem) * 0.72);
  }
  if (uKind.y > 0.5) {
    // Crystal holds light inside it, brightest toward the points.
    float vein = smoothstep(0.35, 1.0, R.a) * (0.65 + 0.35 * sin(uTime * 1.1 + v4.w + l.y * 0.03));
    col += v4.rgb * vein * v2.w * 0.62 * (1.0 - hz * 0.7);
  } else if (v2.w > 0.0 && g > 0.0) {
    // Living light, travelling over the reef in slow waves.
    vec2 w = mod(uCam, 4096.0) + (vS - uRes * 0.5) / uZoom;
    float wave = 0.5 + 0.5 * sin(uTime * 0.9 - w.x * 0.012 - w.y * 0.019 + gr.a * 2.0);
    col += v4.rgb * step(0.55, gr.a) * gr.b * gr.b * g * v2.w * (0.22 + 0.95 * wave * wave);
  }
  o = vec4((col + dither(gl_FragCoord.xy)) * a, a);
}`;

export const GLOW_VERT = `#version 300 es
in vec2 aCorner;
in vec4 i0; // x, y, radius, strength
in vec4 i1; // colour
uniform vec2 uRes;
out vec2 vU;
flat out vec4 vC;
void main() {
  vU = aCorner * 2.0 - 1.0;
  vC = vec4(i1.rgb, i0.w);
  vec2 p = i0.xy + vU * i0.z;
  gl_Position = vec4(p.x / uRes.x * 2.0 - 1.0, 1.0 - p.y / uRes.y * 2.0, 0.0, 1.0);
}`;

/** A living light: a pale bead in a soft halo. */
export const GLOW_FRAG = `#version 300 es
precision mediump float;
in vec2 vU;
flat in vec4 vC;
out vec4 o;
void main() {
  float d = length(vU);
  if (d > 1.0) discard;
  float halo = (1.0 - d) * (1.0 - d);
  float bead = smoothstep(0.2, 0.05, d);
  o = vec4((vC.rgb * halo * 0.8 + mix(vC.rgb, vec3(1.0), 0.6) * bead * 0.85) * vC.a, 0.0);
}`;
