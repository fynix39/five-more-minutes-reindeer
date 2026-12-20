// Five More Minutes
// A wordless storybook picture drawn entirely in code: Santa's reindeer
// sprawled fast asleep across the loaded sleigh, Santa hat pulled down over
// its eyes like a sleep mask, harness half on, one strap trailing unbuckled
// into the snow while the sleigh waits under the moon.
//
// Node standard library only. The scene is rasterised by hand at 2x and
// box-downsampled to 1024x1024 for clean edges, then encoded as PNG with a
// small hand-written encoder (zlib from node:zlib does the compression).

import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync, chmodSync } from "node:fs";
import { join } from "node:path";

// ---------------------------------------------------------------- canvas
const W = 1024;
const SS = 2; // supersample factor
const RW = W * SS;
const buf = new Uint8ClampedArray(RW * RW * 3);

type RGB = [number, number, number];
type Pt = [number, number];

function hex(s: string): RGB {
  return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
}

// Palette: deep night blues, warm sleigh reds, storybook browns.
const C = {
  skyTop: hex("#14224a"),
  skyLow: hex("#33538c"),
  moon: hex("#f7ecd2"),
  moonShade: hex("#e8d9b8"),
  roof: hex("#1d2f57"),
  roofSnow: hex("#dfeaf8"),
  window: hex("#ffca7a"),
  snow: hex("#e9f1fb"),
  snowShade: hex("#c3d5ee"),
  sleigh: hex("#b3232a"),
  sleighDark: hex("#8c1a20"),
  sleighLight: hex("#cf3a3f"),
  gold: hex("#e8a93d"),
  goldLight: hex("#f7c65c"),
  runner: hex("#7a4a22"),
  fur: hex("#9c6236"),
  furDark: hex("#7e4c28"),
  furLight: hex("#b57e4b"),
  cream: hex("#f3e2c4"),
  muzzle: hex("#eed9b8"),
  antler: hex("#dbbc8d"),
  antlerDark: hex("#c4a26e"),
  nose: hex("#d92b2b"),
  hatRed: hex("#c1272d"),
  hatDark: hex("#9c1e24"),
  trim: hex("#fdf6ea"),
  strap: hex("#a11f26"),
  ink: hex("#3d2413"),
  sack: hex("#2e7d5b"),
  sackDark: hex("#22614a"),
  giftTeal: hex("#2a9db8"),
  giftPlum: hex("#7c4d9e"),
  giftGold: hex("#e0a83c"),
  cheek: hex("#e88f7a"),
  lantern: hex("#ffd98a"),
};

function blend(x: number, y: number, col: RGB, a: number): void {
  if (x < 0 || y < 0 || x >= RW || y >= RW || a <= 0) return;
  const i = (y * RW + x) * 3;
  if (a >= 1) {
    buf[i] = col[0]; buf[i + 1] = col[1]; buf[i + 2] = col[2];
  } else {
    buf[i] = buf[i] + (col[0] - buf[i]) * a;
    buf[i + 1] = buf[i + 1] + (col[1] - buf[i + 1]) * a;
    buf[i + 2] = buf[i + 2] + (col[2] - buf[i + 2]) * a;
  }
}

// Deterministic RNG so every run paints the identical picture.
let seed = 20261220;
function rnd(): number {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ------------------------------------------------------------ primitives
// All coordinates below are in 1024-space; helpers scale by SS.

function fillRect(x: number, y: number, w: number, h: number, col: RGB, a = 1): void {
  const x0 = Math.round(x * SS), y0 = Math.round(y * SS);
  const x1 = Math.round((x + w) * SS), y1 = Math.round((y + h) * SS);
  for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) blend(xx, yy, col, a);
}

function ellipse(cx: number, cy: number, rx: number, ry: number, rot: number, col: RGB, a = 1): void {
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const ext = Math.max(rx, ry) + 2;
  const x0 = Math.floor((cx - ext) * SS), x1 = Math.ceil((cx + ext) * SS);
  const y0 = Math.floor((cy - ext) * SS), y1 = Math.ceil((cy + ext) * SS);
  for (let yy = y0; yy <= y1; yy++) {
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx / SS - cx, dy = yy / SS - cy;
      const u = (dx * cos + dy * sin) / rx;
      const v = (-dx * sin + dy * cos) / ry;
      if (u * u + v * v <= 1) blend(xx, yy, col, a);
    }
  }
}

