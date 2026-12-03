// Scene types for the GSAP player. Each builds its DOM once and returns a paused GSAP timeline in
// scene-local seconds, sound cues and optional tick(t) functions for things GSAP can't tween directly
// (typing, split-flap letters, glitch jitter, liquid waves). Components are re-drawn after Kokonut UI
// (MIT, kokonutui.com): Status Island, Notification Stack, Currency Transfer, AI Order Status,
// Slide to Confirm, Spending Ring, Liquid Gauge, Bento Grid, Card Stack, Split Flap Text, Glitch Text,
// Marker Text, Type Writer (letters split by our own splitRich), Hold Button, Gradient Button.
/* global gsap */
import { rng } from "./bg.js";

const I = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>',
  sim: '<path d="M7 3h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><rect x="9" y="11" width="6" height="6" rx="1"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
  gift: '<path d="M4 9h16v4H4zM5 13v8h14v-8M12 9v12M12 9c-2-4-6-4-6-1.5S10 9 12 9c2 0 6 .5 6-1.5S14 5 12 9z"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  wallet: '<path d="M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l12-4v4M16 13.5h2"/>',
  box: '<path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5zM3 7.5L12 12l9-4.5M12 12v9"/>',
  doc: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 6.5L12 13l8.5-6.5"/>',
  wa: '<path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z"/><path d="M9 9.2c.2 2.8 2.9 5.5 5.8 5.8l1.2-1.6-2.1-1-1 .9c-1-.4-1.9-1.3-2.3-2.3l.9-1-1-2.1z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/>',
  store: '<path d="M4 9l1.5-5h13L20 9M4 9h16v11H4zM10 20v-5h4v5"/>',
  heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
  eye: '<path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  plane: '<path d="M2.5 13l19-8.5-7.5 16-2.5-6.5z"/><path d="M11.5 14l10-9.5"/>',
  signal: '<path d="M5 20v-4M10 20v-8M15 20V9M20 20V4"/>',
  pin: '<path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  card: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
  naira: '<path d="M7 19V5l10 14V5M4.5 10h15M4.5 14h15"/>',
  dollar: '<path d="M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 2.6 4.5 3 4.5 1.3 4.5 3-2 3-4.5 3-4.5-1.3-4.5-3"/>',
  headset: '<path d="M4 15v-3a8 8 0 0 1 16 0v3M4 14h3v5H5a1 1 0 0 1-1-1zM20 14h-3v5h2a1 1 0 0 0 1-1zM17 19c0 1.5-2 2-4 2"/>',
  alert: '<path d="M12 3l10 18H2zM12 10v5M12 18h.01"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  tag: '<path d="M3 12V3h9l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
  code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5z"/>',
  hand: '<path d="M7 11V5.5a1.5 1.5 0 0 1 3 0V11M10 10V4a1.5 1.5 0 0 1 3 0v6M13 10V5a1.5 1.5 0 0 1 3 0v6M16 9.5a1.5 1.5 0 0 1 3 0V14c0 4-3 7-7 7s-6-2-7.5-5L3 12.5c-.7-1.3 1-2.6 2.2-1.6L7 13"/>',
};
export const icon = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${I[name] || I.star}</svg>`;
export const iconBox = (name, color = "o") => `<div class="icon ic-${color}">${icon(name)}</div>`;

const h = (tag, cls, html = "") => { const e = document.createElement(tag); if (cls) e.className = cls; e.innerHTML = html; return e; };
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
/** *orange words* and _marker words_ */
export const rich = (s) => esc(s).replace(/\*([^*]+)\*/g, '<span class="hl">$1</span>').replace(/_([^_]+)_/g, '<span class="mark">$1</span>');
/** Class and visibility switches are driven by time (GSAP 3 no longer tweens className). */
const classAt = (ticks, el, cls, from, to = Infinity) => ticks.push((t) => el.classList.toggle(cls, t >= from && t < to));
const showAt = (ticks, el, disp, from, to = Infinity) => ticks.push((t) => { el.style.display = t >= from && t < to ? disp : "none"; });
const U = () => Math.min(innerWidth, innerHeight) / 100;
const AP_MARK = (glyph = "#F4F2EE", chev = "#FF5A1F") => `<svg viewBox="0 0 200 200"><polygon points="20,175 120,20 120,175" fill="${glyph}"/><path d="M120 20 H145 A50 50 0 0 1 145 120 H120 Z M120 46 H145 A24 24 0 0 1 145 94 H120 Z" fill="${glyph}" fill-rule="evenodd"/><polyline points="52,162 82,124 112,162" fill="none" stroke="${chev}" stroke-width="13" stroke-linejoin="miter"/></svg>`;

/** Splits rich text into word and letter spans (our own splitter: keeps spaces inside orange/marker runs). */
function splitRich(el, text) {
  el.innerHTML = ""; const words = [], chars = [];
  const re = /\*([^*]+)\*|_([^_]+)_|([^*_]+)/g; let m;
  while ((m = re.exec(text))) {
    const run = m[1] ?? m[2] ?? m[3];
    const host = m[3] !== undefined ? el : el.appendChild(h("span", m[1] !== undefined ? "hl" : "mark"));
    run.split(/(\s+)/).forEach((part) => {
      if (!part) return;
      // A space rides at the end of the word before it (inline-blocks still wrap between words).
      if (/^\s+$/.test(part)) { const last = words[words.length - 1]; if (last) last.appendChild(h("span", "ch sp", " ")); else host.appendChild(document.createTextNode(" ")); return; }
      const w = h("span", "w"); [...part].forEach((c) => { const ch = h("span", "ch", esc(c)); w.appendChild(ch); chars.push(ch); });
      host.appendChild(w); words.push(w);
    });
  }
  return { words, chars };
}

// ---------------- text effects ----------------
const FLAP_GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789₦$";
function textBlock(text, cls, effect, at, tl, ticks, cues) {
  const el = h("div", cls);
  if (effect === "flap") {
    // Kokonut "Split Flap Text": every letter flips through the board before landing.
    el.innerHTML = "";
    const wrap = h("div", "flap"); el.appendChild(wrap);
    const plain = text.replace(/[*_]/g, ""); const hlSet = new Set();
    let k = 0; text.replace(/\*([^*]+)\*|([^*]+)/g, (m, a, b) => { const s = a || b; for (let i = 0; i < s.length; i++) { if (a) hlSet.add(k); k++; } return m; });
    // Tiles are grouped per word so a word never breaks across lines.
    let group = null;
    const tiles = [...plain].map((c, i) => {
      const t = h("span", `t${c === " " ? " sp" : ""}${hlSet.has(i) ? " hl" : ""}`, c === " " ? "" : "&nbsp;");
      if (c === " ") { wrap.appendChild(t); group = null; } else { if (!group) group = wrap.appendChild(h("span", "fw")); group.appendChild(t); }
      return [t, c, i];
    });
    const r = rng(plain.length * 97 + 3);
    const seeds = tiles.map(() => Math.floor(r() * 1000));
    ticks.push((t) => {
      for (const [tile, c, i] of tiles) {
        if (c === " ") continue;
        const land = at + 0.25 + i * 0.06; const lt = t - at;
        if (lt < 0) { tile.textContent = " "; continue; }
        tile.textContent = t >= land ? c : FLAP_GLYPHS[(seeds[i] + Math.floor(lt / 0.05)) % FLAP_GLYPHS.length];
      }
    });
    tl.from(wrap.querySelectorAll(".t"), { y: (i) => -U() * 4, opacity: 0, duration: 0.25, stagger: 0.02, ease: "power2.out" }, at);
    cues.push({ t: at + 0.25, type: "count", dur: 0.25 + tiles.length * 0.06 });
    return el;
  }
  el.innerHTML = rich(text);
  if (effect === "type") {
    // Kokonut "Type Writer"
    const plain = el.textContent; const html = el.innerHTML; const caret = '<span class="caret"></span>';
    const speed = 0.045;
    ticks.push((t) => {
      const n = Math.max(0, Math.min(plain.length, Math.floor((t - at) / speed)));
      if (n >= plain.length) { el.innerHTML = html + (Math.floor(t * 2) % 2 ? caret : ""); return; }
      let left = n; const out = html.replace(/(<[^>]+>)|([^<]+)/g, (m, tag, txt) => { if (tag) return tag; const s = txt.replace(/&amp;/g, "&").replace(/&lt;/g, "<"); const take = s.slice(0, Math.max(0, left)); left -= take.length; return esc(take); });
      el.innerHTML = out + caret;
    });
    cues.push({ t: at, type: "count", dur: plain.length * speed });
    return el;
  }
  if (effect === "glitch") {
    // Kokonut "Glitch Text": colour-split copies jitter, then lock together.
    const words = [...el.childNodes];
    el.innerHTML = "";
    const layers = [];
    const addWord = (html, cls) => { const g = h("span", `gl ${cls}`); g.innerHTML = `<span class="base">${html}</span><span class="r">${html}</span><span class="b">${html}</span>`; el.appendChild(g); layers.push(g); };
    for (const n of words) {
      if (n.nodeType === 3) n.textContent.split(/(\s+)/).forEach((p) => (/^\s+$/.test(p) ? el.appendChild(document.createTextNode(p)) : p && addWord(esc(p), "")));
      else addWord(n.outerHTML, "");
    }
    const r = rng(text.length * 13 + 1); const jit = Array.from({ length: 400 }, () => r() - 0.5);
    ticks.push((t) => {
      const lt = t - at; const k = lt < 0 ? 0 : Math.max(0, 1 - lt / 0.9); const u = U();
      layers.forEach((g, i) => {
        const f = Math.floor(lt / 0.04) + i * 7; const j = (q) => jit[(f * 3 + q) % 400];
        const kk = k + (Math.abs(((t * 0.7 + i * 0.37) % 3) - 1.5) < 0.04 ? 0.4 : 0);
        g.children[1].style.transform = `translate(${j(0) * u * 3 * kk - u * 0.25}px, ${j(1) * u * kk}px)`;
        g.children[2].style.transform = `translate(${j(2) * u * 3 * kk + u * 0.25}px, ${j(3) * u * kk}px)`;
        g.children[0].style.transform = `translateX(${j(4) * u * 2 * kk}px)`;
        g.style.clipPath = kk > 0.3 && j(5) > 0.2 ? `inset(${(j(6) + 0.5) * 60}% 0 ${(j(7) + 0.5) * 30}% 0)` : "none";
      });
    });
    tl.from(layers, { opacity: 0, duration: 0.05, stagger: 0.06 }, at);
    cues.push({ t: at, type: "glitch" });
    return el;
  }
  const split = splitRich(el, text);
  if (effect === "swoosh") {
    // Kokonut "Swoosh Text": words fly in from the side with a skew and blur.
    tl.from(split.words, { x: U() * 40, skewX: -25, opacity: 0, filter: "blur(10px)", duration: 0.6, stagger: 0.07, ease: "expo.out" }, at);
    cues.push({ t: at, type: "swoosh" });
  } else if (effect === "blur") {
    tl.from(split.words, { opacity: 0, scale: 1.4, filter: "blur(18px)", duration: 0.7, stagger: 0.08, ease: "power3.out" }, at);
    cues.push({ t: at, type: "swell" });
  } else if (effect === "drop") {
    tl.from(split.chars, { y: -U() * 30, opacity: 0, rotate: () => gsap.utils.random(-30, 30), duration: 0.8, stagger: 0.025, ease: "bounce.out" }, at);
    cues.push({ t: at + 0.4, type: "hit" });
  } else if (effect === "wave") {
    tl.from(split.chars, { yPercent: 110, opacity: 0, duration: 0.5, stagger: { each: 0.02, from: "center" }, ease: "back.out(2)" }, at);
    cues.push({ t: at, type: "swoosh" });
  } else {
    // default "split": letters rise and turn into place (rotateX), the GSAP classic.
    tl.from(split.chars, { yPercent: 90, rotateX: -90, opacity: 0, transformOrigin: "50% 100% -20px", duration: 0.6, stagger: 0.018, ease: "back.out(1.6)" }, at);
    cues.push({ t: at, type: "whoosh" });
  }
  const marks = el.querySelectorAll(".mark");
  if (marks.length) {
    // Kokonut "Marker Text": the marker sweeps under the words after they land.
    tl.to(marks, { "--m": 1, duration: 0.45, stagger: 0.15, ease: "power2.inOut" }, at + 0.7);
    marks.forEach((m) => classAt(ticks, m, "on", at + 0.85));
    cues.push({ t: at + 0.7, type: "swoosh" });
  }
  return el;
}

function header(s, tl, ticks, cues, opts = {}) {
  const head = h("div", "head");
  if (s.kicker) { const k = h("div", "kicker", `<span class="dot"></span>${rich(s.kicker)}`); head.appendChild(k); tl.from(k, { y: U() * 3, opacity: 0, duration: 0.5, ease: "power3.out" }, 0.05); }
  if (s.title) head.appendChild(textBlock(s.title, `title${opts.huge ? " huge" : ""}`, s.effect || opts.effect || "split", 0.12, tl, ticks, cues));
  if (s.sub) { const sub = h("div", "sub", rich(s.sub)); head.appendChild(sub); tl.from(sub, { y: U() * 3, opacity: 0, duration: 0.6, ease: "power3.out" }, s.subAt ?? 0.7); }
  return head;
}

/** A card floats in 3D: tilts in from below, then sways gently for the rest of the scene. */
function float3d(el, tl, at, D, from = {}) {
  tl.fromTo(el, { rotateX: 35, rotateY: -12, y: U() * 18, z: -U() * 30, opacity: 0, ...from },
    { rotateX: 0, rotateY: 0, y: 0, z: 0, opacity: 1, duration: 0.9, ease: "expo.out" }, at);
  tl.to(el, { rotateY: 6, rotateX: -4, duration: Math.max(0.5, D - at - 1), ease: "sine.inOut" }, at + 0.9);
}

// ---------------- scene types ----------------
export const SCENES = {};

SCENES.hook = (s, D) => {
  const tl = gsap.timeline({ paused: true }), ticks = [], cues = [];
  const el = h("div", "sc solo");
  el.appendChild(header({ ...s, kicker: s.kicker }, tl, ticks, cues, { huge: true, effect: s.effect || "split" }));
  if (s.icons) {
    const row = h("div", "row"); row.style.justifyContent = "center";
    for (const [n, c] of s.icons) row.insertAdjacentHTML("beforeend", iconBox(n, c));
    el.appendChild(row);
    tl.from(row.children, { scale: 0, rotate: -40, duration: 0.6, stagger: 0.08, ease: "back.out(2.4)" }, 0.6);
    cues.push({ t: 0.6, type: "pop" });
  }
  tl.to(el.querySelector(".title"), { scale: 1.04, duration: D, ease: "none" }, 0);
  return { el, tl, ticks, cues };
};

// Kokonut "Status Island": a black pill that grows and morphs between live updates.
SCENES.island = (s, D) => {
  const tl = gsap.timeline({ paused: true }), ticks = [], cues = [];
  const el = h("div", "sc"); el.appendChild(header(s, tl, ticks, cues));
  const comp = h("div", "comp"); comp.style.flexDirection = "column";
  const isl = h("div", "island"); comp.appendChild(isl);
  const dots = h("div", "under"); comp.appendChild(dots);
  el.appendChild(comp);
  const items = s.items || []; const step = (D - 1.2) / items.length; const u = U();
  tl.fromTo(isl, { width: u * 24, height: u * 8, y: -u * 10, opacity: 0 }, { width: u * 80, height: u * 16, y: 0, opacity: 1, duration: 0.8, ease: "elastic.out(1,0.7)" }, 0.45);
  items.forEach((it, i) => {
    const row = h("div", "it", `${iconBox(it.icon, it.color)}<div><div class="t1">${rich(it.title)}</div><div class="t2">${rich(it.text || "")}</div></div>${it.pill ? `<div class="pill">${rich(it.pill)}</div>` : ""}`);
    isl.appendChild(row); dots.appendChild(h("i"));
    const t0 = 0.75 + i * step;
    tl.fromTo(row, { opacity: 0, y: u * 6, filter: "blur(8px)" }, { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.45, ease: "power3.out" }, t0);
    tl.from(row.querySelector(".icon"), { scale: 0, rotate: -90, duration: 0.5, ease: "back.out(2)" }, t0 + 0.05);
    if (i > 0) tl.to(isl, { keyframes: [{ scaleX: 0.92, scaleY: 1.08, duration: 0.12 }, { scaleX: 1, scaleY: 1, duration: 0.5, ease: "elastic.out(1,0.5)" }] }, t0 - 0.1);
    tl.to(dots.children[i], { background: "#FF5A1F", scale: 1.5, duration: 0.3 }, t0);
    if (i > 0) tl.to(dots.children[i - 1], { background: "rgba(255,255,255,.25)", scale: 1, duration: 0.3 }, t0);
    if (i < items.length - 1) tl.to(row, { opacity: 0, y: -u * 6, filter: "blur(8px)", duration: 0.3, ease: "power2.in" }, t0 + step - 0.3);
    cues.push({ t: t0, type: "pop" });
  });
  return { el, tl, ticks, cues };
};

// Kokonut "Notification Stack": updates land on top of each other, then fan out into a list.
SCENES.stack = (s, D) => {
  const tl = gsap.timeline({ paused: true }), ticks = [], cues = [];
  const el = h("div", "sc"); el.appendChild(header(s, tl, ticks, cues));
  const comp = h("div", "comp"); const st = h("div", "stack");
  const items = s.items || [];
  const nh = h("div", "nh", `${esc(s.label || "Notifications")}<span>${items.length} new</span>`); st.appendChild(nh);
  comp.appendChild(st); el.appendChild(comp);
  const u = U(); const cardH = u * 18.5; st.style.height = `${u * 8 + items.length * cardH + u * 4}px`;
  const cards = items.map((it) => { const c = h("div", "n card", `<div class="row">${iconBox(it.icon, it.color)}<div><div class="t1">${rich(it.title)}</div><div class="t2">${rich(it.text || "")}</div></div><div class="time">${esc(it.time || "now")}</div></div>`); st.appendChild(c); return c; });
  tl.from(nh, { opacity: 0, y: u * 2, duration: 0.4 }, 0.4);
  const arrive = 0.6, gap = Math.min(1.1, (D * 0.62 - arrive) / Math.max(1, items.length));
  const depth = (d) => ({ y: d * u * 3.2, scale: 1 - d * 0.05, opacity: d > 2 ? 0 : 1 - d * 0.28, zIndex: 50 - d });
  cards.forEach((c, k) => {
    const t = arrive + k * gap;
    tl.fromTo(c, { y: -u * 14, scale: 0.9, opacity: 0, zIndex: 50 }, { ...depth(0), duration: 0.6, ease: "back.out(1.5)" }, t);
    for (let j = 0; j < k; j++) tl.to(cards[j], { ...depth(k - j), duration: 0.5, ease: "power3.out" }, t);
    cues.push({ t, type: "pop" });
  });
  const fan = arrive + items.length * gap + 0.3;
  // Fan out: newest on top, oldest at the bottom.
  cards.forEach((c, k) => tl.to(c, { y: (items.length - 1 - k) * cardH, scale: 1, opacity: 1, duration: 0.8, ease: "expo.out" }, fan + k * 0.04));
  cues.push({ t: fan, type: "swoosh" });
  return { el, tl, ticks, cues };
};

function spinnerHTML() {
  return `<span class="spin"><svg viewBox="0 0 24 24" class="sp" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="2.4"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 9 9" stroke="#FF5A1F"/></svg><svg viewBox="0 0 24 24" class="ok"><circle cx="12" cy="12" r="11" fill="#10B981"/><path d="M7 12.5l3.5 3.5L17 9" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="20" stroke-dashoffset="20"/></svg></span>`;
}
function spinTo(tl, row, start, doneAt) {
  const sp = row.querySelector(".sp"), ok = row.querySelector(".ok");
  tl.fromTo(sp, { rotate: 0 }, { rotate: 360 * Math.max(1, Math.round((doneAt - start) / 0.75)), duration: doneAt - start, ease: "none", transformOrigin: "50% 50%" }, start);
  tl.to(sp, { opacity: 0, scale: 0.5, duration: 0.15 }, doneAt);
  tl.fromTo(ok, { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.35, ease: "back.out(2.5)" }, doneAt);
  tl.to(ok.querySelector("path"), { strokeDashoffset: 0, duration: 0.3, ease: "power2.out" }, doneAt + 0.08);
}

