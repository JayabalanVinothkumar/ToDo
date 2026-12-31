"use strict";
{
/* ---------- constants (all sizes are in a 393 px wide design space) ---------- */
const W = 393, PX = 2.39, INSET = 12, CARD = W - INSET * 2, TILE = 184, ROPE_L = 6.5, ROPE_R = 386.5, PULL_X = 302;
const COLORS = {green: ["#0a7f42", "#fff3e3"], yellow: ["#ffc217", "#1b1713"], blue: ["#1f3fe4", "#fff"], purple: ["#af91ff", "#1b1713"], red: ["#ee3720", "#fff3e3"]};
const SHAPES = ["teeth", "trap", "round", "vee"], INK = "#1b1713", CREAM = "#f3e8d8", TAN = "#e0d0b6", PAPER = "#fff3e6";
const $ = id => document.getElementById(id), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const uid = () => Math.random().toString(36).slice(2, 9);
const buzz = n => { try { navigator.vibrate && navigator.vibrate(n); } catch {} };

/* ---------- time ---------- */
const keyOf = d => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const today = () => keyOf(new Date());
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const up5 = m => Math.ceil(m / 5) * 5;
const clock = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; return `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, "0")}`; };
const span = m => { const h = Math.floor(m / 60), r = m % 60; return [h && `${h} h`, (r || !h) && `${r} min`].filter(Boolean).join(" "); };

/* ---------- days ---------- */
const dateOf = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const plusDays = (k, n) => { const d = dateOf(k); d.setDate(d.getDate() + n); return keyOf(d); };
const dayName = k => k === today() ? "Today" : k === plusDays(today(), 1) ? "Tomorrow" : dateOf(k).toLocaleDateString("en-GB", {weekday: "short", day: "numeric", month: "short"}).replace(",", "");

/* ---------- state ---------- */
const KEY = "fit-my-day";
let store, cur = today(), cloud = null, seeded = false;   // store = {seen, at, days: {date: {tasks, events, plan}}}
const dayOf = k => store.days[k] || (store.days[k] = {tasks: [], events: [], plan: null});
const S = {                                               // the day on screen
  get tasks() { return dayOf(cur).tasks; }, set tasks(v) { dayOf(cur).tasks = v; },
  get events() { return dayOf(cur).events; }, set events(v) { dayOf(cur).events = v; },
  get plan() { return dayOf(cur).plan; }, set plan(v) { dayOf(cur).plan = v; }
};
function sample() {
  const n = nowMin(), s = Math.ceil((n + 10) / 60) * 60, e = (name, off, dur, shape) => ({id: uid(), name, start: s + off, dur, extra: 0, shape});
  return {seen: today(), at: 0, days: {[today()]: {plan: null,
    tasks: [["Groceries", 30, "green", "teeth"], ["Call the bank", 20, "yellow", "trap"], ["Reply to Sam", 10, "blue", "round"], ["Laundry", 30, "purple", "vee"]]
      .map(([name, dur, color, shape]) => ({id: uid(), name, dur, color, shape, extra: 0})),
    events: [e("Team sync", 0, 30, "round"), e("1:1 with Kai", 75, 30, "trap"), e("Design review", 135, 45, "teeth"), e("Client call", 210, 30, "vee")]}}};
}
// The first version kept a single day; read it as that day.
const upgrade = o => !o ? null : o.days ? o : Array.isArray(o.tasks) ? {seen: o.date, at: o.at || 0, days: {[o.date]: {tasks: o.tasks, events: o.events || [], plan: o.plan || null}}} : null;
// On a new day, tasks from days gone by move to today.
function rollover() {
  const t = today(); if (store.seen === t) return false;
  store.seen = t;
  const carried = [];
  for (const k of Object.keys(store.days).sort((a, b) => dateOf(a) - dateOf(b))) if (dateOf(k) < dateOf(t)) { carried.push(...store.days[k].tasks); delete store.days[k]; }
  carried.forEach(k => { k.extra = 0; });
  const d = dayOf(t); d.tasks.unshift(...carried);
  if (d.plan) settle(d);
  if (dateOf(cur) < dateOf(t)) cur = t;
  return true;
}
function save() {
  store.at = Date.now();
  for (const k of Object.keys(store.days)) { const d = store.days[k]; if (k !== cur && !d.tasks.length && !d.events.length) delete store.days[k]; }
  const json = JSON.stringify(store);
  try { localStorage.setItem(KEY, json); } catch {}
  if (cloud) { clearTimeout(save.t); save.t = setTimeout(() => cloud.set({json}).catch(() => {}), 500); }
}
function load() {
  try { store = upgrade(JSON.parse(localStorage.getItem(KEY))); } catch {}
  if (!store) { store = sample(); seeded = true; }
  rollover();
}

/* ---------- planning ---------- */
const evs = (d = S) => d.events.slice().sort((a, b) => a.start - b.start);
// Fill each gap, in order, with the tasks that use the most of it; ties go to more tasks, then to the oldest ones.
function fit(tasks, from) {
  const out = {}, left = tasks.slice(), events = evs().filter(e => e.start + e.dur + e.extra > from);
  let t = events.length && events[0].start - from < 30 ? events[0].start : from;
  const best = room => {
    let dp = new Map([[0, []]]);
    left.forEach((k, i) => {
      const add = new Map(dp);
      for (const [sum, set] of dp) {
        const s = sum + k.dur; if (s > room) continue;
        const cand = [...set, i], old = add.get(s);
        if (!old || cand.length > old.length) add.set(s, cand);
      }
      dp = add;
    });
    return dp.get(Math.max(...dp.keys()));
  };
  for (const e of events) {
    if (e.start > t) {
      let at = t;
      const pick = best(e.start - t);
      pick.forEach(i => { out[left[i].id] = at; at += left[i].dur; });
      pick.slice().reverse().forEach(i => left.splice(i, 1));
    }
    t = Math.max(t, e.start + e.dur + e.extra);
  }
  left.forEach(k => { out[k.id] = t; t += k.dur; });
  return out;
}
// After an edit: everything keeps its place unless it now collides, then it takes the next gap that holds it.
function settle(d, first) {
  const p = d.plan, at = {}, fixed = evs(d).map(e => [e.start, e.start + e.dur + e.extra]), busy = fixed.slice();
  const pos = t => t.id === first && t.id in p.at ? -1 : p.at[t.id] ?? Infinity;
  for (const t of d.tasks.slice().sort((a, b) => pos(a) - pos(b))) {
    const len = t.dur + t.extra; let s = p.at[t.id] ?? p.from;
    if (busy.some(([a, b]) => s < b && s + len > a)) for (const [a, b] of busy.sort((x, y) => x[0] - y[0])) { if (b <= s) continue; if (a - s >= len) break; s = Math.max(s, b); }
    at[t.id] = s; busy.push([s, s + len]);
  }
  let end = Math.max(p.from, ...fixed.map(f => f[1]));
  for (const t of d.tasks.filter(t => at[t.id] >= end).sort((a, b) => at[a.id] - at[b.id])) { at[t.id] = end; end += t.dur + t.extra; }
  p.at = at;
}
// The day as a list of rows: events, placed tasks, overruns and the free gaps between them.
function rows(from, placed, withTail) {
  const list = evs().filter(e => e.start + e.dur + e.extra > from).map(e => ({type: "event", o: e, start: e.start}));
  for (const t of S.tasks) if (placed && t.id in placed) list.push({type: "task", o: t, start: placed[t.id]});
  list.sort((a, b) => a.start - b.start);
  const out = [];
  let t = list.length && list[0].type === "event" && list[0].start - from < 30 ? list[0].start : from, shape = "round";
  for (const r of list) {
    if (r.start > t) out.push({type: "gap", id: "g" + t, start: t, dur: r.start - t, shape});
    const over = Math.max(0, t - r.start), dur = Math.max(5, r.o.dur - (r.type === "task" ? over : 0));
    out.push({type: r.type, id: r.o.id, o: r.o, start: r.start, dur, full: r.o.dur, shape: r.o.shape});
    shape = r.o.shape;
    t = Math.max(t, r.start + r.o.dur);
    if (r.o.extra > 0) { out.push({type: "extra", id: "x" + r.o.id, owner: r.o, start: t, dur: r.o.extra, shape}); t += r.o.extra; }
  }
  if (!list.length && withTail) out.push({type: "gap", id: "gAll", start: from, dur: 60, shape, all: true});
  return out;
}
const dayEnd = list => list.reduce((m, r) => Math.max(m, r.start + r.dur), 0);
const heightOf = r => r.type === "gap" ? Math.min(r.dur, 90) * PX : clamp(r.dur, r.type === "extra" ? 0 : 5, 120) * PX;

