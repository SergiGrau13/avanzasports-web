// Avanza Sports — hyperreal wet balls (tennis + football) rendered live with three.js
import * as THREE from 'three';

/* ---------------------------------------------------------------- helpers */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const easeOutCubic = t => 1 - Math.pow(1 - t, 3);

// deterministic hash + value noise (for procedural textures)
function hash(x, y) { let h = x * 374761393 + y * 668265263; h = (h ^ (h >> 13)) * 1274126177; return ((h ^ (h >> 16)) >>> 0) / 4294967295; }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
function fbm(x, y, oct = 4) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f); f *= 2; a *= 0.5; } return s; }

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, srgb = true, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
// direction on unit sphere -> equirect pixel (matches THREE.SphereGeometry UVs, flipY canvas)
function dirToPx(d, W, H) {
  const theta = Math.acos(clamp(d.y, -1, 1));
  let phi = Math.atan2(d.z, -d.x); if (phi < 0) phi += TAU;
  return [phi / TAU * W, theta / Math.PI * H, theta];
}
function pxToDir(px, py, W, H, out) {
  const phi = (px / W) * TAU, theta = (py / H) * Math.PI;
  out.x = -Math.cos(phi) * Math.sin(theta); out.y = Math.cos(theta); out.z = Math.sin(phi) * Math.sin(theta);
  return out;
}

/* ------------------------------------------------- studio environment map */
function studioEnv(renderer, accent = 0xd52727) {
  const s = new THREE.Scene();
  s.background = new THREE.Color(0x050505);
  const box = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({ color: 0x0b0b0c, side: THREE.BackSide }));
  s.add(box);
  const panel = (w, h, color, k, pos, look) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    m.material.color.multiplyScalar(k); m.position.copy(pos); m.lookAt(look); s.add(m);
  };
  const o = new THREE.Vector3();
  panel(30, 10, 0xffffff, 3.2, new THREE.Vector3(-6, 20, 8), o);   // big top softbox (stadium light)
  panel(6, 26, 0xffffff, 1.6, new THREE.Vector3(-22, 6, -4), o);   // left strip
  panel(4, 22, accent, 4.0, new THREE.Vector3(20, 4, -14), o);    // red rim strip
  panel(18, 2.5, 0xfff1dc, 1.4, new THREE.Vector3(10, 9, 18), o); // warm front kicker
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromScene(s, 0.035).texture; pm.dispose();
  return env;
}

/* -------------------------------------------------------- tennis textures */
function tennisSeam(a = 0.66, b = 0.34, n = 7000) {
  const pts = []; const c = 2 * Math.sqrt(a * b);
  for (let i = 0; i < n; i++) { const t = i / n * TAU; pts.push(new THREE.Vector3(a * Math.cos(t) + b * Math.cos(3 * t), c * Math.sin(2 * t), a * Math.sin(t) - b * Math.sin(3 * t))); }
  return pts;
}
function tennisTextures() {
  const W = 2048, H = 1024;
  const col = canvas(W, H), bmp = canvas(W, H), cc = canvas(W, H);
  const cx = col.getContext('2d'), bx = bmp.getContext('2d'), wx = cc.getContext('2d');
  const ci = cx.createImageData(W, H), bi = bx.createImageData(W, H), wi = wx.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const lat = Math.sin((y / H) * Math.PI); // compress noise near poles
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const lo = fbm(x / 90 * lat + 13, y / 90, 4);           // felt clumps
      const hi = hash(x * 3 + 7, y * 5 + 11);                  // individual fibres
      const wet = smooth(0.52, 0.66, fbm(x / 210 * lat + 40, y / 160 + 9, 4)); // damp patches
      const k = 0.86 + lo * 0.22 + (hi - 0.5) * 0.16 - wet * 0.20;
      ci.data[i] = clamp(186 * k, 0, 255); ci.data[i + 1] = clamp(226 * k, 0, 255); ci.data[i + 2] = clamp(22 * k + hi * 8, 0, 255); ci.data[i + 3] = 255;
      const bh = 150 + (hi - 0.5) * 120 + (lo - 0.5) * 60 - wet * 40;
      bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = clamp(bh, 0, 255); bi.data[i + 3] = 255;
      const wv = 40 + wet * 215; wi.data[i] = wi.data[i + 1] = wi.data[i + 2] = wv; wi.data[i + 3] = 255;
    }
  }
  cx.putImageData(ci, 0, 0); bx.putImageData(bi, 0, 0); wx.putImageData(wi, 0, 0);
  // seam (rubber groove + white edges)
  const seam = tennisSeam();
  const draw = (ctx, w, style) => {
    ctx.fillStyle = style;
    for (const p of seam) {
      const [px, py, th] = dirToPx(p.clone().normalize(), W, H);
      const s = Math.max(Math.sin(th), 0.08);
      const rx = (w / s) / TAU * W, ry = w / Math.PI * H;
      for (const off of [0, -W, W]) { ctx.beginPath(); ctx.ellipse(px + off, py, rx, ry, 0, 0, TAU); ctx.fill(); }
    }
  };
  draw(cx, 0.026, 'rgba(240,242,226,1)');
  draw(cx, 0.009, 'rgba(196,200,182,1)');
  draw(bx, 0.026, 'rgb(170,170,170)');
  draw(bx, 0.010, 'rgb(30,30,30)');
  draw(wx, 0.026, 'rgb(255,255,255)');
  // brand print near the equator, facing the camera
  const printAt = (phiFrac) => {
    cx.save(); cx.translate(W * phiFrac, H * 0.5);
    cx.fillStyle = 'rgba(22,22,22,0.92)';
    cx.font = '700 64px "Clash Display", Arial, sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    cx.fillText('AVANZA', 0, -6);
    cx.font = '700 22px Arial, sans-serif'; cx.fillText('S  P  O  R  T  S', 0, 44);
    cx.fillStyle = 'rgba(213,39,39,0.95)'; cx.fillRect(-120, 70, 240, 6);
    cx.restore();
  };
  printAt(0.375); printAt(0.875);
  return { map: tex(col), bumpMap: tex(bmp, false), clearcoatMap: tex(cc, false) };
}