// Kokonut "Currency Transfer": money moves from one side to the other while each step spins then ticks.
SCENES.transfer = (s, D) => {
  const tl = gsap.timeline({ paused: true }), ticks = [], cues = [];
  const el = h("div", "sc"); el.appendChild(header(s, tl, ticks, cues));
  const comp = h("div", "comp"); const card = h("div", "xfer card"); comp.appendChild(card); el.appendChild(comp);
  const end = (e) => `<div class="end">${iconBox(e.icon, e.color || "z")}<span>${rich(e.label)}</span></div>`;
  card.innerHTML = `<div class="ends">${end(s.from)}<div class="wire"><div class="fill"></div><div class="coin">${esc(s.coin || "₦")}</div></div>${end(s.to)}</div><div class="lines"></div>`;
  const lines = card.querySelector(".lines");
  const rows = (s.lines || []).map((l) => { const r = h("div", "ln", `${spinnerHTML()}<span>${rich(l)}</span>`); lines.appendChild(r); return r; });
  float3d(card, tl, 0.35, D);
  const wire = card.querySelector(".wire");
  tl.fromTo(wire.querySelector(".fill"), { scaleX: 0 }, { scaleX: 1, duration: 1.4, ease: "power2.inOut" }, 1.0);
  tl.fromTo(wire.querySelector(".coin"), { left: "0%", scale: 0 }, { keyframes: [{ scale: 1, duration: 0.2 }, { left: "100%", duration: 1.2, ease: "power2.inOut" }, { scale: 0, duration: 0.2 }] }, 1.0);
  tl.to(card.querySelectorAll(".end")[1].querySelector(".icon"), { keyframes: [{ scale: 1.25, duration: 0.15 }, { scale: 1, duration: 0.5, ease: "elastic.out(1,0.4)" }] }, 2.4);
  cues.push({ t: 1.0, type: "whoosh" }, { t: 2.4, type: "hit" });
  const per = Math.max(0.5, (D - 3.2) / Math.max(1, rows.length));
  rows.forEach((r, i) => { const st = 1.2 + i * 0.15; tl.from(r, { opacity: 0, x: -U() * 4, duration: 0.4 }, st); spinTo(tl, r, st, 2.2 + i * per); cues.push({ t: 2.2 + i * per, type: "tick" }); });
  return { el, tl, ticks, cues };
};

