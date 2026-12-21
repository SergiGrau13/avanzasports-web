// Avanza Sports — night-stadium scenes rendered live with three.js (r170)
// Tennis: damp clay show court under floodlights, felt ball (baked seam field, fuzz shells, official logo print)
// Football: wet floodlit pitch with real grass blades, goal, LED boards; procedural 32-panel match ball
// Custom post: half-res bokeh depth of field, two-level bloom, ACES grade, vignette, grain
import * as THREE from 'three';

/* ================================================================ helpers */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function loadImg(url) { return new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = rej; i.src = url; }); }
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// tileable value-noise fbm (periodic lattice), anisotropic periods px × py
function lattice(px, py, seed) {
  const R = rng(seed), g = new Float32Array(px * py); for (let i = 0; i < g.length; i++) g[i] = R();
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px, y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
    return lerp(lerp(g[y0 * px + x0], g[y0 * px + x1], u), lerp(g[y1 * px + x0], g[y1 * px + x1], u), v);
  };
}
function fbmTex(N, px, py, oct, seed, gain = 0.55) {
  const L = []; for (let o = 0; o < oct; o++) L.push(lattice(px << o, py << o, seed + o * 977));
  const out = new Float32Array(N * N); let mn = 1e9, mx = -1e9;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let s = 0, a = 1;
    for (let o = 0; o < oct; o++) { const f = 1 << o; s += a * L[o]((x / N) * px * f, (y / N) * py * f); a *= gain; }
    out[y * N + x] = s; if (s < mn) mn = s; if (s > mx) mx = s;
  }
  const k = 1 / (mx - mn); for (let i = 0; i < out.length; i++) out[i] = (out[i] - mn) * k;
  return out;
}
function detailTexture(N, chans) { // chans: 4 Float32Arrays in [0,1]
  const d = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) for (let c = 0; c < 4; c++) d[i * 4 + c] = clamp(chans[c][i] * 255, 0, 255);
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
function whiteNoise(N, seed, blur = 0.5) {
  const R = rng(seed), a = new Float32Array(N * N); for (let i = 0; i < a.length; i++) a[i] = R();
  if (!blur) return a;
  const b = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const xm = (x + N - 1) % N, xp = (x + 1) % N, ym = (y + N - 1) % N, yp = (y + 1) % N;
    b[y * N + x] = a[y * N + x] * (1 - blur) + (a[y * N + xm] + a[y * N + xp] + a[ym * N + x] + a[yp * N + x]) * 0.25 * blur;
  }
  return b;
}
let EMPTY = null;
function logoUniform(url) {
  if (!EMPTY) { EMPTY = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); EMPTY.needsUpdate = true; }
  const u = { value: EMPTY };
  loadImg(url).then(img => { const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; u.value = t; }).catch(() => {});
  return u;
}
function netTexture(cells, line, size, color = '#ffffff', knots = false) {
  const c = mkCanvas(size, size), x = c.getContext('2d'); x.strokeStyle = color; x.lineWidth = line;
  const s = size / cells;
  for (let i = 0; i <= cells; i++) { x.beginPath(); x.moveTo(i * s, 0); x.lineTo(i * s, size); x.stroke(); x.beginPath(); x.moveTo(0, i * s); x.lineTo(size, i * s); x.stroke(); }
  if (knots) { x.fillStyle = color; for (let i = 0; i <= cells; i++) for (let j = 0; j <= cells; j++) { x.beginPath(); x.arc(i * s, j * s, line * 1.2, 0, TAU); x.fill(); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t;
}
function ledTexture(url, w = 2048, h = 96) {
  const c = mkCanvas(w, h), x = c.getContext('2d'); const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4;
  const draw = img => {
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#b3161a'); g.addColorStop(0.5, '#d52727'); g.addColorStop(1, '#8c1013');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    if (img) { const lh = h * 0.6, lw = lh * img.width / img.height; for (let px = 60; px < w - lw * 0.5; px += lw + 190) x.drawImage(img, px, (h - lh) / 2, lw, lh); }
    x.fillStyle = 'rgba(0,0,0,0.38)'; for (let i = 0; i < w; i += 3) x.fillRect(i, 0, 1, h); for (let j = 0; j < h; j += 3) x.fillRect(0, j, w, 1);
    t.needsUpdate = true;
  };
  draw(null); loadImg(url).then(draw).catch(() => {});
  return t;
}
function dropletSprite() {
  const c = mkCanvas(64, 64), x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t;
}

/* ============================================================ GLSL shared */
const G_HASH = /* glsl */`
float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float h13(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float vn3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1,0,0)), f.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), f.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fb3(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += a * vn3(p); p = p * 2.07 + 13.1; a *= 0.5; } return s; }
vec3 avzBumpW(vec3 p, vec3 n, float h){
  vec3 dpx = dFdx(p), dpy = dFdy(p); float hx = dFdx(h), hy = dFdy(h);
  vec3 r1 = cross(dpy, n), r2 = cross(n, dpx); float det = dot(dpx, r1);
  vec3 g = sign(det) * (hx * r1 + hy * r2);
  return normalize(abs(det) * n - g);
}
`;

// analytic soft shadow of the ball for every direct light (patched into three's light loop)
const LFB_SHADOW = THREE.ShaderChunk.lights_fragment_begin
  .split('getSpotLightInfo( spotLight, geometryPosition, directLight );').join('getSpotLightInfo( spotLight, geometryPosition, directLight ); directLight.color *= avzShadow( directLight.direction );')
  .split('getDirectionalLightInfo( directionalLight, directLight );').join('getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= avzShadow( directLight.direction );');

/* =========================================================== post pipeline */
const FS_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
function fsTri() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2)); return g;
}
const G_LIN = 'float lin(float z){ return near * far / (far - z * (far - near)); } float cocOf(float d){ return clamp((1.0 / focus - 1.0 / d) * focus * aper, -1.0, 1.0); }';
const PRE_FRAG = /* glsl */`uniform sampler2D tColor, tDepth; uniform vec2 texel; uniform float near, far, focus, aper; varying vec2 vUv; ${G_LIN}
void main(){
  vec3 c = texture2D(tColor, vUv + texel * vec2(-0.5, -0.5)).rgb + texture2D(tColor, vUv + texel * vec2(0.5, -0.5)).rgb
         + texture2D(tColor, vUv + texel * vec2(-0.5, 0.5)).rgb + texture2D(tColor, vUv + texel * vec2(0.5, 0.5)).rgb;
  float d = lin(texture2D(tDepth, vUv).r);
  gl_FragColor = vec4(min(c * 0.25, vec3(80.0)), cocOf(d));
}`;
const DOF_FRAG = taps => /* glsl */`uniform sampler2D tHalf; uniform vec2 texel; uniform float maxR; varying vec2 vUv;
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float hr(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main(){
  vec4 c0 = texture2D(tHalf, vUv); float r0 = abs(c0.a) * maxR;
  vec3 acc = c0.rgb; float ws = 1.0; float nearCov = max(-c0.a, 0.0) * maxR; float rot = hr(gl_FragCoord.xy) * 6.2831853; float jit = hr(gl_FragCoord.yx + 17.0);
  for (int i = 1; i < ${taps}; i++){
    float fi = float(i); float rad = sqrt((fi + jit - 0.5) / ${taps}.0) * maxR; float ang = fi * 2.39996323 + rot;
    vec4 s = texture2D(tHalf, vUv + vec2(cos(ang), sin(ang)) * rad * texel);
    float rs = abs(s.a) * maxR;
    if (s.a > c0.a) rs = min(rs, r0 * 2.0 + 0.5);
    float w = smoothstep(rad - 1.0, rad + 1.0, rs);
    w *= 1.0 + 2.5 * smoothstep(1.5, 8.0, lum(s.rgb));
    acc += s.rgb * w; ws += w;
    if (s.a < 0.0) nearCov = max(nearCov, smoothstep(rad - 1.0, rad + 1.0, -s.a * maxR) * (-s.a * maxR));
  }
  gl_FragColor = vec4(acc / ws, nearCov);
}`;
const FILL_FRAG = /* glsl */`uniform sampler2D tSrc; uniform vec2 texel; varying vec2 vUv;
void main(){
  vec4 c = texture2D(tSrc, vUv) * 0.2;
  for (int i = 0; i < 8; i++){ float a = float(i) * 0.785398 + 0.39; c += texture2D(tSrc, vUv + vec2(cos(a), sin(a)) * 1.7 * texel) * 0.1; }
  gl_FragColor = c;
}`;
const BRIGHT_FRAG = /* glsl */`uniform sampler2D tSrc; uniform vec2 texel; uniform float thr; varying vec2 vUv;
void main(){
  vec3 c = (texture2D(tSrc, vUv + texel * vec2(-0.5,-0.5)).rgb + texture2D(tSrc, vUv + texel * vec2(0.5,-0.5)).rgb
          + texture2D(tSrc, vUv + texel * vec2(-0.5,0.5)).rgb + texture2D(tSrc, vUv + texel * vec2(0.5,0.5)).rgb) * 0.25;
  float l = max(c.r, max(c.g, c.b)); float k = max(l - thr, 0.0); k = k * k / (k + thr * 0.5 + 1e-4);
  gl_FragColor = vec4(c * k / max(l, 1e-4), 1.0);
}`;
const BLUR_FRAG = /* glsl */`uniform sampler2D tSrc; uniform vec2 dir; varying vec2 vUv;
void main(){
  vec3 c = texture2D(tSrc, vUv).rgb * 0.2270270270;
  c += (texture2D(tSrc, vUv + dir * 1.3846153846).rgb + texture2D(tSrc, vUv - dir * 1.3846153846).rgb) * 0.3162162162;
  c += (texture2D(tSrc, vUv + dir * 3.2307692308).rgb + texture2D(tSrc, vUv - dir * 3.2307692308).rgb) * 0.0702702703;
  gl_FragColor = vec4(c, 1.0);
}`;
const COMP_FRAG = /* glsl */`uniform sampler2D tColor, tDepth, tDof, tB1, tB2; uniform vec2 res; uniform float near, far, focus, aper, maxRF, bloom, expo, vig, grain, time, ca, lift;
uniform vec3 tint; varying vec2 vUv; ${G_LIN}
vec3 RRTAndODTFit(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
vec3 aces(vec3 c){
  const mat3 I = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 O = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  return clamp(O * RRTAndODTFit(I * c), 0.0, 1.0);
}
vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float hsh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec2 dc = vUv - 0.5; float e = dot(dc, dc);
  vec3 sharp = vec3(texture2D(tColor, vUv - dc * ca * e).r, texture2D(tColor, vUv).g, texture2D(tColor, vUv + dc * ca * e).b);
  float d = lin(texture2D(tDepth, vUv).r); float k = abs(cocOf(d)) * maxRF;
  vec4 bl = texture2D(tDof, vUv);
  float m = smoothstep(0.7, 2.6, max(k, bl.a * 2.0));
  vec3 col = mix(sharp, bl.rgb, m);
  col += (texture2D(tB1, vUv).rgb * 0.6 + texture2D(tB2, vUv).rgb * 1.0) * bloom;
  col = col * tint + lift;
  col = aces(col * expo / 0.6);
  col *= 1.0 - vig * smoothstep(0.18, 0.95, length(dc * vec2(1.25, 1.0)));
  col = toSRGB(col);
  col += (hsh(vUv * res + fract(time) * 91.7) - 0.5) * grain;
  gl_FragColor = vec4(col, 1.0);
}`;

