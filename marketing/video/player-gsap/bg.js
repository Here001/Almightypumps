// Backgrounds for the GSAP player. Every one is a pure function of time (draw(t)), so any frame can be
// drawn in any order. Several are ports of Kokonut UI backgrounds (MIT, kokonutui.com, see
// KOKONUT-LICENSE.txt): paths = Background Paths, halftone = Halftone Background, topo = Topo Background,
// flow = Flow Field, dotfield = Dot Field, caustics = Caustics Background, ink = Ink Background,
// shapes = Shape Hero. Their mouse/physics parts are replaced with scripted motion.

const TAU = Math.PI * 2;

// ---------- helpers ----------
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
function noise3(seed = 7) {
  // Value noise with smooth interpolation (cheap, deterministic).
  const p = new Uint8Array(512); const r = rng(seed);
  const perm = [...Array(256).keys()].sort(() => r() - 0.5);
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  const g = new Float32Array(256).map(() => r() * 2 - 1);
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const lerp = (a, b, t) => a + (b - a) * t;
  return (x, y, z = 0) => {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
    const xf = x - X, yf = y - Y, zf = z - Z;
    const u = fade(xf), v = fade(yf), w = fade(zf);
    const h = (i, j, k) => g[p[p[p[(X + i) & 255] + ((Y + j) & 255)] + ((Z + k) & 255)]];
    return lerp(
      lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v),
      lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v), w);
  };
}
export function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function rgb01(hex) { const n = parseInt(hex.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function base(ctx, W, H, top = "#0E1016", bottom = "#07080C") {
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, top); g.addColorStop(1, bottom);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}
function glow(ctx, x, y, r, col, a) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, hexA(col, a)); g.addColorStop(1, hexA(col, 0));
  ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
}
function vignette(ctx, W, H, a = 0.55) {
  const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.hypot(W, H) * 0.6);
  g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, `rgba(0,0,0,${a})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}

// ---------- 2D backgrounds ----------
const B2 = {};

// Kokonut "Background Paths": a twisting ribbon of lines in three depth layers.
B2.paths = (ctx, W, H, [a, b]) => {
  const LAYERS = [{ width: 1, opacity: 0.2, phase: 0.6, pace: 0.7 }, { width: 1.4, opacity: 0.34, phase: 0.3, pace: 0.85 }, { width: 1.9, opacity: 0.55, phase: 0, pace: 1 }];
  const SAMPLES = 64, OVER = 0.06, count = 60, slope = Math.tan((-14 * Math.PI) / 180);
  const s = W / 1080;
  return (T) => {
    base(ctx, W, H); glow(ctx, W * 0.2, H * 0.3, W * 0.9, b, 0.18); glow(ctx, W * 0.9, H * 0.75, W * 0.8, a, 0.16);
    const band = Math.min(H, W * 1.1); const per = Math.round(count / 3);
    ctx.lineCap = "round";
    LAYERS.forEach((L, li) => {
      ctx.lineWidth = L.width * 1.6 * s;
      for (let i = 0; i < per; i++) {
        const sv = i / (per - 1) - 0.5; const t = (T + 40) * L.pace;
        const drawn = smooth(0, 1, (T - i * 0.03) / 1.4);
        if (drawn <= 0) continue;
        ctx.globalAlpha = L.opacity * (0.45 + 0.55 * (1 - Math.abs(sv) * 2));
        ctx.strokeStyle = i % 5 === 0 ? a : "#F4F2EE";
        ctx.beginPath();
        const last = Math.ceil(SAMPLES * drawn);
        for (let k = 0; k <= last; k++) {
          const u = -OVER + (k / SAMPLES) * (1 + OVER * 2); const x = u * W;
          const center = H * 0.5 + slope * (x - W / 2) + band * 0.1 * Math.sin(TAU * (0.75 * u + 0.1) + L.phase + t * 0.35);
          const turn = 0.22 + 0.09 * Math.sin(t * 0.21 + L.phase);
          const breathe = 0.3 * Math.sin(t * 0.5 + sv * 4 + L.phase);
          const twist = Math.cos(Math.PI * (u - turn) + sv * (0.6 + breathe) + L.phase);
          const y = center + sv * band * twist;
          k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.stroke();
      }
    });
    ctx.globalAlpha = 1; vignette(ctx, W, H, 0.5);
  };
};

// Kokonut "Dot Field": a grid of dots drifting in a noise current, with shock rings rolling through.
B2.dotfield = (ctx, W, H, [a, b]) => {
  const n = noise3(11); const sp = W / 34; const shocks = [0.4, 3.2, 6.4, 9.6, 12.8, 16];
  return (T) => {
    base(ctx, W, H, "#0B0D12", "#050608");
    for (let y = sp / 2; y < H + sp; y += sp) for (let x = sp / 2; x < W + sp; x += sp) {
      let dx = n(x / 240, y / 240, T * 0.15) * sp * 0.9, dy = n(x / 240 + 9, y / 240, T * 0.15) * sp * 0.9, push = 0;
      for (const s0 of shocks) {
        const age = T - s0; if (age < 0 || age > 2.2) continue;
        const cx = W * 0.5, cy = H * 0.5, d = Math.hypot(x - cx, y - cy), r = age * W * 0.75;
        const k = Math.exp(-((d - r) ** 2) / (W * 0.03) ** 2) * (1 - age / 2.2);
        dx += ((x - cx) / (d || 1)) * k * sp * 0.8; dy += ((y - cy) / (d || 1)) * k * sp * 0.8; push = Math.max(push, k);
      }
      const tone = 0.5 + 0.5 * n(x / 400, y / 400, T * 0.07);
      ctx.fillStyle = push > 0.2 ? a : tone > 0.62 ? b : "#F4F2EE";
      ctx.globalAlpha = 0.12 + tone * 0.35 + push * 0.6;
      ctx.beginPath(); ctx.arc(x + dx, y + dy, sp * (0.08 + tone * 0.1 + push * 0.12), 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1; vignette(ctx, W, H, 0.6);
  };
};

// Kokonut "Halftone Background": a lit sphere printed as a rotated dot screen; the sun circles it.
B2.halftone = (ctx, W, H, [a, b]) => {
  const cell = W / 62, ang = Math.PI / 4, c = Math.cos(ang), s = Math.sin(ang);
  const reach = Math.hypot(W, H) / 2 + cell, N = Math.ceil(reach / cell);
  return (T) => {
    base(ctx, W, H, "#0D0F15", "#08090D");
    const r = Math.min(W * 0.46, H * 0.3), cx = W * 0.62 + Math.sin(T * 0.3) * W * 0.05, cy = H * 0.42;
    const sa = T * 0.6, sun = [Math.cos(sa) * -0.6, -0.55 + Math.sin(sa) * 0.2, 0.6];
    const sh = { x: cx + r * 0.35, y: cy + r * 1.05, rx: r * 1.15, ry: r * 0.24 };
    const intro = smooth(0, 1.2, T);
    ctx.fillStyle = hexA(a, 0.42); ctx.beginPath();
    const ink = [];
    for (let j = -N; j <= N; j++) for (let i = -N; i <= N; i++) {
      const x = W / 2 + (i * c - j * s) * cell, y = H / 2 + (i * s + j * c) * cell;
      if (x < -cell || y < -cell || x > W + cell || y > H + cell) continue;
      const nx = (x - cx) / r, ny = (y - cy) / r, d2 = nx * nx + ny * ny; let v = 0.03;
      if (d2 < 1) { const nz = Math.sqrt(1 - d2); v = Math.max(0.03, 0.1 + 0.9 * Math.max(0, nx * sun[0] + ny * sun[1] + nz * sun[2])); }
      else { const sx = (x - sh.x) / sh.rx, sy = (y - sh.y) / sh.ry, q = 1 - Math.sqrt(sx * sx + sy * sy); if (q > 0) ink.push([x, y, 0.5 * q * q]); }
      const rr = cell * 0.59 * Math.sqrt(v) * intro; if (rr > 0.3) { ctx.moveTo(x + rr, y); ctx.arc(x, y, rr, 0, TAU); }
    }
    ctx.fill();
    ctx.fillStyle = hexA(b, 0.7); ctx.beginPath();
    for (const [x, y, v] of ink) { const rr = cell * 0.59 * Math.sqrt(v) * intro; ctx.moveTo(x + rr, y); ctx.arc(x, y, rr, 0, TAU); }
    ctx.fill(); vignette(ctx, W, H, 0.65);
  };
};

// Kokonut "Topo Background": contour lines of a slowly moving terrain, every fifth line heavier.
B2.topo = (ctx, W, H, [a, b]) => {
  const n = noise3(5); const cell = W / 70; const cols = Math.ceil(W / cell) + 1, rows = Math.ceil(H / cell) + 1;
  const f = new Float32Array(cols * rows);
  return (T) => {
    base(ctx, W, H, "#0C0E12", "#07080B");
    const hill = [W * (0.5 + 0.25 * Math.sin(T * 0.4)), H * (0.45 + 0.15 * Math.cos(T * 0.3))];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = i * cell, y = j * cell;
      f[j * cols + i] = n(x / 360, y / 360, T * 0.05) * 1.2 + 0.5 * n(x / 150, y / 150, 3 + T * 0.04) + 0.5 * Math.exp(-((x - hill[0]) ** 2 + (y - hill[1]) ** 2) / (W * 0.25) ** 2);
    }
    const levels = 26;
    for (let L = 0; L < levels; L++) {
      const iso = -0.9 + (L / levels) * 2.2; const major = L % 5 === 0;
      ctx.strokeStyle = major ? hexA(a, 0.75) : hexA("#F4F2EE", 0.16); ctx.lineWidth = (major ? 2.4 : 1.2) * (W / 1080);
      ctx.beginPath();
      for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
        const v0 = f[j * cols + i], v1 = f[j * cols + i + 1], v2 = f[(j + 1) * cols + i + 1], v3 = f[(j + 1) * cols + i];
        const idx = (v0 > iso) | ((v1 > iso) << 1) | ((v2 > iso) << 2) | ((v3 > iso) << 3);
        if (idx === 0 || idx === 15) continue;
        const x = i * cell, y = j * cell, lp = (p, q) => (iso - p) / (q - p);
        const e = [[x + cell * lp(v0, v1), y], [x + cell, y + cell * lp(v1, v2)], [x + cell * lp(v3, v2), y + cell], [x, y + cell * lp(v0, v3)]];
        const segs = { 1: [3, 0], 2: [0, 1], 3: [3, 1], 4: [1, 2], 5: [3, 2, 0, 1], 6: [0, 2], 7: [3, 2], 8: [2, 3], 9: [0, 2], 10: [0, 3, 1, 2], 11: [1, 2], 12: [1, 3], 13: [0, 1], 14: [0, 3] }[idx];
        for (let k = 0; k < segs.length; k += 2) { ctx.moveTo(...e[segs[k]]); ctx.lineTo(...e[segs[k + 1]]); }
      }
      ctx.stroke();
    }
    glow(ctx, hill[0], hill[1], W * 0.5, b, 0.12); vignette(ctx, W, H, 0.6);
  };
};

// Kokonut "Flow Field": wind streamlines following a curl of noise, with a gust sweeping through.
B2.flow = (ctx, W, H, [a, b]) => {
  const n = noise3(23); const r = rng(5); const seeds = Array.from({ length: 900 }, () => [r() * W * 1.2 - W * 0.1, r() * H, r()]);
  return (T) => {
    base(ctx, W, H, "#0A0C11", "#06070A");
    ctx.lineCap = "round";
    const buckets = [[], [], [], []];
    for (const [sx, sy, sp] of seeds) {
      let x = ((sx + T * 90 * (0.6 + sp)) % (W * 1.2)) - W * 0.1, y = sy; const pts = [[x, y]];
      for (let k = 0; k < 14; k++) {
        const ang = n(x / 340, y / 340, T * 0.1) * 2.3;
        const gust = Math.exp(-(((x - ((T * 0.62 * 1000) % (W * 2.5)) + W * 0.3) / (W * 0.15)) ** 2));
        x += Math.cos(ang) * 9 * (W / 1080) * (1 + gust * 2); y += Math.sin(ang) * 9 * (W / 1080);
        pts.push([x, y]);
      }
      buckets[Math.min(3, Math.floor(sp * 4))].push(pts);
    }
    buckets.forEach((list, bi) => {
      ctx.strokeStyle = bi === 3 ? hexA(a, 0.8) : bi === 2 ? hexA(b, 0.5) : hexA("#F4F2EE", 0.12 + bi * 0.08);
      ctx.lineWidth = (1 + bi * 0.6) * (W / 1080); ctx.beginPath();
      for (const pts of list) { ctx.moveTo(...pts[0]); for (const p of pts) ctx.lineTo(...p); }
      ctx.stroke();
    });
    vignette(ctx, W, H, 0.6);
  };
};

// Kokonut "Shape Hero": big soft shapes drop in, bounce and settle, then drift.
B2.shapes = (ctx, W, H, [a, b]) => {
  const u = W / 100;
  const shapes = [
    { k: "pill", x: 22, y: 0.78, w: 52, h: 15, rot: -0.35, col: a, t0: 0.1 },
    { k: "circle", x: 74, y: 0.74, w: 26, h: 26, rot: 0, col: "#F4F2EE", t0: 0.35 },
    { k: "tri", x: 40, y: 0.62, w: 30, h: 26, rot: 0.25, col: b, t0: 0.6 },
    { k: "pill", x: 72, y: 0.56, w: 40, h: 12, rot: 0.5, col: "#2A2E3A", t0: 0.8 },
    { k: "arch", x: 18, y: 0.6, w: 24, h: 24, rot: 0, col: "#FFB088", t0: 1.0 },
    { k: "circle", x: 50, y: 0.86, w: 14, h: 14, rot: 0, col: b, t0: 1.2 },
  ];
  const bounce = (p) => { // analytic bounce ease 0..1
    const n1 = 7.5625, d1 = 2.75;
    if (p < 1 / d1) return n1 * p * p; if (p < 2 / d1) return n1 * (p -= 1.5 / d1) * p + 0.75;
    if (p < 2.5 / d1) return n1 * (p -= 2.25 / d1) * p + 0.9375; return n1 * (p -= 2.625 / d1) * p + 0.984375;
  };
  return (T) => {
    base(ctx, W, H, "#101218", "#0A0B0F");
    for (const s of shapes) {
      const p = Math.min(1, Math.max(0, (T - s.t0) / 1.1)); const fall = bounce(p);
      const restY = s.y * H, y = -H * 0.2 + (restY + H * 0.2) * fall + Math.sin(T * 0.8 + s.x) * u * 0.6 * p;
      const x = s.x * u + Math.sin(T * 0.5 + s.t0 * 3) * u * 0.8;
      ctx.save(); ctx.translate(x, y); ctx.rotate(s.rot * fall + Math.sin(T * 0.4 + s.x) * 0.05);
      ctx.shadowColor = "rgba(0,0,0,.5)"; ctx.shadowBlur = u * 4; ctx.shadowOffsetY = u * 1.5;
      const gr = ctx.createLinearGradient(0, -s.h * u / 2, 0, s.h * u / 2); gr.addColorStop(0, s.col); gr.addColorStop(1, hexA(s.col.length === 7 ? s.col : "#FF5A1F", 0.75));
      ctx.fillStyle = gr; ctx.beginPath();
      const w = s.w * u, h = s.h * u;
      if (s.k === "pill") ctx.roundRect(-w / 2, -h / 2, w, h, h / 2);
      else if (s.k === "circle") ctx.arc(0, 0, w / 2, 0, TAU);
      else if (s.k === "tri") { ctx.moveTo(0, -h / 2); ctx.lineTo(w / 2, h / 2); ctx.lineTo(-w / 2, h / 2); ctx.closePath(); }
      else { ctx.moveTo(-w / 2, h / 2); ctx.lineTo(-w / 2, 0); ctx.arc(0, 0, w / 2, Math.PI, 0); ctx.lineTo(w / 2, h / 2); ctx.closePath(); }
      ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = "rgba(10,11,15,.55)"; ctx.fillRect(0, 0, W, H); vignette(ctx, W, H, 0.5);
  };
};

// Synthwave floor: a perspective grid rushing towards the camera under a glowing horizon.
B2.grid = (ctx, W, H, [a, b]) => (T) => {
  base(ctx, W, H, "#0B0A14", "#050509");
  const hy = H * 0.58; glow(ctx, W / 2, hy, W * 0.9, a, 0.35); glow(ctx, W / 2, hy * 0.6, W * 0.7, b, 0.18);
  ctx.strokeStyle = hexA(a, 0.55); ctx.lineWidth = 2 * (W / 1080); ctx.beginPath();
  for (let i = -24; i <= 24; i++) { ctx.moveTo(W / 2 + i * W * 0.02, hy); ctx.lineTo(W / 2 + i * W * 0.42, H); }
  for (let k = 0; k < 22; k++) { const z = ((k + (T * 1.6) % 1) / 22); const y = hy + (H - hy) * z * z; ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();
  ctx.strokeStyle = hexA(b, 0.25); ctx.beginPath();
  for (let k = 0; k < 14; k++) { const z = ((k + (T * 0.8) % 1) / 14); const y = hy - hy * z * z * 0.9; ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();
  const fade = ctx.createLinearGradient(0, hy - H * 0.05, 0, hy + H * 0.08); fade.addColorStop(0, "rgba(5,5,9,0)"); fade.addColorStop(0.5, "rgba(5,5,9,.65)"); fade.addColorStop(1, "rgba(5,5,9,0)");
  ctx.fillStyle = fade; ctx.fillRect(0, hy - H * 0.05, W, H * 0.13); vignette(ctx, W, H, 0.55);
};

// Stage beams sweeping up from below through haze.
B2.beams = (ctx, W, H, [a, b]) => (T) => {
  base(ctx, W, H, "#08090E", "#0E0F15");
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 7; i++) {
    const ox = W * (0.05 + i * 0.15), ang = -Math.PI / 2 + Math.sin(T * 0.6 + i * 1.3) * 0.38;
    const len = H * 1.2, spread = 0.07;
    const g = ctx.createLinearGradient(ox, H, ox + Math.cos(ang) * len, H + Math.sin(ang) * len);
    const col = i % 2 ? a : b; g.addColorStop(0, hexA(col, 0.32)); g.addColorStop(1, hexA(col, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(ox, H * 1.02);
    ctx.lineTo(ox + Math.cos(ang - spread) * len, H + Math.sin(ang - spread) * len); ctx.lineTo(ox + Math.cos(ang + spread) * len, H + Math.sin(ang + spread) * len); ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
  const r = rng(9); ctx.fillStyle = "rgba(244,242,238,.5)";
  for (let i = 0; i < 160; i++) { const x = r() * W, y = (r() * H - T * 30 * (0.3 + r())) % H; ctx.globalAlpha = r() * 0.5; ctx.fillRect(x, (y + H) % H, 2.2, 2.2); }
  ctx.globalAlpha = 1; vignette(ctx, W, H, 0.6);
};

// Radar ripples: rings spread from two sources and interfere.
B2.ripples = (ctx, W, H, [a, b]) => (T) => {
  base(ctx, W, H, "#0A0D12", "#06070A");
  const src = [[W * 0.5, H * 0.46, a], [W * 0.15, H * 0.85, b]];
  for (const [x, y, col] of src) {
    for (let k = 0; k < 14; k++) {
      const r = ((k / 14 + T * 0.12) % 1) * Math.hypot(W, H) * 0.8;
      ctx.strokeStyle = hexA(col, 0.5 * (1 - r / (Math.hypot(W, H) * 0.8))); ctx.lineWidth = 2.5 * (W / 1080);
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    }
  }
  const sweep = T * 1.4; const g = ctx.createConicGradient ? ctx.createConicGradient(sweep, W * 0.5, H * 0.46) : null;
  if (g) { g.addColorStop(0, hexA(a, 0.28)); g.addColorStop(0.12, hexA(a, 0)); g.addColorStop(1, hexA(a, 0)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  glow(ctx, W * 0.5, H * 0.46, W * 0.15, a, 0.5); vignette(ctx, W, H, 0.6);
};

// Hyperspace: stars streak outward from the centre.
B2.warp = (ctx, W, H, [a, b]) => {
  const r = rng(77); const stars = Array.from({ length: 700 }, () => [r() * TAU, r(), r()]);
  return (T) => {
    base(ctx, W, H, "#06070B", "#06070B"); glow(ctx, W / 2, H / 2, W * 0.6, b, 0.25);
    ctx.lineCap = "round";
    for (const [ang, z0, c] of stars) {
      const z = (z0 + T * 0.35) % 1, d = Math.pow(z, 2.4) * Math.hypot(W, H) * 0.7, len = d * 0.18 + 2;
      ctx.strokeStyle = c > 0.85 ? a : c > 0.7 ? b : "#F4F2EE"; ctx.globalAlpha = Math.min(1, z * 1.6); ctx.lineWidth = (0.8 + z * 3) * (W / 1080);
      ctx.beginPath(); ctx.moveTo(W / 2 + Math.cos(ang) * d, H / 2 + Math.sin(ang) * d); ctx.lineTo(W / 2 + Math.cos(ang) * (d + len), H / 2 + Math.sin(ang) * (d + len)); ctx.stroke();
    }
    ctx.globalAlpha = 1; vignette(ctx, W, H, 0.45);
  };
};

// Isometric cubes rising and falling like a city of data.
B2.cubes = (ctx, W, H, [a, b]) => {
  const n = noise3(3); const s = W / 16;
  return (T) => {
    base(ctx, W, H, "#0C0E14", "#07080B");
    const cos = Math.cos(Math.PI / 6), sin = Math.sin(Math.PI / 6);
    for (let j = -4; j < 44; j++) for (let i = 22; i >= -22; i--) {
      const x = W / 2 + (i - j) * s * cos, yb = H * 0.12 + (i + j) * s * sin;
      if (x < -s || x > W + s || yb < -s * 3 || yb > H + s * 3) continue;
      const h = (0.5 + 0.5 * n(i * 0.25, j * 0.25, T * 0.35)) * s * 2.2, y = yb - h;
      const hot = n(i * 0.5 + 9, j * 0.5, T * 0.3) > 0.42;
      const top = hot ? a : "#2A2F3D", left = hot ? "#B83C10" : "#161922", right = hot ? "#E04A16" : "#1F2330";
      ctx.fillStyle = left; ctx.beginPath(); ctx.moveTo(x - s * cos, y); ctx.lineTo(x, y + s * sin); ctx.lineTo(x, yb + s * sin + h); ctx.lineTo(x - s * cos, yb + h); ctx.fill();
      ctx.fillStyle = right; ctx.beginPath(); ctx.moveTo(x + s * cos, y); ctx.lineTo(x, y + s * sin); ctx.lineTo(x, yb + s * sin + h); ctx.lineTo(x + s * cos, yb + h); ctx.fill();
      ctx.fillStyle = top; ctx.beginPath(); ctx.moveTo(x, y - s * sin); ctx.lineTo(x + s * cos, y); ctx.lineTo(x, y + s * sin); ctx.lineTo(x - s * cos, y); ctx.fill();
    }
    ctx.fillStyle = "rgba(8,9,13,.45)"; ctx.fillRect(0, 0, W, H); glow(ctx, W * 0.5, H * 0.1, W, b, 0.12); vignette(ctx, W, H, 0.6);
  };
};

// Blueprint: a drafting grid with construction lines and circles drawing themselves.
B2.blueprint = (ctx, W, H, [a, b]) => {
  const r = rng(31); const items = Array.from({ length: 18 }, (_, i) => ({ k: r() > 0.5 ? "c" : "l", x: r() * W, y: r() * H, s: (0.1 + r() * 0.35) * W, t0: i * 0.5, a: r() * TAU }));
  return (T) => {
    base(ctx, W, H, "#0B1424", "#081020");
    const g = W / 27; ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(160,200,255,.08)"; ctx.beginPath();
    for (let x = (T * 6) % g; x < W; x += g) { ctx.moveTo(x, 0); ctx.lineTo(x, H); } for (let y = (T * 6) % g; y < H; y += g) { ctx.moveTo(0, y); ctx.lineTo(W, y); } ctx.stroke();
    ctx.strokeStyle = "rgba(160,200,255,.18)"; ctx.beginPath();
    for (let x = (T * 6) % (g * 5); x < W; x += g * 5) { ctx.moveTo(x, 0); ctx.lineTo(x, H); } for (let y = (T * 6) % (g * 5); y < H; y += g * 5) { ctx.moveTo(0, y); ctx.lineTo(W, y); } ctx.stroke();
    ctx.lineWidth = 2 * (W / 1080);
    for (const it of items) {
      const p = smooth(it.t0 % 8, it.t0 % 8 + 1.6, T % 9); if (p <= 0) continue;
      ctx.strokeStyle = it.k === "c" ? hexA(a, 0.55) : "rgba(200,225,255,.4)"; ctx.beginPath();
      if (it.k === "c") ctx.arc(it.x, it.y, it.s * 0.5, it.a, it.a + TAU * p);
      else { ctx.moveTo(it.x, it.y); ctx.lineTo(it.x + Math.cos(it.a) * it.s * 2 * p, it.y + Math.sin(it.a) * it.s * 2 * p); }
      ctx.stroke();
    }
    vignette(ctx, W, H, 0.55);
  };
};

// Bokeh: soft out-of-focus lights drifting upward.
B2.bokeh = (ctx, W, H, [a, b]) => {
  const r = rng(41); const dots = Array.from({ length: 46 }, () => ({ x: r(), y: r(), s: 0.03 + r() * 0.12, c: r(), sp: 0.02 + r() * 0.05, ph: r() * TAU }));
  return (T) => {
    base(ctx, W, H, "#0E0F16", "#09090E"); ctx.globalCompositeOperation = "lighter";
    for (const d of dots) {
      const x = (d.x + Math.sin(T * 0.3 + d.ph) * 0.03) * W, y = (((d.y - T * d.sp) % 1) + 1) % 1 * H * 1.2 - H * 0.1, rr = d.s * W;
      glow(ctx, x, y, rr, d.c > 0.6 ? a : d.c > 0.3 ? b : "#F4F2EE", 0.12 + 0.1 * Math.sin(T + d.ph) ** 2);
    }
    ctx.globalCompositeOperation = "source-over"; vignette(ctx, W, H, 0.5);
  };
};

// Hex shield grid with pulses running along it.
B2.hexgrid = (ctx, W, H, [a, b]) => {
  const R = W / 22; const h = Math.sqrt(3) * R;
  return (T) => {
    base(ctx, W, H, "#080B10", "#05070A");
    for (let row = -1; row * h * 0.5 < H + h; row++) for (let col = -1; col * R * 3 < W + R * 3; col++) {
      const cx = col * R * 3 + (row % 2 ? R * 1.5 : 0), cy = row * h * 0.5;
      const d = Math.hypot(cx - W / 2, cy - H * 0.45); const pulse = Math.exp(-(((d - ((T * W * 0.35) % (W * 1.4))) / (W * 0.08)) ** 2));
      ctx.strokeStyle = pulse > 0.1 ? hexA(a, 0.25 + pulse * 0.7) : hexA(b, 0.14); ctx.lineWidth = (1 + pulse * 2) * (W / 1080);
      ctx.beginPath(); for (let k = 0; k < 6; k++) { const an = (k / 6) * TAU; const px = cx + Math.cos(an) * R * 0.92, py = cy + Math.sin(an) * R * 0.92; k ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); ctx.stroke();
      if (pulse > 0.4) { ctx.fillStyle = hexA(a, pulse * 0.15); ctx.fill(); }
    }
    glow(ctx, W / 2, H * 0.45, W * 0.6, b, 0.15); vignette(ctx, W, H, 0.65);
  };
};

// Constellation: drifting points joined when close.
B2.constellation = (ctx, W, H, [a, b]) => {
  const r = rng(13); const pts = Array.from({ length: 110 }, () => ({ x: r(), y: r(), vx: (r() - 0.5) * 0.04, vy: (r() - 0.5) * 0.04, c: r() }));
  return (T) => {
    base(ctx, W, H, "#0A0B12", "#06060A"); glow(ctx, W * 0.3, H * 0.25, W * 0.8, b, 0.16); glow(ctx, W * 0.8, H * 0.8, W * 0.7, a, 0.14);
    const P = pts.map((p) => [(((p.x + p.vx * T) % 1) + 1) % 1 * W, (((p.y + p.vy * T) % 1) + 1) % 1 * H, p.c]);
    const lim = W * 0.17; ctx.lineWidth = 1.4 * (W / 1080);
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const d = Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]); if (d > lim) continue;
      ctx.strokeStyle = hexA(P[i][2] > 0.8 ? a : "#F4F2EE", (1 - d / lim) * 0.3); ctx.beginPath(); ctx.moveTo(P[i][0], P[i][1]); ctx.lineTo(P[j][0], P[j][1]); ctx.stroke();
    }
    for (const [x, y, c] of P) { ctx.fillStyle = c > 0.8 ? a : c > 0.6 ? b : "#F4F2EE"; ctx.beginPath(); ctx.arc(x, y, (2 + c * 3) * (W / 1080), 0, TAU); ctx.fill(); }
    vignette(ctx, W, H, 0.5);
  };
};

// Split-flap departure board of tiles flipping in waves.
B2.flapboard = (ctx, W, H, [a, b]) => {
  const cw = W / 14, ch = cw * 1.35; const glyphs = "AP₦$0123456789★✓→".split(""); const r = rng(8); const seed = Array.from({ length: 400 }, () => r());
  return (T) => {
    base(ctx, W, H, "#0B0C10", "#060709");
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = `600 ${cw * 0.55}px Geist`;
    let k = 0;
    for (let y = 0; y < H + ch; y += ch * 1.08) for (let x = 0; x < W; x += cw * 1.06) {
      const sd = seed[k++ % seed.length]; const wave = (T * 1.2 - (x + y) / W * 1.5 + sd * 0.3);
      const idx = Math.floor(wave + sd * 20); const flip = wave % 1;
      ctx.fillStyle = "#14161D"; ctx.beginPath(); ctx.roundRect(x, y, cw, ch, cw * 0.1); ctx.fill();
      const sq = flip < 0.15 ? Math.abs(Math.cos((flip / 0.15) * Math.PI)) : 1;
      ctx.save(); ctx.translate(x + cw / 2, y + ch / 2); ctx.scale(1, sq);
      ctx.fillStyle = sd > 0.93 ? a : sd > 0.85 ? b : "rgba(244,242,238,.32)"; ctx.fillText(glyphs[Math.abs(idx) % glyphs.length], 0, 0); ctx.restore();
      ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.fillRect(x, y + ch / 2 - 1, cw, 2);
    }
    ctx.fillStyle = "rgba(6,7,9,.5)"; ctx.fillRect(0, 0, W, H); vignette(ctx, W, H, 0.7);
  };
};

// ---------- WebGL backgrounds ----------
const HEAD = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform vec2 uRes; uniform float uTime; uniform vec3 uA; uniform vec3 uB;
const float TAU = 6.28318530718;
vec2 hash(vec2 p){ p = vec2(dot(p, vec2(127.1,311.7)), dot(p, vec2(269.5,183.3))); return fract(sin(p)*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); float a=hash(i).x,b=hash(i+vec2(1,0)).x,c=hash(i+vec2(0,1)).x,d=hash(i+vec2(1,1)).x; return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*n2(p); p=p*2.03+17.1; a*=.5; } return v; }
vec3 BG = vec3(0.055,0.063,0.086);
`;
const GL = {};
// Kokonut "Caustics Background": the bright web of light on a pool floor, plus ripples from drops.
GL.caustics = HEAD + `
float caustic(vec2 p, float t){
  vec2 q=p; p += .34*vec2(sin(p.y*1.3+t*.9), cos(p.x*1.1-t*.7)); p += .12*vec2(sin(p.y*3.1-t), cos(p.x*2.7+t*1.2));
  vec2 n=floor(p), f=fract(p); float f1=8., f2=8.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g=vec2(float(i),float(j)); vec2 o2=.5+.42*sin(t+TAU*hash(n+g)); vec2 r=g+o2-f; float d=dot(r,r); if(d<f1){f2=f1;f1=d;} else if(d<f2) f2=d; }
  float e=sqrt(f2)-sqrt(f1); float line=pow(1.-smoothstep(0.,.14,e),2.); float halo=1.-smoothstep(0.,.32,e);
  float glint=.6+.4*sin(q.x*.55+t*.6)*cos(q.y*.45-t*.5); return (line*.85+halo*.18)*glint; }
void main(){
  vec2 px = vec2(vUv.x, 1.-vUv.y)*uRes; vec2 bend=vec2(0.); float focus=0.;
  for(int k=0;k<4;k++){ float t0=float(k)*3.7+.5; float age=mod(uTime-t0, 14.8); vec2 c=uRes*vec2(.3+.4*fract(float(k)*.618), .3+.4*fract(float(k)*.381));
    vec2 d=px-c; float dist=length(d); float x=dist-age*uRes.x*.22; float env=exp(-age*.8)*exp(-x*x/(uRes.x*2.4))/(1.+dist*.002);
    bend += d/max(dist,1.)*sin(x*.085*1080./uRes.x)*env*26.; focus += cos(x*.085)*env; }
  vec2 uv=(px+bend)/(uRes.x/7.); float t=uTime*.5; float c=caustic(uv,t); c=max(c, caustic(uv*1.9+7.3, t*.8+3.)*.22);
  c=clamp(c*(1.+focus*1.2)+focus*.4,0.,1.);
  vec3 water = mix(vec3(.02,.05,.08), uB*.3, .5); vec3 col = mix(water, mix(vec3(.75,.9,.95), uA, .2), c*.55);
  col *= 1.-.45*length(vUv-.5); o=vec4(col,1.); }`;