// Kokonut "AI Order Status": a tracker card whose bar fills as each step ticks off.
SCENES.order = (s, D) => {
  const tl = gsap.timeline({ paused: true }), ticks = [], cues = [];
  const el = h("div", "sc"); el.appendChild(header(s, tl, ticks, cues));
  const comp = h("div", "comp"); const card = h("div", "order"); comp.appendChild(card); el.appendChild(comp);
  const steps = s.steps || [];
  card.innerHTML = `<div class="oh"><span>${rich(s.left || "Order")}</span><b>${esc(s.code || "")}</b></div><div class="ob card"><div class="big"><span class="roll"><span class="in"></span></span></div><div class="bar"><i></i></div><div class="steps">${steps.map((t) => `<div class="st"><span class="bullet"><b></b>${icon("check")}</span><span>${rich(t)}</span></div>`).join("")}</div></div>`;
  const roll = card.querySelector(".roll .in"); const heads = s.heads || steps;
  heads.forEach((t) => roll.appendChild(h("span", "", rich(t))));
  float3d(card, tl, 0.35, D);
  const st = card.querySelectorAll(".st"); const per = (D - 2.2) / steps.length;
  tl.set(card.querySelector(".bar i"), { scaleX: 0 }, 0);
  steps.forEach((_, i) => {
    const t = 1.0 + i * per;
    tl.to(st[i].querySelector("b"), { scale: 1, duration: 0.35, ease: "back.out(2)" }, t);
    tl.to(st[i].querySelector("svg"), { opacity: 1, duration: 0.2 }, t + 0.1);
    classAt(ticks, st[i], "on", t);
    tl.to(card.querySelector(".bar i"), { scaleX: (i + 1) / steps.length, duration: 0.6, ease: "power2.out" }, t);
    if (i < heads.length) tl.to(roll, { y: `${-1.2 * i}em`, duration: 0.5, ease: "back.out(1.4)" }, t);
    cues.push({ t, type: "tick" });
  });
  return { el, tl, ticks, cues };
};