/* ------------------------------------------------------ football textures */
function footballTextures() {
  // Modern thermo-bonded match ball: 6 curved "propeller" panels (twisted cube Voronoi),
  // Avanza chevron graphics, halftone fades, micro-hex texture, glossy PU coating.
  const W = 2048, H = 1024;
  const C = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  // per-panel tangent frames (u, v) and chevron rotation
  const frames = C.map((c, k) => {
    const n = new THREE.Vector3(...c);
    const ref = Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(ref, n).normalize(), v = new THREE.Vector3().crossVectors(n, u).normalize();
    const a = k * 1.05 + 0.4, ca = Math.cos(a), sa = Math.sin(a);
    return { n, u: u.clone().multiplyScalar(ca).addScaledVector(v, sa), v: v.clone().multiplyScalar(ca).addScaledVector(u, -sa), red: k % 2 === 0 };
  });
  const col = canvas(W, H), bmp = canvas(W, H), rgh = canvas(W, H);
  const cctx = col.getContext('2d'), bctx = bmp.getContext('2d'), rctx = rgh.getContext('2d');
  const ci = cctx.createImageData(W, H), bi = bctx.createImageData(W, H), ri = rctx.createImageData(W, H);
  const d = new THREE.Vector3();
  const TW = 1.05; // twist strength => curved seams
  const S3 = Math.sqrt(3);
  const hexDist = (x, y, s) => { // distance to nearest point of a hex lattice with spacing s
    const ax = Math.round(x / s) * s, ay = Math.round(y / (s * S3)) * s * S3;
    const bx = Math.round((x - s / 2) / s) * s + s / 2, by = Math.round((y - s * S3 / 2) / (s * S3)) * s * S3 + s * S3 / 2;
    return Math.min(Math.hypot(x - ax, y - ay), Math.hypot(x - bx, y - by));
  };
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    pxToDir(px + 0.5, py + 0.5, W, H, d);
    // twist the domain: rotate around each axis by an angle driven by that coordinate
    let x = d.x, y = d.y, z = d.z, a, c, s, t;
    a = TW * z; c = Math.cos(a); s = Math.sin(a); t = x * c - y * s; y = x * s + y * c; x = t;
    a = TW * x; c = Math.cos(a); s = Math.sin(a); t = y * c - z * s; z = y * s + z * c; y = t;
    a = TW * y; c = Math.cos(a); s = Math.sin(a); t = z * c - x * s; x = z * s + x * c; z = t;
    // nearest two panel centres (cube faces) => panel id + seam distance
    const vals = [x, -x, y, -y, z, -z];
    let m1 = -9, m2 = -9, k1 = 0;
    for (let k = 0; k < 6; k++) { const v = vals[k]; if (v > m1) { m2 = m1; m1 = v; k1 = k; } else if (v > m2) m2 = v; }
    const gap = (m1 - m2) * 1.15;                       // ~ angular distance to the seam
    const seam = 1 - smooth(0.006, 0.02, gap);           // groove
    const trim = smooth(0.03, 0.036, gap) * (1 - smooth(0.05, 0.056, gap)); // thin black trim along the seam
    const f = frames[k1];
    // local panel coords (gnomonic) on the twisted direction
    const dn = x * f.n.x + y * f.n.y + z * f.n.z;
    const lx = (x * f.u.x + y * f.u.y + z * f.u.z) / dn, ly = (x * f.v.x + y * f.v.y + z * f.v.z) / dn;
    // Avanza chevron: a thick "A" stroke with a cut-out bar
    const chev = ly + Math.abs(lx) * 1.55;
    const inA = chev > 0.30 && chev < 0.50 && ly > -0.42;
    const edgeA = ((chev > 0.275 && chev < 0.30) || (chev > 0.50 && chev < 0.525)) && ly > -0.42;
    const bar = false;
    // halftone fade trailing the chevron
    const r2 = Math.hypot(lx, ly - 0.5);
    const hd = hexDist(lx, ly, 0.06), dotR = 0.024 * (1 - smooth(0.15, 0.8, r2));
    const half = hd < dotR && !inA && !edgeA && chev > 0.52;
    // fine speed lines on the other panels
    const lines = !f.red && Math.abs(((lx * 0.8 + ly * 0.6) * 22) % 2) < 0.18 && Math.abs(ly) < 0.45 && Math.abs(lx) < 0.55;
    let r = 244, g = 244, b = 240, ink = 0;
    if (inA) { const sh = 0.82 + 0.18 * smooth(0.3, 0.5, chev); if (f.red) { r = 213 * sh; g = 39 * sh; b = 39 * sh; } else { r = 26; g = 26; b = 28; } ink = 1; }
    else if (edgeA || bar) { r = f.red ? 26 : 213; g = f.red ? 26 : 39; b = f.red ? 28 : 39; ink = 1; }
    else if (half) { r = f.red ? 213 : 40; g = f.red ? 39 : 40; b = f.red ? 39 : 42; ink = 0.6; }
    else if (lines) { r = 190; g = 190; b = 188; ink = 0.3; }
    if (trim > 0.5) { r = 22; g = 22; b = 24; ink = 1; }
    const grain = (hash(px, py) - 0.5) * 6;
    const sh2 = 1 - seam * 0.6;
    const i = (py * W + px) * 4;
    ci.data[i] = clamp((r + grain) * sh2, 0, 255); ci.data[i + 1] = clamp((g + grain) * sh2, 0, 255); ci.data[i + 2] = clamp((b + grain) * sh2, 0, 255); ci.data[i + 3] = 255;
    // relief: domed panels, deep thermo-bonded grooves, micro-hex nubs, slightly raised ink
    const dome = smooth(0.0, 0.25, gap);
    const micro = hexDist(lx, ly, 0.022);
    const nub = 1 - smooth(0.0, 0.009, micro);
    const h = 70 + dome * 120 + nub * 34 + ink * 8 - seam * 70;
    bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = clamp(h, 0, 255); bi.data[i + 3] = 255;
    const rv = 92 - ink * 22 + seam * 120 + nub * 18; ri.data[i] = ri.data[i + 1] = ri.data[i + 2] = clamp(rv, 0, 255); ri.data[i + 3] = 255;
  }
  cctx.putImageData(ci, 0, 0); bctx.putImageData(bi, 0, 0); rctx.putImageData(ri, 0, 0);
  // small prints on the equator
  const print = (fx, fy, size, txt, color) => { cctx.save(); cctx.translate(W * fx, H * fy); cctx.fillStyle = color; cctx.font = `700 ${size}px "Clash Display", Arial, sans-serif`; cctx.textAlign = 'center'; cctx.textBaseline = 'middle'; cctx.fillText(txt, 0, 0); cctx.restore(); };
  print(0.5, 0.5, 30, 'AVANZA', 'rgba(20,20,22,0.92)'); print(0.5, 0.532, 11, 'MATCH  BALL  ·  26/27', 'rgba(20,20,22,0.75)');
  for (const fx of [0, 1]) { print(fx, 0.5, 30, 'AVANZA', 'rgba(20,20,22,0.92)'); print(fx, 0.532, 11, 'CHANGING LIVES THROUGH SPORTS', 'rgba(20,20,22,0.75)'); }
  return { map: tex(col), bumpMap: tex(bmp, false), roughnessMap: tex(rgh, false) };
}