// Kokonut "Ink Background": ink clouds swirling in water (domain-warped noise instead of a fluid solver).
GL.ink = HEAD + `
void main(){
  vec2 p = vUv*vec2(uRes.x/uRes.y,1.)*3.; float t=uTime*.18;
  vec2 q = vec2(fbm(p+t), fbm(p+vec2(5.2,1.3)-t)); vec2 r = vec2(fbm(p+4.*q+vec2(1.7,9.2)+t*1.4), fbm(p+4.*q+vec2(8.3,2.8)-t));
  float f = fbm(p+4.*r);
  vec3 col = mix(BG, uB*.8, smoothstep(.35,.85,f)); col = mix(col, uA, smoothstep(.62,.95,f*length(r)*1.2)*.9);
  col = mix(col, vec3(.95,.93,.9), smoothstep(.85,1.1,f)*.25);
  col *= 1.-.5*length(vUv-.5); o = vec4(col*.9,1.); }`;
// Aurora mesh gradient: big soft colour fields folding across the sky.
GL.mesh = HEAD + `
void main(){
  vec2 p=vUv; float t=uTime*.25; vec3 col=BG;
  for(int i=0;i<4;i++){ float fi=float(i); vec2 c=vec2(.5+.38*sin(t*(1.+fi*.3)+fi*2.1), .5+.38*cos(t*(.8+fi*.2)+fi*1.3));
    float d=length((p-c)*vec2(uRes.x/uRes.y,1.)); vec3 k = i==0?uA: i==1?uB: i==2?mix(uA,uB,.5): vec3(.12,.1,.3); col += k*exp(-d*d*6.)*.3; }
  float band = sin((p.y + .15*sin(p.x*6.+uTime*.7))*24.)*.5+.5; col += uA*pow(band, 30.)*.04;
  col *= 1.-.5*length(vUv-.5); o=vec4(col,1.); }`;
