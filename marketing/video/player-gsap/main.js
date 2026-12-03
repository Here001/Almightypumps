// GSAP player: one master GSAP timeline per ad (paused) plus a background drawn from time, so
// window.seek(seconds) can show any frame. Same page contract as ../player/ (loadAd + seek).
/* global gsap */
import { makeBackground } from "./bg.js";
import { SCENES } from "./scenes.js";

gsap.ticker.lagSmoothing(0);
let master, scenes = [], drawBg;
const SOUND = { rise: "swoosh", zoom: "whoosh", iris: "swell", wipe: "whoosh", flip: "whoosh", slide: "whoosh", flash: "impact", glitch: "glitch" };

window.loadAd = async (ad, format) => {
  document.body.className = `f-${format}`;
  await Promise.all(["600 64px Geist", "400 64px Geist", "700 64px 'Space Grotesk'"].map((f) => document.fonts.load(f)));
  const W = innerWidth, H = innerHeight;
  const c2 = document.getElementById("bg2d"), cg = document.getElementById("bggl");
  c2.width = W; c2.height = H; cg.width = Math.round(W / 2); cg.height = Math.round(H / 2);
  const pal = ad.palette || ["#FF5A1F", "#6B3BFF"];
  document.documentElement.style.setProperty("--accent2", pal[1]);
  drawBg = makeBackground(ad.background || "paths", pal, c2, cg);

  const stage = document.getElementById("stage"), flash = document.getElementById("flash");
  master = gsap.timeline({ paused: true });
  scenes = []; const cues = []; let total = 0;
  for (const [i, s] of ad.scenes.entries()) {
    const make = SCENES[s.type];
    if (!make) throw new Error(`Unknown scene type "${s.type}". Use one of: ${Object.keys(SCENES).join(", ")}`);
    const D = Number(s.duration) || 3;
    const sc = make(s, D);
    stage.appendChild(sc.el);
    sc.tl.paused(false);
    master.add(sc.tl, total);
    const tr = s.transition || ad.transition || "rise";
    const u = Math.min(W, H) / 100;
    master.set(sc.el, { visibility: "visible" }, total);
    if (i > 0) {
      const from = { rise: { y: u * 10, opacity: 0, filter: "blur(10px)" }, zoom: { scale: 1.35, opacity: 0, filter: "blur(14px)" },
        iris: { clipPath: "circle(0% at 50% 50%)" }, wipe: { clipPath: "inset(0% 100% 0% 0%)" }, flip: { rotateY: 80, opacity: 0, transformOrigin: "0% 50%" },
        slide: { xPercent: 100 }, flash: { scale: 1.2, opacity: 0 }, glitch: { opacity: 0, skewX: 20, x: u * 6 } }[tr] || { opacity: 0 };
      const to = { y: 0, scale: 1, opacity: 1, filter: "blur(0px)", clipPath: tr === "iris" ? "circle(150% at 50% 50%)" : tr === "wipe" ? "inset(0% 0% 0% 0%)" : undefined, rotateY: 0, xPercent: 0, skewX: 0, x: 0 };
      for (const k of Object.keys(to)) if (to[k] === undefined || !(k in from)) delete to[k];
      master.fromTo(sc.el, from, { ...to, duration: tr === "glitch" ? 0.25 : 0.55, ease: tr === "glitch" ? "steps(4)" : "expo.out", immediateRender: false }, total);
      if (tr === "flash") master.fromTo(flash, { opacity: 0.9 }, { opacity: 0, duration: 0.5, ease: "power2.out", immediateRender: false }, total);
      cues.push({ t: total, type: SOUND[tr] || "whoosh" });
    }
    const next = ad.scenes[i + 1];
    if (next) {
      const ntr = next.transition || ad.transition || "rise";
      const out = ntr === "slide" ? { xPercent: -60, opacity: 0 } : ntr === "zoom" ? { scale: 0.8, opacity: 0, filter: "blur(10px)" } : ntr === "iris" || ntr === "wipe" ? { opacity: 0.0, scale: 0.97 } : { opacity: 0, y: -u * 6, filter: "blur(8px)" };
      master.to(sc.el, { ...out, duration: 0.3, ease: "power2.in" }, total + D - 0.3);
      master.set(sc.el, { visibility: "hidden" }, total + D);
    }
    for (const c of sc.cues) cues.push({ ...c, t: total + c.t });
    scenes.push({ ...sc, start: total, dur: D });
    total += D;
  }
  master.set({}, {}, total);
  window.duration = total;
  return { duration: total, cues: cues.filter((c) => c.t < total - 0.05).sort((a, b) => a.t - b.t) };
};

window.seek = async (T) => {
  master.seek(T, true);
  for (const sc of scenes) if (T >= sc.start - 0.01 && T < sc.start + sc.dur + 0.01) for (const f of sc.ticks) f(T - sc.start);
  drawBg(T);
};