/* --------------------------------------------------------- ground textures */
function courtTextures() {
  const N = 1024, S = 24; // 24 x 24 world units
  const col = canvas(N, N), rgh = canvas(N, N), alp = canvas(N, N);
  const c = col.getContext('2d'), r = rgh.getContext('2d'), a = alp.getContext('2d');
  const ci = c.createImageData(N, N), ri = r.createImageData(N, N), ai = a.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    const g = fbm(x / 60, y / 60, 4), grit = hash(x, y);
    const puddle = smooth(0.50, 0.60, fbm(x / 140 + 3, y / 140 + 7, 5));
    const v = 20 + g * 14 + grit * 10 - puddle * 10;
    ci.data[i] = v; ci.data[i + 1] = v + 1; ci.data[i + 2] = v + 3; ci.data[i + 3] = 255;
    const rv = lerp(150 + grit * 60, 8, puddle); ri.data[i] = ri.data[i + 1] = ri.data[i + 2] = rv; ri.data[i + 3] = 255;
    const av = lerp(255, 120, puddle); ai.data[i] = ai.data[i + 1] = ai.data[i + 2] = av; ai.data[i + 3] = 255;
  }
  c.putImageData(ci, 0, 0); r.putImageData(ri, 0, 0); a.putImageData(ai, 0, 0);
  // court lines (worn white) + Avanza red T-line
  const u = N / S; const L = (x1, y1, x2, y2, w, s) => { c.strokeStyle = s; c.lineWidth = w * u; c.beginPath(); c.moveTo((x1 + S / 2) * u, (y1 + S / 2) * u); c.lineTo((x2 + S / 2) * u, (y2 + S / 2) * u); c.stroke(); };
  c.globalAlpha = 0.85;
  L(-12, 2.2, 12, 2.2, 0.07, '#e9e8e2');    // baseline behind ball
  L(-12, -3.6, 12, -3.6, 0.07, '#e9e8e2');  // service line
  L(-4.2, -12, -4.2, 2.2, 0.07, '#e9e8e2');  // sideline
  L(0.9, -3.6, 0.9, 2.2, 0.07, '#d52727');   // centre line in Avanza red
  c.globalAlpha = 1;
  const t1 = tex(col, true, false), t2 = tex(rgh, false), t3 = tex(alp, false);
  return { map: t1, roughnessMap: t2, alphaMap: t3, size: S };
}
function turfTextures() {
  const N = 1024, S = 30;
  const col = canvas(N, N), rgh = canvas(N, N), alp = canvas(N, N);
  const c = col.getContext('2d'), r = rgh.getContext('2d'), a = alp.getContext('2d');
  const ci = c.createImageData(N, N), ri = r.createImageData(N, N), ai = a.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    const stripe = Math.floor((x / N) * S / 2.5) % 2;
    const blade = hash(x * 3, y), g = fbm(x / 40, y / 40, 3);
    const puddle = smooth(0.56, 0.66, fbm(x / 120 + 11, y / 120 + 2, 5));
    const k = (stripe ? 1.0 : 0.78) * (0.75 + g * 0.4 + blade * 0.25);
    ci.data[i] = 10 * k; ci.data[i + 1] = 34 * k; ci.data[i + 2] = 18 * k; ci.data[i + 3] = 255;
    const rv = lerp(170 + blade * 70, 20, puddle); ri.data[i] = ri.data[i + 1] = ri.data[i + 2] = rv; ri.data[i + 3] = 255;
    const av = lerp(255, 150, puddle); ai.data[i] = ai.data[i + 1] = ai.data[i + 2] = av; ai.data[i + 3] = 255;
  }
  c.putImageData(ci, 0, 0); r.putImageData(ri, 0, 0); a.putImageData(ai, 0, 0);
  const u = N / S; c.strokeStyle = 'rgba(235,235,228,0.8)'; c.lineWidth = 0.12 * u;
  c.beginPath(); c.arc(N / 2 + 3 * u, N / 2 + 1 * u, 9.15 * u * 0.6, 0, TAU); c.stroke();
  c.beginPath(); c.moveTo(N / 2 + 3 * u, 0); c.lineTo(N / 2 + 3 * u, N); c.stroke();
  return { map: tex(col), roughnessMap: tex(rgh, false), alphaMap: tex(alp, false), size: S };
}