function circle(cx: number, cy: number, r: number, col: RGB, a = 1): void {
  ellipse(cx, cy, r, r, 0, col, a);
}

// Scanline polygon fill (even-odd), points in 1024-space.
function polygon(pts: Pt[], col: RGB, a = 1): void {
  let minY = Infinity, maxY = -Infinity;
  for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
  const y0 = Math.max(0, Math.floor(minY * SS)), y1 = Math.min(RW - 1, Math.ceil(maxY * SS));
  const xs: number[] = [];
  for (let yy = y0; yy <= y1; yy++) {
    const y = (yy + 0.5) / SS;
    xs.length = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y)) xs.push(xi + ((y - yi) / (yj - yi)) * (xj - xi));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.max(0, Math.round(xs[k] * SS));
      const xb = Math.min(RW - 1, Math.round(xs[k + 1] * SS));
      for (let xx = xa; xx <= xb; xx++) blend(xx, yy, col, a);
    }
  }
}

// Thick round-capped polyline, painted by stamping discs along the path.
// Widths may taper: an array is interpolated along the path's arc length.
function stroke(pts: Pt[], width: number | number[], col: RGB, a = 1, closed = false): void {
  const path = closed ? [...pts, pts[0]] : pts;
  // arc-length table
  const cum: number[] = [0];
  for (let i = 1; i < path.length; i++) {
    const dx = path[i][0] - path[i - 1][0], dy = path[i][1] - path[i - 1][1];
    cum.push(cum[i - 1] + Math.sqrt(dx * dx + dy * dy));
  }
  const total = cum[cum.length - 1] || 1;
  const widthAt = (frac: number): number => {
    if (!Array.isArray(width)) return width;
    if (width.length === 1) return width[0];
    const pos = frac * (width.length - 1);
    const lo = Math.floor(pos), hi = Math.min(width.length - 1, lo + 1);
    return width[lo] + (width[hi] - width[lo]) * (pos - lo);
  };
  const maxW = Array.isArray(width) ? Math.max(...width) : width;
  const step = Math.max(1.2, maxW / 5);
  // compensate alpha for stamp overlap so translucent strokes stay even
  const stampA = a >= 1 ? 1 : 1 - Math.pow(1 - a, step / (maxW * 0.85));
  let seg = 1;
  for (let d = 0; d <= total; d += step) {
    while (seg < cum.length - 1 && cum[seg] < d) seg++;
    const segLen = cum[seg] - cum[seg - 1] || 1;
    const t = (d - cum[seg - 1]) / segLen;
    const x = path[seg - 1][0] + (path[seg][0] - path[seg - 1][0]) * t;
    const y = path[seg - 1][1] + (path[seg][1] - path[seg - 1][1]) * t;
    circle(x, y, widthAt(d / total) / 2, col, stampA);
  }
  const last = path[path.length - 1];
  circle(last[0], last[1], widthAt(1) / 2, col, stampA);
}

// Cubic bezier sampled to points.
function bez(p0: Pt, p1: Pt, p2: Pt, p3: Pt, steps = 28): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return out;
}

function ellipseOutline(cx: number, cy: number, rx: number, ry: number, rot: number, width: number, col: RGB, a = 1): void {
  const pts: Pt[] = [];
  const cos = Math.cos(rot), sin = Math.sin(rot);
  for (let i = 0; i < 72; i++) {
    const t = (i / 72) * Math.PI * 2;
    const u = Math.cos(t) * rx, v = Math.sin(t) * ry;
    pts.push([cx + u * cos - v * sin, cy + u * sin + v * cos]);
  }
  stroke(pts, width, col, a, true);
}

function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, width: number, col: RGB, alpha = 1): void {
  const pts: Pt[] = [];
  const steps = 36;
  for (let i = 0; i <= steps; i++) {
    const t = a0 + ((a1 - a0) * i) / steps;
    pts.push([cx + Math.cos(t) * rx, cy + Math.sin(t) * ry]);
  }
  stroke(pts, width, col, alpha);
}