/* ---------- puzzle shapes ---------- */
const bez = (p, n = 7) => {           // "C"/"Q"/"L" command list -> points
  const out = []; let c = [0, 0];
  for (const s of p) {
    const e = s.slice(-2);
    if (s.length === 2) out.push(e);
    else for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      out.push(s.length === 4
        ? [u * u * c[0] + 2 * u * t * s[0] + t * t * e[0], u * u * c[1] + 2 * u * t * s[1] + t * t * e[1]]
        : [u ** 3 * c[0] + 3 * u * u * t * s[0] + 3 * u * t * t * s[2] + t ** 3 * e[0], u ** 3 * c[1] + 3 * u * u * t * s[1] + 3 * u * t * t * s[3] + t ** 3 * e[1]]);
    }
    c = e;
  }
  return out;
};
const NOTCH = {
  round: bez([[-18, 0], [-15.5, 0, -15, 2], [-12, 10, 0, 10], [12, 10, 15, 2], [15.5, 0, 18, 0]]),
  trap: bez([[-18, 0], [-15.8, 0, -15.2, 2.2], [-13.6, 8.6], [-13.2, 10, -11.8, 10], [11.8, 10], [13.2, 10, 13.6, 8.6], [15.2, 2.2], [15.8, 0, 18, 0]]),
  teeth: bez([[-18, 0], [-15.6, 0, -14.4, 2], [-10.8, 8.6], [-9.3, 11, -7.8, 8.6], [-1.6, 1], [0, -.6, 1.6, 1], [7.8, 8.6], [9.3, 11, 10.8, 8.6], [14.4, 2], [15.6, 0, 18, 0]]),
  vee: bez([[-18, 0], [-15.4, 0, -13, 1.8], [-3, 9], [0, 11, 3, 9], [13, 1.8], [15.4, 0, 18, 0]])
};
const f1 = n => Math.round(n * 100) / 100;
function outline(w, h, r, xc, top, td, bot, bd) {
  r = Math.min(r, h / 2, w / 2);
  const c = r * .45; let d = `M0 ${f1(r)}C0 ${f1(c)} ${f1(c)} 0 ${f1(r)} 0`;
  if (top && td > .1) for (const [x, y] of NOTCH[top]) d += `L${f1(xc + x)} ${f1(y * td / 10)}`;
  d += `L${f1(w - r)} 0C${f1(w - c)} 0 ${f1(w)} ${f1(c)} ${f1(w)} ${f1(r)}L${f1(w)} ${f1(h - r)}C${f1(w)} ${f1(h - c)} ${f1(w - c)} ${f1(h)} ${f1(w - r)} ${f1(h)}`;
  if (bot && bd > .1) for (let i = NOTCH[bot].length - 1; i >= 0; i--) d += `L${f1(xc + NOTCH[bot][i][0])} ${f1(h + NOTCH[bot][i][1] * bd / 10)}`;
  return d + `L${f1(r)} ${f1(h)}C${f1(c)} ${f1(h)} 0 ${f1(h - c)} 0 ${f1(h - r)}Z`;
}
const depth = (a, b) => Math.min(10, .24 * Math.min(a, b));

/* ---------- text sizing ---------- */
const ruler = document.createElement("span"), widths = new Map();
ruler.style.cssText = "position:absolute;visibility:hidden;white-space:pre;font-size:100px;letter-spacing:-.02em;left:0;top:0";
function textWidth(s, w = 800) {
  const k = w + s; if (widths.has(k)) return widths.get(k);
  if (!ruler.isConnected) document.body.append(ruler);
  ruler.style.fontWeight = w; ruler.textContent = s;
  const v = ruler.getBoundingClientRect().width / 100 || .5; widths.set(k, v); return v;
}
const ramp = (h, pts) => { for (let i = 1; i < pts.length; i++) if (h <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], clamp((h - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]), 0, 1)); return pts.at(-1)[1]; };
const pileFs = (name, dur) => { const h = tileH(dur); return Math.min(ramp(h, [[24, 20.5], [48, 21.5], [72, 35], [108, 64], [160, 76]]), (TILE - 28 - (h < 60 ? 27 : 0)) / textWidth(name || "What is it?")); };
const slotFs = (name, h) => Math.min(ramp(h, [[12, 12], [24, 21.5], [48, 38], [72, 51], [108, 84], [200, 92]]), 276 / textWidth(name || " "));
const eventFs = (name, h) => Math.min(ramp(h, [[12, 12], [24, 20], [60, 32]]), 272 / textWidth(name || " ", 700));
const tileH = dur => clamp(dur, 10, 100) * PX;

/* ---------- blocks ---------- */
const blocks = new Map(), tilesEl = $("tiles"), blocksEl = $("blocks");
const NS = "http://www.w3.org/2000/svg";
class Block {
  constructor(id, kind) {
    this.id = id; this.kind = kind;
    const el = this.el = document.createElement("div"); el.className = "blk";
    const svg = document.createElementNS(NS, "svg");
    this.edge = document.createElementNS(NS, "path"); this.edge.setAttribute("class", "edge");
    this.face = document.createElementNS(NS, "path"); this.glow = document.createElementNS(NS, "path"); this.glow.setAttribute("fill", "#fff");
    svg.append(this.edge, this.face, this.glow);
    const mk = c => { const s = document.createElement("span"); s.className = c; return s; };
    this.hit = document.createElement("div"); this.hit.className = "hit";
    this.nm = mk("nm"); this.tm = mk("tm"); this.mn = mk("mn");
    this.grip = document.createElement("div"); this.grip.className = "grip";
    el.append(svg, this.hit, this.nm, this.tm, this.mn, this.grip);
    Object.assign(this, {x: 0, y: 0, w: CARD, h: 40, rot: 0, r: 12, s: 1, vy: 0, m: 1, flash: 0, off: 0, bg: INK, fg: CREAM, name: "", time: "", mins: "", top: null, td: 0, bot: null, bd: 0, seal: 0, sealed: false, pop: 0, vert: 0});
  }
  paint() {
    const {w, h, m} = this, tile = this.kind === "task", xc = lerp(w - 40, 285 - this.x0(), m);
    const d = outline(w, h, this.r, xc, this.top, this.td, this.bot, this.bd * m);
    this.face.setAttribute("d", d); this.face.setAttribute("fill", this.bg);
    const edge = this.kind === "gap" || this.kind === "extra" ? 0 : 2 * (1 - this.seal);
    this.edge.style.display = edge > .05 ? "" : "none";
    if (edge > .05) { this.edge.setAttribute("d", outline(w, h, this.r, xc, this.top, this.td, this.bot, this.bd * m)); this.edge.setAttribute("fill", this.bg); this.edge.setAttribute("transform", `translate(0 ${f1(edge)})`); }
    this.glow.style.display = this.flash > .01 ? "" : "none";
    if (this.flash > .01) { this.glow.setAttribute("d", d); this.glow.setAttribute("opacity", f1(this.flash)); }
    const c = Math.cos(this.rot), n = Math.sin(this.rot), s = this.s, cx = this.x + w / 2, cy = this.y + h / 2;
    this.el.style.transform = `matrix(${c * s},${n * s},${-n * s},${c * s},${f1(cx - (c * w / 2 - n * h / 2) * s)},${f1(cy - (n * w / 2 + c * h / 2) * s)})`;
    this.hit.style.width = w + "px"; this.hit.style.height = h + "px";
    this.el.style.color = this.fg;
    this.text(tile);
  }
  x0() { return this.home ? INSET : this.x; }
  text(tile) {
    const {w, h, m} = this, one = h < 60, set = (el, txt, x, y, fs, op = 1, sy = 1, room = 0) => {
      const long = room && textWidth(txt || " ") * fs > room + 2, lines = long ? Math.max(1, Math.min(3, Math.floor((h - (tile && m < .5 ? 26 : 8)) / (fs * 1.08)))) : 0;
      if (el._l !== lines) { el._l = lines; el.classList.toggle("wrap", !!lines); el.style.webkitLineClamp = lines || ""; }
      el.style.width = lines ? room + "px" : "";
      if (el._t !== txt && !el._own) el.textContent = el._t = txt;
      el.style.display = txt && op > .01 ? "" : "none"; if (!txt) return;
      el.style.fontSize = f1(fs) + "px"; el.style.opacity = f1(op);
      el.style.transform = `translate(${f1(x)}px,${f1(y)}px) translateY(-50%)${sy !== 1 ? ` scaleY(${f1(sy)})` : ""}`;
    };
    const pad = lerp(13, 25 - this.x0(), m), veil = this.veil ?? 1;
    if (tile) {
      const a = pileFs(this.name, this.dur), H = this.h0 || h, b = slotFs(this.name, H), fs = lerp(a, b, m);
      const pileY = one ? h * .49 : (h - 20) / 2, sy = m > .99 && this.h0 ? clamp(h / this.h0, .15, 1) : 1;
      set(this.nm, this.name, pad, lerp(pileY, h * .49, m), Math.max(fs, Math.min(17, h * .8)), veil, sy, lerp(TILE - 26 - (one ? 27 : 0), 276, m));
      const nw = one ? Math.min(textWidth(this.name || "What is it?") * Math.max(a, Math.min(17, h * .8)), TILE - 53) + 8 : 0;
      set(this.mn, one ? String(this.dur) : this.mins, 13 + nw, one ? h * .5 : h - 16, one ? 16 : 16.5, 1 - clamp(m * 2.5, 0, 1));
      set(this.tm, this.time, 0, Math.min(h / 2, 18), 16.5, clamp(m * 6 - 5, 0, 1) * clamp(h / 14, 0, 1) * veil);
      this.tm.style.left = 366 - this.x0() - textWidth(this.time, 600) * 16.5 * 1.02 + "px";
    } else if (this.kind === "event") {
      this.nm.style.fontWeight = 700;
      set(this.nm, this.name, pad, h * .51, Math.max(eventFs(this.name, h), Math.min(17, h * .8)), veil, 1, 272);
      set(this.tm, this.time, 0, Math.min(h / 2, 18), 16.5, veil);
      this.tm.style.left = 366 - this.x0() - textWidth(this.time, 600) * 16.5 * 1.02 + "px";
    } else if (this.kind === "gap") {
      set(this.mn, this.mins, pad, h / 2 - (h < 40 ? 0 : 1), clamp(h * .5, 6, 14.5), clamp((h - 8) / 8, 0, 1) * (1 - this.off));
    } else {
      this.nm.style.fontWeight = 800;
      set(this.nm, this.name, pad, h * .51, Math.min(ramp(h, [[0, 2], [12, 11], [24, 22], [36, 33], [72, 45], [140, 60]]), 60), clamp(h / 8, 0, 1));
    }
  }
}
function block(id, kind, parent) {
  let b = blocks.get(id);
  if (!b) { b = new Block(id, kind); blocks.set(id, b); parent.append(b.el); b.fresh = true; }
  else if (b.el.parentNode !== parent) parent.append(b.el);
  return b;
}
function drop(id) { const b = blocks.get(id); if (b) { b.el.remove(); blocks.delete(id); } }