// Kokonut "Slide to Confirm": pick an option, then the knob slides across and the track turns to success.
SCENES.confirm = (s, D) => {
  const tl = gsap.timeline({ paused: true }), ticks = [], cues = [];
  const el = h("div", "sc"); el.appendChild(header(s, tl, ticks, cues));
  const comp = h("div", "comp"); comp.style.flexDirection = "column"; el.appendChild(comp);
  const u = U();
  if (s.chips) {
    const chips = h("div", "chips"); s.chips.forEach((c) => chips.appendChild(h("span", "chip", rich(c)))); comp.appendChild(chips);
    tl.from(chips.children, { y: u * 4, opacity: 0, scale: 0.8, duration: 0.45, stagger: 0.07, ease: "back.out(2)" }, 0.5);
    const pick = chips.children[s.pick ?? 0];
    tl.to(pick, { keyframes: [{ scale: 0.9, duration: 0.1 }, { scale: 1.08, duration: 0.25, ease: "back.out(3)" }, { scale: 1, duration: 0.2 }] }, 1.3);
    classAt(ticks, pick, "on", 1.4);
    cues.push({ t: 1.35, type: "pop" });
  }
  const sl = h("div", "slide", `<div class="trail"></div><div class="lab">${rich(s.label || "Slide to confirm")}</div><div class="done">${icon("check").replace("<svg", '<svg style="width:1.3em;height:1.3em"')}${rich(s.done || "Done")}</div><div class="knob">${icon("arrow")}</div>`);
  comp.appendChild(sl);
  tl.from(sl, { y: u * 10, opacity: 0, scale: 0.9, duration: 0.7, ease: "expo.out" }, 0.8);
  const lab = sl.querySelector(".lab"); tl.fromTo(lab, { backgroundPosition: "100% 0" }, { backgroundPosition: "-100% 0", duration: 1.2, repeat: 1, ease: "none" }, 1.0);
  const travel = u * 80 - u * 17;
  const go = Math.min(D - 1.6, 2.4);
  tl.to(sl.querySelector(".knob"), { x: travel, duration: 0.8, ease: "power3.inOut" }, go);
  tl.to(sl.querySelector(".trail"), { width: u * 80, duration: 0.8, ease: "power3.inOut" }, go);
  tl.to(lab, { opacity: 0, duration: 0.3 }, go);
  tl.to(sl, { background: "#FF5A1F", duration: 0.3 }, go + 0.8);
  tl.to(sl.querySelector(".knob"), { scale: 0, duration: 0.25 }, go + 0.8);
  tl.to(sl.querySelector(".done"), { opacity: 1, duration: 0.3 }, go + 0.9);
  tl.from(sl.querySelector(".done"), { scale: 0.7, duration: 0.5, ease: "back.out(2)" }, go + 0.9);
  tl.to(sl, { boxShadow: "0 0 80px rgba(255,90,31,.7)", duration: 0.4, yoyo: true, repeat: 1 }, go + 0.85);
  cues.push({ t: go, type: "whoosh" }, { t: go + 0.85, type: "hit" });
  return { el, tl, ticks, cues };
};