// Rounded rectangle as polygon, optionally rotated about its centre.
function rrect(cx: number, cy: number, w: number, h: number, r: number, rot = 0): Pt[] {
  const pts: Pt[] = [];
  const corners: [number, number, number][] = [
    [w / 2 - r, -h / 2 + r, -Math.PI / 2],
    [w / 2 - r, h / 2 - r, 0],
    [-w / 2 + r, h / 2 - r, Math.PI / 2],
    [-w / 2 + r, -h / 2 + r, Math.PI],
  ];
  const cos = Math.cos(rot), sin = Math.sin(rot);
  for (const [ccx, ccy, start] of corners) {
    for (let i = 0; i <= 8; i++) {
      const t = start + (i / 8) * (Math.PI / 2);
      const lx = ccx + Math.cos(t) * r, ly = ccy + Math.sin(t) * r;
      pts.push([cx + lx * cos - ly * sin, cy + lx * sin + ly * cos]);
    }
  }
  return pts;
}

function bell(x: number, y: number, r: number): void {
  circle(x, y, r, C.gold);
  circle(x - r * 0.32, y - r * 0.36, r * 0.34, C.goldLight);
  stroke([[x - r * 0.55, y + r * 0.42], [x + r * 0.55, y + r * 0.42]], 3.2, C.ink, 0.55);
  circle(x, y + r * 0.42, r * 0.2, C.ink, 0.7);
}

// ------------------------------------------------------------------ scene
function sky(): void {
  for (let yy = 0; yy < RW; yy++) {
    const t = Math.min(1, yy / (RW * 0.82));
    const col: RGB = [
      C.skyTop[0] + (C.skyLow[0] - C.skyTop[0]) * t,
      C.skyTop[1] + (C.skyLow[1] - C.skyTop[1]) * t,
      C.skyTop[2] + (C.skyLow[2] - C.skyTop[2]) * t,
    ];
    const row = yy * RW * 3;
    for (let xx = 0; xx < RW; xx++) {
      const i = row + xx * 3;
      buf[i] = col[0]; buf[i + 1] = col[1]; buf[i + 2] = col[2];
    }
  }
  // stars
  for (let i = 0; i < 110; i++) {
    const x = rnd() * 1024, y = rnd() * 600, r = 1 + rnd() * 2.1;
    circle(x, y, r, C.trim, 0.35 + rnd() * 0.55);
  }
  // moon, top right, with a soft halo
  for (let r = 158; r > 82; r -= 5) circle(848, 150, r, C.moon, 0.016);
  circle(848, 150, 80, C.moon);
  circle(820, 128, 15, C.moonShade, 0.8);
  circle(868, 178, 11, C.moonShade, 0.8);
  circle(884, 116, 8, C.moonShade, 0.7);
  circle(838, 196, 7, C.moonShade, 0.7);
}

function rooftops(): void {
  // two quiet house silhouettes at the edges, snow on the roofs, warm windows
  const house = (x0: number, peakX: number, x1: number, peakY: number, eaveY: number) => {
    polygon([[x0, 830], [x0, eaveY], [peakX, peakY], [x1, eaveY], [x1, 830]], C.roof);
    stroke([[x0 - 4, eaveY + 2], [peakX, peakY - 2], [x1 + 4, eaveY + 2]], 13, C.roofSnow);
  };
  house(-30, 78, 196, 628, 706);
  fillRect(138, 618, 30, 58, C.roof); // chimney
  fillRect(134, 610, 38, 12, C.roofSnow);
  house(838, 946, 1054, 640, 716);
  fillRect(872, 640, 28, 52, C.roof);
  fillRect(868, 632, 36, 12, C.roofSnow);
  for (const [x, y] of [[36, 742], [104, 742], [884, 752], [956, 752]] as Pt[]) {
    fillRect(x, y, 30, 38, C.window, 0.95);
    stroke([[x + 15, y], [x + 15, y + 38]], 4, C.roof);
    stroke([[x, y + 19], [x + 30, y + 19]], 4, C.roof);
  }
}

function snowGround(): void {
  const top: Pt[] = [];
  for (let x = 0; x <= 1024; x += 32) top.push([x, 800 + Math.sin(x / 150) * 9 + Math.cos(x / 61) * 4]);
  polygon([...top, [1024, 1024], [0, 1024]], C.snow);
  ellipse(512, 862, 430, 42, 0, C.snowShade, 0.55); // sleigh shadow pool
  ellipse(180, 958, 260, 40, 0, C.snowShade, 0.35);
  ellipse(880, 972, 240, 38, 0, C.snowShade, 0.35);
}