/* ---------- layout and mode ---------- */
let SC = 1, H = 852, T = 54, B = 20, framed = false;
let mode = "todo";                 // todo | flying | plan
let from = 0, dayY = 0, pileY = 0, landed = {}, sealing = null, planScrolled = false, ropeY = 466;
const scroll = $("scroll"), page = $("page"), free = $("free");
const kickDay = {y: 0, v: 0, to: 0};
function measure() {
  const vw = innerWidth, vh = innerHeight, cs = getComputedStyle($("probe"));
  framed = vw > 520 && vh > 420 || vw > vh * 1.05;
  document.documentElement.classList.toggle("framed", framed);
  const dev = $("device").style;
  if (framed) {
    SC = Math.min(1, (vh - 48) / 876); H = 852; T = 54; B = 20;
    Object.assign(dev, {width: 393 + 24 + "px", height: 876 + "px", left: (vw - 417 * SC) / 2 + "px", top: (vh - 876 * SC) / 2 + "px", transform: `scale(${SC})`, transformOrigin: "0 0"});
    Object.assign($("stage").style, {left: "12px", top: "12px", transform: ""});
  } else {
    SC = vw / W; H = vh / SC; T = Math.max(14, parseFloat(cs.paddingTop) / SC || 0); B = Math.max(12, parseFloat(cs.paddingBottom) / SC || 0);
    Object.assign(dev, {width: "", height: "", left: "", top: "", transform: ""});
    Object.assign($("stage").style, {left: "0", top: "0", transform: `scale(${SC})`});
  }
  $("stage").style.height = H + "px";
  ropeY = Math.round(T + clamp((H - T) * .516, 330, 430));
  document.querySelector("h1").style.top = T + 11 + "px"; $("count").style.top = T + 70 + "px";
  $("add").style.top = T + 14 + "px"; $("up").style.top = H - B - 73 + 10 + "px";
  $("fade").style.height = T + 26 + "px";
  if (mode === "todo") kickDay.y = kickDay.to = ropeY + 97; else kickDay.y = kickDay.to = T + 86;
}
const viewFrom = () => cur === today() ? up5(nowMin()) : Math.min(540, ...S.events.map(e => e.start));
function curRows() {
  if (mode === "todo") return rows(from, null, true);
  return rows(S.plan ? S.plan.from : from, landed, false);
}
let list = [], endY = 0;
// Give every row its target; blocks ease towards it.
function layout(snap) {
  list = curRows();
  let y = 0; const keep = new Set();
  list.forEach((r, i) => {
    const h = heightOf(r), b = block(r.id, r.type, r.type === "task" && !blocks.get(r.id)?.settled ? tilesEl : blocksEl), next = list[i + 1], prev = list[i - 1];
    keep.add(r.id); b.row = r; b.i = i;
    b.ty = y; b.th = h; y += h;
    b.shape = r.shape;
    b.topT = prev && r.type !== "extra" ? prev.shape : null; b.tdT = prev ? depth(heightOf(prev), h) : 0;
    b.botT = next && next.type === "extra" ? null : r.shape; b.bdT = next ? depth(h, heightOf(next)) : 0;
    if (r.type === "event") Object.assign(b, {name: r.o.name, time: clock(r.start), bg: prev?.type === "event" && prev.o !== r.o && !(i % 2) ? "#2b241d" : INK, fg: CREAM});
    if (r.type === "gap") Object.assign(b, {mins: r.all ? `Free from ${clock(r.start)}` : span(r.dur) + " free", bg: TAN, fg: "#7b6a54"});
    if (r.type === "extra") Object.assign(b, {name: `+${r.dur} min`, bg: PAPER, fg: INK});
    if (r.type === "task") Object.assign(b, {name: r.o.name, time: clock(r.start), dur: r.o.dur, mins: r.o.dur + " min", h0: clamp(r.full, 5, 120) * PX, bg: COLORS[r.o.color][0], fg: COLORS[r.o.color][1]});
    b.el.style.zIndex = r.type === "gap" ? 1 : r.type === "extra" ? 2 : 3 + list.length - i;
    b.grip.style.display = mode === "plan" && planScrolled && (h >= 44 || r.type === "extra") && r.type !== "gap" && !(r.type !== "extra" && r.o.extra > 0) || drag && drag.bid === r.id ? "block" : "none";
    if (snap || b.fresh) { b.fresh = false; if (mode === "plan") { b.sealed = true; b.seal = 1; } b.y = kickDay.y + b.ty; b.h = h; b.top = b.topT; b.bot = b.botT; b.td = b.tdT; b.bd = b.bdT; b.vy = 0; if (r.type !== "task" || snap) { b.x = INSET; b.w = CARD; b.m = 1; b.rot = 0; b.s = 1; b.settled = true; } }
  });
  endY = y;
  for (const [id, b] of blocks) if (b.kind !== "task" && !keep.has(id)) drop(id);
  wake();
}
function sizePage() {
  const base = kickDay.y + endY;
  if (mode === "plan" && free.classList.contains("on")) {
    if (!sizePage.h) sizePage.h = Math.max(base + 373 + 84, H + 40);
    const ph = Math.max(290 + 84, sizePage.h - base);
    page.style.height = base + ph + "px"; return ph;
  }
  sizePage.h = 0;
  page.style.height = (mode === "todo" ? Math.max(H, base + 110) : Math.max(H, base + 40)) + "px";
  return 0;
}

/* ---------- physics ---------- */
const M = Matter;
let eng = null, segs = [], walls = [], grab = null;
const rope = {d: 0, v: 0, held: false};
const SEG = 26;
const ropeAt = x => {
  const d = rope.d; if (x <= ROPE_L || x >= ROPE_R) return 0;
  if (d < 0) return d * Math.sin(Math.PI * (x - ROPE_L) / (ROPE_R - ROPE_L));
  return x < PULL_X ? d * (1 - Math.pow(1 - (x - ROPE_L) / (PULL_X - ROPE_L), 1.55)) : d * (1 - Math.pow(1 - (ROPE_R - x) / (ROPE_R - PULL_X), 2.1));
};
const crowd = () => { const a = S.tasks.reduce((n, t) => n + TILE * tileH(t.dur), 0); return Math.min(1, Math.sqrt((W * (ropeY - T - 100) * .5) / Math.max(a, 1))); };
let tileScale = 1;
function world(floor) {
  if (eng) M.Engine.clear(eng);
  eng = M.Engine.create({enableSleeping: false, positionIterations: 10, velocityIterations: 8});
  eng.gravity.y = 1.35;
  const st = {isStatic: true, friction: .9, restitution: 0};
  walls = [M.Bodies.rectangle(-34, 0, 84, 6000, {...st, friction: .9}), M.Bodies.rectangle(W + 34, 0, 84, 6000, {...st, friction: .9})];
  segs = [];
  if (floor != null) walls.push(M.Bodies.rectangle(W / 2, floor + 60, 900, 120, {...st, friction: .4}));
  else for (let i = 0; i < SEG; i++) segs.push(M.Bodies.rectangle(0, 0, 24, 60, st));
  M.Composite.add(eng.world, [...walls, ...segs]);
  if (floor == null) placeRope(true);
}
function placeRope(hard) {
  const dx = (ROPE_R - ROPE_L + 20) / SEG;
  segs.forEach((s, i) => {
    const x = ROPE_L - 10 + dx * (i + .5), y0 = ropeAt(x - dx / 2), y1 = ropeAt(x + dx / 2), a = Math.atan2(y1 - y0, dx);
    const y = ropeY - 2 + (y0 + y1) / 2, px = x - Math.sin(a) * 30, py = y + Math.cos(a) * 30, vx = px - s.position.x, vy = py - s.position.y;
    M.Body.setPosition(s, {x: px, y: py}); M.Body.setAngle(s, a);
    M.Body.setVelocity(s, hard ? {x: 0, y: 0} : {x: clamp(vx, -9, 9), y: clamp(vy, -16, 16)});
  });
}
function addBody(b, x, y, a, opt = {}) {
  const w = TILE * tileScale, h = tileH(b.dur) * tileScale;
  b.body = M.Bodies.rectangle(x, y, w, h, {angle: a, density: .0012, friction: .8, frictionStatic: 1.2, frictionAir: .012, restitution: .12, chamfer: {radius: Math.min(9, h * .35)}, ...opt});
  M.Composite.add(eng.world, b.body);
}
const removeBody = b => { if (b.body) { M.Composite.remove(eng.world, b.body); b.body = null; } };
const REST = [[104, -37, 0], [122, -92, 0], [134, -127, 0], [312, -84, -.84]];  // resting pose of the first four tiles
function pileTile(t) {
  let b = blocks.get(t.id);
  if (!b) b = block(t.id, "task", tilesEl); else if (b.el.parentNode !== tilesEl) tilesEl.append(b.el);
  const [bg, fg] = COLORS[t.color];
  Object.assign(b, {name: t.name, dur: t.dur, mins: t.dur + " min", time: "", bg, fg, m: 0, settled: false, fresh: false, w: TILE, h: tileH(t.dur), r: 11, top: t.shape, td: Math.min(10, tileH(t.dur) * .25), bd: 0, s: tileScale, seal: 0, sealed: false, h0: 0, veil: 1, flash: 0, home: null, row: null, x: b.x || 0, vs: 0});
  b.el.classList.add("tile", "sh"); b.el.classList.remove("fly"); b.grip.style.display = "none"; b.el.style.zIndex = "";
  return b;
}
function buildPile(poseFn) {
  tileScale = crowd(); world(null); rope.d = rope.v = 0; placeRope(true);
  let y = ropeY - 40;
  S.tasks.forEach((t, i) => {
    const b = pileTile(t); b.body = null;
    const h = b.h * tileScale, p = poseFn ? poseFn(i, h) : [i % 2 ? 275 : 112, y - h / 2, (i % 3 - 1) * .12];
    if (!poseFn && i % 2) y -= Math.max(h, 40) + 14;
    addBody(b, ...p);
  });
}
const isDemo = () => S.tasks.length === 4 && S.tasks.map(t => t.dur).join() === "30,20,10,30";
function restPile() {               // settle quietly, off screen, before the first paint
  buildPile(isDemo() ? i => [REST[i][0], ropeY + REST[i][1], REST[i][2]] : null);
  for (let i = 0; i < 260; i++) M.Engine.update(eng, 1000 / 60);
  syncBodies();
}
function syncBodies() {
  for (const b of blocks.values()) if (b.body) {
    b.x = b.body.position.x - b.w / 2; b.y = b.body.position.y - b.h / 2; b.rot = b.body.angle;
    if (mode === "todo" && b.body.position.y > ropeY + 260) { M.Body.setPosition(b.body, {x: W / 2, y: T + 40}); M.Body.setVelocity(b.body, {x: 0, y: 0}); }
  }
}