// Kokonut "Spending Ring": arcs draw around a big number.
SCENES.ring = (s, D) => {
  const tl = gsap.timeline({ paused: true }), ticks = [], cues = [];
  const el = h("div", "sc"); el.appendChild(header(s, tl, ticks, cues));
  const comp = h("div", "comp"); comp.style.flexDirection = "column"; el.appendChild(comp);
  const segs = s.segments || [{ value: s.progress ?? 1, color: "#FF5A1F" }];
  const R = 88, C = 2 * Math.PI * R;
  let svg = `<svg viewBox="0 0 200 200"><defs><filter id="glow"><feGaussianBlur stdDeviation="3"/></filter></defs><circle cx="100" cy="100" r="${R}" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="12"/>`;
  for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2; svg += `<line x1="${100 + Math.cos(a) * 72}" y1="${100 + Math.sin(a) * 72}" x2="${100 + Math.cos(a) * (i % 5 ? 75 : 78)}" y2="${100 + Math.sin(a) * (i % 5 ? 75 : 78)}" stroke="rgba(255,255,255,${i % 5 ? 0.12 : 0.3})" stroke-width="1"/>`; }
  let acc = 0;
  for (const sg of segs) { svg += `<g transform="rotate(${-90 + acc * 360} 100 100)"><circle class="arc" cx="100" cy="100" r="${R}" fill="none" stroke="${sg.color}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C}" data-v="${sg.value}"/><circle class="arcg" cx="100" cy="100" r="${R}" fill="none" stroke="${sg.color}" stroke-width="12" filter="url(#glow)" opacity=".6" stroke-dasharray="${C}" stroke-dashoffset="${C}" data-v="${sg.value}"/></g>`; acc += sg.value; }
  svg += "</svg>";
  const ring = h("div", "ring", `${svg}<div class="mid"><div class="v">${rich(s.value || "")}</div><div class="l">${rich(s.label || "")}</div></div>`);
  comp.appendChild(ring);
  tl.from(ring, { scale: 0.6, opacity: 0, rotate: -40, duration: 1, ease: "expo.out" }, 0.3);
  const arcs = ring.querySelectorAll(".arc, .arcg"); let delay = 0.7;
  for (let i = 0; i < arcs.length; i += 2) { const v = Number(arcs[i].dataset.v); const gap = segs.length > 1 ? 0.02 : 0; tl.to([arcs[i], arcs[i + 1]], { strokeDashoffset: C * (1 - Math.max(0.001, v - gap)), duration: 1.1, ease: "power3.inOut" }, delay); cues.push({ t: delay, type: "riser", dur: 1 }); delay += 0.5; }
  tl.from(ring.querySelector(".v"), { scale: 0.5, opacity: 0, duration: 0.6, ease: "back.out(2)" }, 1.2);
  tl.from(ring.querySelector(".l"), { opacity: 0, y: U() * 2, duration: 0.5 }, 1.5);
  tl.to(ring.querySelector("svg"), { rotate: 25, duration: D, ease: "none" }, 0);
  if (s.legend) {
    const lg = h("div", "legend", s.legend.map((l) => `<span><i style="background:${l.color}"></i>${rich(l.label)}</span>`).join("")); comp.appendChild(lg);
    tl.from(lg.children, { opacity: 0, y: U() * 3, stagger: 0.12, duration: 0.4 }, 1.8);
  }
  cues.push({ t: 1.2, type: "pop" });
  return { el, tl, ticks, cues };
};

// Kokonut "Liquid Gauge": liquid rises in a round glass; it can drain or fill again in a second phase.
SCENES.gauge = (s, D) => {
  const tl = gsap.timeline({ paused: true }), ticks = [], cues = [];
  const el = h("div", "sc"); el.appendChild(header(s, tl, ticks, cues));
  const comp = h("div", "comp"); comp.style.flexDirection = "column"; el.appendChild(comp);
  const g = h("div", "gauge", `<svg viewBox="0 0 400 240" preserveAspectRatio="none"><defs><linearGradient id="lq" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF8A4C"/><stop offset="1" stop-color="#C2410C"/></linearGradient></defs><path class="w2" fill="rgba(255,138,76,.45)"/><path class="w1" fill="url(#lq)"/></svg><div class="mid"><div class="v"><span class="roll"><span class="in"></span></span></div><div class="l"><span class="roll"><span class="in"></span></span></div></div>`);
  comp.appendChild(g);
  const phases = [{ level: s.level ?? 0.7, value: s.value, label: s.label }, ...(s.then ? [s.then] : [])];
  const [rv, rl] = g.querySelectorAll(".roll .in");
  phases.forEach((p) => { rv.appendChild(h("span", "", rich(p.value || ""))); rl.appendChild(h("span", "", rich(p.label || ""))); });
  const st = { level: 0 };
  tl.from(g, { scale: 0.7, opacity: 0, duration: 0.9, ease: "expo.out" }, 0.3);
  tl.to(st, { level: phases[0].level, duration: 1.6, ease: "power2.inOut" }, 0.6);
  cues.push({ t: 0.6, type: "riser", dur: 1.4 });
  if (phases[1]) {
    const t2 = Math.max(2.6, D * 0.55);
    tl.to(st, { level: phases[1].level, duration: 1.2, ease: "power3.inOut" }, t2);
    tl.to([rv, rl], { y: "-1.2em", duration: 0.5, ease: "back.out(1.5)" }, t2 + 0.3);
    cues.push({ t: t2, type: "swoosh" }, { t: t2 + 1.1, type: "hit" });
    if (phases[1].color) tl.to(g.querySelector("#lq").children, { stopColor: (i) => (i ? phases[1].color[1] : phases[1].color[0]), duration: 0.8 }, t2);
  }
  const w1 = g.querySelector(".w1"), w2 = g.querySelector(".w2");
  const wave = (ph, amp, lvl) => { const y0 = 240 - lvl * 220; let d = `M0 ${y0}`; for (let x = 0; x <= 400; x += 10) d += ` L${x} ${y0 + Math.sin(x / 400 * Math.PI * 4 + ph) * amp}`; return `${d} L400 240 L0 240Z`; };
  ticks.push((t) => { w1.setAttribute("d", wave(t * 3, 6, st.level)); w2.setAttribute("d", wave(-t * 2.4 + 1, 8, st.level + 0.02)); });
  if (s.legend) { const lg = h("div", "legend", s.legend.map((l) => `<span><i style="background:${l.color}"></i>${rich(l.label)}</span>`).join("")); comp.appendChild(lg); tl.from(lg.children, { opacity: 0, y: U() * 3, stagger: 0.12, duration: 0.4 }, 1.4); }
  return { el, tl, ticks, cues };
};