function giftsAndSacks(): void {
  // big green sack the reindeer is sprawled on, peeking out at the rump end
  ellipse(712, 486, 158, 142, 0.1, C.sack);
  ellipse(712, 486, 158, 142, 0.1, C.sackDark, 0); // keep shape warm
  ellipseOutline(712, 486, 158, 142, 0.1, 7, C.ink, 0.75);
  ellipse(660, 420, 70, 46, -0.5, C.trim, 0.14); // sack sheen
  // tied knot on top of the sack
  polygon([[688, 362], [712, 318], [738, 362], [724, 378], [700, 378]], C.sackDark);
  stroke([[688, 362], [712, 318], [738, 362]], 6, C.ink, 0.7);
  // gift boxes poking up behind the body
  const gift = (cx: number, cy: number, w: number, h: number, box: RGB, ribbon: RGB, rot: number) => {
    polygon(rrect(cx, cy, w, h, 8, rot), box);
    stroke(rrect(cx, cy, w, h, 8, rot), 6, C.ink, 0.7, true);
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const v: Pt[] = [[cx - (h / 2) * -sin, cy - (h / 2) * cos], [cx + (h / 2) * -sin, cy + (h / 2) * cos]];
    const hz: Pt[] = [[cx - (w / 2) * cos, cy - (w / 2) * sin], [cx + (w / 2) * cos, cy + (w / 2) * sin]];
    stroke(v, 15, ribbon);
    stroke(hz, 15, ribbon);
  };
  gift(596, 372, 118, 96, C.giftTeal, C.giftGold, -0.1);
  gift(812, 398, 96, 84, C.hatRed, C.trim, 0.14);
  gift(452, 388, 84, 72, C.giftPlum, C.giftGold, 0.08);
  // small sack behind the head, left end of the seat
  ellipse(158, 548, 86, 92, -0.15, C.sackDark);
  ellipseOutline(158, 548, 86, 92, -0.15, 7, C.ink, 0.7);
}

function antler(base: Pt, dir: number): void {
  // branching beam: main stem plus three tines, tapering
  const stem: Pt[] = [
    base,
    [base[0] + dir * 34, base[1] - 66],
    [base[0] + dir * 62, base[1] - 132],
    [base[0] + dir * 78, base[1] - 196],
  ];
  stroke(stem, [24, 20, 15, 10], C.antler);
  stroke(stem, [24, 20, 15, 10], C.antlerDark, 0.25);
  const tine = (from: Pt, to: Pt) => stroke([from, [(from[0] + to[0]) / 2 + dir * 6, (from[1] + to[1]) / 2], to], [15, 11, 7], C.antler);
  tine([base[0] + dir * 26, base[1] - 50], [base[0] - dir * 16, base[1] - 118]); // brow tine inward
  tine([base[0] + dir * 52, base[1] - 108], [base[0] + dir * 116, base[1] - 158]);
  tine([base[0] + dir * 70, base[1] - 162], [base[0] + dir * 128, base[1] - 224]);
}

function reindeerBody(): void {
  // tail puff at the rump
  circle(826, 440, 34, C.cream);
  ellipseOutline(826, 440, 34, 34, 0, 6, C.ink, 0.7);
  // neck
  ellipse(356, 446, 104, 92, 0.5, C.furDark);
  // main sprawled body
  ellipse(566, 500, 292, 132, -0.045, C.fur);
  ellipseOutline(566, 500, 292, 132, -0.045, 8, C.ink, 0.85);
  // back shading + soft belly
  arc(566, 492, 268, 112, Math.PI * 1.08, Math.PI * 1.72, 26, C.furDark, 0.5);
  ellipse(586, 574, 198, 54, -0.03, C.cream);
  arc(586, 574, 198, 54, Math.PI * 0.1, Math.PI * 0.9, 6, C.ink, 0.45);
  // shoulder and haunch curves so the sprawl reads as a body, not a potato
  arc(452, 512, 66, 92, Math.PI * 1.25, Math.PI * 1.95, 7, C.ink, 0.4);
  ellipse(724, 516, 96, 88, -0.35, C.furLight, 0.55);
  arc(724, 516, 96, 88, Math.PI * 0.55, Math.PI * 1.45, 7, C.ink, 0.4);
  // a foreleg flopped across the belly, hoof resting on the cream
  stroke(bez([448, 506], [512, 548], [588, 588], [642, 560]), [52, 48, 44, 40], C.ink, 0.35);
  stroke(bez([448, 506], [512, 548], [588, 588], [642, 560]), [44, 40, 36, 32], C.furDark);
  ellipse(654, 552, 26, 19, -0.5, C.ink);
  ellipse(646, 545, 9, 5, -0.5, C.trim, 0.35);
}