/* ---------- frame loop ---------- */
let raf = 0, last = 0, busy = 0, acc = 0;
const wake = (ms = 900) => { busy = Math.max(busy, performance.now() + ms); if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
const timers = [];
const after = (ms, fn) => { timers.push({at: ms, fn}); wake(ms + 900); };
let clockMs = 0;
function frame(now) {
  raf = 0;
  const dt = Math.min(34, now - last); last = now; clockMs += dt;
  for (let i = 0; i < timers.length; i++) { timers[i].at -= dt; }
  for (const t of timers.filter(t => t.at <= 0)) { timers.splice(timers.indexOf(t), 1); t.fn(); }
  step(dt); render();
  if (now < busy || timers.length || rope.held || drag || grab || moving()) raf = requestAnimationFrame(frame);
}
const moving = () => { for (const b of blocks.values()) if (b.home || b.body && (b.body.speed > .08 || Math.abs(b.body.angularSpeed) > .002)) return true; return false; };
const spring = (o, k, c, dt) => { const n = 2, h = dt / 1000 / n; for (let i = 0; i < n; i++) { o.v += ((o.to - o.y) * k - o.v * c) * h; o.y += o.v * h; } };
function step(dt) {
  if (!rope.held) { const n = 4, h = dt / 1000 / n; for (let i = 0; i < n; i++) { rope.v += (-rope.d * 900 - rope.v * 15) * h; rope.d += rope.v * h; } if (Math.abs(rope.d) < .1 && Math.abs(rope.v) < 2) rope.d = rope.v = 0; }
  if (eng) {
    acc += dt; let n = 0;
    while (acc >= 1000 / 60 - .5 && n++ < 3) {
      acc -= 1000 / 60;
      if (segs.length) placeRope();
      if (grab && grab.b.body) { const p = grab.b.body; M.Body.setVelocity(p, {x: clamp((grab.x - p.position.x) * .3, -26, 26), y: clamp((grab.y - p.position.y) * .3, -26, 26)}); M.Body.setAngularVelocity(p, p.angularVelocity * .8); }
      M.Engine.update(eng, 1000 / 60);
    }
    if (acc > 60) acc = 0;
    syncBodies();
  }
  spring(kickDay, 150, 22, dt);
  const e = 1 - Math.exp(-dt / 70);
  for (const b of blocks.values()) {
    if (b.vs !== undefined && b.body) { b.s += (tileScale - b.s) * (1 - Math.exp(-dt / 75)); }
    if (b.flash > 0) b.flash = Math.max(0, b.flash - dt / 420);
    if (b.home) { flyHome(b, dt); continue; }
    if (b.body || !b.row || b.th == null) continue;
    const shift = sealing && !b.sealed ? b.i * 9 * sealing.open : 0, goal = kickDay.y + b.ty + shift;
    if (drag && !drag.done) { b.y = goal; b.h = b.th; }
    else { const o = {y: b.y - goal, v: b.vy, to: 0}; spring(o, 420, 30, dt); b.y = goal + o.y; b.vy = o.v; b.h += (b.th - b.h) * e; }
    b.seal += ((b.sealed ? 1 : 0) - b.seal) * (1 - Math.exp(-dt / 45));
    if (b.pop > 0) b.pop = Math.max(0, b.pop - dt / 260);
    const inset = INSET * (1 - b.seal) - b.pop * 7, vert = b.kind === "gap" || b.kind === "extra" ? 0 : 1 * (1 - b.seal);
    b.x = inset; b.w = W - inset * 2; b.r = (b.kind === "gap" || b.kind === "extra" ? 0 : 12) * (1 - b.seal); b.vert = vert; b.m = 1; b.rot = 0; b.s = 1;
    b.td += (b.tdT - b.td) * e; b.bd += (b.bdT - b.bd) * e; b.top = b.topT; b.bot = b.botT;
  }
  if (sealing) sealing.open += (sealing.to - sealing.open) * (1 - Math.exp(-dt / 60));
}
function render() {
  const st = scroll.scrollTop;
  $("todayTitle").style.transform = `translateY(${f1(kickDay.y - 42 - 26)}px)`;
  $("todayTitle").style.opacity = mode === "todo" ? 1 : clamp((kickDay.y - 42 - st - T * .6) / 30, 0, 1);
  $("todo").style.transform = `translateY(${f1(pileY)}px)`;
  document.querySelector("#todo h1").style.opacity = $("count").style.opacity = clamp(1 + (pileY - (mode === "todo" ? st : 0)) / 50, 0, 1);
  if (mode !== "plan") {
    let d = `M${ROPE_L} ${ropeY}`; for (let x = ROPE_L; x <= ROPE_R; x += 10) d += `L${x} ${f1(ropeY + ropeAt(x))}`;
    const r = $("rope"); r.firstElementChild.setAttribute("d", d + `L${ROPE_R} ${ropeY}`);
    [...r.querySelectorAll("circle")].forEach((c, i) => { c.setAttribute("cx", i ? ROPE_R : ROPE_L); c.setAttribute("cy", ropeY); });
    $("fit").style.transform = `translateY(${f1(ropeY + 2 + Math.max(ropeAt(PULL_X), -60))}px)`;
  }
  for (const b of blocks.values()) {
    if (b.row && !b.body && !b.home && b.m === 1) {
      const y = b.y, h = b.h; b.veil = mode === "plan" ? clamp((y + h / 2 - st - T * .55) / Math.max(T * .6, 16), 0, 1) : 1;
      if (y - st > H + 60 || y + h - st < -60) { b.el.style.visibility = "hidden"; continue; }
      b.y += b.vert; b.h = Math.max(.5, h - b.vert * 2); b.el.style.visibility = ""; b.paint(); b.y = y; b.h = h;
      if (b.grip.style.display === "block") b.grip.style.opacity = b.veil, b.grip.style.transform = `translate(${f1(W - 110 - 12 - b.x)}px,${f1(b.h - 30)}px)`;
    } else {
      const dy = b.body && mode !== "plan" ? pileY : 0, y = b.y; b.y += dy; b.el.style.visibility = ""; b.paint(); b.y = y;
    }
  }
  const ph = sizePage();
  if (ph) {
    // While a displaced task is in the air the sun already shows through where it will land.
    let air = 0; for (let i = list.length - 1; i >= 0 && blocks.get(list[i].id)?.home; i--) air += heightOf(list[i]);
    const rem = clamp(page.offsetHeight - H - st, 0, 400), base = kickDay.y + endY - air, tall = Math.max(0, ph - 84 - 373);
    free.style.transform = `translateY(${f1(base)}px)`; free.style.height = ph + air + 1 + "px";
    $("freeText").style.transform = `translateY(${f1(air + tall / 2 - .62 * rem)}px)`;
    $("sun").style.transform = `translateY(${f1(air + 377 + tall - .36 * rem)}px)`;
    $("ground").style.transform = `translateY(${f1(air + ph - 84 - .72 * rem)}px)`;
    $("up").classList.toggle("on", rem < 60 && !loop && !composing);
  } else $("up").classList.remove("on");
  if (mode === "todo") { const o = clamp(1 - st / 60, 0, 1); $("add").style.opacity = composing ? 1 : o; $("add").style.pointerEvents = o > .3 ? "" : "none"; $("fade").style.opacity = clamp(st / 40, 0, 1); }
  else { $("add").style.opacity = mode === "flying" ? clamp(1 + pileY / 90, 0, 1) : 0; $("add").style.pointerEvents = "none"; if (composing) { $("add").style.opacity = 1; $("add").style.pointerEvents = ""; } $("fade").style.opacity = 0; }
  if (framed) {
    let c = "#f2e6d5", foot = false;
    if (mode === "plan") { const y = st + 29; for (const b of blocks.values()) if (b.row && b.sealed && b.y <= y && b.y + b.h > y) c = b.bg; foot = !!ph && page.offsetHeight - 90 < st + H; }
    const v = parseInt(c.slice(1), 16), lum = (v >> 16) * .3 + (v >> 8 & 255) * .59 + (v & 255) * .11;
    $("status").style.color = lum < 130 ? "#fff" : INK; $("home").style.color = foot ? "#f3dfe6" : INK;
  }
}

/* ---------- header count ---------- */
function count() {
  const extra = composing && composing.kind === "task" ? composing : null;
  const l = S.tasks.filter(t => !extra || t.id !== extra.id).map(t => t.dur); if (extra) l.push(parse().dur);
  $("count").textContent = l.length ? `${l.length} ${l.length === 1 ? "thing" : "things"}, ${span(l.reduce((a, b) => a + b, 0))}` : "Nothing to do";
  $("fit").classList.toggle("off", !!composing || !S.tasks.length);
}

/* ---------- Fit my day ---------- */
{
  const btn = $("fit"); let y0 = 0, moved = false, id = null;
  btn.addEventListener("pointerdown", e => {
    if (composing || !S.tasks.length || mode !== "todo") return;
    id = e.pointerId; y0 = e.clientY; moved = false; rope.held = true; btn.classList.add("held");
    try { btn.setPointerCapture(id); } catch {} wake();
  });
  btn.addEventListener("pointermove", e => {
    if (e.pointerId !== id) return;
    const d = Math.max(0, (e.clientY - y0) / (framed ? SC : SC)); if (d > 4) moved = true;
    rope.d = d < 70 ? d : 70 + 62 * (1 - Math.exp(-(d - 70) / 62));
  });
  const end = e => {
    if (e.pointerId !== id) return; id = null; btn.classList.remove("held");
    if (e.type === "pointercancel") { rope.held = false; return; }
    if (moved) { rope.held = false; if (rope.d > 34) launch(); else wake(); }
    else autoPull();
  };
  btn.addEventListener("pointerup", end); btn.addEventListener("pointercancel", end);
  btn.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && !e.repeat && !composing && S.tasks.length && mode === "todo") { e.preventDefault(); autoPull(); } });
}
function autoPull() {
  if (mode !== "todo" || autoPull.on) return; autoPull.on = true; rope.held = true;
  const t0 = performance.now();
  const go = now => { const t = clamp((now - t0) / 380, 0, 1); rope.d = 98 * (1 - (1 - t) ** 2); wake(); if (t < 1) requestAnimationFrame(go); else { autoPull.on = false; rope.held = false; launch(); } };
  requestAnimationFrame(go);
}
function launch() {
  if (mode !== "todo") return;
  const power = clamp(rope.d / 98, .4, 1.25);
  mode = "flying"; landed = {}; buzz(12);
  from = viewFrom();
  const place = fit(S.tasks, from);
  S.plan = {from, at: place}; save();
  if (calm.matches || document.hidden) return finishInstant();
  rope.v = -power * 1500;
  segs.forEach(s => { s.collisionFilter.mask = 0; });
  M.Composite.remove(eng.world, segs); segs = [];
  const st = scroll.scrollTop;
  for (const t of S.tasks) { const b = blocks.get(t.id); if (b.body) { M.Body.setVelocity(b.body, {x: (Math.random() - .5) * 5, y: -(17 + Math.random() * 6) * power}); M.Body.setAngularVelocity(b.body, (Math.random() - .5) * .14 + (b.body.position.x > 200 ? .04 : -.02)); } b.el.classList.add("fly"); }
  // The page rides down to Today while the pile leaves over the top.
  kickDay.y -= st; scroll.scrollTop = 0; pileY = -st; kickDay.to = T + 86;
  const t0 = clockMs; const ride = () => { const t = (clockMs - t0) / 520; pileY = -st - (ropeY + 140) * Math.min(1.4, t * t * 1.1 + t * .35); if (t < 1.4 && mode === "flying") after(1, ride); }; ride();
  after(560, rain);
}
function rain() {
  for (const t of S.tasks) removeBody(blocks.get(t.id));
  $("todo").style.visibility = "hidden"; pileY = 0; rope.d = rope.v = 0; tileScale = 1; world(H - 14);
  const n = S.tasks.length, gap = Math.min(170, 1200 / n);
  S.tasks.forEach((t, i) => {
    const b = blocks.get(t.id); b.y = -400; b.x = 0;
    after(i * gap, () => { const right = i % 2; addBody(b, 100 + ((i * 97) % 190), -90, (Math.random() - .5) * 1.6 + (right ? 1.2 : -1), {restitution: .32, friction: .2, frictionAir: .008}); b.s = 1; M.Body.setVelocity(b.body, {x: right ? -2 : 1.6, y: 3}); M.Body.setAngularVelocity(b.body, (i % 2 ? 1 : -1) * (.05 + Math.random() * .05)); });
  });
  const order = [...S.tasks.filter(t => t.dur <= 20), ...S.tasks.filter(t => t.dur > 20)], small = S.tasks.filter(t => t.dur <= 20).length;
  const beat = Math.min(170, 1300 / n), dropAt = t => S.tasks.indexOf(t) * gap;
  let lastAt = 0;
  order.forEach((t, k) => {
    let at = k < small ? 620 + k * beat : (small ? 1450 : 900) + (k - small) * beat;
    at = Math.max(at, dropAt(t) + 520);
    const leap = k === n - 1 && n > 2; if (leap) at += 260;
    after(at, () => goHome(t, leap)); lastAt = Math.max(lastAt, at + (leap ? 1050 : 360));
  });
  after(lastAt + 60, seal);
}
function goHome(t, leap) {
  const b = blocks.get(t.id), start = S.plan.at[t.id];
  removeBody(b);
  const all = rows(S.plan.from, {...landed, [t.id]: start}, false); let y = 0; for (const r of all) { if (r.id === t.id) break; y += heightOf(r); }
  const turn = Math.PI * 2, a = b.rot, end = Math.round(a / turn) * turn + (leap ? (Math.random() < .5 ? turn : -turn) : 0);
  b.home = {t: 0, ms: leap ? 1000 : 330, x: b.x, y: b.y, w: b.w, h: b.h, r: a, r1: end, ty: y, arc: leap ? Math.max(90, Math.min(b.y, kickDay.to + y) - (T + 30)) : 0, task: t, start, leap};
  Object.assign(b, {time: clock(start)});
  b.el.style.zIndex = 60; wake();
}
function flyHome(b, dt) {
  const h = b.home; h.t += dt / h.ms;
  const t = Math.min(1, h.t), p = h.leap ? t : t * t * (3 - 2 * t), late = h.leap ? clamp((t - .74) / .26, 0, 1) : clamp((t - .4) / .6, 0, 1), m = late * late * (3 - 2 * late);
  const th = clamp(h.task.dur, 5, 120) * PX - 2;
  b.w = lerp(h.w, CARD, m); b.h = lerp(h.h, th, m);
  const cx = lerp(h.x + h.w / 2, W / 2, p), cy = lerp(h.y + h.h / 2, kickDay.y + h.ty + th / 2 + 1, p) - h.arc * 4 * p * (1 - p);
  b.x = cx - b.w / 2; b.y = cy - b.h / 2; b.rot = lerp(h.r, h.r1, h.leap ? clamp(t / .86, 0, 1) : p); b.m = m; b.r = lerp(11, 12, m); b.h0 = clamp(h.task.dur, 5, 120) * PX;
  b.flash = Math.max(b.flash, m * .2);
  if (t >= 1) {
    b.home = null; b.settled = true; b.pop = 1; b.flash = .22; b.vy = 0; b.y -= 1; b.h += 2; b.seal = 0;
    b.el.classList.remove("tile", "sh", "fly");
    if (mode === "plan") { landed = S.plan.at; b.sealed = true; }
    else landed = {...landed, [h.task.id]: h.start};
    buzz(8); layout();
  }
}
function seal() {
  sealing = {open: 0, to: 1}; wake();
  after(330, () => {
    const n = list.length, beat = Math.min(85, 800 / n);
    list.forEach((r, i) => after(i * beat, () => { const b = blocks.get(r.id); if (b) { b.sealed = true; b.flash = .2; } buzz(4); }));
    after(n * beat + 620, () => { sealing = null; enterPlan(true); });
  });
}
function enterPlan(animate) {
  mode = "plan"; landed = S.plan.at; eng = null; segs = []; $("todo").style.visibility = "hidden"; planScrolled = false; sealing = null;
  kickDay.to = T + 86; if (!animate) kickDay.y = kickDay.to;
  for (const t of S.tasks) { const b = blocks.get(t.id); if (b) { b.body = null; b.home = null; b.settled = true; b.el.classList.remove("tile", "sh", "fly"); } }
  layout(!animate); for (const b of blocks.values()) { b.sealed = true; if (!animate) b.seal = 1; }
  setFree(false); free.classList.add("on"); sizePage(); render();
  const show = () => { planScrolled = true; layout(); };
  if (!animate) { show(); return; }
  glide(page.offsetHeight - H, 760, show);
}
function finishInstant() {
  removeAllBodies(); pileY = 0; scroll.scrollTop = 0; enterPlan(false); scroll.scrollTop = page.offsetHeight; wake();
}
const removeAllBodies = () => { for (const b of blocks.values()) b.body = null; eng = null; };
function glide(to, ms, done) {
  const a = scroll.scrollTop, t0 = clockMs; let stop = false; const halt = () => { stop = true; };
  scroll.addEventListener("pointerdown", halt, {once: true}); scroll.addEventListener("wheel", halt, {once: true, passive: true});
  const go = () => { const t = clamp((clockMs - t0) / ms, 0, 1), e = 1 - (1 - t) ** 3.2; if (!stop) scroll.scrollTop = a + (to - a) * e; if (t < 1 && !stop) after(1, go); else { scroll.removeEventListener("pointerdown", halt); scroll.removeEventListener("wheel", halt); done(); } };
  go();
}