class Post {
  constructor(r, q) {
    this.r = r; this.q = q;
    const lin = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false };
    const opt = { type: THREE.HalfFloatType, depthBuffer: false, ...lin };
    this.main = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: q === 'low' ? 0 : 4, ...lin });
    this.main.depthTexture = new THREE.DepthTexture(2, 2); this.main.depthTexture.type = THREE.UnsignedIntType;
    this.half = new THREE.WebGLRenderTarget(2, 2, opt); this.dof = new THREE.WebGLRenderTarget(2, 2, opt); this.dof2 = new THREE.WebGLRenderTarget(2, 2, opt);
    this.q1 = new THREE.WebGLRenderTarget(2, 2, opt); this.q2 = new THREE.WebGLRenderTarget(2, 2, opt);
    this.e1 = new THREE.WebGLRenderTarget(2, 2, opt); this.e2 = new THREE.WebGLRenderTarget(2, 2, opt);
    this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(fsTri()); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const M = (frag, u) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: FS_VERT, fragmentShader: frag, depthTest: false, depthWrite: false });
    const u = v => ({ value: v });
    this.mPre = M(PRE_FRAG, { tColor: u(null), tDepth: u(null), texel: u(new THREE.Vector2()), near: u(1), far: u(100), focus: u(10), aper: u(1) });
    this.mFill = M(FILL_FRAG, { tSrc: u(null), texel: u(new THREE.Vector2()) });
    this.mDof = M(DOF_FRAG(q === 'low' ? 32 : 64), { tHalf: u(null), texel: u(new THREE.Vector2()), maxR: u(12) });
    this.mBright = M(BRIGHT_FRAG, { tSrc: u(null), texel: u(new THREE.Vector2()), thr: u(1.4) });
    this.mBlur = M(BLUR_FRAG, { tSrc: u(null), dir: u(new THREE.Vector2()) });
    this.mBlur2 = this.mBlur.clone();
    this.mComp = M(COMP_FRAG, { tColor: u(null), tDepth: u(null), tDof: u(null), tB1: u(null), tB2: u(null), res: u(new THREE.Vector2()), near: u(1), far: u(100), focus: u(10), aper: u(1), maxRF: u(24), bloom: u(0.9), expo: u(1), vig: u(0.55), grain: u(0.035), time: u(0), ca: u(0.012), lift: u(0), tint: u(new THREE.Color(1, 1, 1)) });
    this.P = { focus: 10, aper: 1.1, maxR: q === 'low' ? 9 : 13, bloom: 0.85, expo: 1.0, vig: 0.55, grain: 0.035, thr: 1.4, ca: 0.012, lift: 0.0, tint: new THREE.Color(1, 1, 1) };
  }
  setSize(W, H) {
    this.W = W; this.H = H; const h = n => Math.max(2, Math.round(n));
    this.main.setSize(W, H); this.half.setSize(h(W / 2), h(H / 2)); this.dof.setSize(h(W / 2), h(H / 2)); this.dof2.setSize(h(W / 2), h(H / 2));
    this.q1.setSize(h(W / 4), h(H / 4)); this.q2.setSize(h(W / 4), h(H / 4)); this.e1.setSize(h(W / 8), h(H / 8)); this.e2.setSize(h(W / 8), h(H / 8));
  }
  pass(m, target) { this.quad.material = m; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  blur(src, tmp, w, h, spread) {
    const b = this.mBlur.uniforms; b.tSrc.value = src.texture; b.dir.value.set(spread / w, 0); this.pass(this.mBlur, tmp);
    const c = this.mBlur2.uniforms; c.tSrc.value = tmp.texture; c.dir.value.set(0, spread / h); this.pass(this.mBlur2, src);
  }
  render(scene, camera, t) {
    const r = this.r, P = this.P, W = this.W, H = this.H;
    r.setRenderTarget(this.main); r.render(scene, camera);
    const near = camera.near, far = camera.far;
    let u = this.mPre.uniforms; u.tColor.value = this.main.texture; u.tDepth.value = this.main.depthTexture; u.texel.value.set(1 / W, 1 / H);
    u.near.value = near; u.far.value = far; u.focus.value = P.focus; u.aper.value = P.aper; this.pass(this.mPre, this.half);
    u = this.mDof.uniforms; u.tHalf.value = this.half.texture; u.texel.value.set(1 / this.half.width, 1 / this.half.height); u.maxR.value = P.maxR; this.pass(this.mDof, this.dof);
    u = this.mFill.uniforms; u.tSrc.value = this.dof.texture; u.texel.value.set(1 / this.half.width, 1 / this.half.height); this.pass(this.mFill, this.dof2);
    u = this.mBright.uniforms; u.tSrc.value = this.half.texture; u.texel.value.set(1 / this.half.width, 1 / this.half.height); u.thr.value = P.thr; this.pass(this.mBright, this.q1);
    this.blur(this.q1, this.q2, this.q1.width, this.q1.height, 1.0);
    u = this.mBright.uniforms; u.tSrc.value = this.q1.texture; u.texel.value.set(1 / this.q1.width, 1 / this.q1.height); u.thr.value = 0.0; this.pass(this.mBright, this.e1);
    this.blur(this.e1, this.e2, this.e1.width, this.e1.height, 1.6);
    u = this.mComp.uniforms; u.tColor.value = this.main.texture; u.tDepth.value = this.main.depthTexture; u.tDof.value = this.dof2.texture; u.tB1.value = this.q1.texture; u.tB2.value = this.e1.texture;
    u.res.value.set(W, H); u.near.value = near; u.far.value = far; u.focus.value = P.focus; u.aper.value = P.aper; u.maxRF.value = P.maxR * 2;
    u.bloom.value = P.bloom; u.expo.value = P.expo; u.vig.value = P.vig; u.grain.value = P.grain; u.time.value = t; u.ca.value = P.ca; u.lift.value = P.lift; u.tint.value.copy(P.tint);
    this.pass(this.mComp, null);
  }
}

/* ======================================================= planar reflection */
class Mirror {
  constructor(scale) { this.scale = scale; this.rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }); this.cam = new THREE.PerspectiveCamera(); this.matrix = new THREE.Matrix4(); this._p = V3(0, 0, 0); this._d = V3(0, 0, 0); this._u = V3(0, 0, 0); }
  setSize(W, H) { this.rt.setSize(Math.max(2, Math.round(W * this.scale)), Math.max(2, Math.round(H * this.scale))); }
  update(r, scene, camera, hide) {
    const c = this.cam; c.copy(camera);
    if (camera.view && camera.view.enabled) { c.view = Object.assign({}, camera.view); c.view.offsetX = -camera.view.offsetX; }
    c.updateProjectionMatrix();
    const p = this._p.setFromMatrixPosition(camera.matrixWorld), d = this._d.set(0, 0, -1).transformDirection(camera.matrixWorld), up = this._u.set(0, 1, 0).transformDirection(camera.matrixWorld);
    p.y = -p.y; d.y = -d.y; up.y = -up.y;
    c.position.copy(p); c.up.copy(up); c.lookAt(p.x + d.x, p.y + d.y, p.z + d.z); c.updateMatrixWorld();
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    for (const o of hide) o.visible = false;
    r.setRenderTarget(this.rt); r.render(scene, c);
    for (const o of hide) o.visible = true;
  }
}

/* ==================================================== stadium environment */
function stadiumEnv(renderer, groundHex, groundK) {
  const s = new THREE.Scene(); s.background = new THREE.Color(0x020307);
  const basic = (color, k, side = THREE.DoubleSide) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(70, 48), basic(groundHex, groundK)); disc.position.y = -5; disc.rotation.x = -Math.PI / 2; s.add(disc);
  const stands = new THREE.Mesh(new THREE.CylinderGeometry(48, 48, 18, 48, 1, true), basic(0x23262e, 0.25, THREE.BackSide)); stands.position.y = 5; s.add(stands);
  const led = new THREE.Mesh(new THREE.CylinderGeometry(44, 44, 1.6, 64, 1, true), basic(0xd52727, 1.4, THREE.BackSide)); led.position.y = -3.4; s.add(led);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.35, m = new THREE.Mesh(new THREE.PlaneGeometry(11, 3.4), basic(0xfff3e2, 16));
    m.position.set(Math.cos(a) * 40, 19 + (i % 2) * 4, Math.sin(a) * 40); m.lookAt(0, 0, 0); s.add(m);
  }
  const key = new THREE.Mesh(new THREE.PlaneGeometry(10, 6), basic(0xfff2e0, 9)); key.position.set(-18, 30, 22); key.lookAt(0, 0, 0); s.add(key);
  const pm = new THREE.PMREMGenerator(renderer); const env = pm.fromScene(s, 0.025, 0.1, 200).texture; pm.dispose();
  return env;
}

/* =================================================== stadium dressing */
function floodBank(cols, rows, w, h, k) {
  const g = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(w * cols * 1.12, h * rows * 1.2), new THREE.MeshBasicMaterial({ color: 0x050506 }));
  frame.position.z = -0.5; g.add(frame);
  const lamp = new THREE.InstancedMesh(new THREE.PlaneGeometry(w * 0.5, h * 0.42), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.96, 0.88).multiplyScalar(k), fog: false }), cols * rows);
  const m = new THREE.Matrix4(); let i = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { m.makeTranslation((c - (cols - 1) / 2) * w, (r - (rows - 1) / 2) * h, 0); lamp.setMatrixAt(i++, m); }
  g.add(lamp); return g;
}
function lightCone(apex, target, radius, color, k) {
  const len = apex.distanceTo(target);
  const geo = new THREE.CylinderGeometry(radius * 0.02, radius, len, 40, 1, true); geo.translate(0, -len / 2, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { col: { value: new THREE.Color(color).multiplyScalar(k) } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; varying float vY; void main(){ vY = uv.y; vec4 wp = modelMatrix * vec4(position,1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }',
    fragmentShader: 'uniform vec3 col; varying vec3 vN; varying vec3 vV; varying float vY; void main(){ float e = pow(abs(dot(normalize(vN), normalize(vV))), 2.0); float a = e * pow(vY, 1.6) * (1.0 - smoothstep(0.92, 1.0, vY) * 0.0); gl_FragColor = vec4(col * a, 1.0); }'
  });
  const m = new THREE.Mesh(geo, mat); m.position.copy(apex);
  m.quaternion.setFromUnitVectors(V3(0, -1, 0), target.clone().sub(apex).normalize());
  return m;
}

function sprinkle(n, plane, w, h, size, k, seed) {
  plane.updateMatrixWorld(true); const R1 = rng(seed);
  const inst = new THREE.InstancedMesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.93, 0.82).multiplyScalar(k), fog: false }), n);
  const m = new THREE.Matrix4(), c = new THREE.Color(), p = V3(0, 0, 0);
  for (let i = 0; i < n; i++) { const s = 0.5 + R1() * 1.1; p.set((R1() - 0.5) * w, (Math.pow(R1(), 0.8) - 0.5) * h, 6).applyMatrix4(plane.matrixWorld); m.makeScale(s, s, 1).setPosition(p); inst.setMatrixAt(i, m); inst.setColorAt(i, c.setScalar(0.2 + R1() * 0.95)); }
  return inst;
}