// Kokonut "Bento Grid": tiles flip up into a grid with a light sweep.
SCENES.bento = (s, D) => {
  const tl = gsap.timeline({ paused: true }), ticks = [], cues = [];
  const el = h("div", "sc"); el.appendChild(header(s, tl, ticks, cues));
  const comp = h("div", "comp"); const grid = h("div", "bento"); comp.appendChild(grid); el.appendChild(comp);
  const tiles = (s.tiles || []).map((t) => { const e = h("div", `tile ${t.light ? "card light" : "card"}${t.wide ? " wide" : ""}`, `${iconBox(t.icon, t.color)}<div><div class="t1">${rich(t.title)}</div>${t.text ? `<div class="t2">${rich(t.text)}</div>` : ""}</div><div class="shine"></div>`); grid.appendChild(e); return e; });
  tl.from(tiles, { rotateX: -70, y: U() * 12, opacity: 0, transformOrigin: "50% 100%", duration: 0.8, stagger: { each: 0.09, grid: "auto", from: "start" }, ease: "expo.out" }, 0.45);
  tl.from(tiles.map((t) => t.querySelector(".icon")), { scale: 0, rotate: 120, duration: 0.6, stagger: 0.09, ease: "back.out(2)" }, 0.6);
  tl.to(tiles.map((t) => t.querySelector(".shine")), { x: "200%", duration: 0.9, stagger: 0.08, ease: "power2.inOut" }, 1.6);
  tl.to(grid, { rotateX: 6, rotateY: -6, duration: D, ease: "sine.inOut" }, 0);
  tiles.forEach((_, i) => cues.push({ t: 0.45 + i * 0.09, type: "tick" }));
  return { el, tl, ticks, cues };
};

// Kokonut "Card Stack": glossy cards; the top one swipes away to reveal the next.
SCENES.cards = (s, D) => {
  const tl = gsap.timeline({ paused: true }), ticks = [], cues = [];
  const el = h("div", "sc"); el.appendChild(header(s, tl, ticks, cues));
  const comp = h("div", "comp"); const wrap = h("div", "cards"); comp.appendChild(wrap); el.appendChild(comp);
  const items = s.items || []; const u = U();
  const cards = items.map((it, i) => {
    const [a, b] = it.grad || ["#FF5A1F", "#6B3BFF"];
    const c = h("div", "cd", `<div class="top"><div class="chipz"></div><span class="tag">${rich(it.tag || "")}</span></div><div><div class="name">${rich(it.name)}</div><div class="txt">${rich(it.text || "")}</div></div><div class="gloss"></div>`);
    c.style.background = `linear-gradient(135deg, ${a}, ${b})`; c.style.boxShadow = "0 40px 80px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.35)";
    c.style.zIndex = 100 - i; wrap.appendChild(c); return c;
  });
  const pos = (d) => ({ y: d * u * 4.5, scale: 1 - d * 0.06, rotate: d * 2.5, opacity: d > 2 ? 0 : 1 });
  cards.forEach((c, i) => tl.fromTo(c, { y: u * 40, opacity: 0, rotate: 10, scale: 0.8 }, { ...pos(i), duration: 0.8, ease: "expo.out" }, 0.4 + (items.length - i) * 0.08));
  const per = (D - 2) / Math.max(1, items.length - 1 || 1);
  cards.forEach((c, i) => {
    tl.fromTo(c.querySelector(".gloss"), { x: "-60%" }, { x: "60%", duration: 0.9, ease: "power2.inOut" }, 1.0 + i * per);
    if (i === items.length - 1) return;
    const t = 1.4 + i * per + per * 0.4;
    tl.to(c, { x: -u * 120, rotate: -22, y: -u * 8, opacity: 0, duration: 0.6, ease: "power3.in" }, t);
    for (let j = i + 1; j < items.length; j++) tl.to(cards[j], { ...pos(j - i - 1), duration: 0.6, ease: "back.out(1.4)" }, t + 0.25);
    cues.push({ t, type: "whoosh" });
  });
  tl.to(wrap, { rotateY: -10, rotateX: 8, duration: D, ease: "sine.inOut" }, 0);
  return { el, tl, ticks, cues };
};

SCENES.chat = (s, D) => {
  const tl = gsap.timeline({ paused: true }), ticks = [], cues = [];
  const el = h("div", "sc"); el.appendChild(header(s, tl, ticks, cues));
  const comp = h("div", "comp"); const card = h("div", "chat card"); comp.appendChild(card); el.appendChild(comp);
  const w = s.with || { name: "Seller", initial: "S" };
  card.appendChild(h("div", "hd", `<div class="av" style="background:${w.color || "#6B3BFF"}">${esc(w.initial || w.name[0])}</div><div><div class="t1">${rich(w.name)}</div><div class="t2">${rich(w.status || "Online")}</div></div>`));
  float3d(card, tl, 0.3, D);
  const msgs = s.messages || []; let t = 1.0; const per = Math.min(1.2, (D - 1.8) / Math.max(1, msgs.length));
  for (const m of msgs) {
    if (m.from === "them") {
      const ty = h("div", "typing", "<i></i><i></i><i></i>"); card.appendChild(ty);
      showAt(ticks, ty, "flex", t, t + 0.5);
      tl.fromTo(ty, { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, duration: 0.2 }, t);
      tl.to(ty.children, { y: -U() * 1.2, duration: 0.18, stagger: 0.08, yoyo: true, repeat: 1 }, t + 0.1);
      t += 0.5;
    }
    const b = h("div", `bub ${m.from}`, `${m.label ? `<span class="lbl">${rich(m.label)}</span>` : ""}${m.from === "sys" ? icon("check").replace("<svg", '<svg style="width:1.2em;height:1.2em"') : ""}${rich(m.text)}`);
    card.appendChild(b);
    showAt(ticks, b, m.from === "sys" ? "flex" : "block", t);
    tl.fromTo(b, { opacity: 0, y: U() * 4, scale: 0.85 }, { opacity: 1, y: 0, scale: 1, duration: 0.45, ease: "back.out(2)", transformOrigin: m.from === "me" ? "100% 100%" : "0% 100%" }, t);
    cues.push({ t, type: m.from === "sys" ? "hit" : "pop" });
    t += per;
  }
  return { el, tl, ticks, cues };
};