/* ---------- Free at ---------- */
let shown = "";
function setFree(roll) {
  const s = clock(dayEnd(rows(S.plan.from, S.plan.at, false)) || S.plan.from), el = $("freeTime");
  if (s === shown) return;
  if (!roll || s.length !== shown.length) { el.textContent = ""; for (const c of s) { const sp = document.createElement("span"), b = document.createElement("b"); b.textContent = c; sp.append(b); el.append(sp); } }
  else [...s].forEach((c, i) => { if (c === shown[i]) return; const sp = el.children[i], o = sp.querySelector("b:not(.old)"), b = document.createElement("b"); sp.querySelectorAll(".old").forEach(x => x.remove()); o.className = "old"; b.className = "new"; b.textContent = c; b.style.animationDelay = i * 40 + "ms"; sp.append(b); setTimeout(() => o.remove(), 400); });
  const w = textWidth(s) * 170 * .995; el.style.transform = w > 356 ? `scale(${f1(356 / w)})` : "";
  el.setAttribute("aria-label", s); shown = s;
}

/* ---------- overrun handles ---------- */
let drag = null;
function startDrag(b, e) {
  const o = b.kind === "extra" ? b.row.owner : b.row.o, isEv = S.events.includes(o), at = S.plan.at;
  const start = isEv ? o.start : at[o.id], end = start + o.dur, next = evs().filter(v => v.id !== o.id && v.start >= end)[0];
  drag = {o, end, y0: e.clientY, e0: o.extra, next, max: next ? next.start - end : 300, bid: b.id, id: e.pointerId, at0: {...at}, done: false, live: o.extra};
  b.grip.classList.add("on"); buzz(6); wake();
}
function moveDrag(e) {
  const d = drag; if (!d || e.pointerId !== d.id) return;
  d.live = clamp(d.e0 + (e.clientY - d.y0) / SC / PX, 0, d.max);
  const snap = Math.round(d.live / 5) * 5;
  if (snap === d.o.extra) return;
  d.o.extra = snap; buzz(4); overrun(false);
}
function overrun(final) {
  const d = drag, edge = d.end + d.o.extra, at = S.plan.at, plan = S.plan;
  if (!d.next) {                      // nothing fixed ahead: later tasks simply slide
    let t = edge;
    for (const k of S.tasks.filter(k => k !== d.o && d.at0[k.id] >= d.end).sort((a, b) => d.at0[a.id] - d.at0[b.id])) { at[k.id] = Math.max(d.at0[k.id], t); t = at[k.id] + k.dur + k.extra; }
  } else {
    for (const k of S.tasks) {
      const s = at[k.id], fin = s + k.dur;
      if (k === d.o || s < d.end || s >= d.next.start || edge <= s) continue;
      const left = fin - edge;
      if (left > k.dur / 2 && !final) continue;             // squeezed, still holding on
      rehome(k, edge);
    }
  }
  landed = plan.at; layout(); setFree(true); grips();
}
// A displaced task takes the next gap that can hold it, or the end of the day.
function rehome(k, edge) {
  const at = S.plan.at, b = blocks.get(k.id), old = {x: b.x, y: b.y, w: b.w, h: b.h};
  delete at[k.id]; k.extra = 0;
  const busyList = [...S.events.map(v => [v.start, v.start + v.dur + v.extra]), ...S.tasks.filter(t => t.id in at).map(t => [at[t.id], at[t.id] + t.dur + t.extra])].sort((a, c) => a[0] - c[0]);
  let t = edge; for (const [s, f] of busyList) { if (f <= t) continue; if (s - t >= k.dur) break; t = Math.max(t, f); }
  at[k.id] = t;
  if (calm.matches) return;
  const all = rows(S.plan.from, at, false); let y = 0; for (const r of all) { if (r.id === k.id) break; y += heightOf(r); }
  landed = {...at}; const h1 = tileH(k.dur);
  Object.assign(b, {row: null, settled: false, sealed: false, seal: 0, m: 0, w: TILE, h: h1, x: old.x + 60, y: old.y - 20, rot: .3, s: 1, top: k.shape, td: Math.min(10, h1 * .25), bd: 0, r: 11, time: clock(t)});
  b.el.classList.add("fly", "tile"); tilesEl.append(b.el);
  b.home = {t: 0, ms: 850, x: b.x, y: b.y, w: TILE, h: h1, r: .3, r1: Math.PI * 2, ty: y, arc: 85, task: k, start: t, leap: true};
  buzz(15);
}
function endDrag(e) {
  const d = drag; if (!d || e.pointerId !== d.id) return;
  d.done = true; endDrag.at = Date.now();
  if (d.next) overrun(true);
  for (const b of blocks.values()) b.grip.classList.remove("on");
  drag = null; save(); layout(); setFree(true);
}
function grips() { for (const b of blocks.values()) b.grip.classList.toggle("on", !!drag && (b.id === "x" + drag.o.id || b.id === drag.o.id && !drag.o.extra)); }
scroll.addEventListener("pointerdown", e => {
  const g = e.target.closest(".grip"); if (!g || mode !== "plan" || drag) return;
  const b = [...blocks.values()].find(b => b.grip === g); if (!b || !b.row) return;
  e.preventDefault(); startDrag(b, e); grips();
});
addEventListener("pointermove", moveDrag); addEventListener("pointerup", endDrag); addEventListener("pointercancel", endDrag);