/* ========================================================== tennis ball */
const SEAM_A = 0.66, SEAM_B = 0.34;
function bakeSeam(renderer, W, H) {
  const rt = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping });
  const N = 360;
  const mat = new THREE.ShaderMaterial({
    vertexShader: FS_VERT, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`varying vec2 vUv;
      vec3 C(vec2 e1, vec2 e2, vec2 e3){ const float a = ${SEAM_A.toFixed(4)}, b = ${SEAM_B.toFixed(4)}; float c = 2.0 * sqrt(a * b); return normalize(vec3(a * e1.x + b * e3.x, c * e2.y, a * e1.y - b * e3.y)); }
      vec2 rot(vec2 v, vec2 cs){ return vec2(v.x * cs.x - v.y * cs.y, v.x * cs.y + v.y * cs.x); }
      void main(){
        float ph = vUv.x * 6.28318531, th = vUv.y * 3.14159265;
        vec3 d = vec3(-cos(ph) * sin(th), cos(th), sin(ph) * sin(th));
        float dt = 6.28318531 / ${N}.0; vec2 r1 = vec2(cos(dt), sin(dt)), r2 = vec2(cos(2.0 * dt), sin(2.0 * dt)), r3 = vec2(cos(3.0 * dt), sin(3.0 * dt));
        vec2 e1 = vec2(1.0, 0.0), e2 = e1, e3 = e1; vec3 p0 = C(e1, e2, e3); float best = 9.0;
        for (int i = 0; i < ${N}; i++){
          e1 = rot(e1, r1); e2 = rot(e2, r2); e3 = rot(e3, r3); vec3 p1 = C(e1, e2, e3);
          vec3 e = p1 - p0; float t = clamp(dot(d - p0, e) / dot(e, e), 0.0, 1.0); best = min(best, length(d - p0 - e * t)); p0 = p1;
        }
        float ang = 2.0 * asin(min(best * 0.5, 1.0));
        gl_FragColor = vec4(vec3(clamp(ang / 0.3, 0.0, 1.0)), 1.0);
      }`
  });
  const sc = new THREE.Scene(), q = new THREE.Mesh(fsTri(), mat); q.frustumCulled = false; sc.add(q);
  renderer.setRenderTarget(rt); renderer.render(sc, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)); renderer.setRenderTarget(null);
  mat.dispose(); return rt.texture;
}
const G_SEAM = /* glsl */`uniform sampler2D tSeam;
float seamD(vec3 d){ float th = acos(clamp(d.y, -1.0, 1.0)); float ph = atan(d.z, -d.x); return texture2D(tSeam, vec2(fract(ph / 6.28318531), th / 3.14159265)).r * 0.3; }`;
// print centre on the felt bulb furthest from the seam (computed offline)
const T_PRINT_C = V3(0.687, 0.242, 0.685).normalize();
function printFrame(c, upHint) { const v = upHint.clone().addScaledVector(c, -upHint.dot(c)).normalize(); const u = new THREE.Vector3().crossVectors(v, c).normalize(); return { c, u, v }; }