// A form field that types itself, a button press, then a green result.
SCENES.input = (s, D) => {
  const tl = gsap.timeline({ paused: true }), ticks = [], cues = [];
  const el = h("div", "sc"); el.appendChild(header(s, tl, ticks, cues));
  const comp = h("div", "comp"); const card = h("div", "form card"); comp.appendChild(card); el.appendChild(comp);
  card.innerHTML = `<div class="lab">${rich(s.label || "")}</div><div class="field"><span class="val"></span><span class="caret"></span></div><div class="btn">${rich(s.button || "Check")}</div>${s.result ? `<div class="res">${iconBox(s.result.icon || "check", s.result.color || "g")}<div><div class="t1">${rich(s.result.title)}</div>${s.result.text ? `<div class="t2" style="color:#A7F3D0">${rich(s.result.text)}</div>` : ""}</div></div>` : ""}`;
  float3d(card, tl, 0.3, D);
  const val = card.querySelector(".val"), field = card.querySelector(".field"), caret = card.querySelector(".caret");
  const text = s.value || ""; const t0 = 1.0, sp = Math.min(0.07, 1.4 / Math.max(1, text.length));

  ticks.push((t) => { const n = Math.max(0, Math.min(text.length, Math.floor((t - t0) / sp))); val.textContent = text.slice(0, n); caret.style.opacity = t < t0 + text.length * sp + 0.2 || Math.floor(t * 2.5) % 2 ? 1 : 0; });
  cues.push({ t: t0, type: "count", dur: text.length * sp });
  const press = t0 + text.length * sp + 0.35;
  const btn = card.querySelector(".btn");
  tl.to(btn, { keyframes: [{ scale: 0.94, duration: 0.1 }, { scale: 1, duration: 0.3, ease: "back.out(3)" }] }, press);
  classAt(ticks, field, "focus", t0 - 0.2, press);
  cues.push({ t: press, type: "tick" });
  const res = card.querySelector(".res");
  if (res) {
    const rt = Math.min(D - 1.2, press + (s.result.after ?? 0.8));
    const states = [rich(s.button || "Check"), `<span style="display:flex;gap:1.5vmin;align-items:center">${spinnerHTML()}${rich(s.waiting || "Checking")}</span>`, rich(s.buttonDone || s.button || "Done")];
    let cur = -1;
    ticks.push((t) => { const k = t < press + 0.1 ? 0 : t < rt ? 1 : 2; if (k !== cur) { btn.innerHTML = states[k]; cur = k; } });
    tl.fromTo(res, { opacity: 0, height: 0, padding: 0, marginTop: 0 }, { opacity: 1, height: "auto", padding: U() * 3, duration: 0.5, ease: "expo.out" }, rt);
    tl.from(res.querySelector(".icon"), { scale: 0, rotate: -90, duration: 0.5, ease: "back.out(2.4)" }, rt + 0.1);
    cues.push({ t: rt, type: "hit" });
    ticks.push((t) => { const sp2 = btn.querySelector(".sp"); if (sp2) sp2.style.transform = `rotate(${t * 480}deg)`; });
  }
  return { el, tl, ticks, cues };
};

// Verification code arriving: an SMS card, then the digits drop into boxes.
SCENES.code = (s, D) => {
  const tl = gsap.timeline({ paused: true }), ticks = [], cues = [];
  const el = h("div", "sc"); el.appendChild(header(s, tl, ticks, cues));
  const comp = h("div", "comp"); const card = h("div", "form card"); comp.appendChild(card); el.appendChild(comp);
  const digits = String(s.code || "000000").split("");
  card.innerHTML = `<div class="row">${iconBox("chat", "g")}<div><div class="t1">${rich(s.from || "New SMS")}</div><div class="t2">${rich(s.number || "")}</div></div><div class="time">now</div></div><div class="lab">${rich(s.label || "Your code")}</div><div class="code">${digits.map(() => "<b></b>").join("")}</div>${s.note ? `<div class="res">${iconBox("check", "g")}<div class="t1">${rich(s.note)}</div></div>` : ""}`;
  float3d(card, tl, 0.3, D);
  const boxes = card.querySelectorAll(".code b"); const r = rng(digits.length * 31);
  const seeds = digits.map(() => Math.floor(r() * 10));
  ticks.push((t) => boxes.forEach((b, i) => { const land = 1.3 + i * 0.12; b.textContent = t < 1.0 ? "" : t >= land ? digits[i] : String((seeds[i] + Math.floor(t / 0.05)) % 10); b.style.color = t >= land ? "#F4F2EE" : "rgba(255,90,31,.8)"; }));
  tl.from(boxes, { y: -U() * 5, opacity: 0, duration: 0.4, stagger: 0.06, ease: "back.out(2)" }, 0.9);
  tl.to(boxes, { boxShadow: "inset 0 0 0 2px #10B981", duration: 0.3, stagger: 0.12 }, 1.3);
  cues.push({ t: 1.0, type: "count", dur: 0.3 + digits.length * 0.12 });
  const res = card.querySelector(".res");
  if (res) { tl.from(res, { opacity: 0, y: U() * 3, duration: 0.5 }, 2.3); cues.push({ t: 2.3, type: "hit" }); }
  return { el, tl, ticks, cues };
};

// A big switch that flips between two sides, with a line of text that rolls to match.
SCENES.toggle = (s, D) => {
  const tl = gsap.timeline({ paused: true }), ticks = [], cues = [];
  const el = h("div", "sc"); el.appendChild(header(s, tl, ticks, cues));
  const comp = h("div", "comp"); comp.style.flexDirection = "column"; comp.style.gap = `${U() * 5}px`; el.appendChild(comp);
  const tg = h("div", "toggle", `<div class="th"></div><span>${rich(s.left || "₦")}</span><span>${rich(s.right || "$")}</span>`);
  comp.appendChild(tg);
  const card = h("div", "card list", ""); comp.appendChild(card);
  const labels = s.labels || [];
  const line = h("div", "li", `${iconBox(s.icon || "wallet", "o")}<span class="roll" style="font-size:calc(var(--u)*4.4);font-weight:600"><span class="in"></span></span>`); card.appendChild(line);
  const roll = line.querySelector(".roll .in"); labels.forEach((l) => roll.appendChild(h("span", "", rich(l))));
  tl.from(tg, { scale: 0.6, opacity: 0, duration: 0.8, ease: "back.out(1.8)" }, 0.4);
  tl.from(card, { y: U() * 8, opacity: 0, duration: 0.7, ease: "expo.out" }, 0.7);
  const flips = Math.max(1, labels.length - 1); const per = (D - 2) / flips; const u = U();
  for (let i = 1; i <= flips; i++) {
    const t = 1.4 + (i - 1) * per; const right = i % 2 === 1;
    tl.to(tg.querySelector(".th"), { x: right ? u * 29.8 : 0, duration: 0.5, ease: "back.out(1.6)" }, t);
    tl.to(roll, { y: `${-1.2 * i}em`, duration: 0.5, ease: "back.out(1.5)" }, t + 0.05);
    cues.push({ t, type: "tick" });
  }
  return { el, tl, ticks, cues };
};