/* ------------------------------------------------ felt fuzz (shell fur) */
function addFuzz(ball, radius, light) {
  const layers = 6;
  for (let i = 0; i < layers; i++) {
    const h = (i + 1) / layers;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { h: { value: h }, L: { value: light }, col: { value: new THREE.Color(0xd8ee3a) } },
      vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vWN;
        void main(){ vUv=uv; vWN=normalize(mat3(modelMatrix)*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=-mv.xyz; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform float h; uniform vec3 L; uniform vec3 col; varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vWN;
        float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        void main(){
          vec2 g = vUv*vec2(1400.0, 700.0);
          float n = hs(floor(g)) ;
          float n2 = hs(floor(g*0.37)+3.1);
          float thr = mix(0.35, 0.92, h) - n2*0.12;
          if(n < thr) discard;
          float fres = 1.0 - abs(dot(normalize(vN), normalize(vV)));
          float lam = clamp(dot(normalize(vWN), normalize(L)), 0.0, 1.0);
          vec3 c = col * (0.10 + 0.95*lam) * (0.55 + 0.45*h);
          float a = (0.22 + 0.55*pow(fres, 2.0)) * (1.0 - h*0.55);
          gl_FragColor = vec4(c, a);
          #include <colorspace_fragment>
        }`
    });
    const shell = new THREE.Mesh(new THREE.SphereGeometry(radius * (1 + 0.0045 * (i + 1)), 96, 64), mat);
    shell.renderOrder = 2 + i; ball.add(shell);
  }
}

/* ------------------------------------------------------------ water bits */
function dropletSprite() {
  const c = canvas(64, 64), x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(220,235,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return tex(c);
}
function addDroplets(ball, radius, count, seed = 1) {
  const geo = new THREE.SphereGeometry(1, 16, 10);
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.02, transmission: 1, thickness: 0.4, ior: 1.33, envMapIntensity: 2.2, clearcoat: 1, clearcoatRoughness: 0, transparent: true });
  const inst = new THREE.InstancedMesh(geo, mat, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let rs = seed * 9301;
  const rnd = () => { rs = (rs * 9301 + 49297) % 233280; return rs / 233280; };
  for (let i = 0; i < count; i++) {
    const z = rnd() * 2 - 1, t = rnd() * TAU, rr = Math.sqrt(1 - z * z);
    const n = new THREE.Vector3(rr * Math.cos(t), z, rr * Math.sin(t));
    const size = radius * (0.012 + Math.pow(rnd(), 3) * 0.05);
    p.copy(n).multiplyScalar(radius * 1.004);
    q.setFromUnitVectors(up, n);
    s.set(size, size * 0.42, size * (0.8 + rnd() * 0.5));
    m.compose(p, q, s); inst.setMatrixAt(i, m);
  }
  inst.castShadow = false; ball.add(inst); return inst;
}

class Splash {
  constructor(scene, max = 900, color = 0xdfe9ff) {
    this.max = max; this.i = 0;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3); this.life = new Float32Array(max);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.alpha = new Float32Array(max); g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { map: { value: dropletSprite() }, size: { value: 22 }, color: { value: new THREE.Color(color) } },
      vertexShader: 'attribute float alpha; varying float vA; uniform float size; void main(){ vA=alpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=size*(1.0/-mv.z)*(0.4+alpha); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'uniform sampler2D map; uniform vec3 color; varying float vA; void main(){ vec4 t=texture2D(map,gl_PointCoord); gl_FragColor=vec4(color,t.a*vA*0.9); }'
    });
    this.points = new THREE.Points(g, mat); this.points.frustumCulled = false; scene.add(this.points);
    for (let k = 0; k < max; k++) this.pos[k * 3 + 1] = -99;
  }
  emit(x, y, z, n, spread = 1, dir = null, speed = 1) {
    for (let k = 0; k < n; k++) {
      const j = this.i++ % this.max, a = Math.random() * TAU, sp = (0.6 + Math.random() * 1.6) * speed;
      this.pos[j * 3] = x + (Math.random() - 0.5) * 0.3 * spread; this.pos[j * 3 + 1] = y; this.pos[j * 3 + 2] = z + (Math.random() - 0.5) * 0.3 * spread;
      let vx = Math.cos(a) * sp * spread, vz = Math.sin(a) * sp * spread;
      if (dir) { vx = vx * 0.35 + dir.x * sp * 1.6; vz = vz * 0.35 + dir.z * sp * 1.6; }
      this.vel[j * 3] = vx; this.vel[j * 3 + 1] = (1.4 + Math.random() * 2.6) * speed; this.vel[j * 3 + 2] = vz;
      this.life[j] = 0.6 + Math.random() * 0.8;
    }
  }
  update(dt) {
    for (let j = 0; j < this.max; j++) {
      if (this.life[j] <= 0) { this.alpha[j] = 0; continue; }
      this.life[j] -= dt;
      this.vel[j * 3 + 1] -= 9.8 * dt;
      this.pos[j * 3] += this.vel[j * 3] * dt; this.pos[j * 3 + 1] += this.vel[j * 3 + 1] * dt; this.pos[j * 3 + 2] += this.vel[j * 3 + 2] * dt;
      if (this.pos[j * 3 + 1] < 0.01) { this.pos[j * 3 + 1] = 0.01; this.vel[j * 3 + 1] *= -0.25; this.vel[j * 3] *= 0.5; this.vel[j * 3 + 2] *= 0.5; }
      this.alpha[j] = clamp(this.life[j], 0, 1);
    }
    this.points.geometry.attributes.position.needsUpdate = true; this.points.geometry.attributes.alpha.needsUpdate = true;
  }
}

class Ripples {
  constructor(scene) {
    this.items = []; this.scene = scene;
    this.mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
    this.geo = new THREE.RingGeometry(0.92, 1, 64);
  }
  emit(x, z, strength = 1) {
    for (let k = 0; k < 3; k++) {
      const m = new THREE.Mesh(this.geo, this.mat.clone()); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.012, z);
      m.userData = { t: -k * 0.12, s: strength }; m.scale.setScalar(0.01); this.scene.add(m); this.items.push(m);
    }
  }
  update(dt) {
    this.items = this.items.filter(m => {
      m.userData.t += dt; const t = m.userData.t; if (t < 0) { m.visible = false; return true; }
      m.visible = true; const s = 0.3 + t * 2.6 * m.userData.s; m.scale.setScalar(s); m.material.opacity = clamp(0.45 * (1 - t / 1.2), 0, 1);
      if (t > 1.2) { this.scene.remove(m); m.material.dispose(); return false; } return true;
    });
  }
}

function makeRain(scene, count = 1100, area = 18) {
  const pos = new Float32Array(count * 6), spd = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const x = (Math.random() - 0.5) * area, y = Math.random() * 9, z = (Math.random() - 0.5) * area - 2, l = 0.18 + Math.random() * 0.22;
    pos.set([x, y, z, x + 0.03, y + l, z], i * 6); spd[i] = 9 + Math.random() * 6;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const line = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xbfd0ff, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }));
  line.frustumCulled = false; scene.add(line);
  return {
    line, update(dt, onHit) {
      for (let i = 0; i < count; i++) {
        const o = i * 6; const d = spd[i] * dt; pos[o + 1] -= d; pos[o + 4] -= d; pos[o] -= d * 0.02; pos[o + 3] -= d * 0.02;
        if (pos[o + 1] < 0) { if (onHit && Math.random() < 0.08) onHit(pos[o], pos[o + 2]); const y = 8 + Math.random() * 2; const l = pos[o + 4] - pos[o + 1]; pos[o + 1] = y; pos[o + 4] = y + l; }
      }
      g.attributes.position.needsUpdate = true;
    }
  };
}

/* ------------------------------------------------------------- the stage */
class Stage {
  constructor(canvas, opts) {
    this.canvas = canvas; this.opts = opts;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.maxDpr || 1.75));
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    const s = this.scene = new THREE.Scene();
    s.background = new THREE.Color(0x0a0a0b); s.fog = new THREE.Fog(0x0a0a0b, 9, 26);
    s.environment = studioEnv(r);
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
    // lights
    const key = new THREE.SpotLight(0xfff4e6, 140, 40, 0.55, 0.6, 1.6); key.position.set(-4, 9, 5); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.radius = 6; s.add(key); s.add(key.target); this.key = key;
    const rim = new THREE.PointLight(0xff2a2a, 60, 14, 2); rim.position.set(3.5, 2.6, -3.5); s.add(rim);
    const fill = new THREE.HemisphereLight(0x8aa0c8, 0x120808, 0.35); s.add(fill);
    this.clock = new THREE.Clock(); this.running = false; this.t = 0;
    this.pointer = { x: 0, y: 0, sx: 0, sy: 0 };
    window.addEventListener('pointermove', e => { this.pointer.x = (e.clientX / innerWidth) * 2 - 1; this.pointer.y = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });
    this.resize(); window.addEventListener('resize', () => this.resize());
    this.mirror = new THREE.Group(); this.mirror.scale.y = -1; s.add(this.mirror);
  }
  ground(t, opacity = 1) {
    const mat = new THREE.MeshStandardMaterial({ map: t.map, roughnessMap: t.roughnessMap, roughness: 1, metalness: 0, alphaMap: t.alphaMap, transparent: true, opacity, envMapIntensity: 1.25 });
    const g = new THREE.Mesh(new THREE.PlaneGeometry(t.size, t.size), mat); g.rotation.x = -Math.PI / 2; g.receiveShadow = true; this.scene.add(g); return g;
  }
  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.w = w; this.h = h;
    if (this.onResize) this.onResize(w, h);
    const sh = this.shift || 0, sv = this.shiftY || 0; if (sh || sv) this.camera.setViewOffset(w, h, -w * sh, -h * sv, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }
  start() { if (this.running) return; this.running = true; this.clock.getDelta(); const loop = () => { if (!this.running) return; this.raf = requestAnimationFrame(loop); this.frame(Math.min(this.clock.getDelta(), 0.05)); }; loop(); }
  stop() { this.running = false; cancelAnimationFrame(this.raf); }
  render() { this.renderer.render(this.scene, this.camera); }
}

function makeBall(kind, radius) {
  const g = new THREE.SphereGeometry(radius, 128, 96);
  let mat;
  if (kind === 'tennis') {
    const t = tennisTextures();
    mat = new THREE.MeshPhysicalMaterial({ map: t.map, bumpMap: t.bumpMap, bumpScale: 1.6, roughness: 0.92, metalness: 0, sheen: 1, sheenRoughness: 0.55, sheenColor: new THREE.Color(0xf2ff9a), clearcoat: 0.55, clearcoatMap: t.clearcoatMap, clearcoatRoughness: 0.25, envMapIntensity: 0.9 });
  } else {
    const t = footballTextures();
    mat = new THREE.MeshPhysicalMaterial({ map: t.map, bumpMap: t.bumpMap, bumpScale: 1.4, roughnessMap: t.roughnessMap, roughness: 1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.35, specularIntensity: 0.6 });
  }
  const m = new THREE.Mesh(g, mat); m.castShadow = true; return m;
}

function mirrorOf(stage, obj) { const c = obj.clone(); stage.mirror.add(c); return c; }

/* ---------------------------------------------------------- TENNIS (hero) */
export function tennisHero(canvas, opts = {}) {
  const st = new Stage(canvas, opts); const s = st.scene; const R = 1;
  const court = courtTextures(); st.ground(court, 0.93);
  const ball = makeBall('tennis', R); s.add(ball); addFuzz(ball, R, new THREE.Vector3(-4, 9, 5).normalize()); addDroplets(ball, R, 150, 3);
  const mball = mirrorOf(st, ball);
  const splash = new Splash(s, 1200); const ripples = new Ripples(s); const rain = makeRain(s);
  const q = new THREE.Quaternion(), axis = new THREE.Vector3();
  const roll = (dx, dz) => { const d = Math.hypot(dx, dz); if (d < 1e-6) return; axis.set(dz, 0, -dx).normalize(); q.setFromAxisAngle(axis, d / R); ball.quaternion.premultiply(q); };
  ball.position.set(9, R, 0);
  { // land with the AVANZA print upright and facing camera: q0 = Rz(-9/R) * qFinal
    const qFinal = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, -0.70, 0.04));
    const q0 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -9 / R).multiply(qFinal);
    ball.quaternion.copy(q0); }
  let x = 9, prog = 0, intro = 0, lastSpray = 0;
  st.setProgress = p => { prog = clamp(p, 0, 1); };
  st.onResize = (w, h) => {
    const mobile = w < 760;
    st.camera.fov = mobile ? 40 : 30;
    st.shift = mobile ? 0.04 : 0.24; st.shiftY = mobile ? -0.24 : 0.13;
    st.framing = mobile ? { cx: 0, cy: 0, dist: 12.5 } : { cx: 0, cy: 0.1, dist: 10.2 };
  };
  st.resize();
  st.frame = (dt) => {
    st.t += dt; intro = Math.min(intro + dt / 3.4, 1);
    const p = st.pointer; p.sx = lerp(p.sx, p.x, 0.04); p.sy = lerp(p.sy, p.y, 0.04);
    // target x: roll in, settle with a breathing sway, then roll out with scroll
    const settle = Math.sin(st.t * 0.6) * 0.12 * smooth(0.9, 1, intro);
    const tx = lerp(9, 0, easeOutCubic(intro)) + settle - prog * 7.5;
    const dx = tx - x; x = tx; roll(dx, 0); ball.position.x = x;
    // spray when rolling fast
    const v = Math.abs(dx) / Math.max(dt, 1e-3);
    if (v > 0.6 && st.t - lastSpray > 0.016) { lastSpray = st.t; splash.emit(x + Math.sign(dx) * -0.1, 0.05, 0.35, Math.min(14, v * 2.4) | 0, 0.6, new THREE.Vector3(-Math.sign(dx) * 0.2, 0, 0.6), 0.7); }
    if (intro > 0.995 && Math.random() < dt * 1.2) ripples.emit(x + (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 4 - 1, 0.4);
    mball.position.copy(ball.position); mball.quaternion.copy(ball.quaternion);
    rain.update(dt, (rx, rz) => { if (Math.abs(rz) < 5 && Math.random() < 0.15) splash.emit(rx, 0.02, rz, 2, 0.15, null, 0.35); });
    splash.update(dt); ripples.update(dt);
    const f = st.framing;
    st.camera.position.set(f.cx + p.sx * 0.45, 1.15 + f.cy * 0.2 - p.sy * 0.18 - prog * 0.6, f.dist);
    st.camera.lookAt(f.cx + p.sx * 0.15, 1.0 + f.cy * 0.35 - prog * 0.3, 0);
    st.key.target.position.set(x, 0, 0);
    st.render();
  };
  return st;
}

/* ---------------------------------------------------- FOOTBALL (scrolled) */
export function footballDrop(canvas, opts = {}) {
  const st = new Stage(canvas, opts); const s = st.scene; const R = 1.1;
  s.fog = new THREE.Fog(0x0a0a0b, 10, 30);
  const turf = turfTextures(); st.ground(turf, 0.95);
  const ball = makeBall('football', R); s.add(ball); addDroplets(ball, R, 140, 7);
  const mball = mirrorOf(st, ball);
  const splash = new Splash(s, 1400); const ripples = new Ripples(s); const rain = makeRain(s, 700);
  // precompute a physical bounce path: drop from high, bounce on wet turf, roll towards camera
  const path = []; { let px = -2.4, py = 9, pz = -4, vx = 0.55, vy = 0, vz = 1.15, t = 0; const dt = 1 / 240; const qq = new THREE.Quaternion(); const qa = new THREE.Quaternion(); const ax = new THREE.Vector3(); let bounces = [];
    qq.setFromEuler(new THREE.Euler(0.3, 1.2, 0.1));
    for (let i = 0; i < 240 * 7; i++) {
      vy -= 9.8 * dt; px += vx * dt; py += vy * dt; pz += vz * dt; t += dt;
      if (py < R) { py = R; if (Math.abs(vy) > 0.6) { bounces.push({ t, x: px, z: pz, s: Math.min(1.6, Math.abs(vy) / 6) }); vy = -vy * 0.52; vx *= 0.86; vz *= 0.86; } else vy = 0; }
      if (py <= R + 1e-4) { vx *= (1 - dt * 0.35); vz *= (1 - dt * 0.35); }
      const sp = Math.hypot(vx, vz); ax.set(vz, 0, -vx).normalize(); qa.setFromAxisAngle(ax, sp * dt / R * (py > R + 0.01 ? 1.3 : 1)); qq.premultiply(qa);
      path.push({ t, x: px, y: py, z: pz, q: qq.clone() });
    }
    st.bounces = bounces; }
  const T = path[path.length - 1].t;
  let prog = 0, lastT = 0; st.setProgress = p => { prog = clamp(p, 0, 1); };
  st.onResize = (w) => { const mobile = w < 760; st.camera.fov = mobile ? 46 : 32; st.mobile = mobile; st.shift = mobile ? 0 : 0.2; st.shiftY = mobile ? -0.2 : 0; };
  st.resize();
  st.frame = (dt) => {
    st.t += dt; const p = st.pointer; p.sx = lerp(p.sx, p.x, 0.04); p.sy = lerp(p.sy, p.y, 0.04);
    const tt = clamp(prog * 1.05, 0, 1) * T; const idx = Math.min(path.length - 1, Math.floor(tt / T * (path.length - 1))); const sm = path[idx];
    ball.position.set(sm.x, sm.y, sm.z); ball.quaternion.copy(sm.q);
    if (tt > lastT) for (const b of st.bounces) if (b.t > lastT && b.t <= tt && tt - b.t < 0.25) { splash.emit(b.x, 0.03, b.z, (60 * b.s) | 0, 1.1 * b.s, null, 0.9 + b.s * 0.6); ripples.emit(b.x, b.z, 0.6 + b.s); }
    lastT = tt;
    mball.position.copy(ball.position); mball.quaternion.copy(ball.quaternion);
    rain.update(dt); splash.update(dt); ripples.update(dt);
    const cx = 0;
    st.camera.position.set(cx + p.sx * 0.5 + lerp(-0.4, 0.4, prog) + (st.mobile ? ball.position.x * 0.6 : 0), lerp(2.3, 1.3, prog) - p.sy * 0.2, lerp(9.5, 8.2, prog) + (st.mobile ? 2.5 : 0));
    const lx = st.mobile ? ball.position.x * 0.85 : lerp(-1, 0.6, prog) * 0.4;
    st.camera.lookAt(lx, lerp(2.2, 1.0, prog) + (st.mobile ? (ball.position.y - 1.1) * 0.35 : 0), lerp(-2, 0.5, prog));
    st.key.target.position.copy(ball.position);
    st.render();
  };
  return st;
}