function tennisBall(renderer, R, q, lights, wet) {
  const seam = bakeSeam(renderer, 1024, 512);
  const logo = logoUniform('assets/brand/avanza-logo-dark.png');
  const pf = printFrame(T_PRINT_C, V3(0, 1, 0));
  const U = { tSeam: { value: seam }, tLogo: logo, pC: { value: pf.c }, pU: { value: pf.u }, pV: { value: pf.v }, pW: { value: 1.0 }, pH: { value: 1.0 * 286 / 760 }, uWet: { value: wet } };
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0, sheen: 0.65, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xc8e040), envMapIntensity: 0.12 });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vObj; uniform sampler2D tLogo; uniform vec3 pC, pU, pV; uniform float pW, pH, uWet; float avzH, avzR;
      ${G_HASH}${G_SEAM}`)
      .replace('#include <map_fragment>', /* glsl */`{
        vec3 P = normalize(vObj);
        float sd = seamD(P);
        float n1 = fb3(P * 5.0), n2 = fb3(P * 23.0 + 7.0), nf = vn3(P * 150.0);
        float wetM = smoothstep(0.42, 0.68, fb3(P * 3.1 + 21.0)) * uWet;
        float seam = 1.0 - smoothstep(0.036, 0.047, sd);
        float groove = 1.0 - smoothstep(0.0, 0.014, sd);
        vec3 felt = vec3(0.50, 0.70, 0.022) * (0.78 + 0.34 * n1) * (0.88 + 0.24 * n2) * (0.95 + 0.1 * nf);
        felt = mix(felt, felt * vec3(0.52, 0.55, 0.5), wetM);
        vec3 rub = vec3(0.80, 0.80, 0.73) * (0.92 + 0.12 * n2);
        vec3 col = mix(felt, rub, seam) * (1.0 - groove * 0.55);
        float cp = dot(P, pC); float ink = 0.0;
        if (cp > 0.55) { vec3 qq = P / cp - pC; vec2 luv = vec2(dot(qq, pU) / pW, dot(qq, pV) / pH) + 0.5;
          if (luv.x > 0.0 && luv.x < 1.0 && luv.y > 0.0 && luv.y < 1.0) ink = texture2D(tLogo, luv).a; }
        ink = clamp(ink * 1.15, 0.0, 1.0) * (0.78 + 0.22 * nf) * (1.0 - seam);
        col = mix(col, vec3(0.010, 0.011, 0.010), ink * 0.94);
        diffuseColor.rgb = col;
        avzH = ((n2 - 0.5) * 0.010 + (nf - 0.5) * 0.004) * (1.0 - seam) - groove * 0.014 + seam * 0.002;
        avzR = mix(mix(0.94, 0.66, wetM), 0.5, seam);
      }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = avzR;')
      .replace('#include <normal_fragment_maps>', 'normal = avzBumpW(-vViewPosition, normal, avzH);');
  };
  mat.customProgramCacheKey = () => 'avz-tennis-ball';
  const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 160, 120), mat);
  // felt fuzz: shell layers with 3D fibre cells (no pole stretching), skipped on the rubber seam
  const shells = q === 'low' ? 6 : 11;
  const L = lights;
  for (let i = 0; i < shells; i++) {
    const h = (i + 1) / shells;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { h: { value: h }, tSeam: { value: seam }, uWet: { value: wet }, keyPos: { value: L.keyPos }, keyCol: { value: L.keyCol }, rimDir: { value: L.rimDir }, rimCol: { value: L.rimCol }, amb: { value: L.amb }, felt: { value: new THREE.Color(0xc6e22a) } },
      vertexShader: 'varying vec3 vObj; varying vec3 vNw; varying vec3 vPw; void main(){ vObj = position; vNw = normalize(mat3(modelMatrix) * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vPw = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: /* glsl */`uniform float h, uWet; uniform vec3 keyPos, keyCol, rimDir, rimCol, amb, felt; varying vec3 vObj; varying vec3 vNw; varying vec3 vPw;
        ${G_HASH}${G_SEAM}
        void main(){
          vec3 P = normalize(vObj);
          if (seamD(P) < 0.052) discard;
          vec3 g = P * 118.0 + vec3(sin(h * 6.0 + P.y * 31.0), cos(h * 5.0 + P.z * 27.0), sin(h * 7.0 + P.x * 29.0)) * 0.42 * h;
          vec3 id = floor(g); vec3 f = fract(g) - 0.5; float r = h13(id);
          float wetM = smoothstep(0.42, 0.68, fb3(P * 3.1 + 21.0)) * uWet;
          if (r < mix(0.25, 0.86, h) + wetM * 0.35) discard;
          if (length(f.xy + f.yz * 0.5) > 0.34 * (1.0 - h * 0.7)) discard;
          vec3 N = normalize(vNw); vec3 V = normalize(cameraPosition - vPw);
          vec3 Lv = keyPos - vPw; vec3 L = normalize(Lv);
          float diff = clamp(dot(N, L) * 0.55 + 0.45, 0.0, 1.0);
          float fres = 1.0 - abs(dot(N, V));
          vec3 c = felt * (keyCol * diff * (0.55 + 0.6 * h) + amb);
          c += felt * rimCol * pow(fres, 2.5) * (0.4 + 0.6 * max(dot(N, rimDir), 0.0));
          float a = (0.3 + 0.7 * pow(fres, 1.6)) * (1.0 - h * 0.55) * (1.0 - wetM * 0.5);
          gl_FragColor = vec4(c, a);
        }`
    });
    const sMesh = new THREE.Mesh(new THREE.SphereGeometry(R * (1 + 0.0048 * (i + 1)), 112, 84), m); sMesh.renderOrder = 2 + i; ball.add(sMesh);
  }
  return { ball, printFrame: pf };
}

/* ======================================================== football ball */
function footballBall(R, q) {
  const PHI = (1 + Math.sqrt(5)) / 2, H6 = 0.97415;
  const ev = (x, y, z) => [[x, y, z], [z, x, y], [y, z, x]];
  const cs = [];
  for (const s1 of [1, -1]) for (const s2 of [1, -1]) for (const p of ev(0, s1, s2 * PHI)) cs.push([...p, 1]);
  for (const a of [1, -1]) for (const b of [1, -1]) for (const c of [1, -1]) cs.push([a, b, c, H6]);
  for (const s1 of [1, -1]) for (const s2 of [1, -1]) for (const p of ev(0, s1 / PHI, s2 * PHI)) cs.push([...p, H6]);
  const centres = cs.map(([x, y, z, h]) => { const v = V3(x, y, z).normalize(); return new THREE.Vector4(v.x, v.y, v.z, 1 / h); });
  // four Avanza chevrons on tetrahedral axes + two official logo prints
  const tet = [V3(1, 1, 1), V3(1, -1, -1), V3(-1, 1, -1), V3(-1, -1, 1)].map(v => v.normalize());
  const frames = tet.map((c, k) => { const up = Math.abs(c.y) > 0.9 ? V3(1, 0, 0) : V3(0, 1, 0); const f = printFrame(c, up); const a = k * 1.7 + 0.5, ca = Math.cos(a), sa = Math.sin(a); const u = f.u.clone().multiplyScalar(ca).addScaledVector(f.v, sa), v = f.v.clone().multiplyScalar(ca).addScaledVector(f.u, -sa); return [c, u, v]; });
  const l0 = printFrame(tet[0].clone().negate(), V3(0, 1, 0)), l1 = printFrame(tet[1].clone().negate(), V3(0, 1, 0));
  const logo = logoUniform('assets/brand/avanza-logo-color.png');
  const U = {
    uC: { value: centres }, gC: { value: frames.map(f => f[0]) }, gU: { value: frames.map(f => f[1]) }, gV: { value: frames.map(f => f[2]) },
    tLogo: logo, lC: { value: [l0.c, l1.c] }, lU: { value: [l0.u, l1.u] }, lV: { value: [l0.v, l1.v] }, lW: { value: 1.05 }, lH: { value: 1.05 * 338 / 900 }
  };
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0, clearcoat: 1.0, clearcoatRoughness: 0.07, envMapIntensity: 1.1, specularIntensity: 0.7 });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vObj; uniform vec4 uC[32]; uniform vec3 gC[4], gU[4], gV[4]; uniform sampler2D tLogo; uniform vec3 lC[2], lU[2], lV[2]; uniform float lW, lH;
      float avzH, avzR;
      ${G_HASH}
      float segD(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
      // Avanza "A": two thick legs meeting at the apex + the logo's inner triangle
      vec3 chevron(vec2 p){
        vec2 apex = vec2(0.0, 0.34), l = vec2(-0.30, -0.28), r = vec2(0.30, -0.28);
        float d = min(segD(p, apex, l), segD(p, apex, r));
        float cut = step(-0.28, p.y);
        float red = (1.0 - smoothstep(0.050, 0.056, d)) * cut;
        float blk = (1.0 - smoothstep(0.068, 0.074, d)) * cut * (1.0 - red);
        vec2 q = p - vec2(0.0, -0.14); float tri = step(abs(q.x) * 1.45, 0.17 - (q.y + 0.0) * 1.0) * step(0.0, q.y + 0.0) * step(q.y, 0.17);
        red = max(red, tri);
        float lines = 0.0;
        for (int k = 0; k < 3; k++){ float o = 0.095 + float(k) * 0.024; float dd = segD(p, apex + vec2(-o * 1.2, -o * 0.2), l + vec2(-o, 0.0)); lines = max(lines, (1.0 - smoothstep(0.004, 0.0065, dd)) * step(-0.24, p.y) * step(p.y, 0.24 - float(k) * 0.06)); }
        vec2 hp = p * 34.0; vec2 hc = vec2(hp.x + 0.5 * floor(hp.y), hp.y); vec2 cell = fract(hc) - 0.5;
        float band = smoothstep(0.08, 0.30, segD(p, apex, r) ) * (1.0 - smoothstep(0.08, 0.30, segD(p, apex, r) - 0.0)) ;
        float dr = segD(p, apex, r) - 0.06; float dotR = 0.34 * (1.0 - smoothstep(0.0, 0.2, dr)) * step(0.0, dr) * step(p.x, 0.55) * step(-0.32, p.y);
        float dots = 1.0 - smoothstep(dotR - 0.05, dotR, length(cell));
        return vec3(red, max(blk, lines), dots * (1.0 - red) * (1.0 - blk));
      }`)
      .replace('#include <map_fragment>', /* glsl */`{
        vec3 P = normalize(vObj);
        float s1 = -9.0, s2 = -9.0; vec4 c1 = vec4(0.0), c2 = vec4(0.0);
        for (int i = 0; i < 32; i++){ float s = dot(P, uC[i].xyz) * uC[i].w; if (s > s1){ s2 = s1; c2 = c1; s1 = s; c1 = uC[i]; } else if (s > s2){ s2 = s; c2 = uC[i]; } }
        vec3 gdir = c1.xyz * c1.w - c2.xyz * c2.w; vec3 gt = gdir - P * dot(P, gdir);
        float sd = (s1 - s2) / max(length(gt), 1e-4);
        vec3 white = vec3(0.86, 0.86, 0.85), redC = vec3(0.66, 0.022, 0.022), blackC = vec3(0.012, 0.012, 0.014), greyC = vec3(0.18, 0.18, 0.19);
        vec3 col = white; float ink = 0.0;
        for (int k = 0; k < 4; k++){
          float cd = dot(P, gC[k]); if (cd < 0.6) continue;
          float ang = acos(clamp(cd, -1.0, 1.0)); vec3 t = P - gC[k] * cd; float tl = length(t);
          vec2 lp = tl > 1e-5 ? vec2(dot(t, gU[k]), dot(t, gV[k])) / tl * ang : vec2(0.0);
          vec3 g = chevron(lp);
          col = mix(col, greyC, g.z * 0.9); col = mix(col, blackC, g.y); col = mix(col, redC, g.x);
          ink = max(ink, max(g.x, g.y));
        }
        for (int k = 0; k < 2; k++){
          float cp = dot(P, lC[k]); if (cp < 0.6) continue;
          vec3 qq = P / cp - lC[k]; vec2 luv = vec2(dot(qq, lU[k]) / lW, dot(qq, lV[k]) / lH) + 0.5;
          if (luv.x > 0.0 && luv.x < 1.0 && luv.y > 0.0 && luv.y < 1.0){ vec4 L = texture2D(tLogo, luv); float la = clamp(L.a * 1.35, 0.0, 1.0); col = mix(col, L.rgb * 0.85, la); ink = max(ink, la); }
        }
        float groove = 1.0 - smoothstep(0.0, 0.016, sd);
        float lip = smoothstep(0.012, 0.022, sd) * (1.0 - smoothstep(0.022, 0.05, sd));
        col *= 1.0 - groove * 0.5;
        diffuseColor.rgb = col;
        float fw = length(fwidth(P)) * 900.0;
        float micro = (vn3(P * 900.0) - 0.5) * (1.0 - smoothstep(0.35, 0.9, fw));
        avzH = -groove * 0.010 + smoothstep(0.0, 0.09, sd) * 0.004 + lip * 0.0008 + micro * 0.0007 + ink * 0.0003;
        avzR = mix(mix(0.42, 0.32, ink), 0.85, groove);
      }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = avzR;')
      .replace('#include <normal_fragment_maps>', 'normal = avzBumpW(-vViewPosition, normal, avzH);')
      .replace('#include <clearcoat_normal_fragment_begin>', '#ifdef USE_CLEARCOAT\n vec3 clearcoatNormal = normal;\n#endif');
  };
  mat.customProgramCacheKey = () => 'avz-football-ball';
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(R, 160, 120), mat); mesh.userData.logo = l0; return mesh;
}

function droplets(ball, R, count, seed, sizeK = 1) {
  const geo = new THREE.SphereGeometry(1, 14, 10);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.38, envMapIntensity: 2.6 });
  const inst = new THREE.InstancedMesh(geo, mat, count); const R1 = rng(seed);
  const m = new THREE.Matrix4(), qq = new THREE.Quaternion(), s = V3(0, 0, 0), p = V3(0, 0, 0), up = V3(0, 1, 0);
  for (let i = 0; i < count; i++) {
    const z = R1() * 2 - 1, t = R1() * TAU, rr = Math.sqrt(1 - z * z), n = V3(rr * Math.cos(t), z, rr * Math.sin(t));
    const size = R * (0.008 + Math.pow(R1(), 3) * 0.034) * sizeK;
    p.copy(n).multiplyScalar(R * 1.006); qq.setFromUnitVectors(up, n); s.set(size, size * 0.45, size * (0.8 + R1() * 0.5));
    m.compose(p, qq, s); inst.setMatrixAt(i, m);
  }
  inst.renderOrder = 20; ball.add(inst); return inst;
}

/* ============================================================== grounds */
const G_GROUND = /* glsl */`
uniform sampler2D tDet, tRefl, tTrack; uniform mat4 reflMat; uniform vec3 uBall; uniform float uR, uTime, uRefl; uniform vec4 trackRect;
varying vec3 vWorldP;
struct AvzSurf { vec3 alb; float rough; float h; float wet; float ao; };
float avzShadow(vec3 dirView){
  vec3 L = normalize((vec4(dirView, 0.0) * viewMatrix).xyz);
  vec3 oc = uBall - vWorldP; float t = dot(oc, L); if (t <= 0.0) return 1.0;
  float d = length(oc - L * t); float pen = uR * 0.05 + t * 0.06;
  return mix(0.04, 1.0, smoothstep(uR - pen, uR + pen, d));
}
float avzAO(vec3 p){ vec3 oc = uBall - p; float d2 = dot(oc, oc); return 1.0 - 0.9 * clamp(uR * uR / d2 * max(oc.y, 0.0) / sqrt(d2), 0.0, 1.0); }
float aLine(float c, float hw){ float fw = fwidth(c) * 0.8; return 1.0 - smoothstep(hw - fw, hw + fw, abs(c)); }
float aRange(float x, float a, float b){ float fw = fwidth(x); return smoothstep(a - fw, a + fw, x) * (1.0 - smoothstep(b - fw, b + fw, x)); }
vec3 reflTap(vec2 uv, float rough){
  vec3 c = vec3(0.0); float rad = 0.0012 + rough * rough * 0.05;
  for (int i = 0; i < 8; i++){ float fi = float(i); float r = sqrt((fi + 0.5) / 8.0) * rad; float a = fi * 2.39996; c += texture2D(tRefl, uv + vec2(cos(a) * 0.35, sin(a)) * r).rgb; }
  return c / 8.0;
}
float ripples(vec2 p, float t){
  float h = 0.0;
  for (int k = 0; k < 2; k++){
    vec2 q = p * (k == 0 ? 0.55 : 0.83) + float(k) * 13.7; vec2 id = floor(q); vec2 f = fract(q) - 0.5;
    float r1 = h12(id), r2 = h12(id + 5.3); f -= (vec2(r1, r2) - 0.5) * 0.5;
    float ph = fract(t * (0.6 + 0.5 * r1) + r2); float rad = ph * 0.5; float d = length(f);
    h += sin((d - rad) * 46.0) * exp(-abs(d - rad) * 26.0) * (1.0 - ph) * (1.0 - ph);
  }
  return h;
}`;
const G_CLAY = /* glsl */`
float courtLines(vec2 w){
  float m = 0.0;
  m = max(m, aLine(w.y, 1.5) * aRange(w.x, -165.2, 165.2));
  m = max(m, aLine(w.y + 709.6, 1.5) * aRange(w.x, -165.2, 165.2));
  m = max(m, aLine(w.y + 163.7, 0.75) * aRange(w.x, -123.5, 123.5));
  m = max(m, aLine(w.y + 545.9, 0.75) * aRange(w.x, -123.5, 123.5));
  float zr = aRange(w.y, -711.1, 1.5);
  m = max(m, aLine(abs(w.x) - 122.8, 0.75) * zr);
  m = max(m, aLine(abs(w.x) - 163.7, 0.75) * zr);
  m = max(m, aLine(w.x, 0.75) * aRange(w.y, -545.9, -163.7));
  m = max(m, aLine(w.x, 0.75) * aRange(w.y, -3.0, 0.0));
  m = max(m, aLine(w.x, 0.75) * aRange(w.y, -709.6, -706.6));
  return m;
}
AvzSurf avzSurface(vec3 P){
  vec2 w = P.xz; AvzSurf S;
  vec4 A = texture2D(tDet, w / 14.0), B = texture2D(tDet, w / 93.0 + 0.31), C = texture2D(tDet, w / 570.0 + 0.67);
  float streak = texture2D(tDet, vec2(w.x / 260.0 + 0.13, w.y / 31.0)).b;
  float wetN = C.a * 0.65 + B.a * 0.35;
  float puddle = smoothstep(0.60, 0.655, wetN);
  float damp = smoothstep(0.28, 0.58, wetN);
  float dist = length(cameraPosition - P);
  vec3 dry = vec3(0.40, 0.092, 0.034), wetC = vec3(0.16, 0.034, 0.013);
  vec3 clay = mix(dry, wetC, 0.5 + damp * 0.42);
  clay *= (0.72 + 0.45 * A.r) * (0.86 + 0.28 * B.g) * (0.92 + 0.16 * streak);
  clay = mix(clay, clay * vec3(1.3, 1.18, 1.0), smoothstep(0.84, 0.95, A.g) * 0.6);
  float L = courtLines(w);
  float dust = clamp(0.2 + 0.7 * B.r * A.b, 0.0, 1.0);
  vec3 tape = mix(vec3(0.56, 0.54, 0.47), clay * 1.7, dust * 0.65) * (0.82 + 0.34 * A.r);
  vec2 tuv = (w - trackRect.xy) / trackRect.zw; float trk = 0.0;
  if (tuv.x > 0.0 && tuv.x < 1.0 && tuv.y > 0.0 && tuv.y < 1.0) trk = texture2D(tTrack, tuv).r;
  S.alb = mix(clay, tape, L) * (1.0 - 0.38 * trk) * (1.0 - puddle * 0.45);
  S.wet = clamp(max(0.12 + damp * 0.38, puddle) + trk * 0.35, 0.0, 1.0);
  S.rough = mix(mix(0.95, 0.6, damp), 0.55, L); S.rough = mix(S.rough, 0.3, trk); S.rough = mix(S.rough, 0.025, puddle);
  float fade = 1.0 / (1.0 + dist * 0.025);
  float rip = dist < 90.0 ? ripples(w, uTime) * (1.0 - smoothstep(40.0, 90.0, dist)) : 0.0;
  S.h = ((A.r - 0.5) * 0.05 + (B.g - 0.5) * 0.012 + L * 0.04 - trk * 0.03) * (1.0 - puddle) * fade + rip * 0.006 * max(puddle, trk * 0.6);
  S.ao = avzAO(P);
  return S;
}`;
const G_GRASS = /* glsl */`
float pitchLines(vec2 w){
  float hw = 0.6; float m = 0.0;
  m = max(m, aLine(w.y + 110.0, hw) * aRange(w.x, -340.0, 340.0));
  m = max(m, aLine(w.y + 55.0, hw) * aRange(w.x, -92.2, 92.2));
  m = max(m, aLine(abs(w.x) - 91.6, hw) * aRange(w.y, -110.6, -55.0));
  m = max(m, aLine(w.y - 55.0, hw) * aRange(w.x, -202.2, 202.2));
  m = max(m, aLine(abs(w.x) - 201.6, hw) * aRange(w.y, -110.6, 55.6));
  float r = length(w - vec2(0.0, 0.0)); float fr = fwidth(r);
  m = max(m, 1.0 - smoothstep(1.1 - fr, 1.1 + fr, r));
  return m;
}
AvzSurf avzSurface(vec3 P){
  vec2 w = P.xz; AvzSurf S;
  vec4 A = texture2D(tDet, w / 7.0), B = texture2D(tDet, w / 47.0 + 0.27), C = texture2D(tDet, w / 410.0 + 0.61);
  float bw = 55.0; float f = fract((w.y + 30.0) / (2.0 * bw)); float fb = fwidth((w.y + 30.0) / (2.0 * bw));
  float band = smoothstep(0.5 - fb, 0.5 + fb, f) * (1.0 - smoothstep(1.0 - fb, 1.0, f)) + (1.0 - smoothstep(0.0, fb, f)) * 0.0;
  vec3 g1 = vec3(0.020, 0.068, 0.017), g2 = vec3(0.034, 0.104, 0.026);
  vec3 grass = mix(g1, g2, band) * (0.55 + 0.85 * A.r) * (0.78 + 0.44 * B.g);
  grass = mix(grass, grass * vec3(1.6, 1.3, 0.65), smoothstep(0.72, 0.92, B.b) * 0.3);
  float L = pitchLines(w) * (0.8 + 0.2 * A.r);
  float wetN = C.a * 0.6 + B.a * 0.4; float puddle = smoothstep(0.72, 0.75, wetN) * 0.8;
  float dist = length(cameraPosition - P); float fade = 1.0 / (1.0 + dist * 0.03);
  S.alb = mix(grass, vec3(0.72, 0.74, 0.68), L) * (1.0 - puddle * 0.3);
  S.wet = 0.18 + puddle * 0.7 + L * 0.1;
  S.rough = mix(mix(0.82, 0.6, L), 0.05, puddle);
  float rip = dist < 60.0 ? ripples(w * 2.5, uTime) * (1.0 - smoothstep(30.0, 60.0, dist)) : 0.0;
  S.h = (A.r - 0.5) * 0.025 * fade * (1.0 - puddle) + rip * 0.003 * puddle;
  S.ao = avzAO(P);
  return S;
}`;
function groundMaterial(kind, U, envK, specK = 1) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: envK });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorldP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + G_HASH + G_GROUND + (kind === 'clay' ? G_CLAY : G_GRASS))
      .replace('#include <map_fragment>', 'AvzSurf S = avzSurface(vWorldP); diffuseColor.rgb = S.alb;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = S.rough;')
      .replace('#include <normal_fragment_maps>', 'normal = avzBumpW(-vViewPosition, normal, S.h);')
      .replace('#include <lights_fragment_begin>', LFB_SHADOW)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= S.ao; reflectedLight.indirectSpecular *= S.ao; reflectedLight.directSpecular *= ' + specK.toFixed(3) + ' * mix(1.0, 0.35, S.wet * (1.0 - S.rough));')
      .replace('#include <opaque_fragment>', /* glsl */`{
        vec3 Vw = normalize(cameraPosition - vWorldP);
        vec3 Nw = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        float cosT = clamp(dot(Nw, Vw), 0.0, 1.0);
        float F = 0.02 + 0.98 * pow(1.0 - cosT, 5.0);
        vec4 rp = reflMat * vec4(vWorldP, 1.0);
        vec2 ruv = rp.xy / rp.w + Nw.xz * 0.05;
        vec3 rc = reflTap(ruv, S.rough);
        float k = S.wet * uRefl * (1.0 - S.rough * 0.55);
        outgoingLight = outgoingLight * (1.0 - F * k * 0.85) + rc * F * k;
      }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'avz-ground-' + kind;
  return m;
}