function harnessOnBody(): void {
  // red collar with bells around the neck
  stroke(bez([318, 372], [368, 430], [392, 496], [386, 562]), 40, C.strap);
  stroke(bez([318, 372], [368, 430], [392, 496], [386, 562]), 40, C.ink, 0.18);
  for (const [x, y] of [[340, 416], [366, 472], [380, 528]] as Pt[]) bell(x, y, 17);
  // one chest strap, buckled on
  stroke(bez([508, 398], [496, 478], [494, 556], [500, 626]), 38, C.strap);
  for (const [x, y] of [[502, 448], [498, 566]] as Pt[]) bell(x, y, 15);
  // gold buckle on the chest strap
  polygon(rrect(498, 508, 52, 44, 8), C.gold);
  stroke(rrect(498, 508, 52, 44, 8), 6, C.ink, 0.8, true);
  polygon(rrect(498, 508, 30, 22, 5), C.strap);
}

function head(): void {
  const cx = 256, cy = 372;
  // ears, flopped sideways in sleep
  ellipse(138, 356, 58, 30, 0.65, C.furDark);
  ellipseOutline(138, 356, 58, 30, 0.65, 6, C.ink, 0.75);
  ellipse(142, 358, 34, 16, 0.65, C.cheek, 0.75);
  ellipse(378, 348, 56, 29, -0.6, C.furDark);
  ellipseOutline(378, 348, 56, 29, -0.6, 6, C.ink, 0.75);
  ellipse(374, 350, 32, 15, -0.6, C.cheek, 0.75);
  // antlers behind the hat
  antler([196, 282], -1);
  antler([322, 282], 1);
  // face
  ellipse(cx, cy, 110, 120, 0, C.furLight);
  ellipseOutline(cx, cy, 110, 120, 0, 8, C.ink, 0.85);
  ellipse(cx, cy - 66, 76, 44, 0, C.cream, 0.35); // forehead light
  // rosy cheeks
  circle(cx - 74, cy + 52, 24, C.cheek, 0.55);
  circle(cx + 74, cy + 52, 24, C.cheek, 0.55);
  // muzzle + big red nose + sleepy mouth, tongue just peeking out
  ellipse(cx, cy + 76, 64, 50, 0, C.muzzle);
  ellipseOutline(cx, cy + 76, 64, 50, 0, 6, C.ink, 0.55);
  circle(cx, cy + 56, 26, C.nose);
  ellipseOutline(cx, cy + 56, 26, 26, 0, 5, C.ink, 0.6);
  circle(cx - 9, cy + 46, 8, C.trim, 0.9);
  arc(cx - 4, cy + 88, 26, 16, Math.PI * 0.15, Math.PI * 0.85, 6, C.ink, 0.8);
  ellipse(cx + 30, cy + 104, 15, 10, 0.5, hex("#e87a8a"));
  ellipseOutline(cx + 30, cy + 104, 15, 10, 0.5, 4, C.ink, 0.5);

  // ---- the twist: Santa hat pulled down over the eyes as a sleep mask
  // red cone flopping off to the left, pompom at the tip
  const cone: Pt[] = [
    ...bez([188, 322], [128, 196], [66, 178], [58, 262]),
    ...bez([58, 262], [64, 330], [132, 356], [204, 348]),
    [326, 336],
    ...bez([326, 336], [336, 272], [292, 232], [238, 246]),
    ...bez([238, 246], [204, 258], [192, 288], [188, 322]),
  ];
  polygon(cone, C.hatRed);
  stroke(cone, 7, C.ink, 0.8, true);
  arc(242, 288, 68, 38, Math.PI * 1.05, Math.PI * 1.6, 20, C.hatDark, 0.55);
  circle(62, 290, 36, C.trim); // pompom
  ellipseOutline(62, 290, 36, 36, 0, 6, C.ink, 0.65);
  circle(50, 278, 10, C.snowShade, 0.5);
  // fluffy white brim straight across the eyes
  const brim = rrect(cx, cy - 34, 248, 62, 30, -0.1);
  polygon(brim, C.trim);
  stroke(brim, 7, C.ink, 0.8, true);
  for (let i = 0; i < 9; i++) {
    const x = cx - 104 + i * 26;
    circle(x, cy - 62 - (x - cx) * 0.1 + Math.sin(i * 1.7) * 3, 17, C.trim);
    circle(x, cy - 8 - (x - cx) * 0.1 + Math.cos(i * 1.3) * 3, 16, C.trim);
  }
  stroke(brim, 7, C.ink, 0.8, true);
  ellipse(cx, cy - 18, 104, 12, -0.1, C.snowShade, 0.45); // brim shadow line
}