// Liquid metaballs: glossy blobs merging and splitting.
GL.metaballs = HEAD + `
void main(){
  vec2 p=(vUv-.5)*vec2(uRes.x/uRes.y,1.); float t=uTime*.6; float f=0.;
  for(int i=0;i<7;i++){ float fi=float(i); vec2 c=vec2(.32*sin(t*(.7+fi*.13)+fi*1.7), .42*cos(t*(.5+fi*.11)+fi*2.3)); f += .0055/dot(p-c,p-c); }
  float m=smoothstep(.95,1.05,f); float rim=smoothstep(.9,1.,f)-smoothstep(1.,1.6,f);
  vec3 col = BG + uB*.12*(1.-length(p));
  vec3 blob = mix(uA*.22, uA*.5, clamp((f-1.)*.3,0.,1.)); blob += vec3(1.)*pow(clamp(f-2.5,0.,1.),2.)*.12;
  col = mix(col, blob, m); col += uB*rim*.35; col *= 1.-.4*length(vUv-.5); o=vec4(col,1.); }`;
// Vortex: a conic swirl of light around a dark eye.
GL.swirl = HEAD + `
void main(){
  vec2 p=(vUv-vec2(.5,.45))*vec2(uRes.x/uRes.y,1.); float r=length(p), a=atan(p.y,p.x); float t=uTime*.5;
  float s = sin(a*6. + log(r+.001)*8. - t*3.)*.5+.5; float s2 = sin(a*3. - log(r+.001)*5. + t*2.)*.5+.5;
  vec3 col = BG + mix(uB, uA, s)*pow(s*s2,2.)*smoothstep(.02,.25,r)*exp(-r*1.6)*1.4;
  col += uA*exp(-abs(r-.18-.02*sin(t*2.))*60.)*.5; col *= 1.-.4*length(vUv-.5); o=vec4(col,1.); }`;