/* ========================================================= grass blades */
function grassBlades(q, U, rect, lightsU) {
  const N = q === 'low' ? 36000 : 100000;
  const geo = new THREE.InstancedBufferGeometry();
  const P = [], UV = [];
  const rows = [[0, 1], [0.36, 0.84], [0.7, 0.52]];
  for (const [t, s] of rows) { P.push(-s, t, 0, s, t, 0); UV.push(-1, t, 1, t); }
  P.push(0, 1, 0); UV.push(0, 1);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  geo.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
  const off = new Float32Array(N * 3), shp = new Float32Array(N * 4); const R1 = rng(77);
  const [x0, x1, z0, z1] = rect;
  for (let i = 0; i < N; i++) {
    const x = lerp(x0, x1, R1()), z = lerp(z1, z0, Math.pow(R1(), 1.45));
    const edge = Math.min(x - x0, x1 - x, z - z0, z1 - z); const ef = smooth(0, 4, edge);
    const band = Math.floor((z + 30) / 55) & 1;
    off[i * 3] = x; off[i * 3 + 1] = z; off[i * 3 + 2] = (band ? 0.5 : -0.5) * Math.PI + (R1() - 0.5) * 2.2;
    shp[i * 4] = (0.20 + R1() * 0.17) * (0.25 + 0.75 * ef); shp[i * 4 + 1] = 0.011 + R1() * 0.012; shp[i * 4 + 2] = 0.12 + R1() * 0.45; shp[i * 4 + 3] = R1();
  }
  geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 3)); geo.setAttribute('aShp', new THREE.InstancedBufferAttribute(shp, 4));
  geo.instanceCount = N;
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: Object.assign({}, U, lightsU),
    vertexShader: /* glsl */`attribute vec3 aOff; attribute vec4 aShp; uniform float uTime; uniform vec3 uBall; uniform float uR;
      varying vec3 vW; varying vec3 vN; varying float vT; varying float vVar;
      void main(){
        float t = uv.y, side = uv.x; float hgt = aShp.x, wid = aShp.y, lean = aShp.z;
        vec3 fwd = vec3(cos(aOff.z), 0.0, sin(aOff.z)); vec3 rgt = vec3(-fwd.z, 0.0, fwd.x);
        vec3 p = vec3(aOff.x, 0.0, aOff.y) + rgt * side * wid + vec3(0.0, hgt * t, 0.0) + fwd * lean * hgt * t * t;
        p.x += sin(uTime * 1.4 + aOff.x * 0.6 + aOff.y * 0.4) * 0.018 * t * t * hgt / 0.3;
        vec2 dxz = p.xz - uBall.xz; float dd = length(dxz);
        float infl = (1.0 - smoothstep(uR * 0.45, uR * 1.15, dd)) * (1.0 - smoothstep(uR * 1.02, uR * 1.4, uBall.y));
        p.xz += dxz / max(dd, 1e-3) * infl * t * hgt * 0.7; p.y -= infl * t * hgt * 0.5;
        vec3 tang = normalize(vec3(0.0, hgt, 0.0) + fwd * 2.0 * lean * hgt * t);
        vN = normalize(mix(cross(rgt, tang), vec3(0.0, 1.0, 0.0), 0.45));
        vW = p; vT = t; vVar = aShp.w;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`uniform vec3 uBall; uniform float uR; uniform vec3 keyPos, keyCol, keyDir; uniform float keyCos, keyPen; uniform vec3 d1Dir, d1Col, d2Dir, d2Col, d3Dir, d3Col, skyC, gndC; uniform vec3 fogC; uniform float fogN, fogF;
      varying vec3 vW; varying vec3 vN; varying float vT; varying float vVar;
      float shadowTo(vec3 L){ vec3 oc = uBall - vW; float t = dot(oc, L); if (t <= 0.0) return 1.0; float d = length(oc - L * t); float pen = uR * 0.05 + t * 0.06; return mix(0.05, 1.0, smoothstep(uR - pen, uR + pen, d)); }
      void main(){
        vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW); if (dot(N, V) < 0.0) N = -N;
        vec3 alb = mix(vec3(0.020, 0.075, 0.016), vec3(0.045, 0.125, 0.030), vVar) * mix(0.28, 1.15, vT);
        alb = mix(alb, alb * vec3(1.5, 1.25, 0.6), step(0.93, vVar) * 0.6);
        vec3 Lv = keyPos - vW; float dist2 = dot(Lv, Lv); vec3 L = Lv * inversesqrt(dist2);
        float spot = smoothstep(keyCos, keyPen, dot(-L, keyDir));
        vec3 irr = keyCol / dist2 * spot * shadowTo(L);
        float ndl = max(dot(N, L), 0.0) + 0.35 * max(dot(-N, L), 0.0);
        vec3 H = normalize(L + V); float spec = pow(max(dot(N, H), 0.0), 90.0) * 0.35 * vT;
        vec3 col = alb / 3.14159 * irr * ndl + irr * spec * 0.25;
        col += alb / 3.14159 * (d1Col * shadowTo(d1Dir) * (max(dot(N, d1Dir), 0.0) + 0.4 * max(dot(-N, d1Dir), 0.0)) + d2Col * (max(dot(N, d2Dir), 0.0) + 0.4 * max(dot(-N, d2Dir), 0.0)) + d3Col * max(dot(N, d3Dir), 0.0));
        vec3 H1 = normalize(d1Dir + V); col += d1Col * pow(max(dot(N, H1), 0.0), 70.0) * 0.12 * vT;
        vec3 oc = uBall - vW; float od = length(oc); float ao = 1.0 - 0.85 * clamp(uR * uR / (od * od), 0.0, 1.0);
        col += alb / 3.14159 * mix(gndC, skyC, N.y * 0.5 + 0.5) * ao;
        col *= ao;
        float fd = length(vW - cameraPosition); col = mix(col, fogC, smoothstep(fogN, fogF, fd));
        gl_FragColor = vec4(col, 1.0);
      }`
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; return mesh;
}

/* ===================================================== water & weather */
class Splash {
  constructor(scene, max, g, size, color = 0xdde8ff) {
    this.max = max; this.i = 0; this.g = g;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3); this.life = new Float32Array(max); this.alpha = new Float32Array(max);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { map: { value: dropletSprite() }, size: { value: size }, scale: { value: 800 }, color: { value: new THREE.Color(color).multiplyScalar(1.6) } },
      vertexShader: 'attribute float alpha; varying float vA; uniform float size, scale; void main(){ vA = alpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = max(1.5, size * scale / -mv.z * (0.5 + alpha * 0.5)); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D map; uniform vec3 color; varying float vA; void main(){ float t = texture2D(map, gl_PointCoord).a; gl_FragColor = vec4(color * t * vA, 1.0); }'
    });
    this.points = new THREE.Points(geo, this.mat); this.points.frustumCulled = false; scene.add(this.points);
    for (let k = 0; k < max; k++) this.pos[k * 3 + 1] = -999;
  }
  emit(x, y, z, n, hs, vs, dir = null, life = 1) {
    for (let k = 0; k < n; k++) {
      const j = this.i++ % this.max, a = Math.random() * TAU, sp = (0.35 + Math.random()) * hs;
      this.pos[j * 3] = x; this.pos[j * 3 + 1] = y; this.pos[j * 3 + 2] = z;
      let vx = Math.cos(a) * sp, vz = Math.sin(a) * sp;
      if (dir) { vx = vx * 0.4 + dir.x * hs; vz = vz * 0.4 + dir.z * hs; }
      this.vel[j * 3] = vx; this.vel[j * 3 + 1] = (0.4 + Math.random()) * vs; this.vel[j * 3 + 2] = vz;
      this.life[j] = (0.5 + Math.random() * 0.7) * life;
    }
  }
  update(dt) {
    const p = this.pos, v = this.vel;
    for (let j = 0; j < this.max; j++) {
      if (this.life[j] <= 0) { this.alpha[j] = 0; continue; }
      this.life[j] -= dt; v[j * 3 + 1] -= this.g * dt;
      p[j * 3] += v[j * 3] * dt; p[j * 3 + 1] += v[j * 3 + 1] * dt; p[j * 3 + 2] += v[j * 3 + 2] * dt;
      if (p[j * 3 + 1] < 0.01) { p[j * 3 + 1] = 0.01; v[j * 3 + 1] *= -0.2; v[j * 3] *= 0.4; v[j * 3 + 2] *= 0.4; this.life[j] = Math.min(this.life[j], 0.12); }
      this.alpha[j] = clamp(this.life[j] * 2.2, 0, 1);
    }
    this.points.geometry.attributes.position.needsUpdate = true; this.points.geometry.attributes.alpha.needsUpdate = true;
  }
}
function makeRain(scene, count, box, speed, len, color, k) {
  const [x0, x1, y1, z0, z1] = box; const pos = new Float32Array(count * 6), spd = new Float32Array(count); const R1 = rng(5);
  for (let i = 0; i < count; i++) { const x = lerp(x0, x1, R1()), y = R1() * y1, z = lerp(z0, z1, R1()), l = len * (0.6 + R1() * 0.8); pos.set([x, y, z, x + len * 0.04, y + l, z], i * 6); spd[i] = speed * (0.8 + R1() * 0.4); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const line = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: true }));
  line.frustumCulled = false; scene.add(line);
  return {
    line, update(dt, onHit) {
      for (let i = 0; i < count; i++) {
        const o = i * 6, d = spd[i] * dt; pos[o + 1] -= d; pos[o + 4] -= d; pos[o] -= d * 0.04; pos[o + 3] -= d * 0.04;
        if (pos[o + 1] < 0) { if (onHit) onHit(pos[o], pos[o + 2]); const l = pos[o + 4] - pos[o + 1], y = y1 * (0.85 + Math.random() * 0.15); pos[o + 1] = y; pos[o + 4] = y + l; if (pos[o] < x0) { pos[o] += x1 - x0; pos[o + 3] += x1 - x0; } }
      }
      g.attributes.position.needsUpdate = true;
    }
  };
}
class Track { // compacted wet line left on the clay by the rolling ball
  constructor(rect, W, H) { this.rect = rect; this.c = mkCanvas(W, H); this.x = this.c.getContext('2d'); this.x.fillStyle = '#000'; this.x.fillRect(0, 0, W, H); this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.NoColorSpace; this.last = null; this.W = W; this.H = H; }
  px(x, z) { const [x0, z0, w, h] = this.rect; return [(x - x0) / w * this.W, (1 - (z - z0) / h) * this.H]; }
  add(x, z, width) {
    if (this.last) {
      const [ax, ay] = this.px(this.last[0], this.last[1]), [bx, by] = this.px(x, z);
      if (Math.abs(bx - ax) > 0.4) { const c = this.x; c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineCap = 'round'; c.lineWidth = width / this.rect[2] * this.W; c.shadowColor = '#fff'; c.shadowBlur = 6; c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke(); this.tex.needsUpdate = true; this.last = [x, z]; }
    } else this.last = [x, z];
  }
}

/* ================================================================ stage */
class Stage {
  constructor(canvas, opts) {
    this.canvas = canvas; this.opts = opts || {};
    const small = innerWidth < 760 || Math.min(innerWidth, innerHeight) < 600;
    this.q = this.opts.quality || (small ? 'low' : 'high');
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = false;
    this.dprMax = clamp(Math.min(window.devicePixelRatio || 1, this.opts.maxDpr || 1.75), 1, this.q === 'low' ? 1.5 : 1.75); this.dpr = this.dprMax;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(30, 1, 0.5, 6000);
    this.post = new Post(r, this.q); this.mirror = null; this.noReflect = [];
    this.clock = new THREE.Clock(); this.running = false; this.t = 0; this.perf = { n: 0, acc: 0 };
    this.pointer = { x: 0, y: 0, sx: 0, sy: 0 };
    addEventListener('pointermove', e => { this.pointer.x = (e.clientX / innerWidth) * 2 - 1; this.pointer.y = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });
    addEventListener('resize', () => this.resize());
  }
  useMirror(scale) { this.mirror = new Mirror(scale); }
  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.w = w; this.h = h; this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(w, h, false);
    const W = Math.max(2, Math.round(w * this.dpr)), H = Math.max(2, Math.round(h * this.dpr));
    this.post.setSize(W, H); if (this.mirror) this.mirror.setSize(W, H); this.H = H;
    this.camera.aspect = w / h; if (this.onResize) this.onResize(w, h);
    const sh = this.shift || 0, sv = this.shiftY || 0;
    if (sh || sv) this.camera.setViewOffset(w, h, -w * sh, -h * sv, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    if (this.onSized) this.onSized(W, H);
  }
  start() {
    if (this.running || this.dead) return; this.running = true; this.clock.getDelta();
    const loop = () => {
      if (!this.running) return; this.raf = requestAnimationFrame(loop);
      const dt = this.clock.getDelta(); this.frame(Math.min(dt, 0.05));
      const pf = this.perf; pf.n++; if (pf.n > 40) { pf.acc += dt; if (pf.n === 130) { const avg = pf.acc / 90;
        if (avg > 0.028 && this.dpr > 1.01) { this.dpr = Math.max(1, this.dpr - 0.25); this.resize(); }
        else if (avg > 0.05) { pf.slow = (pf.slow || 0) + 1; if (pf.slow >= 2) { this.dead = true; this.stop(); if (this.onGiveUp) this.onGiveUp(); return; } }
        pf.n = 0; pf.acc = 0; } }
    };
    loop();
  }
  stop() { this.running = false; cancelAnimationFrame(this.raf); }
  draw() {
    const c = this.camera; c.updateMatrixWorld();
    if (this.mirror) this.mirror.update(this.renderer, this.scene, c, this.noReflect);
    this.post.render(this.scene, c, this.t);
  }
  pointScale() { return this.H / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2)); }
}
function lightUniforms(key, dirs, hemi) {
  const kd = key.target.position.clone().sub(key.position).normalize();
  const D = dirs.map(d => [d.position.clone().sub(d.target.position).normalize(), d.color.clone().multiplyScalar(d.intensity)]);
  return {
    keyPos: { value: key.position.clone() }, keyCol: { value: key.color.clone().multiplyScalar(key.intensity) }, keyDir: { value: kd }, keyCos: { value: Math.cos(key.angle) }, keyPen: { value: Math.cos(key.angle * (1 - key.penumbra)) },
    d1Dir: { value: D[0][0] }, d1Col: { value: D[0][1] }, d2Dir: { value: D[1][0] }, d2Col: { value: D[1][1] }, d3Dir: { value: D[2][0] }, d3Col: { value: D[2][1] },
    skyC: { value: hemi.color.clone().multiplyScalar(hemi.intensity) }, gndC: { value: hemi.groundColor.clone().multiplyScalar(hemi.intensity) }
  };
}
function dirLight(scene, color, k, from) { const d = new THREE.DirectionalLight(color, k); d.position.copy(from); d.target.position.set(0, 0, 0); scene.add(d); scene.add(d.target); return d; }

/* ======================================================= TENNIS (hero) */
export function tennisHero(canvas, opts = {}) {
  const st = new Stage(canvas, opts); const s = st.scene, r = st.renderer, q = st.q; const R = 1;
  s.background = new THREE.Color(0x040509); s.fog = new THREE.Fog(0x0e1018, 160, 1700);
  s.environment = stadiumEnv(r, 0x8a3018, 0.22);
  st.useMirror(q === 'low' ? 0.33 : 0.5);
  // lights: far floodlight key (pool on the ball), cool back floods, red LED spill, ambient
  const key = new THREE.SpotLight(0xfff1de, 3.1e6, 0, 0.075, 0.85, 2); key.position.set(-560, 400, 140); key.target.position.set(6, 0, -2); s.add(key); s.add(key.target);
  const d1 = dirLight(s, 0xcfe0ff, 0.85, V3(420, 380, -1200));
  const d2 = dirLight(s, 0xdfe6ff, 0.45, V3(-800, 420, -1100));
  const d3 = dirLight(s, 0xff2a20, 0.0, V3(0, 90, -900));
  const hemi = new THREE.HemisphereLight(0x1d2027, 0x3a160c, 0.3); s.add(hemi);
  // court
  const det = q === 'low' ? 256 : 512;
  const tex = detailTexture(det, [whiteNoise(det, 11, 0.55).map((v, i, a) => v), fbmTex(det, 8, 8, 5, 21), fbmTex(det, 2, 48, 3, 31), fbmTex(det, 3, 3, 4, 41)]);
  const track = new Track([-70, -3, 140, 6], 2048, 88);
  const U = { tDet: { value: tex }, tRefl: { value: st.mirror.rt.texture }, tTrack: { value: track.tex }, reflMat: { value: st.mirror.matrix }, uBall: { value: V3(0, R, 0) }, uR: { value: R }, uTime: { value: 0 }, uRefl: { value: 1 }, trackRect: { value: new THREE.Vector4(-70, -3, 140, 6) } };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(7000, 7000), groundMaterial('clay', U, 0.035)); ground.rotation.x = -Math.PI / 2; ground.position.z = -900; s.add(ground);
  // net, posts, headband
  const NZ = -354.8, NW = 191;
  const netGeo = new THREE.PlaneGeometry(NW * 2, 32, 48, 4); const np = netGeo.attributes.position;
  for (let i = 0; i < np.count; i++) { const x = np.getX(i), y = np.getY(i) + 16; const top = 27.3 + (32 - 27.3) * Math.pow(x / NW, 2); np.setY(i, y / 32 * top); }
  netGeo.computeVertexNormals();
  const netTex = netTexture(8, 3, 128, '#d8d8d8'); netTex.repeat.set(NW * 2 / (8 * 1.34), 32 / (8 * 1.34));
  const net = new THREE.Mesh(netGeo, new THREE.MeshStandardMaterial({ color: 0x3a3d44, map: netTex, alphaMap: netTex, transparent: true, side: THREE.DoubleSide, roughness: 0.8, depthWrite: false }));
  net.position.set(0, 0, NZ); s.add(net);
  const bandGeo = new THREE.PlaneGeometry(NW * 2, 2, 48, 1); const bp = bandGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) { const x = bp.getX(i); const top = 27.3 + (32 - 27.3) * Math.pow(x / NW, 2); bp.setY(i, top + bp.getY(i) - 1); }
  const band = new THREE.Mesh(bandGeo, new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.5, side: THREE.DoubleSide })); band.position.set(0, 0, NZ + 0.2); s.add(band);
  const strap = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 26), band.material); strap.position.set(0, 13.6, NZ + 0.25); s.add(strap);
  for (const sx of [-1, 1]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 34, 16), new THREE.MeshStandardMaterial({ color: 0x0f2a1c, roughness: 0.75, metalness: 0.0 })); post.position.set(sx * NW, 17, NZ); s.add(post); }
  // far end: back wall with LED board, stands, floodlight towers and haze cones
  const BZ = -905;
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(3200, 90), new THREE.MeshStandardMaterial({ color: 0x0b1410, roughness: 0.9 })); wall.position.set(0, 45, BZ - 2); s.add(wall);
  const led = ledTexture('assets/brand/avanza-logo-white.png'); led.repeat.set(3, 1);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(1500, 24), new THREE.MeshBasicMaterial({ map: led, color: new THREE.Color(1, 1, 1).multiplyScalar(1.05), fog: true })); board.position.set(0, 15, BZ); s.add(board);
  const stands = new THREE.Mesh(new THREE.PlaneGeometry(4200, 1500), new THREE.MeshBasicMaterial({ color: 0x07080b })); stands.position.set(0, 560, BZ - 560); stands.rotation.x = -0.62; s.add(stands);
  const floods = [];
  for (const [x, y, z] of [[-640, 430, -1250], [640, 430, -1250], [-1300, 320, -700], [1300, 320, -700]]) {
    const b = floodBank(5, 3, 30, 24, 30); b.position.set(x, y, z); b.lookAt(0, 0, -200); s.add(b); floods.push(b);
  }
  s.add(sprinkle(300, stands, 3600, 1300, 6, 3.4, 21));
  // ball
  const L = { keyPos: key.position.clone(), keyCol: key.color.clone().multiplyScalar(key.intensity / key.position.lengthSq() / Math.PI), rimDir: d1.position.clone().normalize(), rimCol: d1.color.clone().multiplyScalar(d1.intensity * 0.35), amb: new THREE.Color(0x1b2436).multiplyScalar(0.25) };
  const tb = tennisBall(r, R, q, L, 0.55); const ball = tb.ball; s.add(ball);
  const drops = droplets(ball, R, q === 'low' ? 70 : 130, 3, 1.1);
  st.noReflect = [ground, drops];
  const splash = new Splash(s, q === 'low' ? 500 : 1100, 292, 0.05, 0xdbe6ff);
  const rain = makeRain(s, q === 'low' ? 600 : 1100, [-70, 70, 60, -110, 4], 270, 4, 0xc4d4ff, 0.4);
  // roll so that the print faces the camera when the ball stops on the centre mark
  const ROLL = 46; const qq = new THREE.Quaternion(), axis = V3(0, 0, 0);
  const roll = (dx, dz) => { const d = Math.hypot(dx, dz); if (d < 1e-6) return; axis.set(dz, 0, -dx).normalize(); qq.setFromAxisAngle(axis, d / R); ball.quaternion.premultiply(qq); };
  {
    const Z = V3(0.12, 0.2, 1).normalize(), Y = V3(0, 1, 0).addScaledVector(Z, -Z.y).normalize(), X = new THREE.Vector3().crossVectors(Y, Z);
    const M = new THREE.Matrix4().makeBasis(X, Y, Z), B = new THREE.Matrix4().makeBasis(tb.printFrame.u, tb.printFrame.v, tb.printFrame.c).transpose();
    const qF = new THREE.Quaternion().setFromRotationMatrix(M.multiply(B));
    ball.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(V3(0, 0, 1), -ROLL / R).multiply(qF));
  }
  let x = ROLL, prog = 0, intro = 0, lastSpray = 0;
  st.setProgress = p => { prog = clamp(p, 0, 1); };
  st.onResize = (w, h) => {
    const mobile = w < 760, portrait = h > w;
    st.camera.fov = mobile ? 44 : 31;
    st.shift = mobile ? 0.3 : 0.25; st.shiftY = mobile ? -0.27 : 0.06;
    st.fr = mobile ? { px: 1.2, py: 2.6, pz: 18.5, ty: 2.4 } : (portrait ? { px: 1.6, py: 2.5, pz: 12.5, ty: 2.2 } : { px: 1.9, py: 2.45, pz: 10.6, ty: 2.05 });
  };
  st.onSized = () => { splash.mat.uniforms.scale.value = st.pointScale(); };
  st.resize();
  Object.assign(st.post.P, { aper: 0.8, bloom: 0.85, expo: 1.0, vig: 0.62, thr: 1.6, ca: 0.006, lift: 0.0012, tint: new THREE.Color(1.0, 0.975, 0.93) });
  st.frame = dt => {
    st.t += dt; const now = performance.now(); if (!st.t0) st.t0 = now; intro = st.fixedIntro != null ? st.fixedIntro : Math.min((now - st.t0) / 3800, 1);
    const p = st.pointer; p.sx = lerp(p.sx, p.x, 0.04); p.sy = lerp(p.sy, p.y, 0.04);
    const tx = lerp(ROLL, 0, easeOutCubic(intro)) - easeInOut(prog) * 60;
    const dx = tx - x; x = tx; roll(dx, 0); ball.position.set(x, R, 0);
    track.add(x, 0, 0.55);
    const v = Math.abs(dx) / Math.max(dt, 1e-3);
    if (v > 4 && st.t - lastSpray > 0.02) { lastSpray = st.t; splash.emit(x + Math.sign(dx) * 0.25, 0.05, 0.25, Math.min(10, v * 0.25) | 0, 14 + v * 0.3, 18 + v * 0.4, V3(-Math.sign(dx) * 0.15, 0, 0.55), 0.8); }
    rain.update(dt, (rx, rz) => { if (rz > -40 && Math.abs(rx) < 30 && Math.random() < 0.25) splash.emit(rx, 0.02, rz, 2, 6, 10, null, 0.5); });
    splash.update(dt);
    U.uBall.value.copy(ball.position); U.uTime.value = st.t;
    const f = st.fr, drift = Math.sin(st.t * 0.12) * 0.35;
    st.camera.position.set(f.px + p.sx * 0.7 + drift, f.py - p.sy * 0.3 + prog * 0.6, f.pz - prog * 1.5);
    st.camera.lookAt(p.sx * 0.25 + drift * 0.3, f.ty + prog * 0.4, -2);
    st.post.P.focus = st.camera.position.distanceTo(ball.position);
    st.draw();
  };
  return st;
}

/* ================================================== FOOTBALL (chapter) */
export function footballDrop(canvas, opts = {}) {
  const st = new Stage(canvas, opts); const s = st.scene, r = st.renderer, q = st.q; const R = 1.1, G = 98;
  s.background = new THREE.Color(0x030508); s.fog = new THREE.Fog(0x0b0f14, 90, 1500);
  s.environment = stadiumEnv(r, 0x1f5a22, 0.16);
  st.useMirror(q === 'low' ? 0.33 : 0.45);
  const key = new THREE.SpotLight(0xfff3e4, 2.3e6, 0, 0.085, 0.8, 2); key.position.set(-340, 520, 380); key.target.position.set(1, 0, -3); s.add(key); s.add(key.target);
  const d1 = dirLight(s, 0xd6e4ff, 1.35, V3(380, 330, -700));
  const d2 = dirLight(s, 0xe2e8ff, 0.75, V3(-520, 360, -650));
  const d3 = dirLight(s, 0xff2a20, 0.0, V3(0, 60, -400));
  const hemi = new THREE.HemisphereLight(0x1a2538, 0x0c2410, 0.5); s.add(hemi);
  const det = q === 'low' ? 256 : 512;
  const tex = detailTexture(det, [whiteNoise(det, 12, 0.35), fbmTex(det, 16, 16, 4, 22), fbmTex(det, 4, 4, 3, 32), fbmTex(det, 3, 3, 4, 42)]);
  const dummy = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); dummy.needsUpdate = true;
  const U = { tDet: { value: tex }, tRefl: { value: st.mirror.rt.texture }, tTrack: { value: dummy }, reflMat: { value: st.mirror.matrix }, uBall: { value: V3(0, 20, 0) }, uR: { value: R }, uTime: { value: 0 }, uRefl: { value: 0.3 }, trackRect: { value: new THREE.Vector4(0, 0, 1, 1) } };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), groundMaterial('grass', U, 0.025, 0.35)); ground.rotation.x = -Math.PI / 2; ground.position.z = -1500; s.add(ground);
  const LU = lightUniforms(key, [d1, d2, d3], hemi); Object.assign(LU, { fogC: { value: s.fog.color }, fogN: { value: s.fog.near }, fogF: { value: s.fog.far } });
  const blades = grassBlades(q, U, [-18, 18, -36, 8.5], LU); s.add(blades);
  // goal: posts, crossbar, net
  const GZ = -110, GW = 37.2, GH = 24.4 + 0.6;
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.35, metalness: 0.05 });
  for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, GH, 20), white); p.position.set(sx * GW, GH / 2, GZ); s.add(p); }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, GW * 2 + 1.2, 20), white); bar.rotation.z = Math.PI / 2; bar.position.set(0, GH, GZ); s.add(bar);
  const gnet = netTexture(6, 2, 96, '#ffffff', true); gnet.repeat.set(GW * 2 / 7.2, GH / 7.2);
  const netMat = new THREE.MeshStandardMaterial({ color: 0xdedede, map: gnet, alphaMap: gnet, transparent: true, side: THREE.DoubleSide, roughness: 0.9, depthWrite: false });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(GW * 2, GH), netMat); back.position.set(0, GH / 2, GZ - 22); s.add(back);
  const top = new THREE.Mesh(new THREE.PlaneGeometry(GW * 2, 22.5), netMat); top.rotation.x = -Math.PI / 2 + 0.12; top.position.set(0, GH - 1.3, GZ - 11); s.add(top);
  for (const sx of [-1, 1]) { const sd = new THREE.Mesh(new THREE.PlaneGeometry(22, GH), netMat); sd.rotation.y = Math.PI / 2; sd.position.set(sx * GW, GH / 2, GZ - 11); s.add(sd); }
  // LED boards, stands, floodlights
  const led = ledTexture('assets/brand/avanza-logo-white.png'); led.repeat.set(4, 1);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(1300, 9), new THREE.MeshBasicMaterial({ map: led, color: new THREE.Color(1, 1, 1).multiplyScalar(1.15) })); board.position.set(0, 4.5, -168); s.add(board);
  const boardBack = new THREE.Mesh(new THREE.PlaneGeometry(1300, 9.4), new THREE.MeshBasicMaterial({ color: 0x050505 })); boardBack.position.set(0, 4.5, -168.4); s.add(boardBack);
  const stands = new THREE.Mesh(new THREE.PlaneGeometry(3000, 900), new THREE.MeshBasicMaterial({ color: 0x07090c })); stands.position.set(0, 330, -650); stands.rotation.x = -0.68; s.add(stands);
  for (const [x, y, z, c] of [[-420, 300, -700, 6], [0, 340, -760, 8], [420, 300, -700, 6], [-900, 260, -300, 5], [900, 260, -300, 5]]) {
    const b = floodBank(c, 2, 22, 18, 30); b.position.set(x, y, z); b.lookAt(0, 0, -40); s.add(b);
  }
  s.add(sprinkle(260, stands, 2600, 820, 2.6, 3.2, 23));
  // ball
  const ball = footballBall(R, q); s.add(ball);
  const drops = droplets(ball, R, q === 'low' ? 60 : 120, 7, 1.0);
  st.noReflect = [ground, blades, drops];
  const splash = new Splash(s, q === 'low' ? 700 : 1500, G, 0.11, 0xdde8ff);
  const rain = makeRain(s, q === 'low' ? 600 : 1100, [-60, 60, 70, -120, 6], 90, 1.6, 0xc6d6ff, 0.45);
  // physical bounce path: drop, bounce on wet turf, roll to rest beside the penalty spot
  const path = []; const bounces = [];
  {
    let px = 0, py = 34, pz = 0, vx = 6, vy = -6, vz = 13; const dt = 1 / 240; const qa = new THREE.Quaternion(), qb = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, 1.9, 0.2)), ax = V3(0, 0, 0); let t = 0, spin = 3.2;
    for (let i = 0; i < 240 * 4.2; i++) {
      vy -= G * dt; px += vx * dt; py += vy * dt; pz += vz * dt; t += dt;
      if (py < R) { py = R; if (Math.abs(vy) > 4) { bounces.push({ t, x: px, z: pz, s: Math.min(1.6, Math.abs(vy) / 30) }); vy = -vy * 0.48; vx *= 0.82; vz *= 0.82; spin *= 0.6; } else vy = 0; }
      if (py <= R + 1e-3) { const fr = Math.max(0, 1 - dt * 1.1); vx *= fr; vz *= fr; }
      const sp = Math.hypot(vx, vz); if (sp > 1e-4) { ax.set(vz, 0, -vx).normalize(); qa.setFromAxisAngle(ax, (sp * dt / R) * (py > R + 0.01 ? 0.6 : 1)); qb.premultiply(qa); }
      if (py > R + 0.01) { qa.setFromAxisAngle(V3(0.2, 1, 0.1).normalize(), spin * dt); qb.premultiply(qa); }
      path.push({ t, x: px, y: py, z: pz, q: qb.clone() });
    }
    const qEnd = path[path.length - 1].q.clone(), lf = ball.userData.logo;
    const Z = V3(0.06, 0.14, 1).normalize(), Y = V3(0, 1, 0).addScaledVector(Z, -Z.y).normalize(), X = new THREE.Vector3().crossVectors(Y, Z);
    const M = new THREE.Matrix4().makeBasis(X, Y, Z), B = new THREE.Matrix4().makeBasis(lf.u, lf.v, lf.c).transpose();
    const qc = qEnd.clone().invert().multiply(new THREE.Quaternion().setFromRotationMatrix(M.multiply(B)));
    for (const s2 of path) s2.q.multiply(qc);
    const end = path[path.length - 1], ox = 2.3 - end.x, oz = 1.4 - end.z;
    for (const s2 of path) { s2.x += ox; s2.z += oz; } for (const b of bounces) { b.x += ox; b.z += oz; }
  }
  const T = path[path.length - 1].t;
  let prog = 0, lastT = 0, mist = [];
  st.setProgress = p => { prog = clamp(p, 0, 1); };
  st.onResize = w => { const mobile = w < 760; st.mobile = mobile; st.camera.fov = mobile ? 46 : 30; st.shift = mobile ? 0 : 0.2; st.shiftY = mobile ? -0.16 : 0.02; };
  st.onSized = () => { splash.mat.uniforms.scale.value = st.pointScale(); };
  st.resize();
  Object.assign(st.post.P, { aper: 0.9, bloom: 0.85, expo: 1.08, vig: 0.6, thr: 1.6, ca: 0.006, lift: 0.0012, tint: new THREE.Color(0.97, 1.0, 1.0) });
  const end = path[path.length - 1];
  st.frame = dt => {
    st.t += dt; const p = st.pointer; p.sx = lerp(p.sx, p.x, 0.04); p.sy = lerp(p.sy, p.y, 0.04);
    const pp = clamp(prog / 0.6, 0, 1); const tt = pp * T; const idx = Math.min(path.length - 1, Math.floor(tt / T * (path.length - 1))); const sm = path[idx];
    ball.position.set(sm.x, sm.y, sm.z); ball.quaternion.copy(sm.q);
    if (tt > lastT) for (const b of bounces) if (b.t > lastT && b.t <= tt && tt - b.t < 0.3) splash.emit(b.x, 0.05, b.z, (90 * b.s + 20) | 0, 22 + 26 * b.s, 26 + 40 * b.s, null, 1.1);
    lastT = tt;
    rain.update(dt, (rx, rz) => { if (rz > -30 && Math.abs(rx) < 20 && Math.random() < 0.2) splash.emit(rx, 0.03, rz, 2, 3, 5, null, 0.4); });
    splash.update(dt);
    U.uBall.value.copy(ball.position); U.uTime.value = st.t;
    // camera: low behind the spot looking at goal; after the ball settles it glides round it
    const orb = smooth(0.6, 1.0, prog) * 0.55, cx = end.x, cz = end.z;
    const dist = st.mobile ? 15.5 : 11.2, hgt = lerp(3.4, 2.5, pp) - p.sy * 0.3;
    const ang = -0.12 + orb + p.sx * 0.05;
    st.camera.position.set(cx + Math.sin(ang) * dist, hgt, cz + Math.cos(ang) * dist);
    const look = V3(lerp(sm.x, cx, 0.4) * 0.6 + cx * 0.4, lerp(Math.max(sm.y * 0.55, 2.1), 2.1, pp), lerp(sm.z - 6, cz - 6, 0.5));
    st.camera.lookAt(look);
    st.post.P.focus = st.camera.position.distanceTo(ball.position);
    st.draw();
  };
  return st;
}