/* ---------- back up to To do ---------- */
let loop = null;
$("up").addEventListener("click", () => {
  if (mode !== "plan" || loop) return;
  const ghost = $("ghost"), copy = page.cloneNode(true), st = scroll.scrollTop, H1 = H;
  copy.querySelectorAll("[id]").forEach(n => { n.dataset.id = n.id; });
  copy.removeAttribute("id"); copy.style.position = "absolute"; copy.style.width = W + "px"; copy.style.height = page.offsetHeight + "px"; copy.style.top = -st + "px"; copy.style.overflow = "hidden";
  ghost.textContent = ""; const wrap = document.createElement("div"); wrap.style.height = H + "px"; wrap.style.width = W + "px"; wrap.append(copy); ghost.append(wrap);
  S.plan = null; S.tasks.forEach(t => t.extra = 0); save();
  const quick = calm.matches; toTodo(quick);
  if (quick) return;
  const poses = [[92, 74, .32], [100, 158, -.35], [250, 176, .5], [285, 100, -.45]];
  buildPile((i, h) => i < 4 ? [poses[i][0], ropeY - poses[i][1], poses[i][2]] : [90 + (i * 83) % 220, ropeY - 220 - (i - 4) * 46, (i % 3 - 1) * .3]);
  syncBodies(); const hold = eng; eng = null;
  loop = true; ghost.style.display = "block"; ghost.style.background = "none";
  const t0 = clockMs, ms = 900;
  const go = () => {
    const t = clamp((clockMs - t0) / ms, 0, 1), e = t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
    wrap.style.transform = `translateY(${f1(-H1 * e)}px)`; scroll.style.transform = `translateY(${f1(H1 * (1 - e))}px)`; $("add").style.visibility = t < .97 ? "hidden" : "";
    if (t > .8 && !eng) eng = hold;
    if (t < 1) after(1, go); else { eng = hold; loop = null; ghost.style.display = "none"; ghost.textContent = ""; scroll.style.transform = ""; wake(); }
  }; go();
});
function toTodo(settle) {
  mode = "todo"; free.classList.remove("on"); sizePage.h = 0; shown = ""; planScrolled = false; landed = {}; sealing = null; pileY = 0;
  $("todo").style.visibility = ""; from = viewFrom(); kickDay.y = kickDay.to = ropeY + 97; kickDay.v = 0;
  for (const b of blocks.values()) { b.sealed = false; b.seal = 0; }
  if (settle) restPile(); else S.tasks.forEach(pileTile);
  layout(true); count(); sizePage(); scroll.scrollTop = 0; render(); wake();
}

/* ---------- composer ---------- */
let composing = null;            // {kind, id, buf, color, shape, old, start}
const parse = (buf = composing.buf) => {
  const m = /^(.*\S) +(\d{0,3})$/.exec(buf), typed = m && m[2] ? m[2] : "", n = +typed;
  return {name: (m ? m[1] : buf).trim(), typed, field: m && m[2] ? "dur" : "name", dur: n >= 5 ? Math.min(n, composing.kind === "event" ? 600 : 240) : composing.base, raw: buf};
};
function openComposer(kind, item, start) {
  if (composing || loop || mode === "flying") return;
  if (mode === "todo") scroll.scrollTo({top: 0, behavior: calm.matches ? "auto" : "smooth"}); else $("dim").classList.add("on");
  const used = c => S.tasks.filter(t => t.color === c).length, order = ["red", "green", "yellow", "blue", "purple"];
  const color = item?.color || order.slice().sort((a, b) => used(a) - used(b))[0];
  const shape = item?.shape || (color === "red" ? "round" : SHAPES[(kind === "task" ? S.tasks : S.events).length % 4]);
  composing = {kind, item: item || null, id: item?.id || "new", buf: item ? item.name : "", base: item ? item.dur : 30, color, shape, start: item ? item.start : start, fresh: !item, strip: null, touched: false};
  if (item && kind === "task" && mode === "todo") { const b = blocks.get(item.id); if (b) { removeBody(b); b.el.style.display = "none"; } }
  const b = composing.b = new Block("composer", "task"); $("composer").append(b.el); b.el.classList.add("tile", "fly"); b.nm._own = b.mn._own = true;
  b.s = .9; b.dur = composing.base; b.h = tileH(b.dur);
  b.hit.addEventListener("click", e => {
    const r = b.el.getBoundingClientRect(), y = (e.clientY - r.top) / r.height, x = (e.clientX - r.left) / r.width;
    if (kind === "event" && x > .6 && y < .5) { composing.strip = composing.strip === "time" ? null : "time"; drawKb(); }
    else if (y > .6) { composing.buf = parse().name + " "; composing.touched = true; layoutKb("num"); edit(); }
    else { composing.buf = parse().name; layoutKb("abc"); edit(); }
  });
  $("add").blur(); $("add").classList.add("x"); $("add").setAttribute("aria-label", "Cancel");
  shiftOn = !item; layoutKb("abc"); $("kb").classList.add("on"); edit(); wake(400);
}
function edit() {
  const c = composing; if (!c) return;
  const p = parse(), b = c.b, caret = () => { const i = document.createElement("i"); i.className = "caret"; return i; };
  if (native.on && $("native").value !== c.buf) $("native").value = c.buf;
  b.name = p.name || "What is it?"; b.dur = p.dur; b.mins = p.dur + " min"; [b.bg, b.fg] = c.kind === "event" ? [INK, CREAM] : COLORS[c.color];
  b.top = c.shape; b.td = Math.min(10, tileH(p.dur) * .25);
  const phText = t => { const s = document.createElement("i"); s.className = "ph"; s.style.fontStyle = "normal"; s.textContent = t; return s; };
  b.nm.textContent = ""; b.mn.textContent = "";
  if (!p.name) b.nm.append(caret(), phText("What is it?"));
  else { b.nm.append(p.name); if (p.field === "name") { if (/ $/.test(c.buf)) b.nm.append("\u00a0"); b.nm.append(caret()); } }
  if (p.field === "dur") b.mn.append(p.typed, caret(), phText("\u2009min"));
  else b.mn.append(phText(b.mins));
  if (c.kind === "event") { b.tm.textContent = b.tm._t = clock(c.start); b.tm.style.display = ""; }
  count(); drawSuggest(); poseComposer();
}
function poseComposer() {
  const b = composing.b, wide = textWidth(b.name) * 15 > TILE - 27, h = Math.max(tileH(b.dur), wide ? 72 : 60), fs = Math.max(15, Math.min(ramp(h, [[60, 26], [72, 35], [108, 64], [160, 76]]), (TILE - 27) / textWidth(b.name)));
  const s = 1.4, x = W / 2, y = T + 113;
  b.w = TILE; b.h = h; b.r = 11; b.m = 0;
  b.text = () => {
    const pos = (el, X, Y, F) => { if (el === b.nm) { const over = textWidth(b.name) * F > TILE - 24; el.classList.toggle("wrap", over); el.style.width = over ? TILE - 26 + "px" : ""; el.style.webkitLineClamp = over ? Math.max(2, Math.floor((b.h - 28) / F)) : ""; } el.style.display = ""; el.style.opacity = 1; el.style.fontSize = f1(F) + "px"; el.style.transform = `translate(${X}px,${f1(Y)}px) translateY(-50%)`; };
    pos(b.nm, 13, (b.h - 20) / 2, fs); pos(b.mn, 13, b.h - 16, 16.5);
    if (composing?.kind === "event") pos(b.tm, TILE - 13 - textWidth(clock(composing.start), 600) * 14, 25, 14); else b.tm.style.display = "none";
  };
  b.s = s; b.x = x - TILE / 2; b.y = y + h * s / 2 - h / 2; b.paint();
  if (!b.shown) { b.shown = true; if (!calm.matches) b.el.animate([{opacity: 0, scale: ".86"}, {opacity: 1, scale: "1"}], {duration: 220, easing: "cubic-bezier(.3,1.4,.5,1)"}); }
}
function closeComposer() {
  $("dim").classList.remove("on"); $("add").blur();
  const c = composing; composing = null; c.b.el.remove(); $("kb").classList.remove("on", "lift"); $("kb").style.bottom = ""; $("add").classList.remove("x"); $("add").setAttribute("aria-label", "Add a task");
  $("native").blur(); native.on = false; count(); wake();
}
function confirmComposer() {
  const c = composing; if (!c) return; const p = parse();
  if (!p.name) return cancelComposer();
  if (c.kind === "event") {
    c.start = Math.min(c.start, 1435);
    if (c.item) Object.assign(c.item, {name: p.name, dur: p.dur, start: c.start});
    else S.events.push({id: uid(), name: p.name, start: c.start, dur: p.dur, extra: 0, shape: c.shape});
    closeComposer(); changed(); return;
  }
  let t = c.item; if (t) Object.assign(t, {name: p.name, dur: p.dur});
  else { t = {id: uid(), name: p.name, dur: p.dur, color: c.color, shape: c.shape, extra: 0}; S.tasks.push(t); }
  const src = {y: c.b.y + c.b.h / 2}; closeComposer();
  if (mode === "plan") { changed(t.id); return; }
  save(); dropIn(t, W / 2 - 20, src.y); buzz(8);
}
// Show an edit, keeping the plan in step when the day is already planned.
function changed(id) {
  if (mode === "plan") {
    if (!S.tasks.length) { S.plan = null; save(); toTodo(true); return; }
    settle(S, id); landed = S.plan.at; for (const b of blocks.values()) b.vy = 0;
    save(); layout(); setFree(true);
  } else { from = viewFrom(); save(); layout(); }
  count(); wake();
}
function dropIn(t, x, y) {
  const old = tileScale; tileScale = crowd();
  if (Math.abs(old - tileScale) > .001) for (const b of blocks.values()) if (b.body) M.Body.scale(b.body, tileScale / old, tileScale / old);
  const b = pileTile(t); b.el.style.display = ""; b.s = 1.4;
  addBody(b, x, y, .02); syncBodies(); wake(1500);
}
function cancelComposer() {
  const c = composing; if (!c) return; closeComposer();
  if (c.item && c.kind === "task" && mode === "todo") dropIn(c.item, W / 2, T + 170);
}
function takeOut(c) {
  if (c.kind === "event") S.events = S.events.filter(e => e !== c.item); else { S.tasks = S.tasks.filter(t => t !== c.item); drop(c.item.id); }
}
function removeItem() { const c = composing; closeComposer(); takeOut(c); changed(); }
function moveItem(key) {
  const c = composing; if (!c || key === cur) return;
  const p = parse(); closeComposer(); takeOut(c);
  Object.assign(c.item, {name: p.name || c.item.name, dur: p.dur, extra: 0}); if (c.kind === "event") c.item.start = c.start;
  const d = dayOf(key); (c.kind === "event" ? d.events : d.tasks).push(c.item);
  if (d.plan) settle(d);
  changed(); toast(`${c.item.name} moved to ${dayName(key)}`);
}
function toast(text) { const t = $("toast"); t.textContent = text; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2200); }
$("add").addEventListener("click", () => composing ? cancelComposer() : openComposer("task"));