// Silk: flowing satin folds lit from the side.
GL.silk = HEAD + `
void main(){
  vec2 p=vUv*vec2(uRes.x/uRes.y,1.)*2.; float t=uTime*.35;
  float h = sin(p.x*2.3+sin(p.y*1.7+t)*1.6+t) + .6*sin(p.y*3.1+sin(p.x*1.3-t)*1.2-t*.7);
  float hx = cos(p.x*2.3+sin(p.y*1.7+t)*1.6+t);
  float light = pow(clamp(.5+.5*hx,0.,1.),3.); vec3 col = mix(BG, uB*.5, .5+.25*h); col += uA*light*.55 + vec3(1.)*pow(light,8.)*.2;
  col *= 1.-.5*length(vUv-.5); o=vec4(col,1.); }`;

const VERT = `#version 300 es
in vec2 aPos; out vec2 vUv; void main(){ vUv = aPos*.5+.5; gl_Position = vec4(aPos,0.,1.); }`;

export const BACKGROUNDS = [...Object.keys(B2), ...Object.keys(GL)];

/** Make the background for an ad. Returns draw(t). */
export function makeBackground(name, pal, cv2d, cvgl) {
  const W = cv2d.width, H = cv2d.height;
  if (B2[name]) { cv2d.style.display = "block"; cvgl.style.display = "none"; return B2[name](cv2d.getContext("2d"), W, H, pal); }
  if (!GL[name]) throw new Error(`Unknown background "${name}". Use one of: ${BACKGROUNDS.join(", ")}`);
  cv2d.style.display = "none"; cvgl.style.display = "block";
  const gl = cvgl.getContext("webgl2", { preserveDrawingBuffer: true });
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, GL[name])); gl.linkProgram(prog); gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "aPos"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = (n) => gl.getUniformLocation(prog, n);
  gl.viewport(0, 0, cvgl.width, cvgl.height);
  gl.uniform2f(U("uRes"), cvgl.width, cvgl.height); gl.uniform3f(U("uA"), ...rgb01(pal[0])); gl.uniform3f(U("uB"), ...rgb01(pal[1]));
  return (T) => { gl.uniform1f(U("uTime"), T); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
}