SCENES.list = (s, D) => {
  const tl = gsap.timeline({ paused: true }), ticks = [], cues = [];
  const el = h("div", "sc"); el.appendChild(header(s, tl, ticks, cues));
  const comp = h("div", "comp"); const card = h("div", "list card"); comp.appendChild(card); el.appendChild(comp);
  const rows = (s.items || []).map((t) => { const r = h("div", "li", `<span class="ck">${icon(t.icon || "check")}</span><span>${rich(t.text || t)}</span>`); card.appendChild(r); return r; });
  float3d(card, tl, 0.3, D);
  const per = Math.min(0.55, (D - 2) / Math.max(1, rows.length));
  rows.forEach((r, i) => { const t = 0.9 + i * per; tl.from(r, { opacity: 0, x: -U() * 6, duration: 0.45, ease: "power3.out" }, t); tl.from(r.querySelector(".ck"), { scale: 0, rotate: -90, duration: 0.5, ease: "back.out(2.5)" }, t + 0.1); tl.to(r.querySelector(".ck"), { background: "#FF5A1F", color: "#fff", duration: 0.3 }, t + 0.35); cues.push({ t: t + 0.1, type: "tick" }); });
  return { el, tl, ticks, cues };
};

// Kokonut "Hold Button": press and hold fills the button, then an alert confirms what happens next.
SCENES.hold = (s, D) => {
  const tl = gsap.timeline({ paused: true }), ticks = [], cues = [];
  const el = h("div", "sc"); el.appendChild(header(s, tl, ticks, cues));
  const comp = h("div", "comp"); comp.style.flexDirection = "column"; comp.style.gap = `${U() * 4}px`; el.appendChild(comp);
  const b = h("div", "hold", `<div class="f"></div><span>${icon(s.icon || "shield").replace("<svg", '<svg style="width:1.2em;height:1.2em"')}${rich(s.button || "Hold to confirm")}</span>`); comp.appendChild(b);
  const hand = h("div", "", icon("hand")); hand.style.cssText = `position:absolute;width:${U() * 12}px;height:${U() * 12}px;color:#fff;filter:drop-shadow(0 6px 14px rgba(0,0,0,.6));`; b.appendChild(hand); hand.style.left = "55%"; hand.style.top = "40%";
  tl.from(b, { scale: 0.7, opacity: 0, duration: 0.7, ease: "back.out(1.8)" }, 0.5);
  tl.from(hand, { x: U() * 20, y: U() * 20, opacity: 0, duration: 0.5 }, 0.9);
  tl.to(hand, { scale: 0.88, duration: 0.15 }, 1.4);
  tl.fromTo(b.querySelector(".f"), { scaleX: 0 }, { scaleX: 1, duration: 1.3, ease: "power1.in" }, 1.45);
  tl.to(b, { x: () => U() * 0.6, duration: 0.05, repeat: 20, yoyo: true }, 1.7);
  tl.to(b.querySelector("span"), { color: "#fff", duration: 0.3 }, 2.2);
  tl.to(hand, { opacity: 0, scale: 1, duration: 0.3 }, 2.9);
  cues.push({ t: 1.45, type: "riser", dur: 1.3 }, { t: 2.75, type: "impact" });
  (s.alerts || []).forEach((a, i) => {
    const al = h("div", `alert ${a.tone || "ok"}`, `${iconBox(a.icon || "check", a.tone === "warn" ? "y" : "g")}<div><div class="t1">${rich(a.title)}</div><div class="t2" style="color:var(--fg2)">${rich(a.text || "")}</div></div>`);
    comp.appendChild(al);
    tl.from(al, { opacity: 0, y: U() * 6, scale: 0.95, duration: 0.6, ease: "expo.out" }, 3.0 + i * 0.5);
    cues.push({ t: 3.0 + i * 0.5, type: "pop" });
  });
  return { el, tl, ticks, cues };
};

// End card: an extruded 3D AP logo, gradient button with a shimmer, web address and both contacts.
SCENES.cta = (s, D) => {
  const tl = gsap.timeline({ paused: true }), ticks = [], cues = [];
  const el = h("div", "sc cta solo"); const head = h("div", "head"); el.appendChild(head);
  const logo = h("div", "logo3d"); head.appendChild(logo);
  const layers = 16; const u = U();
  for (let i = layers - 1; i >= 0; i--) {
    const k = i / layers; const glyph = i === 0 ? "#F4F2EE" : `hsl(225 8% ${22 - k * 12}%)`; const chev = i === 0 ? "#FF5A1F" : `hsl(16 85% ${32 - k * 18}%)`;
    const d = h("div", "", AP_MARK(glyph, chev)); d.style.cssText = `position:absolute;inset:0;transform:translateZ(${-i * u * 0.35}px)`; logo.appendChild(d);
  }
  const word = h("div", "word", "ALMIGHTY PUMPS"); head.appendChild(word);
  if (s.title) head.appendChild(textBlock(s.title, "title", s.effect || "split", 0.9, tl, ticks, cues));
  const btn = h("div", "gbtn", `<span class="sh"></span>${rich(s.button || "Sign up free")}`); head.appendChild(btn);
  const url = h("div", "url", esc(s.url || "almightypumps.com")); head.appendChild(url);
  const contacts = h("div", "contacts", `<div class="contact">${iconBox("mail", "z")}support@almightypumps.com</div><div class="contact">${iconBox("wa", "g")}WhatsApp +234 708 665 1436</div>`);
  head.appendChild(contacts);
  tl.fromTo(logo, { rotateY: -160, rotateX: 30, scale: 0.3, opacity: 0 }, { rotateY: 0, rotateX: 0, scale: 1, opacity: 1, duration: 1.2, ease: "expo.out" }, 0.1);
  tl.to(logo, { rotateY: 22, rotateX: -8, duration: D - 1.3, ease: "sine.inOut", yoyo: true, repeat: 1 }, 1.3);
  tl.from(word, { letterSpacing: "0.6em", opacity: 0, duration: 0.9, ease: "expo.out" }, 0.5);
  tl.from(btn, { scale: 0.5, opacity: 0, duration: 0.7, ease: "back.out(2)" }, 1.4);
  tl.to(btn.querySelector(".sh"), { x: "120%", duration: 0.9, ease: "power2.inOut", repeat: 2, repeatDelay: 0.6 }, 1.9);
  tl.from(url, { opacity: 0, y: u * 2, duration: 0.5 }, 1.7);
  tl.from(contacts.children, { opacity: 0, y: u * 3, scale: 0.9, duration: 0.5, stagger: 0.15, ease: "back.out(2)" }, 1.9);
  cues.push({ t: 0.1, type: "whoosh" }, { t: 0.9, type: "impact" }, { t: 1.4, type: "pop" }, { t: 1.9, type: "tick" }, { t: 2.05, type: "tick" });
  return { el, tl, ticks, cues };
};