/* ---------- keyboard ---------- */
const WORDS = "Call,Email,Buy,Book,Clean,Cook dinner,Dentist,Dishes,Dry cleaning,Expenses,Groceries,Gym,Haircut,Homework,Invoice,Ironing,Journal,Laundry,Lunch,Meditate,Nap,Order,Pack,Pay rent,Pharmacy,Plan the week,Post office,Read,Reply to,Run,School run,Shopping,Study,Tidy up,Vacuum,Walk the dog,Water plants,Workout,Write,Yoga".split(",");
let layer = "abc", shiftOn = true;
const native = {on: false};
const ICON = {shift: '<svg width="22" height="22" viewBox="0 0 22 22"><path d="M11 3.500 3.500 11.500H7.500V17.500h7V11.500h4z"/></svg>', back: '<svg width="24" height="20" viewBox="0 0 24 20"><path d="M8 3h12.500v14H8L2.500 10zM11.500 7.300l5.400 5.400M16.900 7.300l-5.400 5.400"/></svg>',
  smile: '<svg width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8 14c1 2 2.500 2.800 4 2.800S15 16 16 14M9 9v.8M15 9v.8"/></svg>', ok: '<svg width="22" height="18" viewBox="0 0 22 18"><path d="m4 9.500 4.700 4.700L18 4"/></svg>',
  globe: '<svg width="25" height="25" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.500"/><path d="M12 2.500c-6 5.500-6 13.500 0 19M12 2.500c6 5.500 6 13.500 0 19M2.500 12h19M4 7h16M4 17h16"/></svg>'};
function layoutKb(l) { layer = l; if (composing) composing.strip = null; drawKb(); }
function drawKb() {
  const kb = $("kb"); kb.textContent = "";
  const sg = document.createElement("div"); sg.className = "sg"; kb.append(sg);
  if (!native.on) {
    const key = (x, y, w, cls, label, html, fn, c) => {
      const k = document.createElement("div"); k.className = "k " + cls; k.setAttribute("role", "button"); k.setAttribute("aria-label", label); Object.assign(k.style, {left: x + "px", top: y + "px", width: w + "px"});
      if (html) k.innerHTML = html; else k.textContent = c; if (c) k.dataset.c = c;
      let rep = 0; const off = () => { k.classList.remove("dn"); clearTimeout(rep); };
      k.addEventListener("pointerdown", e => { e.preventDefault(); k.classList.add("dn"); if (label === "Delete") { fn(); const again = () => { fn(); rep = setTimeout(again, 85); }; rep = setTimeout(again, 420); } });
      k.addEventListener("pointerup", () => { const on = k.classList.contains("dn"); off(); if (on && label !== "Delete") fn(); });
      k.addEventListener("pointerleave", off); k.addEventListener("pointercancel", off); kb.append(k);
    };
    const rowsOf = layer === "abc" ? ["qwertyuiop", "asdfghjkl", "zxcvbnm"] : ["1234567890", "-/:;()$&@\"", ".,?!'"], y0 = 50, dy = 55;
    rowsOf.forEach((r, i) => {
      const w = layer === "num" && i === 2 ? 46 : 33, pitch = w + 5.9, x0 = layer === "num" && i === 2 ? 64 : (W - (r.length * pitch - 5.9)) / 2;
      [...r].forEach((c, j) => { const ch = shiftOn && layer === "abc" ? c.toUpperCase() : c; key(x0 + j * pitch, y0 + i * dy, w, "p", ch, "", () => type(ch), ch); });
    });
    if (layer === "abc") key(4, y0 + 2 * dy, 44, shiftOn ? "" : "g", "Shift", ICON.shift.replace("<path", shiftOn ? '<path fill="#000"' : "<path"), () => { shiftOn = !shiftOn; drawKb(); });
    key(345, y0 + 2 * dy, 44, "g", "Delete", ICON.back, back);
    key(4, y0 + 3 * dy, 45, "g", layer === "abc" ? "Numbers" : "Letters", "", () => layoutKb(layer === "abc" ? "num" : "abc"), layer === "abc" ? "123" : "ABC");
    key(55, y0 + 3 * dy, 44, "g", "Emoji, opens your phone's keyboard", ICON.smile, useNative);
    key(105, y0 + 3 * dy, 183, "sp", "Space", " ", () => type(" "));
    key(294, y0 + 3 * dy, 95, "b", "Done", ICON.ok, confirmComposer);
    const g = document.createElement("button"); g.className = "gl"; g.type = "button"; g.setAttribute("aria-label", "Use your own keyboard"); g.innerHTML = ICON.globe; g.addEventListener("click", useNative); kb.append(g);
  }
  drawSuggest();
}
function drawSuggest() {
  const sg = $("kb").querySelector(".sg"), c = composing; if (!sg || !c) return;
  const p = parse(), put = (label, fn, cls) => ({label, fn, cls}), minutes = m => put(m + " min", () => { c.buf = p.name + " " + m; c.touched = true; edit(); });
  let l;
  const timeChip = put(clock(c.start || 0) + " \u2022 Time", () => { c.strip = "time"; drawSuggest(); }), other = put("Other day", () => openCal("Move to", moveItem));
  const shift = d => put(`${d > 0 ? "+" : "\u2212"}${Math.abs(d) === 60 ? "1 h" : Math.abs(d) + " min"}`, () => { c.start = clamp(c.start + d, 0, 1435); edit(); });
  if (c.strip === "time") l = [shift(-60), shift(-15), shift(15), shift(60)];
  else if (c.item && !c.touched) l = [put("Delete", removeItem, "del"), other, ...(c.kind === "event" ? [timeChip] : []), ...[15, 30, 45, 60].filter(m => m !== c.base).map(minutes)];
  else if (p.field === "dur") { const n = p.typed; l = n.length === 1 && n !== "0" ? [minutes(n + "0"), minutes(n + "5")] : [minutes(p.dur)]; }
  else if (p.name && / $/.test(c.buf)) l = [15, 30, 45].map(minutes);
  else if (!p.name) l = (c.kind === "event" ? ["Meeting", "Lunch", "Call"] : ["Call", "Email", "Buy"]).map(w => put(w, () => { c.buf = w + " "; edit(); }));
  else {
    const q = p.name.toLowerCase(), known = [...new Set([...S.tasks.map(t => t.name), ...WORDS])].filter(w => w.toLowerCase().startsWith(q) && w.toLowerCase() !== q).slice(0, 2);
    l = [put(`\u201c${p.name}\u201d`, () => { c.buf = p.name + " "; edit(); }), ...known.map(w => put(w, () => { c.buf = w + " "; edit(); }))];
  }
  if (c.kind === "event" && c.strip !== "time" && !(c.item && !c.touched)) l.push(timeChip);
  sg.textContent = ""; sg.classList.toggle("many", l.length > 3); sg.scrollLeft = 0;
  for (const s of l) { const b = document.createElement("button"); b.type = "button"; b.textContent = s.label; if (s.cls) b.className = s.cls; b.addEventListener("pointerdown", e => e.preventDefault()); b.addEventListener("click", s.fn); sg.append(b); }
  while (sg.children.length < 3) { const f = document.createElement("button"); f.type = "button"; f.disabled = true; f.style.visibility = "hidden"; sg.append(f); }
}
function type(ch) {
  const c = composing; if (!c) return;
  if (c.buf.length > 60 || ch === " " && (/ $/.test(c.buf) || !c.buf)) return;
  const p = parse(); if (ch === " " && p.field === "dur") return;
  c.buf += ch; c.touched = true; c.strip = null;
  if (layer === "abc" && parse().field === "dur") layoutKb("num");
  if (layer === "abc" && shiftOn) { shiftOn = false; drawKb(); }
  edit();
}
function back() { const c = composing; if (!c) return; c.touched = true; c.buf = [...c.buf].slice(0, -1).join(""); if (!c.buf && !shiftOn) { shiftOn = true; if (layer === "abc") drawKb(); } edit(); }
// The globe hands over to the device's own keyboard; the suggestion strip stays on top of it.
function useNative() {
  if (!composing) return;
  native.on = true; const n = $("native"); n.value = composing.buf; n.focus({preventScroll: true}); n.setSelectionRange(n.value.length, n.value.length);
  $("kb").classList.add("lift"); drawKb(); placeNative();
}
function placeNative() {
  if (!native.on || !window.visualViewport) return;
  const v = visualViewport, gap = Math.max(0, innerHeight - v.height - v.offsetTop); $("kb").style.bottom = (framed ? 0 : gap / SC) + "px";
}
$("native").addEventListener("input", e => { if (composing) { composing.buf = e.target.value.replace(/^\s+/, "").replace(/ {2,}/g, " ").slice(0, 60); composing.touched = true; edit(); } });
if (window.visualViewport) { visualViewport.addEventListener("resize", placeNative); visualViewport.addEventListener("scroll", placeNative); }
addEventListener("keydown", e => {
  if (calPick) { if (e.key === "Escape") closeCal(); return; }
  if (!composing) { if ((e.key === "n" || e.key === "+") && mode === "todo" && !e.metaKey && !e.ctrlKey) { e.preventDefault(); openComposer("task"); } return; }
  if (e.key === "Enter") { e.preventDefault(); confirmComposer(); }
  else if (e.key === "Escape") cancelComposer();
  else if (native.on || e.metaKey || e.ctrlKey || e.altKey && e.key.length > 1) return;
  else if (e.key === "Backspace") { e.preventDefault(); back(); }
  else if ([...e.key].length === 1) { e.preventDefault(); type(composing.buf || !shiftOn ? e.key : e.key.toUpperCase()); }
});