function sleepBubbles(): void {
  const bubble = (x: number, y: number, r: number) => {
    circle(x, y, r, C.trim, 0.16);
    ellipseOutline(x, y, r, r, 0, 5, hex("#cfe4ff"), 0.9);
    circle(x - r * 0.34, y - r * 0.38, r * 0.22, C.trim, 0.95);
  };
  bubble(392, 428, 15);
  bubble(442, 356, 21);
  bubble(504, 268, 29);
}

function sleigh(): void {
  // lantern glow first, so it halos behind the front of the sleigh
  for (let r = 138; r > 38; r -= 5) circle(918, 492, r, C.lantern, 0.018);
  // backrest panel behind the head
  const back: Pt[] = [
    ...bez([116, 640], [100, 524], [112, 452], [152, 432]),
    ...bez([152, 432], [186, 418], [204, 456], [202, 524]),
    [198, 640],
  ];
  polygon(back, C.sleighDark);
  stroke(back, 7, C.ink, 0.8, true);
  stroke(bez([136, 620], [124, 524], [134, 468], [162, 452]), 9, C.gold, 0.9);
  // main body: deep red, front curling up into a scroll at the right
  const body: Pt[] = [
    [138, 612],
    [842, 612],
    ...bez([842, 612], [912, 606], [946, 556], [932, 506]),
    ...bez([932, 506], [922, 470], [884, 462], [868, 492]),
    ...bez([868, 492], [856, 516], [884, 534], [902, 522]),
    ...bez([902, 522], [896, 574], [862, 612], [848, 648]),
    ...bez([848, 648], [830, 724], [760, 768], [640, 776]),
    [330, 776],
    ...bez([330, 776], [210, 772], [152, 712], [138, 612]),
  ];
  polygon(body, C.sleigh);
  stroke(body, 8, C.ink, 0.85, true);
  // gold top rail + a lighter belly band + panel swirls
  stroke(bez([146, 622], [420, 606], [700, 606], [850, 618]), 12, C.gold);
  stroke(bez([190, 726], [440, 756], [700, 752], [822, 700]), 10, C.sleighLight, 0.8);
  for (const x of [300, 470, 640]) {
    arc(x, 688, 44, 30, Math.PI * 0.1, Math.PI * 1.5, 8, C.gold, 0.75);
    circle(x + 40, 664, 8, C.gold, 0.9);
  }
  // seat cushion line the reindeer is sprawled across
  stroke(bez([150, 612], [420, 596], [700, 596], [846, 610]), 16, C.sackDark);
  // runners + struts, parked in the snow
  for (const x of [300, 520, 730]) {
    stroke([[x, 766], [x - 14, 842]], 17, C.runner);
    stroke([[x, 766], [x - 14, 842]], 17, C.ink, 0.25);
  }
  const runner: Pt[] = [
    ...bez([150, 836], [420, 858], [740, 858], [884, 836]),
    ...bez([884, 836], [946, 824], [968, 766], [936, 726]),
    ...bez([936, 726], [916, 702], [886, 712], [884, 740]),
  ];
  stroke(runner, 19, C.runner);
  stroke(runner, 7, C.goldLight, 0.65);
  // lantern on a post at the front corner, still lit, nobody driving
  stroke(bez([892, 624], [906, 566], [912, 528], [918, 500]), 11, C.runner);
  polygon(rrect(918, 492, 52, 66, 10), C.lantern);
  stroke(rrect(918, 492, 52, 66, 10), 7, C.ink, 0.85, true);
  polygon([[888, 462], [948, 462], [932, 438], [904, 438]], C.sleighDark);
  stroke([[888, 462], [948, 462], [932, 438], [904, 438]], 6, C.ink, 0.8, true);
  circle(918, 496, 13, hex("#fff3cf"));
  stroke([[918, 459], [918, 526]], 5, C.ink, 0.55);
}