/* ---------- touching tiles, events and gaps ---------- */
{
  let tap = null;
  const pt = e => { const r = page.getBoundingClientRect(), k = r.width / W; return {x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k}; };
  tilesEl.addEventListener("pointerdown", e => {
    if (mode !== "todo" || composing || loop) return;
    const b = [...blocks.values()].find(b => b.body && b.el.contains(e.target)); if (!b) return;
    const p = pt(e); tap = {b, x: e.clientX, y: e.clientY, id: e.pointerId, dx: b.body.position.x - p.x, dy: b.body.position.y - p.y, moved: false};
  });
  addEventListener("pointermove", e => {
    if (!tap || e.pointerId !== tap.id) return;
    if (!tap.moved && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 7) return;
    tap.moved = true; const p = pt(e), h = tap.b.h / 2; grab = {b: tap.b, x: clamp(p.x + tap.dx, 20, W - 20), y: clamp(p.y + tap.dy, T + 20, ropeY - h * .6)}; wake();
  });
  const up = e => { if (!tap || e.pointerId !== tap.id) return; const t = tap; tap = null; grab = null; wake(); if (!t.moved && e.type === "pointerup") { const k = S.tasks.find(k => k.id === t.b.id); if (k) openComposer("task", k); } };
  addEventListener("pointerup", up); addEventListener("pointercancel", up);
  page.addEventListener("click", e => {
    if (mode === "flying" || composing || loop || e.target.closest("#tiles,#todo,#todayTitle,.grip,#free") || Date.now() - endDrag.at < 350) return;
    const p = pt(e), b = [...blocks.values()].find(b => b.row && !b.body && p.y >= b.y && p.y < b.y + b.h);
    if (b?.kind === "event") openComposer("event", b.row.o);
    else if (b?.kind === "task") openComposer("task", b.row.o);
    else if (b?.kind === "extra") openComposer(S.events.includes(b.row.owner) ? "event" : "task", b.row.owner);
    else if (b?.kind === "gap") openComposer("event", null, b.row.start);
    else if (mode === "todo" && p.y > kickDay.y + endY) openComposer("event", null, Math.max(dayEnd(list), from));
  });
}

/* ---------- start ---------- */
scroll.addEventListener("scroll", () => { if (!raf) render(); }, {passive: true});
function show() {
  for (const id of [...blocks.keys()]) drop(id);
  shown = ""; from = viewFrom(); nameDay();
  if (S.plan) { toTodo(true); S.tasks.forEach(pileTile); removeAllBodies(); enterPlan(false); scroll.scrollTop = 0; count(); } else toTodo(true);
}
function boot() { measure(); show(); tick(); }
function nameDay() { const n = dayName(cur), el = $("dayName"); el.textContent = n; el.style.fontSize = Math.min(51, 166 / textWidth(n)) + "px"; $("day").setAttribute("aria-label", n + ", choose another day"); }
function goDay(key) {
  if (key === cur || mode === "flying" || loop || composing || drag) return;
  const ahead = dateOf(key) > dateOf(cur); cur = key; show();
  if (!calm.matches) scroll.animate([{transform: `translateX(${ahead ? 70 : -70}px)`, opacity: 0}, {transform: "none", opacity: 1}], {duration: 260, easing: "cubic-bezier(.2,.8,.3,1)"});
}
function tick() {
  $("clock").textContent = clock(nowMin());
  if (mode === "flying" || composing || loop || drag) return;
  if (rollover()) { save(); show(); }
  else if (mode === "todo" && viewFrom() !== from) { from = viewFrom(); layout(); }
}

/* ---------- day picker ---------- */
let calPick = null, calMonth = null;
function openCal(title, pick) {
  calPick = pick; const d = dateOf(cur); calMonth = new Date(d.getFullYear(), d.getMonth(), 1);
  $("calTitle").textContent = title; drawCal(); $("cal").classList.add("on"); $("shade").classList.add("on"); $("cal").inert = false;
}
function closeCal() { calPick = null; $("cal").classList.remove("on"); $("shade").classList.remove("on"); $("cal").inert = true; }
function drawCal() {
  const t = today(), grid = $("calGrid"), y = calMonth.getFullYear(), m = calMonth.getMonth(), lead = (calMonth.getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate();
  $("calMonth").textContent = calMonth.toLocaleDateString("en-GB", {month: "long", year: "numeric"});
  $("calPrev").disabled = calMonth <= dateOf(t);
  grid.textContent = "";
  for (const w of ["M", "T", "W", "T", "F", "S", "S"]) { const e = document.createElement("span"); e.textContent = w; grid.append(e); }
  for (let d = 1; d <= n; d++) {
    const k = keyOf(new Date(y, m, d)), b = document.createElement("button"), has = store.days[k]; b.type = "button"; b.textContent = d;
    if (d === 1) b.style.gridColumn = lead + 1;
    b.disabled = dateOf(k) < dateOf(t); b.classList.toggle("now", k === t); b.classList.toggle("sel", k === cur); b.classList.toggle("has", !!has && has.tasks.length + has.events.length > 0);
    b.setAttribute("aria-label", dateOf(k).toLocaleDateString("en-GB", {weekday: "long", day: "numeric", month: "long"}));
    b.addEventListener("click", () => { const f = calPick; closeCal(); f(k); }); grid.append(b);
  }
}
$("day").addEventListener("click", () => { if (mode !== "flying" && !composing && !loop) openCal("Plan another day", goDay); });
$("shade").addEventListener("click", closeCal);
$("calPrev").addEventListener("click", () => { calMonth.setMonth(calMonth.getMonth() - 1); drawCal(); });
$("calNext").addEventListener("click", () => { calMonth.setMonth(calMonth.getMonth() + 1); drawCal(); });
$("calToday").addEventListener("click", () => { const f = calPick; closeCal(); f(today()); });
$("calTomorrow").addEventListener("click", () => { const f = calPick; closeCal(); f(plusDays(today(), 1)); });
let sized = "";
addEventListener("resize", () => {
  const k = innerWidth + "x" + innerHeight; if (k === sized || native.on || mode === "flying" || loop) return; sized = k;
  measure(); if (composing) { edit(); return; }
  if (mode === "todo") { restPile(); layout(true); } else { sizePage.h = 0; layout(true); for (const b of blocks.values()) { b.sealed = true; b.seal = 1; } }
  render();
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) { tick(); wake(); } });
setInterval(tick, 10000);
load();
document.fonts.load('800 40px Bricolage').catch(() => {}).finally(() => { widths.clear(); boot(); sync(); });
// Inside Claude the page has no lasting browser storage, so the day is also kept in the viewer's own private record.
async function sync() {
  if (!window.claude?.use) return;
  try {
    const [db, user] = await Promise.all([claude.use("db"), claude.use("user")]); if (!db || !user) return;
    const ref = db.doc(`data/users/${await user.id()}/days/current`), snap = await ref.get();
    const theirs = snap.exists ? upgrade(JSON.parse(snap.data().json)) : null;
    cloud = ref;
    if (theirs && (seeded || theirs.at > (store.at || 0)) && !composing && mode !== "flying" && !loop) { store = theirs; rollover(); boot(); }
    else if (store.at) save();
  } catch {}
}
if ("serviceWorker" in navigator && window.top === window && !window.claude && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("sw.js").catch(() => {});
}