function danglingLegsAndTrailingStrap(): void {
  // front leg dangling over the sleigh side, hoof swinging free
  stroke(bez([414, 596], [398, 656], [402, 704], [416, 740]), [58, 54, 50, 46], C.ink, 0.35);
  stroke(bez([414, 596], [398, 656], [402, 704], [416, 740]), [50, 46, 42, 38], C.fur);
  ellipse(418, 754, 27, 20, 0.2, C.ink);
  ellipse(410, 746, 10, 6, 0.2, C.trim, 0.35);
  // hind leg dangling near the rump
  stroke(bez([748, 584], [770, 650], [776, 700], [762, 740]), [64, 58, 52, 48], C.ink, 0.35);
  stroke(bez([748, 584], [770, 650], [776, 700], [762, 740]), [56, 50, 44, 40], C.fur);
  ellipse(760, 754, 28, 20, -0.18, C.ink);
  ellipse(752, 746, 10, 6, -0.18, C.trim, 0.35);
  // the OTHER harness strap: unbuckled, trailing over the side into the snow
  const trail: Pt[] = [
    ...bez([512, 606], [600, 656], [660, 730], [692, 806]),
    ...bez([692, 806], [706, 856], [748, 884], [806, 888]),
  ];
  stroke(trail, 30, C.strap);
  stroke(trail, 30, C.ink, 0.16);
  stroke(trail, 7, C.goldLight, 0.5);
  for (const [x, y] of [[600, 664], [662, 742], [700, 824], [758, 878]] as Pt[]) bell(x, y, 16);
  // loose buckle lying open in the snow at the strap's end
  polygon(rrect(838, 890, 56, 42, 9, 0.35), C.gold);
  stroke(rrect(838, 890, 56, 42, 9, 0.35), 6, C.ink, 0.85, true);
  polygon(rrect(838, 890, 34, 20, 5, 0.35), C.snow);
  stroke([[824, 884], [856, 878]], 6, C.ink, 0.8); // buckle pin, undone
}

function fallingSnow(): void {
  for (let i = 0; i < 130; i++) {
    const x = rnd() * 1024, y = rnd() * 1024, r = 2 + rnd() * 4.5;
    circle(x, y, r, C.trim, 0.35 + rnd() * 0.5);
  }
}

function draw(): void {
  sky();
  rooftops();
  snowGround();
  giftsAndSacks();
  reindeerBody();
  harnessOnBody();
  head();
  sleepBubbles();
  sleigh();
  danglingLegsAndTrailingStrap();
  fallingSnow();
}

// ------------------------------------------------------------- PNG output
function downsample(): Uint8ClampedArray {
  const out = new Uint8ClampedArray(W * W * 3);
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      for (let ch = 0; ch < 3; ch++) {
        let sum = 0;
        for (let dy = 0; dy < SS; dy++)
          for (let dx = 0; dx < SS; dx++)
            sum += buf[((y * SS + dy) * RW + (x * SS + dx)) * 3 + ch];
        out[i + ch] = sum / (SS * SS);
      }
    }
  }
  return out;
}

const crcTable = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = crcTable[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function encodePng(rgb: Uint8ClampedArray): Uint8Array {
  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, W);
  v.setUint32(4, W);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  const raw = new Uint8Array(W * (1 + W * 3));
  for (let y = 0; y < W; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    raw.set(rgb.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", new Uint8Array(0)),
  ];
  const total = parts.reduce((s, p) => s + p.length, 0);
  const png = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { png.set(p, off); off += p.length; }
  return png;
}

draw();
const png = encodePng(downsample());
const outDir = process.env.MAKEFUN_OUTPUT_DIR || ".";
mkdirSync(outDir, { recursive: true });
const outPath = join(outDir, "entry.png");
writeFileSync(outPath, png);
chmodSync(outPath, 0o644);
console.log(`wrote ${outPath} (${png.length} bytes, ${W}x${W})`);
