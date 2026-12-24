import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import {
  GAME_NIGHT,
  OUR_SWING,
  DUMPSTER_DATE,
  PIZZA_PICNIC,
  MOONLIT_WALK,
  POTTY_PARTY,
  ROYAL_CHRISTMAS,
  SNUGGLE_BENCH,
  HOT_SPRING_KISSES,
} from "./usSheets.js";
import { STORYBOOK_NOOK, FOREST_CREEK, TRIM_THE_TREE, COCOA_BUDDIES, SPACE_SMORES, SNOW_DAY_WAVE, SANTAS_WORKSHOP } from "./moreSheets.js";
import { LOVE_GONDOLA, SEWAGE_SPA, CAMP_POOPY, FLUSH_VORTEX } from "./poopySheets.js";
import { COVER_COLORS, COVER_SHEET } from "./cover.js";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Eraser,
  Eye,
  EyeOff,
  Heart,
  Images,
  MessageCircle,
  Minimize2,
  Palette as PaletteIcon,
  Plus,
  RotateCcw,
  Search,
  Send,
  Share2,
  Shuffle,
  SmilePlus,
  Trash2,
  Undo2,
  Wand2,
  Wifi,
  WifiOff,
  X,
  ZoomIn,
} from "lucide-react";

/* ------------------------------------------------------------------ *
 *  Colorwme: a coloring game for two phones
 *  Needs: React 18, Tailwind CSS v3, lucide-react, socket.io-client,
 *  and server.js running (see README.md).
 *
 *  Screens: LOBBY_SETUP > MODE_SELECTION > CANVAS_SELECTION > GAMEPLAY > REVEAL
 *  The server decides which screen both phones are on.
 * ------------------------------------------------------------------ */

const INK = "#3a1c3c";
const PAPER = "#fffdfa";
const FOCUS = "#127c78";
const W = 400;
const H = 420;

/* ---------- Shape helpers (wobbly, so lines look hand-drawn) ---------- */

const n1 = (n) => Math.round(n * 10) / 10;

// A closed, slightly uneven blob
function blob(cx, cy, rx, ry, seed = 1) {
  const count = 9;
  const pts = Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    const wobble = 1 + 0.035 * Math.sin(2 * a + seed) + 0.02 * Math.sin(3 * a + seed * 2.3);
    return [cx + Math.cos(a) * rx * wobble, cy + Math.sin(a) * ry * wobble];
  });
  const at = (i) => pts[(i + count) % count];
  let d = `M${n1(pts[0][0])} ${n1(pts[0][1])}`;
  for (let i = 0; i < count; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${n1(p1[0] + (p2[0] - p0[0]) / 6)} ${n1(p1[1] + (p2[1] - p0[1]) / 6)} ${n1(p2[0] - (p3[0] - p1[0]) / 6)} ${n1(p2[1] - (p3[1] - p1[1]) / 6)} ${n1(p2[0])} ${n1(p2[1])}`;
  }
  return d + "Z";
}

// Five or six round petals as one path
function petals(cx, cy, r, count = 5, turn = -90) {
  const p = (deg, dist) => {
    const a = ((deg + turn) * Math.PI) / 180;
    return `${n1(cx + Math.cos(a) * dist)} ${n1(cy + Math.sin(a) * dist)}`;
  };
  const step = 360 / count;
  let d = `M${p(-step / 2, r * 0.45)}`;
  for (let i = 0; i < count; i++) {
    const m = i * step;
    d += `C${p(m - step * 0.62, r * 1.12)} ${p(m - step * 0.2, r * 1.2)} ${p(m, r * 1.02)}`;
    d += `C${p(m + step * 0.2, r * 1.2)} ${p(m + step * 0.62, r * 1.12)} ${p(m + step / 2, r * 0.45)}`;
  }
  return d + "Z";
}

// Lily pad with a notch
function pad(cx, cy, rx, ry) {
  const p = (deg) => {
    const a = (deg * Math.PI) / 180;
    return `${n1(cx + Math.cos(a) * rx)} ${n1(cy + Math.sin(a) * ry)}`;
  };
  return `M${cx} ${cy}L${p(-15)}A${rx} ${ry} 0 1 1 ${p(-62)}Z`;
}

const lotusBack = (x, y) =>
  `M${x} ${y}C${x - 12} ${y + 2} ${x - 24} ${y - 6} ${x - 25} ${y - 17}C${x - 18} ${y - 17} ${x - 13} ${y - 15} ${x - 10} ${y - 11}L${x + 10} ${y - 11}C${x + 13} ${y - 15} ${x + 18} ${y - 17} ${x + 25} ${y - 17}C${x + 24} ${y - 6} ${x + 12} ${y + 2} ${x} ${y}Z`;
const lotusFront = (x, y) => `M${x} ${y}C${x - 14} ${y - 7} ${x - 12} ${y - 22} ${x} ${y - 31}C${x + 12} ${y - 22} ${x + 14} ${y - 7} ${x} ${y}Z`;

/* ---------- The artwork: every entry with an id is one tap-to-fill path ----------
 * at   = where a brush taps it
 * kind = which colors suit it (used by previews and "Fill the rest")
 * both = crosses the center line, so 50/50 mode cuts it into two halves
 * Entries without an id are line details that ignore taps.                       */

const CAPY_SPRING = [
  { id: "sky", kind: "sky", at: [130, 18], both: true, d: "M-6 -6H406V216H-6Z" },
  { id: "sun", kind: "sun", at: [308, 58], d: blob(308, 58, 32, 32, 2) },
  { id: "cloud-1", kind: "cloud", at: [80, 60], d: "M48 74C32 75 29 57 44 54C43 37 66 33 74 44C84 29 109 36 108 52C125 50 130 73 114 74Z" },
  { id: "cloud-2", kind: "cloud", at: [240, 42], d: "M218 54C206 54 204 39 216 37C218 25 233 22 240 31C250 22 266 30 264 41C276 43 274 54 263 54Z" },
  { id: "hill-left", kind: "hill", at: [118, 150], d: "M-6 134C30 98 72 90 108 118C140 142 160 164 190 196V218H-6Z" },
  { id: "hill-right", kind: "hill", at: [278, 160], d: "M406 120C366 94 322 104 292 130C262 154 236 178 206 200V218H406Z" },
  {
    id: "water-back",
    kind: "water",
    at: [104, 236],
    both: true,
    d: "M-6 206H406V262C370 254 340 268 300 260C250 252 150 252 100 260C60 268 30 254 -6 262Z",
  },
  {
    id: "water-left",
    kind: "water",
    at: [70, 300],
    d: "M-6 262C30 254 60 268 100 260C140 252 170 254 200 254V340C160 348 130 332 90 340C55 348 25 336 -6 344Z",
  },
  {
    id: "water-right",
    kind: "water",
    at: [330, 296],
    d: "M406 262C370 254 340 268 300 260C260 252 230 254 200 254V340C240 348 270 332 310 340C345 348 375 336 406 344Z",
  },
  {
    id: "water-front",
    kind: "water",
    at: [118, 366],
    at2: [226, 352],
    both: true,
    d: "M-6 344C25 336 55 348 90 340C130 332 160 348 200 340C240 348 270 332 310 340C345 348 375 336 406 344V426H-6Z",
  },
  {
    id: "steam-1",
    kind: "cloud",
    at: [93, 170],
    d: "M84 202C70 184 100 172 86 154C78 142 88 128 99 123C93 140 109 148 103 164C99 179 91 185 101 200C100 209 88 210 84 202Z",
  },
  {
    id: "steam-2",
    kind: "cloud",
    at: [306, 170],
    d: "M316 202C330 184 300 172 314 154C322 142 312 128 301 123C307 140 291 148 297 164C301 179 309 185 299 200C300 209 312 210 316 202Z",
  },

  { id: "rock-1", kind: "rock", at: [14, 228], d: blob(14, 226, 34, 22, 3) },
  { id: "rock-2", kind: "rock", at: [62, 238], d: blob(60, 236, 26, 16, 5) },
  { id: "mushroom-1-stem", kind: "cream", at: [43, 206], d: "M31 218C34 206 33 196 34 187H52C52 196 53 206 56 218C48 224 38 224 31 218Z" },
  { id: "mushroom-1-cap", kind: "warm", at: [24, 184], d: "M12 190C11 164 31 150 43 150C58 150 74 166 73 190C58 199 27 199 12 190Z" },
  { id: "mushroom-1-spots", kind: "cream", at: [55, 177], d: blob(33, 170, 7, 6, 1) + blob(55, 177, 7, 6, 4) },
  { id: "rock-3", kind: "rock", at: [388, 228], d: blob(386, 226, 34, 22, 7) },
  { id: "rock-4", kind: "rock", at: [342, 238], d: blob(342, 237, 24, 15, 9) },
  {
    id: "mushroom-2-stem",
    kind: "cream",
    at: [364, 210],
    d: "M353 220C356 209 355 202 356 194H371C371 202 372 209 375 220C368 225 360 225 353 220Z",
  },
  { id: "mushroom-2-cap", kind: "warm", at: [348, 191], d: "M336 197C336 174 353 162 363 162C376 162 392 175 391 197C378 204 349 204 336 197Z" },
  { id: "mushroom-2-spots", kind: "cream", at: [374, 184], d: blob(355, 180, 6, 5, 2) + blob(374, 185, 6, 5, 6) },

  { id: "ripple", kind: "water", at: [176, 328], both: true, d: blob(200, 306, 118, 37, 1) },
  {
    id: "capy-body",
    kind: "capy",
    at: [130, 268],
    both: true,
    d: "M110 292C102 236 140 212 200 212C260 212 298 236 290 292C272 307 128 307 110 292Z",
  },
  { id: "capy-ear-left", kind: "capy", at: [147, 119], d: blob(152, 127, 13, 14, 3) },
  { id: "capy-ear-right", kind: "capy", at: [253, 119], d: blob(248, 127, 13, 14, 8) },
  {
    id: "capy-head",
    kind: "capy",
    at: [172, 150],
    both: true,
    d: "M136 166C137 134 164 123 200 123C236 123 263 134 264 166C267 186 270 206 264 224C257 247 232 254 200 254C168 254 143 247 136 224C130 206 133 186 136 166Z",
  },
  {
    id: "capy-snout",
    kind: "cream",
    at: [174, 220],
    both: true,
    d: "M156 190C160 172 240 172 244 190C254 218 246 247 200 247C154 247 146 218 156 190Z",
  },
  {
    id: "capy-nose",
    kind: "nose",
    at: [195, 199],
    both: true,
    d: "M174 189C177 178 223 178 226 189C227 200 211 206 200 206C189 206 173 200 174 189Z",
  },
  { id: "capy-cheek-left", kind: "pink", at: [144, 200], d: blob(145, 200, 8, 7, 2) },
  { id: "capy-cheek-right", kind: "pink", at: [256, 200], d: blob(255, 200, 8, 7, 4) },
  {
    d: "M144 166Q153 176 162 166M238 166Q247 176 256 166M187 188Q190 193 188 196M213 188Q210 193 212 196M200 206V222M200 222C195 230 186 230 182 225M200 222C205 230 214 230 218 225M168 212h.1M172 220h.1M232 212h.1M228 220h.1",
    w: 3.2,
  },
  { id: "yuzu", kind: "sun", at: [188, 106], both: true, d: blob(200, 104, 25, 21, 4) },
  { id: "yuzu-leaf", kind: "leaf", at: [216, 80], d: "M203 86C204 71 220 66 232 73C227 87 213 91 203 86Z" },
  { d: "M200 88L203 82M206 84Q216 80 226 76M188 112h.1M196 117h.1M190 102h.1" },
  { id: "capy-paw-left", kind: "capy", at: [160, 289], d: blob(160, 289, 17, 11, 5) },
  { id: "capy-paw-right", kind: "capy", at: [240, 289], d: blob(240, 289, 17, 11, 7) },
  {
    d: "M155 294v4M163 295v4M237 295v4M245 294v4M92 302C102 310 114 312 126 311M308 302C298 310 286 312 274 311M178 312Q200 318 222 312M20 288q10-7 20 0t20 0M352 284q9-6 18 0t18 0M130 366q8-6 16 0M218 402q8-6 16 0",
  },

  { id: "lily-1", kind: "leaf", at: [96, 328], d: pad(118, 326, 36, 14) },
  { id: "lily-1-petals", kind: "pink", at: [96, 312], d: lotusBack(114, 326) },
  { id: "lily-1-heart", kind: "bloom", at: [114, 310], d: lotusFront(114, 326) },
  { id: "lily-2", kind: "leaf", at: [150, 398], at2: [208, 391], both: true, d: pad(178, 392, 40, 16) },
  { id: "lily-2-petals", kind: "pink", at: [152, 377], d: lotusBack(170, 391) },
  { id: "lily-2-heart", kind: "bloom", at: [170, 374], d: lotusFront(170, 391) },
  { id: "lily-3", kind: "leaf", at: [292, 326], d: pad(292, 322, 27, 11) },

  {
    id: "duck-body",
    kind: "sun",
    at: [264, 372],
    d: "M232 378C229 365 244 365 250 370C246 357 252 345 264 345C279 345 283 360 276 370C287 378 281 395 262 395H248C238 395 233 388 232 378Z",
  },
  { id: "duck-wing", kind: "cream", at: [253, 381], d: blob(253, 381, 10, 6, 3) },
  { id: "duck-beak", kind: "warm", at: [284, 362], d: "M278 356C289 353 295 359 292 364C287 369 279 368 276 366Z" },
  { d: "M268 356h.1", w: 4.5 },

  { d: "M40 345C44 368 40 386 36 404M84 376C84 390 78 398 72 408M360 342C356 366 360 386 364 404M316 380C317 392 322 400 330 408", w: 4 },
  { id: "leaf-1", kind: "leaf", at: [58, 372], d: "M42 384C44 366 58 358 71 362C70 378 58 388 42 384Z" },
  { id: "leaf-2", kind: "leaf", at: [342, 374], d: "M358 386C356 368 342 360 329 364C330 380 342 390 358 386Z" },
  { id: "rock-5", kind: "rock", at: [28, 410], d: blob(30, 418, 66, 24, 2) },
  { id: "rock-6", kind: "rock", at: [372, 410], d: blob(370, 418, 64, 24, 5) },
  { id: "flower-1", kind: "bloom", at: [38, 320], d: petals(38, 338, 25, 5) },
  { id: "flower-1-center", kind: "sun", at: [38, 338], d: blob(38, 338, 8, 8, 1) },
  { id: "flower-2", kind: "bloom", at: [84, 358], d: petals(84, 370, 17, 6) },
  { id: "flower-2-center", kind: "sun", at: [84, 370], d: blob(84, 370, 6, 6, 3) },
  { id: "flower-3", kind: "bloom", at: [362, 318], d: petals(362, 336, 25, 6) },
  { id: "flower-3-center", kind: "sun", at: [362, 336], d: blob(362, 336, 8, 8, 5) },
  { id: "flower-4", kind: "bloom", at: [316, 362], d: petals(316, 374, 17, 5) },
  { id: "flower-4-center", kind: "sun", at: [316, 374], d: blob(316, 374, 6, 6, 7) },
];

/* ---------- Building blocks for the other sheets ----------
 * Motifs are drawn around 0,0 and stamped where needed with place(). They use
 * only M, L, C, Q and Z with absolute points, so place() can move every point. */

// Move, scale, turn or mirror (flip) a motif
function place(d, x, y, s = 1, turn = 0, flip = false) {
  const a = (turn * Math.PI) / 180;
  return d.replace(/(-?[\d.]+)[ ,](-?[\d.]+)/g, (_, px, py) => {
    const u = Number(px) * s * (flip ? -1 : 1);
    const v = Number(py) * s;
    return `${n1(x + u * Math.cos(a) - v * Math.sin(a))} ${n1(y + u * Math.sin(a) + v * Math.cos(a))}`;
  });
}
const mirror = (d) => place(d, W, 0, 1, 0, true);
const dot = (x, y) => `M${x} ${y}L${n1(x + 0.1)} ${y}`;

function star(cx, cy, r, turn = 0) {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = ((i * 36 + turn - 90) * Math.PI) / 180;
    const q = i % 2 ? r * 0.52 : r;
    return `${n1(cx + Math.cos(a) * q)} ${n1(cy + Math.sin(a) * q)}`;
  });
  return `M${pts.join("L")}Z`;
}

// Half a ring: one rainbow stripe
function arch(cx, cy, out, inn) {
  const k = 0.5523;
  return (
    `M${cx - out} ${cy}C${cx - out} ${n1(cy - out * k)} ${n1(cx - out * k)} ${cy - out} ${cx} ${cy - out}` +
    `C${n1(cx + out * k)} ${cy - out} ${cx + out} ${n1(cy - out * k)} ${cx + out} ${cy}L${cx + inn} ${cy}` +
    `C${cx + inn} ${n1(cy - inn * k)} ${n1(cx + inn * k)} ${cy - inn} ${cx} ${cy - inn}` +
    `C${n1(cx - inn * k)} ${cy - inn} ${cx - inn} ${n1(cy - inn * k)} ${cx - inn} ${cy}Z`
  );
}

const CLOUD = "M-32 16C-48 17 -51 -1 -36 -4C-37 -21 -14 -25 -6 -14C4 -29 29 -22 28 -6C45 -8 50 15 34 16Z";
const HEART = "M0 12C-20 -1 -13 -17 0 -7C13 -17 20 -1 0 12Z";
const MOON = "M4 -36C38 -38 56 -10 44 20C34 42 4 46 -14 30C12 30 30 12 26 -10C24 -22 16 -30 4 -36Z";
const NOTE = "M-4 10C-14 6 -20 16 -12 21C-6 25 3 21 3 13L3 -14L20 -19L20 4C10 0 4 10 11 15C17 19 26 15 26 7L26 -32L-3 -23Z";
const EAR = "M-14 -8C-24 -34 -14 -46 -6 -40C0 -32 -2 -20 -4 -12Z";

// One tappable region. both = crosses the center line (at2 = tap point on the right half)
const r = (id, kind, x, y, d, both = false, at2) => ({ id, kind, at: [x, y], both, at2, d });
const line = (d, w) => ({ d, w });

const flower = (id, x, y, size, n = 5) => [
  r(id, "bloom", x, n1(y - size * 0.7), petals(x, y, size, n)),
  r(`${id}-center`, "sun", x, y, blob(x, y, size * 0.34, size * 0.34, n)),
];
const mushroom = (id, x, y, s) => [
  r(`${id}-stem`, "cream", x, n1(y + 16 * s), place("M-12 28C-9 16 -10 6 -9 -5L9 -5C9 6 10 16 13 28C5 34 -5 34 -12 28Z", x, y, s)),
  r(`${id}-cap`, "warm", n1(x - 22 * s), n1(y - 7 * s), place("M-31 0C-32 -26 -12 -40 0 -40C15 -40 31 -24 30 0C15 9 -16 9 -31 0Z", x, y, s)),
  r(
    `${id}-spots`,
    "cream",
    n1(x + 10 * s),
    n1(y - 14 * s),
    blob(x - 9 * s, y - 21 * s, 6.5 * s, 5.5 * s, 1) + blob(x + 10 * s, y - 14 * s, 6.5 * s, 5.5 * s, 4),
  ),
];
const pine = (id, x, y, s) => [
  r(`${id}-trunk`, "wood", x, n1(y + 78 * s), place("M-8 56L-9 88L9 88L8 56Z", x, y, s)),
  r(`${id}-low`, "leaf", x, n1(y + 48 * s), place("M0 4C10 24 26 46 44 60C28 70 -28 70 -44 60C-26 46 -10 24 0 4Z", x, y, s)),
  r(`${id}-mid`, "leaf", x, n1(y + 14 * s), place("M0 -24C8 -4 22 14 35 26C20 36 -20 36 -35 26C-22 14 -8 -4 0 -24Z", x, y, s)),
  r(`${id}-top`, "leaf", x, n1(y - 22 * s), place("M0 -54C6 -36 14 -22 26 -11C14 -2 -14 -2 -26 -11C-14 -22 -6 -36 0 -54Z", x, y, s)),
];
const lantern = (id, x, y, s = 1) => [
  line(place("M0 -22L0 -34", x, y, s)),
  r(`${id}-top`, "wood", x, n1(y - 18 * s), place("M-11 -13L11 -13L7 -24L-7 -24Z", x, y, s)),
  r(`${id}-glow`, "sun", x, y, place("M-11 -13C-17 0 -15 10 -10 16L10 16C15 10 17 0 11 -13Z", x, y, s)),
  r(`${id}-base`, "wood", x, n1(y + 20 * s), place("M-10 16L10 16L8 25L-8 25Z", x, y, s)),
];
const bunny = (id, x, y, s) => [
  r(`${id}-body`, "cream", x, n1(y + 40 * s), place("M-19 16C-27 40 -18 54 0 54C18 54 27 40 19 16Z", x, y, s)),
  r(`${id}-ear-left`, "pink", n1(x - 11 * s), n1(y - 28 * s), place(EAR, x, y, s)),
  r(`${id}-ear-right`, "pink", n1(x + 11 * s), n1(y - 28 * s), place(EAR, x, y, s, 0, true)),
  r(`${id}-head`, "cream", x, n1(y - 6 * s), blob(x, y + 4 * s, 23 * s, 19 * s, 3)),
  line(place("M-9 3L-8.9 3M9 3L9.1 3", x, y, s), 4.4 * s + 0.6),
  line(place("M-4 10Q-2 13 0 10Q2 13 4 10M-7 48L-7 53M7 48L7 53", x, y, s), 2),
];
const pair = (id, kind, x, y, d) => [r(`${id}-left`, kind, x, y, d), r(`${id}-right`, kind, W - x, y, mirror(d))];

/* ---------- DJ Duck ---------- */

const DJ_DUCK = [
  r("sky", "sky", 180, 20, "M-6 -6L406 -6L406 240L-6 240Z", true),
  r("sun", "sun", 330, 66, blob(330, 66, 31, 31, 2)),
  r("cloud-1", "cloud", 66, 56, place(CLOUD, 66, 56)),
  r("cloud-2", "cloud", 352, 150, place(CLOUD, 352, 150, 0.85)),
  r("hill-left", "hill", 71, 185, "M-6 180C40 144 104 150 150 206L150 240L-6 240Z"),
  r("hill-right", "hill", 360, 206, "M406 190C360 156 296 160 250 206L250 240L406 240Z"),
  r("meadow", "leaf", 70, 234, "M-6 222C80 206 320 206 406 222L406 300L-6 300Z", true),
  r("pond", "water", 29, 285, "M-6 262C60 248 340 248 406 262L406 426L-6 426Z", true),
  line("M26 236C28 262 28 284 24 312M44 226C44 258 42 286 40 316M374 236C372 262 372 284 376 312"),
  r("cattail-1", "wood", 26, 226, blob(26, 226, 6.5, 18, 2)),
  r("cattail-2", "wood", 45, 212, blob(45, 212, 6.5, 18, 4)),
  r("cattail-3", "wood", 374, 226, blob(374, 226, 6.5, 18, 6)),
  r("lily-raft", "leaf", 60, 356, blob(200, 356, 182, 36, 1), true),
  r("duck-body", "sun", 180, 210, "M112 300C92 230 140 184 200 184C260 184 308 230 288 300Z", true),
  r("duck-belly", "cream", 180, 244, blob(200, 262, 48, 40, 3), true),
  r("duck-tuft", "sun", 196, 52, "M190 74C178 54 192 42 201 54C205 36 226 48 212 74Z", true, [205, 51]),
  r("duck-head", "sun", 152, 158, blob(200, 128, 70, 62, 2), true),
  r("beak-bottom", "warm", 190, 167, "M174 156C178 178 222 178 226 156Z", true),
  r("beak-top", "warm", 180, 148, "M154 144C164 122 236 122 246 144C252 158 226 164 200 164C174 164 148 158 154 144Z", true),
  ...pair("shades", "night", 166, 108, "M142 96C156 89 182 90 194 96C194 116 184 126 168 126C152 126 142 116 142 96Z"),
  line("M194 100L206 100M152 104L162 100M216 104L226 100M190 138L189 141M210 138L211 141"),
  r("headphone-band", "purple", 137, 95, "M126 120C118 36 282 36 274 120L261 118C262 56 138 56 139 118Z", true),
  ...pair("headphone", "pink", 131, 128, blob(131, 128, 15, 25, 3)),
  line("M126 116Q122 128 126 140M274 116Q278 128 274 140"),
  r("dj-deck", "purple", 66, 338, "M62 278C150 271 250 271 338 278L348 346C250 356 150 356 52 346Z", true),
  ...pair("record", "night", 90, 314, blob(124, 308, 47, 26, 2)),
  line("M92 304Q96 292 116 289M156 312Q152 324 132 327M308 304Q304 292 284 289M244 312Q248 324 268 327"),
  ...pair("record-label", "red", 124, 308, blob(124, 308, 17, 10, 5)),
  line(dot(124, 308) + dot(276, 308), 4),
  r("mixer", "stone", 186, 336, "M178 284L222 284L225 342L175 342Z", true),
  r("knob-1", "blue", 188, 297, blob(188, 297, 6.5, 6.5, 1)),
  r("knob-2", "red", 212, 297, blob(212, 297, 6.5, 6.5, 2)),
  line("M188 312L188 330M200 312L200 330M212 312L212 330M184 326L192 326M196 317L204 317M208 322L216 322"),
  ...pair("wing", "sun", 104, 256, "M128 222C98 224 80 250 88 286C104 298 132 284 140 252Z"),
  line("M96 290L98 280M106 291L108 281M304 290L302 280M294 291L292 281"),
  r("music-note-1", "bloom", 71, 104, place(NOTE, 58, 122, 1.15)),
  r("music-note-2", "bloom", 311, 135, place(NOTE, 300, 150, 0.95, 8)),
  ...pair(
    "frog",
    "green",
    32,
    388,
    place("M-28 18C-34 0 -25 -14 -18 -16C-19 -30 -4 -30 -3 -18L3 -18C4 -30 19 -30 18 -16C25 -14 34 0 28 18C14 26 -14 26 -28 18Z", 50, 392),
  ),
  ...pair("frog-belly", "cream", 50, 404, blob(50, 404, 14, 8, 2)),
  line(dot(40, 373) + dot(60, 373) + dot(340, 373) + dot(360, 373), 5),
  line("M40 386Q50 394 60 386M340 386Q350 394 360 386M96 402Q104 396 112 402M286 404Q294 398 302 404"),
  r("lotus-petals", "pink", 182, 397, lotusBack(200, 412), true),
  r("lotus-heart", "bloom", 195, 392, lotusFront(200, 412), true),
];

/* ---------- Astro Capybara ---------- */

const capy = (d) => place(d, 200 - 200 * 0.84, 176 - 188 * 0.84, 0.84);

const ASTRO_CAPY = [
  r("space", "night", 180, 24, "M-6 -6L406 -6L406 426L-6 426Z", true),
  r("star-1", "sun", 30, 38, star(30, 38, 13, 8)),
  r("star-2", "sun", 150, 44, star(150, 44, 11, -10)),
  r("star-3", "sun", 250, 36, star(250, 36, 12, 14)),
  r("star-4", "sun", 372, 176, star(372, 176, 13, -6)),
  r("star-5", "sun", 30, 214, star(30, 214, 11, 20)),
  r("star-6", "sun", 350, 262, star(350, 262, 10, 4)),
  line(dot(96, 28) + dot(206, 60) + dot(384, 30) + dot(20, 120) + dot(376, 226) + dot(18, 260) + dot(300, 24) + dot(60, 332), 4),
  r("saturn", "warm", 334, 72, blob(336, 86, 37, 35, 2)),
  r("saturn-stripe", "pink", 337, 115, "M301 98C322 108 352 100 370 78C374 86 374 92 371 100C350 122 318 124 305 108Z"),
  r(
    "saturn-ring",
    "sun",
    290,
    113,
    "M288 98C270 118 302 122 340 108C378 94 402 68 386 62C380 60 374 62 370 66C378 74 358 88 334 96C312 103 296 102 298 94C294 94 290 96 288 98Z",
  ),
  r("rocket-flame", "fire", 53, 164, place("M-10 25C-16 40 -5 46 0 60C5 46 16 40 10 25Z", 70, 116, 1, 20)),
  r("rocket-fin-left", "red", 45, 138, place("M-17 2C-34 10 -36 26 -30 38L-12 27Z", 70, 116, 1, 20)),
  r("rocket-fin-right", "red", 87, 149, place("M-17 2C-34 10 -36 26 -30 38L-12 27Z", 70, 116, 1, 20, true)),
  r("rocket-body", "stone", 64, 134, place("M0 -48C20 -32 24 0 15 28L-15 28C-24 0 -20 -32 0 -48Z", 70, 116, 1, 20)),
  r("rocket-nose", "red", 83, 81, place("M0 -48C10 -40 16 -30 19 -18C8 -13 -8 -13 -19 -18C-16 -30 -10 -40 0 -48Z", 70, 116, 1, 20)),
  r("rocket-window", "blue", 70, 116, blob(70, 116, 9, 9, 2)),
  r("moon", "stone", 180, 414, "M-6 376C80 338 320 338 406 376L406 426L-6 426Z", true),
  r("crater-1", "rock", 66, 392, blob(66, 392, 26, 9, 1)),
  r("crater-2", "rock", 330, 396, blob(330, 396, 32, 10, 4)),
  r("crater-3", "rock", 376, 376, blob(372, 376, 13, 5, 2)),
  line("M350 350L350 296", 4),
  r("flag", "red", 357, 301, "M350 296C362 290 374 302 392 296L392 322C374 328 362 316 350 322Z"),
  r("flag-heart", "cream", 371, 309, place(HEART, 371, 309, 0.55)),
  ...pair("leg", "stone", 150, 344, "M148 318C140 338 128 350 114 362L142 384C158 366 176 348 197 332L197 318Z"),
  ...pair("boot", "blue", 122, 378, blob(122, 378, 24, 15, 3)),
  r("arm-left", "stone", 88, 270, "M140 258C108 260 86 244 74 222L54 238C68 274 104 300 142 298Z"),
  r("glove-left", "blue", 60, 226, blob(60, 226, 18, 17, 2)),
  r("arm-right", "stone", 296, 284, "M260 258C292 260 314 272 328 290L310 310C296 298 280 296 258 298Z"),
  r("glove-right", "blue", 324, 306, blob(324, 306, 18, 17, 5)),
  r("suit", "cream", 150, 300, "M140 246C128 282 132 316 150 330C180 338 220 338 250 330C268 316 272 282 260 246Z", true),
  r("control-panel", "purple", 176, 312, "M170 282L230 282L230 316L170 316Z", true),
  r("button-1", "red", 184, 295, blob(184, 295, 6, 6, 1)),
  r("button-2", "green", 216, 295, blob(216, 295, 6, 6, 2)),
  line("M180 308L194 308M206 308L220 308"),
  r("helmet", "glass", 122, 200, blob(200, 164, 95, 91, 3), true),
  ...pair("capy-ear", "capy", 159, 118, capy(blob(152, 127, 14, 15, 3))),
  r(
    "capy-head",
    "capy",
    176,
    144,
    capy(
      "M136 166C137 134 164 123 200 123C236 123 263 134 264 166C267 186 270 206 264 224C257 247 232 254 200 254C168 254 143 247 136 224C130 206 133 186 136 166Z",
    ),
    true,
  ),
  r("capy-snout", "cream", 178, 204, capy("M156 190C160 172 240 172 244 190C254 218 246 247 200 247C154 247 146 218 156 190Z"), true),
  r("capy-nose", "nose", 194, 184, capy("M174 189C177 178 223 178 226 189C227 200 211 206 200 206C189 206 173 200 174 189Z"), true),
  ...pair("capy-cheek", "pink", 154, 186, capy(blob(145, 200, 8, 7, 2))),
  line(
    capy(
      "M144 166Q153 176 162 166M238 166Q247 176 256 166M187 188Q190 193 188 196M213 188Q210 193 212 196M200 206L200 222M200 222C195 230 186 230 182 225M200 222C205 230 214 230 218 225",
    ),
    2.8,
  ),
  r("collar", "blue", 144, 247, "M134 238C164 264 236 264 266 238L272 253C236 282 164 282 128 253Z", true),
  line("M124 132C128 114 138 102 150 94M120 146L119.9 150", 4),
  r("yuzu", "sun", 26, 300, blob(28, 302, 17, 15, 3)),
  r("yuzu-leaf", "leaf", 38, 282, "M30 288C31 276 42 272 50 277C47 288 38 292 30 288Z"),
];

/* ---------- Alien Tea Party ---------- */

const ALIEN_TEA = [
  r("space", "night", 194, 102, "M-6 -6L406 -6L406 426L-6 426Z", true),
  r("earth", "blue", 128, 62, blob(130, 78, 48, 46, 2)),
  r("earth-land-1", "green", 112, 66, "M88 62C94 44 112 34 124 36C132 46 122 54 126 64C120 78 108 72 104 84C94 84 86 74 88 62Z"),
  r("earth-land-2", "green", 152, 92, "M138 84C150 74 168 80 176 74C178 94 168 112 150 120C142 112 146 102 136 98Z"),
  r("star-1", "sun", 30, 44, star(30, 44, 13, 8)),
  r("star-2", "sun", 222, 34, star(222, 34, 12, -8)),
  r("star-3", "sun", 200, 160, star(200, 160, 14, 0), true),
  r("star-4", "sun", 372, 142, star(376, 140, 11, 12)),
  r("star-5", "sun", 26, 130, star(26, 130, 10, 20)),
  line(dot(64, 24) + dot(250, 66) + dot(188, 118) + dot(384, 30) + dot(234, 120) + dot(66, 126) + dot(164, 184) + dot(238, 190), 4),
  r("ufo-dome", "glass", 310, 62, "M284 78C286 44 334 44 336 78Z"),
  r("ufo", "purple", 266, 86, blob(310, 86, 54, 15, 2)),
  r("ufo-light-1", "sun", 283, 87, blob(283, 87, 6.5, 5.5, 1)),
  r("ufo-light-2", "red", 310, 91, blob(310, 91, 6.5, 5.5, 2)),
  r("ufo-light-3", "sun", 337, 87, blob(337, 87, 6.5, 5.5, 3)),
  r("moon", "stone", 180, 226, "M-6 246C100 208 300 208 406 246L406 426L-6 426Z", true),
  r("crater-1", "rock", 168, 236, blob(162, 238, 24, 7, 1)),
  r("crater-2", "rock", 246, 242, blob(246, 244, 20, 6, 3)),
  r("crater-3", "rock", 50, 400, blob(50, 400, 34, 11, 5)),
  r("crater-4", "rock", 350, 404, blob(350, 404, 38, 11, 2)),
  r("crater-5", "rock", 190, 408, blob(200, 410, 26, 7, 4), true),
  ...pair("alien-foot-back", "leaf", 50, 366, blob(50, 366, 17, 10, 2)),
  ...pair("alien-foot-front", "leaf", 88, 366, blob(88, 366, 17, 10, 3)),
  r("alien-1-body", "pink", 50, 330, "M44 244C32 290 32 336 42 358C56 366 84 366 98 358C108 336 108 290 96 244Z"),
  r("alien-2-body", "purple", 350, 330, mirror("M44 244C32 290 32 336 42 358C56 366 84 366 98 358C108 336 108 290 96 244Z")),
  r("alien-1-badge", "sun", 70, 300, star(70, 300, 14, 0)),
  r("alien-2-badge", "red", 330, 300, place(HEART, 330, 301, 1)),
  line("M52 172C46 160 46 154 48 148M88 172C94 160 94 154 92 148M312 172C306 160 306 154 308 148M348 172C354 160 354 154 352 148", 3),
  ...pair("antenna-back", "sun", 48, 144, blob(48, 144, 8.5, 8.5, 1)),
  ...pair("antenna-front", "sun", 92, 144, blob(92, 144, 8.5, 8.5, 3)),
  ...pair("alien-head", "alien", 70, 182, "M18 204C14 156 126 156 122 204C120 238 96 256 70 256C44 256 20 238 18 204Z"),
  ...pair("alien-eye-back", "night", 48, 210, place("M0 -17C14 -15 17 4 9 15C-5 17 -16 2 -13 -10C-10 -16 -6 -18 0 -17Z", 47, 208)),
  ...pair("alien-eye-front", "night", 92, 210, place("M0 -17C14 -15 17 4 9 15C-5 17 -16 2 -13 -10C-10 -16 -6 -18 0 -17Z", 93, 208, 1, 0, true)),
  ...pair("alien-cheek-back", "pink", 34, 230, blob(34, 230, 7, 5.5, 2)),
  ...pair("alien-cheek-front", "pink", 106, 230, blob(106, 230, 7, 5.5, 4)),
  line("M62 236Q70 245 78 236M322 236Q330 245 338 236", 3),
  r(
    "tablecloth",
    "pink",
    120,
    350,
    "M118 304C116 332 110 354 106 374C122 386 138 374 153 384C170 394 184 378 200 388C216 398 232 378 247 386C262 392 278 376 294 374C290 354 284 332 282 304Z",
    true,
  ),
  line("M140 334C138 350 136 362 134 372M176 340C176 354 174 366 174 378M226 340C226 354 226 366 228 378M260 334C262 350 264 360 266 372"),
  r("table", "cream", 192, 322, blob(200, 306, 88, 23, 1), true),
  r("teapot-handle", "warm", 164, 270, "M178 254C146 244 146 296 180 288L179 279C160 282 160 258 177 263Z"),
  r("teapot-spout", "warm", 243, 262, "M222 272C238 270 238 252 252 246L260 255C252 264 250 286 224 288Z"),
  r("teapot", "warm", 190, 290, blob(200, 274, 30, 25, 3), true),
  r("teapot-heart", "red", 196, 274, place(HEART, 200, 275, 0.85), true),
  r("teapot-lid", "warm", 188, 249, "M176 256C180 238 220 238 224 256Z", true),
  r("teapot-knob", "sun", 197, 237, blob(200, 237, 7, 6, 2), true),
  ...pair("alien-arm", "alien", 106, 278, "M94 262C110 264 122 272 134 282L126 296C110 290 98 286 92 284Z"),
  ...pair("teacup", "blue", 142, 284, "M128 274L160 274C160 292 154 298 144 298C134 298 128 292 128 274Z"),
  line("M138 266C134 260 142 256 138 250M150 266C146 260 154 256 150 250"),
  r("cookie-1", "wood", 172, 310, blob(168, 311, 13, 7, 2)),
  r("cookie-2", "wood", 232, 311, blob(232, 312, 13, 7, 4)),
  line(dot(164, 309) + dot(171, 312) + dot(228, 310) + dot(235, 313), 3),
];

/* ---------- Hidden Forest River ---------- */

const FOREST_RIVER = [
  r("sky", "sky", 180, 20, "M-6 -6L406 -6L406 230L-6 230Z", true),
  r("sun", "sun", 238, 74, blob(238, 80, 30, 30, 2)),
  r("cloud-1", "cloud", 150, 48, place(CLOUD, 150, 48, 0.9)),
  r("cloud-2", "cloud", 316, 40, place(CLOUD, 316, 40, 0.8)),
  r("mountain-left", "purple", 116, 140, "M-6 180C40 118 76 88 104 88C130 88 164 134 199 180L199 214L-6 214Z"),
  r("mountain-right", "purple", 284, 150, "M201 180C236 136 270 104 298 104C332 104 368 140 406 180L406 214L201 214Z"),
  r(
    "far-trees",
    "leaf",
    180,
    200,
    "M-6 196C20 170 50 172 66 186C90 166 124 170 138 186C160 170 184 172 200 186C222 168 262 170 276 186C300 168 330 170 344 186C364 172 390 172 406 188L406 250L-6 250Z",
    true,
  ),
  r("grass", "green", 150, 250, "M-6 232C100 218 300 218 406 232L406 426L-6 426Z", true, [327, 271]),
  r(
    "river-far",
    "blue",
    266,
    256,
    "M206 224C226 238 252 248 236 264C224 276 206 280 201 292L262 298C270 284 304 276 304 256C304 240 246 236 224 224Z",
  ),
  r(
    "river-near",
    "water",
    172,
    386,
    "M158 300C144 324 186 342 176 368C168 392 136 406 126 426L306 426C310 402 298 382 292 362C286 340 240 322 250 300Z",
    true,
    [203, 341],
  ),
  ...pine("pine-1", 38, 172, 1.15),
  ...pine("pine-2", 100, 184, 0.85),
  ...pine("pine-3", 362, 172, 1.15),
  ...pine("pine-4", 302, 176, 0.75),
  r("bank-left", "leaf", 126, 380, "M-6 316C40 296 104 304 130 340C148 366 120 404 104 426L-6 426Z"),
  r("bank-right", "leaf", 322, 398, "M406 312C370 296 330 306 312 338C298 366 318 400 326 426L406 426Z"),
  r("bridge-rail", "wood", 154, 266, "M112 282C160 242 252 242 300 282L300 294C252 254 160 254 112 294Z", true),
  line("M156 262L156 290M186 254L186 284M226 254L226 284M258 262L258 290", 3.4),
  r("bridge-deck", "wood", 142, 304, "M108 316C160 276 252 276 304 316L304 338C252 298 160 298 108 338Z", true),
  line("M132 302L134 322M156 292L157 311M180 287L180 307M206 285L206 306M232 287L232 307M256 292L255 311M280 302L278 321"),
  r("bridge-post-left", "wood", 109, 300, "M102 274L116 274L116 340L102 340Z"),
  r("bridge-post-right", "wood", 303, 300, "M296 274L310 274L310 340L296 340Z"),
  r("raccoon-tail", "rock", 95, 373, "M78 404C98 412 114 398 108 374C104 360 88 362 90 376C92 388 86 394 74 396Z"),
  r("raccoon-tail-stripe", "night", 101, 387, "M91 382L109 379C111 388 109 394 105 400L90 391Z"),
  r("raccoon-body", "rock", 40, 394, "M36 372C24 394 28 412 34 420L86 420C92 412 96 394 84 372Z"),
  r("raccoon-belly", "cream", 60, 402, blob(60, 400, 15, 16, 3)),
  ...[
    ["left", 0],
    ["right", 1],
  ].map(([side, f]) => r(`raccoon-ear-${side}`, "rock", f ? 84 : 36, 322, place("M-32 -10C-38 -34 -28 -42 -10 -26Z", 60, 350, 1, 0, !!f))),
  r("raccoon-head", "rock", 60, 328, place("M-37 2C-38 -22 -18 -31 0 -31C18 -31 38 -22 37 2C32 22 14 29 0 29C-14 29 -32 22 -37 2Z", 60, 350)),
  r("raccoon-mask-left", "night", 34, 352, place("M-3 -4C-14 -14 -30 -10 -34 4C-28 16 -10 12 -3 -4Z", 60, 350)),
  r("raccoon-mask-right", "night", 86, 352, place("M-3 -4C-14 -14 -30 -10 -34 4C-28 16 -10 12 -3 -4Z", 60, 350, 1, 0, true)),
  r("raccoon-snout", "cream", 60, 370, blob(60, 364, 13, 11, 2)),
  r("raccoon-nose", "nose", 60, 359, blob(60, 359, 6, 4.5, 1)),
  { d: dot(46, 349) + dot(74, 349), w: 8.5 },
  { d: dot(45, 348) + dot(73, 348), w: 3, light: true },
  line("M54 370Q60 375 66 370"),
  r("fish-tail", "warm", 216, 394, "M224 388L207 377L208 400Z"),
  r("fish", "warm", 238, 388, "M220 388C228 374 248 374 258 387C248 401 228 401 220 388Z"),
  line(dot(249, 385), 4),
  line("M232 380Q236 388 232 395M196 350Q206 344 216 350M212 268Q220 263 228 268M176 404Q186 398 196 404M264 412Q272 407 280 412"),
  r("river-rock", "stone", 276, 364, blob(270, 362, 18, 11, 2)),
  line("M340 398L340 424M384 390L384 424"),
  ...mushroom("mushroom", 362, 368, 0.95),
  ...flower("flower-1", 340, 400, 13, 5),
  ...flower("flower-2", 386, 396, 13, 6),
  ...flower("flower-3", 18, 326, 12, 5),
];

/* ---------- Starlight Camping ---------- */

const CAMPING = [
  r("night-sky", "night", 180, 26, "M-6 -6L406 -6L406 290L-6 290Z", true),
  r("moon", "sun", 90, 86, place(MOON, 54, 72, 1)),
  r("star-1", "sun", 24, 32, star(24, 32, 12, 8)),
  r("star-2", "sun", 136, 36, star(136, 36, 12, -8)),
  r("star-3", "sun", 176, 104, star(176, 104, 11, 14)),
  r("star-4", "sun", 374, 88, star(374, 88, 12, 0)),
  r("star-5", "sun", 232, 118, star(232, 118, 10, 10)),
  line(dot(74, 24) + dot(200, 60) + dot(270, 96) + dot(346, 30) + dot(150, 72) + dot(20, 120) + dot(322, 118), 4),
  r("shooting-trail-1", "pink", 266, 38, "M226 58L296 14L302 24L240 74Z"),
  r("shooting-star-1", "sun", 226, 68, star(226, 68, 15, 10)),
  r("shooting-trail-2", "blue", 352, 54, "M320 72L380 36L384 46L330 84Z"),
  r("shooting-star-2", "sun", 318, 80, star(318, 80, 13, -6)),
  r("mountain-left", "purple", 60, 190, "M-6 210L66 130L150 210L150 290L-6 290Z"),
  r("snowcap-left", "cream", 66, 142, "M66 130L92 155C82 164 76 152 68 162C60 170 54 154 42 157Z"),
  r("mountain-right", "purple", 271, 195, "M212 230L300 134L406 226L406 290L212 290Z"),
  r("snowcap-right", "cream", 300, 146, "M300 134L330 160C318 172 312 158 302 168C292 176 288 160 275 161Z"),
  r("hills", "leaf", 89, 245, "M-6 246C60 224 130 232 200 240C270 232 340 224 406 246L406 320L-6 320Z", true, [279, 245]),
  r("ground", "green", 20, 344, "M-6 292C100 272 300 272 406 292L406 426L-6 426Z", true),
  ...pine("pine-1", 38, 196, 1.15),
  ...pine("pine-2", 364, 200, 1.15),
  ...pine("pine-3", 306, 214, 0.85),
  r("tent-side", "red", 176, 270, "M134 210L252 196L306 322L198 338Z", true, [266, 290]),
  r("tent-stripe", "cream", 196, 260, "M170 205.7L212 200.7L268 327.6L233 332.8Z", true, [236, 290]),
  r("tent-front", "warm", 84, 324, "M134 210L62 338L198 338Z"),
  r("tent-inside", "sun", 130, 320, "M134 240L98 338L164 338Z"),
  r("tent-flap", "pink", 168, 326, "M134 240C148 276 166 306 182 338L156 338C150 306 140 272 134 240Z"),
  line("M134 210L134 178M62 338L50 350M306 322L318 334", 3),
  r("tent-flag", "bloom", 146, 185, "M134 176L166 185L134 196Z"),
  line("M150 398L150 424M176 402L176 424"),
  ...lantern("lantern", 84, 382, 1.1),
  ...mushroom("mushroom", 34, 376, 0.85),
  ...flower("flower-1", 150, 384, 14, 5),
  ...flower("flower-2", 180, 396, 11, 6),
  r("log-1", "wood", 288, 386, "M276 378L356 364L360 380L280 396Z"),
  r("log-2", "wood", 352, 386, "M360 378L280 364L276 380L356 396Z"),
  r(
    "flame-big",
    "red",
    296,
    354,
    "M318 376C284 376 282 346 299 326C301 338 308 336 310 324C312 308 324 300 324 290C342 308 356 334 350 356C345 370 334 376 318 376Z",
  ),
  r("flame-small", "sun", 318, 362, "M318 375C300 374 300 354 312 340C314 350 321 344 323 334C336 350 338 374 318 375Z"),
  r("fire-stone-1", "stone", 270, 402, blob(270, 402, 17, 11, 1)),
  r("fire-stone-2", "stone", 316, 408, blob(318, 408, 19, 11, 3)),
  r("fire-stone-3", "stone", 366, 402, blob(366, 402, 17, 11, 5)),
  ...bunny("bunny", 230, 366, 0.95),
  line("M242 394L284 352", 3),
  r("marshmallow", "cream", 284, 346, "M274 346L286 336L296 347L284 358Z"),
];

/* ---------- Cozy Treehouse ---------- */

const TREEHOUSE = [
  r("sky", "sky", 180, 14, "M-6 -6L406 -6L406 376L-6 376Z", true),
  r("sun", "sun", 40, 50, blob(40, 50, 26, 26, 2)),
  r("cloud-1", "cloud", 352, 48, place(CLOUD, 352, 48, 0.9)),
  r("cloud-2", "cloud", 34, 288, place(CLOUD, 42, 288, 0.75)),
  r("cloud-3", "cloud", 34, 118, place(CLOUD, 30, 116, 0.6)),
  r("hills", "hill", 30, 336, "M-6 330C50 304 120 310 200 326C270 310 350 304 406 330L406 390L-6 390Z", true, [343, 322]),
  r("ground", "green", 130, 400, "M-6 372C100 350 300 350 406 372L406 426L-6 426Z", true),
  r("small-trunk", "wood", 384, 350, "M368 236L396 236C394 300 398 360 406 412L360 412C368 360 370 300 368 236Z"),
  r("small-tree-leaves", "leaf", 376, 190, blob(376, 196, 38, 40, 3)),
  r("trunk", "wood", 176, 380, "M150 418C172 380 172 330 166 276L234 276C228 330 228 380 250 418C216 408 184 408 150 418Z", true),
  r(
    "leaves-back",
    "leaf",
    120,
    96,
    "M76 196C40 186 40 132 78 124C70 82 116 58 146 74C164 38 236 38 254 74C286 58 330 82 322 124C360 132 360 186 326 196C300 216 100 216 76 196Z",
    true,
  ),
  r("chimney", "stone", 257, 142, "M246 118L268 118L268 172L246 150Z"),
  r("smoke-1", "cloud", 262, 100, place(HEART, 260, 100, 0.8)),
  r("smoke-2", "cloud", 278, 72, place(HEART, 278, 74, 1.15, 10)),
  r("house", "cream", 136, 262, "M126 186L274 186L274 276L126 276Z", true),
  r("roof", "red", 134, 184, "M100 194C140 166 174 138 200 112C226 138 260 166 300 194C264 204 136 204 100 194Z", true),
  line("M128 186Q136 192 144 186M160 186Q168 192 176 186M224 186Q232 192 240 186M256 186Q264 192 272 186"),
  r("attic-window", "sun", 192, 162, blob(200, 162, 14, 14, 2), true),
  r("door", "purple", 188, 262, "M180 276L180 228C180 208 220 208 220 228L220 276Z", true),
  r("door-heart", "red", 196, 235, place(HEART, 200, 235, 0.65), true),
  line(dot(213, 254), 5),
  ...pair("window", "sun", 146, 220, "M138 212L170 212L170 242L138 242Z"),
  line("M154 212L154 242M138 227L170 227M246 212L246 242M230 227L262 227"),
  ...pair("flower-box", "warm", 154, 253, "M133 244L175 244L170 260L138 260Z"),
  r("bush-left", "leaf", 80, 236, blob(84, 238, 36, 30, 3)),
  r("bush-right", "leaf", 316, 236, blob(314, 238, 34, 30, 5)),
  r("rope-bridge", "wood", 336, 299, "M304 276C324 298 350 298 370 274L370 290C350 314 324 314 304 292Z"),
  line("M318 288L318 303M332 293L332 308M346 292L346 307M358 286L358 301M304 258C324 278 350 278 370 256"),
  ...pair("beam", "wood", 144, 308, "M118 288L138 288L170 326L170 348Z"),
  r("platform", "wood", 110, 280, "M88 270L312 270L312 290L88 290Z", true),
  line("M124 271L124 289M160 271L160 289M240 271L240 289M276 271L276 289"),
  r("ladder", "warm", 182, 390, "M178 290L222 290L222 410L178 410Z", true),
  line("M188 291L188 409M212 291L212 409", 2),
  line("M188 308L212 308M188 326L212 326M188 344L212 344M188 362L212 362M188 380L212 380M188 398L212 398", 3.4),
  ...lantern("lantern-1", 108, 326),
  ...lantern("lantern-2", 288, 326),
  line("M60 262L60 336", 3),
  r("tire-swing", "night", 60, 341, blob(60, 356, 23, 21, 2)),
  r("tire-middle", "sky", 60, 357, blob(60, 357, 10, 9, 3)),
  r("cat-tail", "warm", 360, 394, place("M14 30C34 36 42 18 35 7C31 2 25 7 28 14C30 22 24 24 16 20Z", 324, 376)),
  r("cat-body", "warm", 312, 402, place("M-18 34C-25 8 -14 -2 0 -2C14 -2 25 8 18 34C8 40 -8 40 -18 34Z", 324, 376)),
  r("cat-belly", "cream", 324, 400, blob(324, 400, 9, 11, 2)),
  r(
    "cat-head",
    "warm",
    324,
    358,
    place(
      "M-21 -12C-23 -24 -21 -33 -17 -35C-12 -33 -9 -29 -7 -27C-3 -29 3 -29 7 -27C9 -29 12 -33 17 -35C21 -33 23 -24 21 -12C18 3 10 7 0 7C-10 7 -18 3 -21 -12Z",
      324,
      376,
    ),
  ),
  line(place("M294 364Q297 361 300 364M308 364Q311 361 314 364M301 370Q304 373 307 370", 20, 2)),
  line("M36 396L36 422M106 398L106 422"),
  ...flower("flower-1", 34, 392, 15, 5),
  ...flower("flower-2", 104, 394, 14, 6),
];

/* ---------- Dreamy Cloud Castle ---------- */

const CLOUD_CASTLE = [
  r("sky", "sky", 180, 14, "M-6 -6L406 -6L406 426L-6 426Z", true),
  ...["red", "orange", "yellow", "green", "blue", "purple"].map((c, i) => {
    const out = 194 - i * 15;
    const taps = [
      [41, 170],
      [54, 180],
      [67, 190],
      [69, 205],
      [71, 253],
      [149, 163],
    ];
    return r(`rainbow-${c}`, c, ...taps[i], arch(200, 262, out, out - 15), true);
  }),
  r("star-1", "sun", 28, 98, star(28, 98, 12, 10)),
  r("star-2", "sun", 94, 34, star(94, 34, 13, -8)),
  r("star-3", "sun", 144, 30, star(144, 30, 9, 12)),
  r("star-4", "sun", 262, 32, star(262, 32, 10, 0)),
  r("moon", "sun", 57, 54, place(MOON, 28, 46, 0.7)),
  r("balloon", "bloom", 330, 58, blob(350, 58, 33, 36, 2)),
  r("balloon-stripe", "cream", 350, 58, "M350 22C336 40 336 76 350 94C364 76 364 40 350 22Z"),
  line("M332 88L341 108M368 88L359 108M350 94L350 108"),
  r("balloon-basket", "wood", 350, 116, "M338 107L362 107L359 125L341 125Z"),
  r(
    "cloud-far",
    "cloud",
    9,
    313,
    "M-6 322C10 290 50 288 64 308C80 286 120 288 134 308C160 296 240 296 266 308C280 288 320 286 336 308C350 288 390 290 406 322L406 426L-6 426Z",
    true,
  ),
  line("M200 58L200 32M112 116L112 92M288 116L288 92", 3),
  r("flag-middle", "red", 208, 40, "M201 31L226 40L201 49Z"),
  r("flag-left", "red", 119, 100, "M112 91L135 100L112 109Z"),
  r("flag-right", "red", 295, 100, "M289 91L312 100L289 109Z"),
  r("tower-middle", "stone", 176, 200, "M168 132L232 132L232 230L168 230Z", true),
  r("roof-middle", "purple", 186, 112, "M154 136C174 114 190 86 200 54C210 86 226 114 246 136C222 146 178 146 154 136Z", true),
  r("window-middle", "sun", 194, 170, "M188 190L188 168C188 152 212 152 212 168L212 190Z", true),
  ...pair("tower", "pink", 98, 260, "M88 176L138 176L138 330L88 330Z"),
  ...pair("roof", "purple", 100, 168, "M76 180C92 160 106 138 113 112C120 138 134 160 150 180C130 190 96 190 76 180Z"),
  ...pair("tower-window", "sun", 113, 216, "M103 230L103 212C103 198 123 198 123 212L123 230Z"),
  r(
    "castle-wall",
    "stone",
    146,
    300,
    "M132 232L132 208L148 208L148 220L162 220L162 208L180 208L180 220L192 220L192 208L208 208L208 220L220 220L220 208L238 208L238 220L252 220L252 208L268 208L268 232L268 336L132 336Z",
    true,
  ),
  line("M138 274L150 274M144 282L156 282M250 268L262 268M244 276L256 276M94 250L104 250M296 262L306 262M176 146L186 146"),
  ...pair("wall-window", "sun", 153, 250, blob(153, 250, 8, 11, 2)),
  r("castle-heart", "red", 192, 244, place(HEART, 200, 246, 1.05), true),
  r("gate", "wood", 180, 300, "M172 336L172 292C172 260 228 260 228 292L228 336Z", true),
  line("M200 268L200 336M186 274L186 336M214 274L214 336"),
  line(dot(194, 304) + dot(206, 304), 4.5),
  r("cloud-left", "cloud", 113, 323, place(CLOUD, 92, 344, 2.15)),
  r("cloud-right", "cloud", 320, 344, place(CLOUD, 308, 344, 2.15)),
  r("cloud-middle", "cloud", 184, 350, place(CLOUD, 200, 352, 1.35), true),
  r(
    "cloud-floor",
    "blue",
    180,
    408,
    "M-6 376C24 356 66 356 92 372C126 352 170 354 200 372C230 354 274 352 308 372C334 356 376 356 406 376L406 426L-6 426Z",
    true,
  ),
  ...bunny("bunny", 66, 332, 0.95),
  r("star-5", "sun", 132, 398, star(132, 398, 13, 8)),
  r("star-6", "sun", 270, 398, star(270, 398, 13, -8)),
  r("star-7", "sun", 336, 392, star(336, 392, 10, 14)),
];

/* ---------- Raccoons and cats ----------
 * mid = the head sits on the center line, so its middle shapes are cut in two */

const raccoonHead = (id, x, y, s, mid = false) => {
  const p = (d, flip = false) => place(d, x, y, s, 0, flip);
  const at = (dx, dy) => [n1(x + dx * s), n1(y + dy * s)];
  return [
    r(`${id}-ear-left`, "rock", ...at(-51, -56), p("M-56 -16C-70 -58 -52 -76 -16 -46Z")),
    r(`${id}-ear-right`, "rock", ...at(51, -56), p("M-56 -16C-70 -58 -52 -76 -16 -46Z", true)),
    r(`${id}-ear-pink-left`, "pink", ...at(-46, -46), p("M-50 -30C-58 -52 -48 -60 -28 -44Z")),
    r(`${id}-ear-pink-right`, "pink", ...at(46, -46), p("M-50 -30C-58 -52 -48 -60 -28 -44Z", true)),
    r(`${id}-face`, "rock", ...at(-24, -36), p("M-64 4C-66 -36 -34 -54 0 -54C34 -54 66 -36 64 4C58 38 28 50 0 50C-28 50 -58 38 -64 4Z"), mid),
    r(`${id}-stripe`, "night", ...at(-3, -40), p("M-9 -54C-6 -38 -6 -24 0 -12C6 -24 6 -38 9 -54C4 -55 -4 -55 -9 -54Z"), mid),
    r(`${id}-mask-left`, "night", ...at(-46, 2), p("M-5 -8C-20 -26 -50 -20 -58 6C-50 28 -20 22 -5 -8Z")),
    r(`${id}-mask-right`, "night", ...at(46, 2), p("M-5 -8C-20 -26 -50 -20 -58 6C-50 28 -20 22 -5 -8Z", true)),
    r(`${id}-muzzle`, "cream", ...at(-15, 28), blob(x, y + 25 * s, 25 * s, 19 * s, 2), mid),
    r(`${id}-nose`, "nose", ...at(-3, 14), blob(x, y + 14 * s, 10 * s, 7.5 * s, 1), mid),
    { d: dot(...at(-28, 1)) + dot(...at(28, 1)), w: 14 * s },
    { d: dot(...at(-30.5, -2)) + dot(...at(25.5, -2)), w: 4.6 * s, light: true },
    line(p("M0 22L0 29M0 29C-3 36 -10 36 -13 31M0 29C3 36 10 36 13 31")),
  ];
};

const catHead = (id, x, y, s, { mid = false, kind = "orange", asleep = false } = {}) => {
  const p = (d, flip = false) => place(d, x, y, s, 0, flip);
  const at = (dx, dy) => [n1(x + dx * s), n1(y + dy * s)];
  return [
    r(
      `${id}-face`,
      kind,
      ...at(-34, -20),
      p(
        "M-52 -8C-58 -48 -54 -74 -45 -76C-34 -74 -25 -62 -19 -54C-6 -58 6 -58 19 -54C25 -62 34 -74 45 -76C54 -74 58 -48 52 -8C50 26 26 42 0 42C-26 42 -50 26 -52 -8Z",
      ),
      mid,
    ),
    r(`${id}-ear-left`, "pink", ...at(-40, -50), p("M-47 -38C-49 -58 -46 -65 -43 -65C-36 -62 -31 -54 -27 -47Z")),
    r(`${id}-ear-right`, "pink", ...at(40, -50), p("M-47 -38C-49 -58 -46 -65 -43 -65C-36 -62 -31 -54 -27 -47Z", true)),
    r(`${id}-muzzle`, "cream", ...at(-13, 16), blob(x, y + 15 * s, 21 * s, 14 * s, 3), mid),
    r(`${id}-nose`, "pink", ...at(-2, 6), p("M-8 3C-4 0 4 0 8 3C7 9 3 12 0 12C-3 12 -7 9 -8 3Z"), mid),
    r(`${id}-cheek-left`, "pink", ...at(-37, 14), blob(x - 37 * s, y + 14 * s, 8 * s, 6 * s, 2)),
    r(`${id}-cheek-right`, "pink", ...at(37, 14), blob(x + 37 * s, y + 14 * s, 8 * s, 6 * s, 4)),
    asleep ? line(p("M-36 -4Q-27 5 -18 -4M18 -4Q27 5 36 -4"), 3.2) : { d: dot(...at(-26, -5)) + dot(...at(26, -5)), w: 12 * s },
    ...(asleep ? [] : [{ d: dot(...at(-28, -8)) + dot(...at(24, -8)), w: 4 * s, light: true }]),
    line(p("M0 12L0 16M0 16C-3 22 -9 22 -12 18M0 16C3 22 9 22 12 18M-48 2L-64 -2M-48 9L-64 10M48 2L64 -2M48 9L64 10")),
  ];
};

const windowPane = (id, x, y) => r(id, "sun", x + 8, y + 10, `M${x} ${y}L${x + 17} ${y}L${x + 17} ${y + 20}L${x} ${y + 20}Z`);

const MIDNIGHT_SNACK = [
  r("night-sky", "night", 180, 30, "M-6 -6L406 -6L406 300L-6 300Z", true),
  r("moon", "sun", 82, 70, place(MOON, 46, 60, 0.95)),
  r("star-1", "sun", 130, 34, star(130, 34, 12, 8)),
  r("star-2", "sun", 262, 40, star(262, 40, 12, -8)),
  r("star-3", "sun", 322, 78, star(322, 78, 11, 12)),
  r("star-4", "sun", 374, 36, star(374, 36, 13, 0)),
  line(dot(24, 26) + dot(160, 70) + dot(226, 22) + dot(296, 26) + dot(350, 108) + dot(118, 96), 4),
  r("building-1", "purple", 58, 156, "M-6 146L70 146L70 300L-6 300Z"),
  r("building-2", "blue", 78, 220, "M70 178L126 178L126 300L70 300Z"),
  r("building-3", "blue", 326, 154, "M276 142L338 142L338 300L276 300Z"),
  r("building-4", "purple", 398, 150, "M338 122L406 122L406 300L338 300Z"),
  windowPane("window-1", 8, 162),
  windowPane("window-2", 38, 162),
  windowPane("window-3", 8, 198),
  windowPane("window-4", 88, 192),
  windowPane("window-5", 350, 138),
  windowPane("window-6", 377, 138),
  windowPane("window-7", 377, 172),
  r("fence", "wood", 60, 270, "M-6 240L406 240L406 340L-6 340Z", true),
  line("M22 241L22 336M60 241L60 336M98 241L98 336M302 241L302 336M340 241L340 336M378 241L378 336M-6 256L406 256"),
  r("ground", "green", 20, 350, "M-6 334C100 324 300 324 406 334L406 426L-6 426Z", true),
  r("raccoon-body", "rock", 176, 232, "M150 206C136 224 132 244 132 262L268 262C268 244 264 224 250 206Z", true),
  ...raccoonHead("raccoon", 200, 170, 1.1, true),
  r("lid-handle", "metal", 191, 78, "M182 92C180 72 220 72 218 92L210 92C210 82 190 82 190 92Z", true),
  r("trash-lid", "metal", 180, 104, "M148 114C152 84 248 84 252 114C226 122 174 122 148 114Z", true),
  r("raccoon-arm", "rock", 266, 222, "M240 214C258 208 278 208 296 216L292 238C276 234 262 238 250 248Z"),
  r("pizza", "sun", 289, 197, "M274 164L342 176L296 246Z"),
  r("pizza-crust", "wood", 306, 158, "M268 162C274 144 334 148 350 174C350 184 342 186 336 180C316 168 294 166 278 170C270 172 266 168 268 162Z"),
  r("pepperoni-1", "red", 296, 184, blob(296, 184, 8, 8, 1)),
  r("pepperoni-2", "red", 321, 187, blob(321, 187, 8, 8, 2)),
  r("pepperoni-3", "red", 300, 208, blob(300, 208, 7.5, 7.5, 3)),
  r("paw-right", "night", 285, 230, blob(285, 230, 13, 11, 4)),
  r("trash-can", "metal", 170, 284, "M130 262L270 262L256 396C232 406 168 406 144 396Z", true),
  r("can-band", "blue", 160, 316, "M135 304L265 304L262 328L138 328Z", true),
  line("M162 268L163 300M200 270L200 300M238 268L237 300M160 332L164 394M240 332L236 394"),
  r("can-heart", "red", 192, 360, place(HEART, 200, 364, 1.35), true),
  r("can-rim", "metal", 180, 255, "M122 246C160 240 240 240 278 246L278 264C240 270 160 270 122 264Z", true),
  r("paw-left", "night", 152, 248, blob(152, 248, 17, 12, 2)),
  line("M147 250L147 256M155 250L155 256M281 232L281 238M289 232L289 238"),
  r(
    "banana",
    "sun",
    70,
    366,
    "M30 396C34 380 58 378 62 352L76 352C78 376 98 380 110 394C100 402 86 396 78 384C82 398 76 408 64 408C64 398 62 392 60 384C54 396 42 402 30 396Z",
  ),
  r("banana-tip", "wood", 69, 349, "M61 342L77 342L77 355L61 355Z"),
  r("trash-bag", "purple", 330, 380, "M298 398C284 370 300 346 322 344C332 341 340 341 350 344C372 348 386 372 374 398C350 408 322 408 298 398Z"),
  r("bag-knot", "pink", 336, 336, "M322 326C330 332 342 332 350 326L348 346L324 346Z"),
  line("M316 366Q310 378 314 390M356 362Q364 376 360 390"),
];

const PANCAKE_RACCOON = [
  r("wall", "pink", 186, 20, "M-6 -6L406 -6L406 310L-6 310Z", true),
  r("window-frame", "cream", 22, 180, "M16 50L122 50L122 190L16 190Z"),
  r("window-sky", "blue", 84, 124, "M26 60L112 60L112 180L26 180Z"),
  r("window-sun", "sun", 72, 100, blob(72, 100, 17, 17, 2)),
  r("window-hill", "green", 70, 168, "M26 160C50 142 88 144 112 158L112 180L26 180Z"),
  r("curtain-left", "red", 24, 80, "M10 44L66 44C62 84 44 112 12 124Z"),
  r("curtain-right", "red", 116, 80, "M128 44L72 44C76 84 94 112 126 124Z"),
  r("curtain-rod", "wood", 70, 41, "M4 36L134 36L134 47L4 47Z"),
  r("shelf", "wood", 340, 134, "M284 128L394 128L394 140L284 140Z"),
  r("jar-1", "purple", 306, 110, "M292 92L320 92L322 128L290 128Z"),
  r("jar-1-lid", "sun", 306, 86, "M290 80L322 80L322 93L290 93Z"),
  r("jar-2", "blue", 338, 116, "M326 100L350 100L352 128L324 128Z"),
  r("jar-2-lid", "red", 338, 94, "M324 88L352 88L352 101L324 101Z"),
  r("pot", "warm", 374, 118, "M358 104L390 104L386 128L362 128Z"),
  r("plant", "leaf", 374, 86, "M374 104C352 102 352 80 366 82C362 62 386 62 382 82C398 80 396 102 374 104Z"),
  r("picture", "cream", 308, 192, "M296 164L386 164L386 224L296 224Z"),
  r("picture-heart", "red", 341, 194, place(HEART, 341, 196, 1.5)),
  r("raccoon-body", "rock", 149, 203, "M144 196C126 226 122 270 126 304L274 304C278 270 274 226 256 196Z", true, [247, 207]),
  r("apron", "blue", 170, 216, "M162 204L238 204L252 304L148 304Z", true),
  r("chef-hat-puff", "cream", 180, 50, "M164 84C136 82 138 46 164 48C168 24 194 22 202 34C212 20 238 26 238 48C264 48 264 82 236 84Z", true),
  ...raccoonHead("raccoon", 200, 156, 1.08, true),
  r("chef-hat-band", "pink", 180, 94, "M160 80C184 87 216 87 240 80L238 104C216 110 184 110 162 104Z", true),
  r("counter", "wood", 20, 308, "M-6 298L406 298L406 322L-6 322Z", true),
  r("cupboard", "cream", 12, 380, "M-6 322L406 322L406 426L-6 426Z", true),
  ...pair("drawer", "leaf", 60, 390, "M24 340L188 340L188 406L24 406Z"),
  ...pair("knob", "sun", 106, 373, blob(106, 373, 9, 9, 2)),
  r("bowl", "blue", 56, 288, "M14 270L98 270C96 292 80 302 56 302C32 302 16 292 14 270Z"),
  r("berry-1", "red", 36, 262, blob(36, 262, 12, 11, 1)),
  r("berry-2", "purple", 76, 262, blob(76, 262, 12, 11, 2)),
  r("berry-3", "red", 56, 254, blob(56, 254, 13, 12, 3)),
  r("syrup-jug", "warm", 340, 292, "M318 256L362 256C372 272 370 292 360 302L320 302C310 292 308 272 318 256Z"),
  r("syrup-label", "cream", 326, 278, "M318 268L362 268L362 288L318 288Z"),
  r("syrup-heart", "red", 340, 278, place(HEART, 340, 279, 0.6)),
  r("syrup-cap", "red", 340, 248, "M326 238L354 238L356 257L324 257Z"),
  ...pair("arm", "rock", 118, 250, "M142 206C114 222 98 254 100 286L124 292C126 266 138 250 156 242Z"),
  r("plate", "cream", 116, 306, blob(200, 304, 100, 17, 1), true),
  r("pancake-1", "wood", 134, 292, blob(200, 290, 78, 16, 3), true),
  r("pancake-2", "orange", 138, 274, blob(198, 270, 72, 16, 2), true),
  r("pancake-3", "wood", 134, 253, blob(202, 250, 76, 17, 5), true, [272, 253]),
  r(
    "syrup",
    "fire",
    162,
    249,
    "M144 246C150 232 252 230 260 246C264 260 250 268 244 260C238 254 232 262 231 276C228 288 217 286 216 274C214 262 202 260 197 266C192 280 180 278 178 264C172 256 160 266 152 260C146 256 142 252 144 246Z",
    true,
  ),
  r("butter", "yellow", 190, 238, "M178 232L212 226L222 238L188 246Z", true),
  ...pair("paw", "night", 111, 290, blob(111, 290, 16, 12, 2)),
  line("M106 292L106 298M115 292L115 298M285 292L285 298M294 292L294 298"),
];

const RAINY_CAT = [
  r("wall", "purple", 29, 311, "M-6 -6L406 -6L406 380L-6 380Z", true, [390, 320]),
  r("window-frame", "wood", 190, 146, "M44 28L356 28L356 266L44 266Z", true),
  r("pane-top-left", "blue", 170, 120, "M60 42L190 42L190 138L60 138Z"),
  r("pane-top-right", "blue", 230, 120, "M210 42L340 42L340 138L210 138Z"),
  r("pane-bottom-left", "blue", 176, 164, "M60 154L190 154L190 254L60 254Z"),
  r("pane-bottom-right", "blue", 224, 164, "M210 154L340 154L340 254L210 254Z"),
  ...pair("hill", "leaf", 170, 218, "M60 214C96 194 150 194 190 206L190 254L60 254Z"),
  r("cloud-1", "cloud", 126, 72, place(CLOUD, 132, 74, 0.95)),
  r("cloud-2", "cloud", 272, 72, place(CLOUD, 272, 74, 0.95)),
  ...[
    [112, 112],
    [144, 118],
    [256, 118],
    [290, 112],
    [128, 172],
    [162, 184],
    [238, 184],
    [276, 172],
  ].map(([x, y], i) => r(`raindrop-${i + 1}`, "glass", x, y + 2, place("M0 -13C6 -4 9 1 8 6C6 13 -6 13 -8 6C-9 1 -6 -4 0 -13Z", x, y, 1))),
  ...pair("curtain", "pink", 30, 90, "M4 18L88 18C86 96 66 160 34 220L4 220Z"),
  ...pair("curtain-tie", "sun", 40, 188, "M4 180C22 186 42 184 58 174L52 192C38 202 20 204 4 200Z"),
  line("M30 24C30 80 26 130 16 172M58 24C56 80 46 130 34 172M370 24C370 80 374 130 384 172M342 24C344 80 354 130 366 172"),
  r("curtain-rod", "wood", 180, 14, "M-6 6L406 6L406 22L-6 22Z", true),
  r("window-sill", "cream", 60, 270, "M30 260L370 260L370 282L30 282Z", true, [350, 270]),
  r("floor", "wood", 9, 411, "M-6 366L406 366L406 426L-6 426Z", true, [295, 413]),
  r("rug", "green", 120, 402, blob(200, 384, 152, 28, 2), true),
  r("cushion", "red", 80, 360, blob(200, 352, 134, 34, 4), true),
  r("cat-body", "orange", 194, 330, "M104 350C84 296 128 244 204 244C280 244 320 294 300 346C276 368 126 368 104 350Z", true),
  r("cat-stripe-1", "wood", 221, 262, "M210 244C208 262 212 276 222 286C230 276 234 262 232 246Z"),
  r("cat-stripe-2", "wood", 254, 270, "M244 249C244 266 248 280 258 288C264 280 268 268 266 257Z"),
  r("cat-stripe-3", "wood", 282, 286, "M276 263C276 278 280 290 288 296C294 292 297 288 298 284C292 275 286 268 276 263Z"),
  r(
    "cat-tail",
    "orange",
    312,
    334,
    "M296 352C330 342 342 308 322 292C308 284 294 298 306 308C314 318 300 330 262 332C248 336 248 354 264 357C276 358 288 356 296 352Z",
  ),
  r("cat-tail-tip", "cream", 314, 298, "M322 292C308 284 294 298 306 308C314 312 326 306 330 302C328 298 326 295 322 292Z"),
  ...catHead("cat", 142, 306, 0.98, { asleep: true }),
  r("cat-paw-1", "cream", 176, 352, blob(176, 350, 17, 10, 2)),
  r("cat-paw-2", "cream", 112, 352, blob(112, 350, 17, 10, 3)),
  line("M171 350L171 356M180 350L180 356M107 350L107 356M116 350L116 356M212 214L226 214L212 230L226 230M238 190L256 190L238 210L256 210", 2.6),
  r("yarn", "bloom", 34, 376, blob(40, 390, 27, 26, 2)),
  line("M18 380Q40 368 62 382M16 394Q40 380 66 394M24 408Q42 396 60 408M64 404Q80 414 96 406"),
  r("book-1", "purple", 352, 404, "M306 394L394 394L394 412L306 412Z"),
  r("book-2", "leaf", 330, 385, "M314 377L388 377L388 394L314 394Z"),
  r("mug", "blue", 344, 362, "M332 344L368 344L366 377L334 377Z"),
  r("mug-handle", "blue", 377, 359, "M367 349C388 346 388 372 366 370L366 364C378 364 378 354 367 355Z"),
  line("M343 338C339 332 347 328 343 322M356 338C352 332 360 328 356 322"),
];

const BOBA_CATS = [
  r("background", "pink", 186, 110, "M-6 -6L406 -6L406 350L-6 350Z", true),
  r("big-heart", "red", 184, 50, place(HEART, 200, 54, 2.7), true),
  r("small-heart-1", "bloom", 136, 38, place(HEART, 136, 38, 1)),
  r("small-heart-2", "bloom", 264, 38, place(HEART, 264, 38, 1)),
  r("star-1", "sun", 26, 40, star(26, 40, 13, 8)),
  r("star-2", "sun", 374, 40, star(374, 40, 13, -8)),
  r("star-3", "sun", 166, 96, star(166, 100, 9, 10)),
  r("star-4", "sun", 234, 96, star(234, 100, 9, -10)),
  line(dot(60, 24) + dot(100, 26) + dot(300, 26) + dot(340, 24) + dot(18, 100) + dot(382, 100), 4),
  r("tail-left", "orange", 16, 262, "M44 318C2 312 -4 262 14 236C24 228 34 236 30 248C20 270 28 288 50 292Z"),
  r("tail-right", "stone", 384, 262, mirror("M44 318C2 312 -4 262 14 236C24 228 34 236 30 248C20 270 28 288 50 292Z")),
  r("cat-1-body", "orange", 46, 250, "M50 184C26 232 26 304 38 344L134 344C146 304 146 232 122 184Z"),
  r("cat-2-body", "stone", 354, 250, mirror("M50 184C26 232 26 304 38 344L134 344C146 304 146 232 122 184Z")),
  ...pair("belly", "cream", 84, 300, blob(86, 292, 28, 40, 3)),
  ...catHead("cat-1", 84, 152, 1.02).filter((a) => a.id !== "cat-1-cheek-right"), // hidden by the straw
  ...catHead("cat-2", 316, 152, 1.02, { kind: "stone" }).filter((a) => a.id !== "cat-2-cheek-left"),
  r("cat-1-stripe-1", "wood", 84, 104, place("M-6 -57C-6 -46 -4 -38 0 -32C4 -38 6 -46 6 -57Z", 84, 152, 1.02)),
  r("cat-1-stripe-2", "wood", 68, 106, place("M-20 -53C-20 -44 -17 -38 -12 -34C-9 -40 -9 -48 -10 -56Z", 84, 152, 1.02)),
  r("cat-1-stripe-3", "wood", 100, 106, place("M-20 -53C-20 -44 -17 -38 -12 -34C-9 -40 -9 -48 -10 -56Z", 84, 152, 1.02, 0, true)),
  r("bow-left", "red", 340, 84, "M352 90C340 74 326 72 324 82C322 96 334 104 352 96Z"),
  r("bow-right", "red", 380, 84, "M354 90C366 72 382 68 386 78C388 94 374 104 354 96Z"),
  r("bow-middle", "sun", 353, 92, blob(353, 92, 8, 8.5, 2)),
  r("bowtie-left", "blue", 66, 204, "M84 202C72 190 58 190 56 200C56 212 68 218 84 208Z"),
  r("bowtie-right", "blue", 102, 204, "M84 202C96 190 110 190 112 200C112 212 100 218 84 208Z"),
  r("bowtie-middle", "sun", 84, 205, blob(84, 205, 7, 7.5, 3)),
  r("table", "cream", 20, 356, "M-6 338L406 338L406 426L-6 426Z", true),
  r(
    "table-runner",
    "leaf",
    190,
    414,
    "M-6 392C28 378 62 378 96 392C130 378 166 378 200 392C234 378 270 378 304 392C338 378 372 378 406 392L406 426L-6 426Z",
    true,
  ),
  ...pair("straw", "blue", 160, 152, "M166 186L158 160L108 184L102 173L166 142L181 186Z"),
  r("cup", "wood", 166, 270, "M150 196L250 196L236 374C222 382 178 382 164 374Z", true),
  r("milk-foam", "cream", 172, 210, "M151 198L249 198L246 226C232 236 218 222 200 230C184 238 168 224 154 230Z", true),
  { d: dot(180, 268) + dot(220, 268), w: 8 },
  line("M192 274Q200 283 208 274", 3),
  r("cup-cheek-left", "pink", 169, 279, blob(169, 279, 6.5, 5, 2)),
  r("cup-cheek-right", "pink", 231, 279, blob(231, 279, 6.5, 5, 3)),
  ...[
    [180, 312],
    [220, 312],
    [178, 335],
    [222, 335],
    [182, 358],
    [218, 358],
  ].map(([x, y], i) => r(`pearl-${i + 1}`, "nose", x, y, blob(x, y, 9.5, 9.5, i + 1))),
  r("pearl-7", "nose", 196, 324, blob(200, 324, 9.5, 9.5, 2), true),
  r("pearl-8", "nose", 196, 347, blob(200, 347, 9.5, 9.5, 5), true),
  r("cup-lid", "red", 176, 190, "M142 182C160 176 240 176 258 182L256 200C238 206 162 206 144 200Z", true),
  ...pair("arm", "cream", 134, 258, "M112 240C132 236 150 242 164 254C168 266 160 276 150 274C138 266 124 266 112 268Z"),
  r("fish-cookie", "orange", 62, 366, "M28 366C40 346 74 346 88 362L106 350L106 384L88 372C74 386 40 386 28 366Z"),
  r("fish-fin", "sun", 66, 367, "M60 358C72 358 78 364 78 367C76 374 68 377 60 376C66 370 66 364 60 358Z"),
  line(dot(43, 364), 5),
  r("macaron-top", "bloom", 334, 352, "M304 360C304 338 366 338 366 360Z"),
  r("macaron-cream", "cream", 335, 365, "M302 360L368 360L368 370L302 370Z"),
  r("macaron-bottom", "bloom", 335, 377, "M304 370L366 370C366 388 304 388 304 370Z"),
];

/* ---------- Rats ---------- */

const ratHead = (id, x, y, s, { mid = false, kind = "stone" } = {}) => {
  const p = (d) => place(d, x, y, s);
  const at = (dx, dy) => [n1(x + dx * s), n1(y + dy * s)];
  const ear = (side, sign) => [
    r(`${id}-ear-${side}`, kind, ...at(sign * 69, -48), blob(x + sign * 46 * s, y - 42 * s, 31 * s, 30 * s, sign + 3)),
    r(`${id}-ear-pink-${side}`, "pink", ...at(sign * 52, -46), blob(x + sign * 47 * s, y - 42 * s, 20 * s, 19 * s, sign + 5)),
  ];
  return [
    ...ear("left", -1),
    ...ear("right", 1),
    r(
      `${id}-face`,
      kind,
      ...at(-24, -28),
      p("M-48 -10C-50 -42 -26 -54 0 -54C26 -54 50 -42 48 -10C46 14 28 34 15 44C6 50 -6 50 -15 44C-28 34 -46 14 -48 -10Z"),
      mid,
    ),
    r(`${id}-teeth`, "cream", ...at(-3, 48), p("M-7 38L7 38L6 53L-6 53Z"), mid),
    r(`${id}-muzzle`, "cream", ...at(-12, 30), blob(x, y + 27 * s, 21 * s, 15 * s, 2), mid),
    r(`${id}-nose`, "pink", ...at(-3, 17), blob(x, y + 17 * s, 9 * s, 7 * s, 1), mid),
    r(`${id}-cheek-left`, "pink", ...at(-33, 9), blob(x - 33 * s, y + 9 * s, 7 * s, 5.5 * s, 2)),
    r(`${id}-cheek-right`, "pink", ...at(33, 9), blob(x + 33 * s, y + 9 * s, 7 * s, 5.5 * s, 4)),
    { d: dot(...at(-20, -10)) + dot(...at(20, -10)), w: 12 * s },
    { d: dot(...at(-22, -13)) + dot(...at(18, -13)), w: 4 * s, light: true },
    line(p("M0 24L0 30M0 30C-3 36 -9 36 -12 32M0 30C3 36 9 36 12 32M-25 24L-50 20M-24 31L-48 35M25 24L50 20M24 31L48 35")),
  ];
};

const RAT_KING = [
  r("wall", "purple", 150, 24, "M-6 -6L406 -6L406 360L-6 360Z", true),
  ...pair("banner", "red", 39, 105, "M16 -6L88 -6L88 146L52 122L16 146Z"),
  ...pair("banner-crown", "sun", 52, 72, "M32 78L28 50L42 60L52 42L62 60L76 50L72 78Z"),
  ...pair("banner-trim", "sun", 52, 16, "M16 8L88 8L88 24L16 24Z"),
  r("floor", "stone", 12, 392, "M-6 336L406 336L406 426L-6 426Z", true, [380, 346]),
  r("throne", "wood", 117, 180, "M106 352L110 92C130 58 166 44 200 42C234 44 270 58 290 92L294 352Z", true),
  r("throne-cushion", "pink", 134, 200, "M124 348L128 104C146 76 172 64 200 62C228 64 254 76 272 104L276 348Z", true),
  ...pair("throne-knob", "sun", 108, 86, blob(108, 86, 13, 13, 2)),
  r("tail", "pink", 313, 341, "M282 340C318 330 352 340 350 362C348 376 326 376 324 366C330 368 336 364 334 358C326 348 300 352 284 358Z"),
  r("step-top", "wood", 100, 368, "M56 354L344 354L344 380L56 380Z", true, [320, 366]),
  r("step-bottom", "wood", 60, 392, "M22 380L378 380L378 406L22 406Z", true, [290, 393]),
  r("carpet", "red", 180, 404, "M160 354L240 354L258 426L142 426Z", true),
  r("robe", "red", 130, 300, "M146 220C114 250 98 302 94 354L306 354C302 302 286 250 254 220Z", true),
  r("tunic", "blue", 186, 284, "M174 250C170 286 168 320 168 354L232 354C232 320 230 286 226 250Z", true),
  r("belt", "sun", 180, 312, "M168 302L232 302L233 322L167 322Z", true),
  r("belt-buckle", "red", 196, 312, blob(200, 312, 10, 8.5, 2), true),
  ...ratHead("king", 200, 164, 1.12, { mid: true }),
  r("fur-collar", "cream", 150, 243, "M138 214C158 240 242 240 262 214L276 238C250 276 150 276 124 238Z", true),
  line("M146 238L149 245M168 250L170 257M232 250L230 257M254 238L251 245M200 254L200 261", 4),
  r("crown", "sun", 168, 98, "M158 112L148 66L176 86L200 50L224 86L252 66L242 112C216 119 184 119 158 112Z", true),
  r("crown-gem-1", "red", 177, 103, blob(177, 103, 6.5, 6.5, 1)),
  r("crown-gem-2", "blue", 196, 98, blob(200, 100, 8.5, 9.5, 2), true),
  r("crown-gem-3", "red", 223, 103, blob(223, 103, 6.5, 6.5, 3)),
  r("scepter", "wood", 302, 240, "M297 206L307 206L307 372L297 372Z"),
  r("scepter-cheese", "yellow", 320, 200, "M270 210L334 210L334 186L302 166Z"),
  r("cheese-hole-1", "orange", 304, 190, blob(304, 190, 7, 7, 1)),
  r("cheese-hole-2", "orange", 288, 203, blob(290, 202, 5, 4.5, 3)),
  ...pair("sleeve", "red", 131, 253, "M142 236C112 244 88 266 80 290L112 306C122 288 138 276 154 268Z"),
  ...pair("cuff", "cream", 81, 297, "M78 286L116 302L110 316L72 298Z"),
  r("goblet", "sun", 86, 272, "M74 256L120 256C120 282 112 292 101 294L103 314L91 314L93 294C82 292 74 282 74 256Z"),
  r("goblet-gem", "bloom", 97, 274, blob(97, 274, 7, 7, 2)),
  ...pair("paw", "pink", 98, 312, blob(98, 311, 15, 11, 2)),
  ...pair("foot", "pink", 172, 360, blob(172, 358, 22, 10, 3)),
  r("cheese-top", "yellow", 48, 340, "M8 350L54 324L82 350Z"),
  r("cheese-side", "sun", 20, 360, "M8 350L82 350L82 376L8 376Z"),
  r("cheese-side-hole", "orange", 40, 363, blob(40, 363, 8, 7, 2)),
  r("cheese-side-hole-2", "orange", 65, 366, blob(65, 366, 6, 5.5, 4)),
  r("coin-1", "sun", 362, 396, blob(362, 394, 26, 9, 1)),
  r("coin-2", "orange", 358, 382, blob(360, 382, 26, 9, 3)),
  r("coin-3", "sun", 364, 368, blob(364, 369, 26, 9, 5)),
];

const RAT_QUEEN = [
  r("sky", "sky", 29, 29, "M-6 -6L406 -6L406 330L-6 330Z", true, [271, 183]),
  r("sun", "sun", 72, 150, blob(76, 150, 28, 28, 2)),
  r("cloud-1", "cloud", 312, 150, place(CLOUD, 318, 150, 0.75)),
  r("cloud-2", "cloud", 57, 221, place(CLOUD, 84, 216, 0.7)),
  r("far-hills", "hill", 60, 270, "M-6 270C40 236 100 240 150 266C190 248 230 248 260 266C310 238 360 238 406 268L406 350L-6 350Z", true),
  r("garden", "green", 80, 372, "M-6 330C100 316 300 316 406 330L406 426L-6 426Z", true, [361, 401]),
  ...pair("arch-post", "leaf", 26, 270, "M10 206L42 206L42 360L10 360Z"),
  r("rose-arch", "leaf", 39, 141, arch(200, 208, 190, 158), true),
  ...[
    [28, 176],
    [52, 100],
    [112, 46],
    [288, 46],
    [348, 100],
    [372, 176],
  ].flatMap(([x, y], i) => flower(`rose-${i + 1}`, x, y, 18, i % 2 ? 6 : 5)),
  ...pair("hedge", "leaf", 30, 346, blob(34, 352, 48, 32, 3)),
  r("tail", "pink", 330, 384, "M290 372C322 360 352 372 348 390C344 404 322 402 322 392C330 394 334 390 332 386C322 378 304 384 292 390Z"),
  r("gown", "pink", 130, 340, "M168 236C152 282 112 332 84 392C120 406 280 406 316 392C288 332 248 282 232 236Z", true),
  r("gown-panel", "cream", 178, 371, "M184 250C176 300 160 350 146 400C182 404 218 404 254 400C240 350 224 300 216 250Z", true),
  r(
    "ruffle",
    "purple",
    100,
    392,
    "M78 384C94 396 106 380 122 392C138 402 150 386 166 396C182 404 190 390 200 398C210 390 218 404 234 396C250 386 262 402 278 392C294 380 306 396 322 384L326 404C290 418 110 418 74 404Z",
    true,
  ),
  r("panel-heart-1", "red", 192, 296, place(HEART, 200, 300, 0.95), true),
  r("panel-heart-2", "red", 192, 336, place(HEART, 200, 340, 1.15), true),
  r("bodice", "purple", 180, 230, "M162 206C158 226 162 242 168 254L232 254C238 242 242 226 238 206Z", true),
  r("sash", "sun", 180, 257, "M166 250L234 250L237 266L163 266Z", true),
  ...ratHead("queen", 200, 152, 1.1, { mid: true, kind: "cream" }),
  line("M171.4 139.9L163.7 138.2M171.9 144.3L164.8 146.5M228.6 139.9L236.3 138.2M228.1 144.3L235.2 146.5", 3),
  ...[
    [172, 212],
    [185, 219],
    [215, 219],
    [228, 212],
  ].map(([x, y], i) => r(`pearl-${i + 1}`, "stone", x, y, blob(x, y, 6.5, 6.5, i + 1))),
  r("necklace-gem", "blue", 196, 224, place(HEART, 200, 224, 0.8), true),
  r("tiara", "sun", 196, 63, "M160 104L158 80L176 90L184 66L200 48L216 66L224 90L242 80L240 104C216 111 184 111 160 104Z", true),
  r("tiara-gem", "red", 196, 82, place(HEART, 200, 82, 0.85), true),
  r("tiara-pearl-left", "blue", 178, 99, blob(177, 99, 5.5, 5, 1)),
  r("tiara-pearl-right", "blue", 222, 99, blob(223, 99, 5.5, 5, 3)),
  r("fan", "red", 330, 226, "M286 262C274 226 290 196 316 192C342 190 364 212 360 246C338 240 312 246 286 262Z"),
  line("M286 262L296 208M286 262L318 193M286 262L340 202M286 262L356 224"),
  ...pair("glove", "purple", 116, 256, "M136 236C118 244 104 256 98 270L116 282C124 268 136 260 150 254Z"),
  ...pair("puff-sleeve", "pink", 140, 226, blob(145, 228, 23, 20, 2)),
  ...pair("paw", "cream", 106, 280, blob(106, 279, 14, 11, 4)),
  line("M106 268L88 224", 4),
  ...flower("held-rose", 86, 208, 19, 6),
  r("butterfly-left-wing", "bloom", 246, 24, "M256 28C244 8 230 14 234 26C228 38 244 42 256 28Z"),
  r("butterfly-right-wing", "bloom", 266, 24, "M257 28C268 8 282 14 278 26C284 38 268 42 257 28Z"),
];

const CHEESE_DATE = [
  r("wall", "purple", 29, 183, "M-6 -6L406 -6L406 350L-6 350Z", true),
  r("window", "wood", 113, 37, "M108 40C108 -2 292 -2 292 40L292 170L108 170Z", true),
  r("window-sky", "night", 180, 130, "M120 44C120 12 280 12 280 44L280 158L120 158Z", true),
  r("window-moon", "sun", 162, 60, place(MOON, 144, 56, 0.62)),
  r("window-star-1", "sun", 238, 46, star(238, 46, 10, 8)),
  r("window-star-2", "sun", 214, 92, star(214, 92, 8, -6)),
  line("M-6 18Q50 52 108 20M292 20Q350 52 406 18"),
  ...[
    [18, 38, "sun"],
    [50, 46, "red"],
    [82, 40, "blue"],
    [318, 40, "blue"],
    [350, 46, "red"],
    [382, 38, "sun"],
  ].map(([x, y, kind], i) => r(`light-${i + 1}`, kind, x, y + 2, blob(x, y, 7.5, 10, i + 1))),
  ...pair("tail", "pink", 13, 262, "M44 326C-2 322 -6 266 14 242C22 234 32 242 26 252C16 272 24 300 48 302Z"),
  r("rat-1-body", "stone", 59, 197, "M58 192C34 238 32 300 42 346L136 346C146 300 144 238 122 192Z"),
  r("rat-2-dress", "red", 350, 262, mirror("M58 192C34 238 32 300 42 346L136 346C146 300 144 238 122 192Z")),
  r("shirt", "cream", 90, 256, "M74 200L106 200L112 346L68 346Z"),
  r("jacket-left", "blue", 59, 257, "M62 202C38 240 34 300 42 346L76 346C80 290 76 240 74 200Z"),
  r("jacket-right", "blue", 124, 300, "M118 202C142 240 146 300 136 346L104 346C100 290 104 240 106 200Z"),
  r("dress-heart", "bloom", 310, 262, place(HEART, 310, 264, 1.4)),
  ...ratHead("rat-1", 90, 148, 0.98),
  ...ratHead("rat-2", 310, 148, 0.98, { kind: "wood" }),
  line("M284.4 137.2L277.4 135.7M284.9 141.2L278.4 143.2M335.6 137.2L342.6 135.7M335.1 141.2L341.6 143.2", 3),
  r("bowtie-left", "red", 72, 210, "M90 208C78 196 62 196 60 206C60 220 74 226 90 214Z"),
  r("bowtie-right", "red", 108, 210, "M90 208C102 196 118 196 120 206C120 220 106 226 90 214Z"),
  r("bowtie-middle", "sun", 90, 211, blob(90, 211, 7.5, 8, 3)),
  ...[286, 300, 320, 334].map((x, i) => r(`pearl-${i + 1}`, "cream", x, [203, 211, 211, 203][i], blob(x, [203, 211, 211, 203][i], 7, 7, i + 1))),
  r("hair-flower", "bloom", 330, 82, petals(330, 94, 16, 6)),
  r("hair-flower-center", "sun", 330, 94, blob(330, 94, 5.5, 5.5, 2)),
  r("candle", "cream", 196, 206, "M191 192L209 192L209 238L191 238Z", true),
  r("flame", "fire", 197, 180, "M200 160C188 174 188 190 200 190C212 190 212 174 200 160Z", true),
  r("candle-holder", "sun", 184, 242, blob(200, 242, 28, 8, 2), true),
  r("tablecloth", "red", 60, 390, "M-6 334L406 334L406 426L-6 426Z", true),
  ...[0, 1, 2].map((i) =>
    r(`cloth-stripe-left-${i + 1}`, "cream", 26 + i * 56, 404, `M${10 + i * 56} 356L${42 + i * 56} 356L${40 + i * 56} 426L${6 + i * 56} 426Z`),
  ),
  ...[0, 1, 2].map((i) =>
    r(
      `cloth-stripe-right-${i + 1}`,
      "cream",
      374 - i * 56,
      404,
      mirror(`M${10 + i * 56} 356L${42 + i * 56} 356L${40 + i * 56} 426L${6 + i * 56} 426Z`),
    ),
  ),
  r("table", "wood", 20, 345, "M-6 330L406 330L406 358L-6 358Z", true),
  r("fondue-pot", "red", 164, 300, "M146 262L254 262C258 306 240 334 200 334C160 334 142 306 146 262Z", true),
  r(
    "fondue-cheese",
    "yellow",
    164,
    264,
    "M146 262C146 246 254 246 254 262C254 272 246 274 240 268C232 266 230 292 220 292C210 292 214 270 200 270C188 270 192 284 182 284C172 284 174 268 162 268C152 274 146 272 146 262Z",
    true,
  ),
  r("pot-heart", "pink", 192, 310, place(HEART, 200, 311, 1.05), true),
  r("pot-stand", "wood", 176, 340, "M166 330L234 330L242 350L158 350Z", true),
  ...pair("fork", "metal", 142, 230, "M108 250L112 245L160 219L163 226Z"),
  ...pair("cheese-cube", "yellow", 166, 214, "M154 212L170 201L182 215L166 228Z"),
  ...pair("sleeve", "blue", 105, 263, "M126 230C142 236 142 262 124 272L96 276L94 256C108 256 118 248 126 230Z").map((a) =>
    a.id === "sleeve-right" ? { ...a, kind: "red" } : a,
  ),
  ...pair("paw", "pink", 128, 250, blob(127, 250, 13, 11, 2)),
  ...pair("glass", "glass", 25, 287, "M20 282L56 282C58 304 50 316 38 316C26 316 18 304 20 282Z"),
  ...pair("drink", "bloom", 38, 302, "M21 296L55 296C54 308 48 315 38 315C28 315 22 308 21 296Z"),
  line("M38 316L38 338M26 340L50 340M362 316L362 338M350 340L374 340", 3),
  r("cheese-wedge", "yellow", 106, 344, "M80 348L128 348L128 332L100 318Z"),
  r("cheese-wedge-hole", "orange", 112, 338, blob(112, 338, 6, 5, 2)),
  r("rose", "bloom", 288, 318, petals(292, 334, 17, 5)),
  r("rose-center", "sun", 292, 334, blob(292, 334, 6, 6, 1)),
];

const ROOFTOP_RATS = [
  r("night-sky", "night", 180, 14, "M-6 -6L406 -6L406 330L-6 330Z", true),
  r("cheese-moon", "yellow", 184, 60, blob(200, 138, 112, 108, 2), true),
  ...[
    [154, 62, 13],
    [244, 58, 15],
    [172, 92, 8],
    [232, 88, 8],
  ].map(([x, y, s], i) => r(`moon-hole-${i + 1}`, "orange", x, y, blob(x, y, s, s * 0.9, i + 1))),
  r("star-1", "sun", 36, 40, star(36, 40, 13, 8)),
  r("star-2", "sun", 72, 92, star(72, 92, 10, -8)),
  r("star-3", "sun", 364, 40, star(364, 40, 13, -8)),
  r("star-4", "sun", 330, 92, star(330, 92, 10, 10)),
  r("star-5", "sun", 30, 146, star(30, 146, 10, 14)),
  r("star-6", "sun", 372, 146, star(372, 146, 10, -14)),
  line(dot(80, 26) + dot(18, 92) + dot(320, 24) + dot(384, 92) + dot(58, 130) + dot(344, 130), 4),
  ...pair("building-back", "blue", 60, 214, "M46 196L104 196L104 330L46 330Z"),
  ...pair("building-front", "purple", 10, 200, "M-6 174L46 174L46 330L-6 330Z"),
  ...[
    [6, 210],
    [26, 210],
    [6, 240],
    [26, 240],
    [56, 220],
    [82, 220],
  ].flatMap(([x, y], i) => pair(`city-window-${i + 1}`, "sun", x + 7, y + 8, `M${x} ${y}L${x + 14} ${y}L${x + 14} ${y + 17}L${x} ${y + 17}Z`)),
  r("rat-1-body", "stone", 171, 267, "M116 224C92 262 88 300 94 336L190 336C196 300 190 256 168 224Z"),
  r("rat-2-body", "wood", 229, 267, mirror("M116 224C92 262 88 300 94 336L190 336C196 300 190 256 168 224Z")),
  ...pair("belly", "cream", 140, 306, blob(142, 300, 26, 30, 3)),
  ...ratHead("rat-1", 132, 188, 0.82),
  ...ratHead("rat-2", 268, 188, 0.82, { kind: "wood" }),
  line("M246.2 178.9L239.9 177.6M246.7 182.5L240.8 184.3M289.8 178.9L296.1 177.6M289.3 182.5L295.2 184.3", 3),
  r("scarf-left", "red", 120, 242, "M108 226C128 240 156 240 174 228L180 246C156 260 124 260 102 246Z"),
  r("scarf-right", "red", 280, 242, mirror("M108 226C128 240 156 240 174 228L180 246C156 260 124 260 102 246Z")),
  r("scarf-middle", "red", 190, 248, "M176 230C190 242 210 242 224 230L228 246C212 260 188 260 172 246Z", true),
  r("scarf-end", "red", 88, 262, "M112 238L78 262L88 284L122 252Z"),
  line("M80 268L70 272M84 276L74 281M118 233L114 248M150 236L150 252M250 236L250 252M282 233L286 248"),
  r("bow-left", "pink", 292, 134, "M304 140C292 126 280 124 280 133C278 145 289 151 304 146Z"),
  r("bow-right", "pink", 318, 134, "M306 140C317 124 331 122 333 131C335 143 322 151 306 146Z"),
  r("bow-middle", "sun", 305, 143, blob(305, 143, 6.5, 7, 2)),
  r("chimney", "wood", 38, 290, "M18 264L60 264L60 340L18 340Z"),
  r("chimney-top", "red", 38, 260, "M12 250L66 250L66 268L12 268Z"),
  r("chimney-smoke", "cloud", 38, 230, place(HEART, 38, 230, 1.1)),
  r("roof-ridge", "wood", 20, 338, "M-6 326L406 326L406 348L-6 348Z", true),
  r(
    "roof-row-1",
    "red",
    20,
    360,
    "M-6 348L406 348L406 372C386 384 366 384 346 372C326 384 306 384 286 372C266 384 246 384 226 372C206 384 194 384 174 372C154 384 134 384 114 372C94 384 74 384 54 372C34 384 14 384 -6 372Z",
    true,
  ),
  r(
    "roof-row-2",
    "warm",
    20,
    396,
    "M-6 372C14 384 34 384 54 372C74 384 94 384 114 372C134 384 154 384 174 372C194 384 206 384 226 372C246 384 266 384 286 372C306 384 326 384 346 372C366 384 386 384 406 372L406 426L-6 426Z",
    true,
  ),
  line("M54 349L54 371M114 349L114 371M286 349L286 371M346 349L346 371M24 384L24 424M84 384L84 424M316 384L316 424M376 384L376 424"),
  ...pair("paw", "pink", 126, 334, blob(126, 332, 14, 9, 2)),
  ...pair(
    "tail",
    "pink",
    153,
    362,
    "M176 324C150 324 140 350 152 372C162 390 182 402 199.5 416L199.5 398C186 388 172 378 164 364C156 348 164 336 180 338Z",
  ),
  r("tail-heart", "red", 192, 364, place(HEART, 200, 364, 1.1), true),
];

/* ---------- Colors, brushes, modes ---------- */

const PALETTES = [
  {
    name: "Everyday",
    colors: ["#e8505b", "#f58b45", "#ffd24a", "#7cc95f", "#2f8a55", "#6cc3ee", "#3f74d1", "#8a5fc7", "#f58bb8", "#8f5b3a", "#3d3845", "#ffffff"],
  },
  {
    name: "Sunset Garden",
    colors: ["#ff9e8a", "#ffc08a", "#ffe08a", "#cfe09a", "#8fd0b4", "#9ccbe8", "#b9a9e8", "#f5a9c9", "#c99b7a", "#fff1dc"],
  },
  {
    name: "Moonlit Onsen",
    colors: ["#6f7fc4", "#8aa6de", "#a8d3e6", "#7fbfb8", "#c3b4ea", "#e6b7dd", "#f7dca0", "#f2a48f", "#8c7a9e", "#eef0fb"],
  },
  { name: "Berry Picnic", colors: ["#e8718d", "#f59bb0", "#ffd0d6", "#c06fa8", "#9a86d8", "#a9cf8c", "#6fb08a", "#ffd37a", "#b5805f", "#fff6ea"] },
  {
    name: "Soft Pastels",
    colors: ["#ffc9c9", "#ffdcc2", "#fff2c2", "#dff2c8", "#c8efdc", "#c6ecf2", "#c9dcfa", "#d7cffa", "#eccdf5", "#fbcfe2", "#efe2d6", "#e3e3ec"],
  },
  {
    name: "Skin Tones",
    colors: ["#ffe3d1", "#fbd0b0", "#f0b98d", "#dda277", "#c68658", "#a96c43", "#87522f", "#663a22", "#4a2a1b", "#f7b3a8", "#e07a7d", "#b5475a"],
  },
  {
    name: "Hair & Fur",
    colors: ["#f3dc9b", "#dcae62", "#d9773c", "#9c4a2c", "#b08257", "#7d5334", "#523627", "#38303a", "#5f5b6b", "#938f9b", "#cfccd6", "#f7ead6"],
  },
  {
    name: "Forest Walk",
    colors: ["#dfe8a6", "#a9cf6a", "#6fae58", "#3f8550", "#2a5d45", "#8a9a4b", "#8b6a47", "#5f4630", "#b3a99a", "#7fb6c9", "#d9673f", "#f2c14e"],
  },
  {
    name: "Ocean Day",
    colors: ["#d7f2f2", "#9be0de", "#4fc1c4", "#2a93a8", "#2b6ca3", "#274b82", "#7d8fb3", "#f7e3b5", "#eec58a", "#ffc2ad", "#ff8f70", "#f9f9f4"],
  },
  {
    name: "Night Sky",
    colors: ["#1f2350", "#343a7a", "#5650a3", "#7d6cc8", "#b39be6", "#e3b6e8", "#f58fb5", "#ffb07a", "#ffe48a", "#cfe6ff", "#5f86c9", "#f6f2ff"],
  },
  {
    name: "Snack Time",
    colors: ["#e2492f", "#ffc53a", "#d99a4e", "#f3d3a0", "#8fc44f", "#5a8a3a", "#5d3524", "#9b6b43", "#fff3dc", "#b8375f", "#7a4a8f", "#4fa8d8"],
  },
  {
    name: "Candy Shop",
    colors: ["#ff5fa2", "#ff9ccb", "#ffd1e6", "#ff7a6b", "#ffb25e", "#fff07a", "#b8f08a", "#6fe3c0", "#7fdcff", "#8fa6ff", "#c79bff", "#ffffff"],
  },
  {
    name: "Christmas",
    colors: ["#c8323c", "#8f1f2e", "#f0616a", "#1f6b45", "#3f9960", "#a6d3a0", "#e3b23c", "#ffe39a", "#f7f3ea", "#b9d9ea", "#6d92b8", "#80563a"],
  },
  {
    name: "Retro",
    colors: ["#d8573c", "#ee9b3f", "#f2cf63", "#8fa66a", "#3f7f78", "#2f4f5f", "#f3e6c8", "#c98a6b", "#7d4a3c", "#e8a9a0", "#9fb9b3", "#5c4a6b"],
  },
  {
    name: "My Poopy",
    colors: ["#5b3a24", "#7d5232", "#a06f45", "#c2935f", "#dfbd8d", "#f4e2c4", "#f28fb1", "#ffd76a", "#8fd3e8", "#4f9fd0", "#9be0c0", "#f8f8fb"],
  },
];

const BRUSHES = [
  { id: "solid", label: "Paint" },
  { id: "crayon", label: "Crayon" },
  { id: "dots", label: "Dots" },
  { id: "hearts", label: "Hearts" },
];

const REACTIONS = [
  ["🔥", "Send fire"],
  ["🥰", "Send love"],
  ["❤️", "Send a heart"],
  ["👀", "Send eyes"],
  ["💩", "Send a poop"],
];

const MODES = {
  blind: {
    name: "Blind Duet",
    sub: "Reveal Mode",
    about: "Paint the same sheet in secret, then reveal both together!",
    tag: "Couples Favorite",
  },
  split: {
    name: "Split Canvas",
    sub: "50/50 Mode",
    about: "Each color one half in secret, then watch the halves join!",
    tag: "Left vs Right",
  },
  live: { name: "Co-Op Brawl", sub: "Live Canvas", about: "Color the exact same sheet in real-time together!", tag: "Live Combos" },
};

const LIKES = {
  sky: ["#ffc08a", "#f5a9c9", "#9ccbe8", "#b9a9e8"],
  night: ["#8a86cf", "#a79be0", "#7f9bd6"],
  glass: ["#d6ecf5", "#dff3ea"],
  stone: ["#e6dbea", "#f9d5e0", "#dfe6f5"],
  wood: ["#d0a582", "#c99b7a", "#dcb795"],
  fire: ["#ffb36b", "#ffe08a"],
  metal: ["#dfe4f2", "#d3e6ee", "#e6dbea"],
  alien: ["#a9dba0", "#cfe09a"],
  red: ["#ff9e8a", "#f58ca0"],
  orange: ["#ffc08a", "#ffb08a"],
  yellow: ["#ffe08a", "#fff0a8"],
  green: ["#cfe09a", "#b5dd9c"],
  blue: ["#9ccbe8", "#a8d3e6"],
  purple: ["#b9a9e8", "#c9a7e0"],
  sun: ["#ffe08a", "#ffc08a"],
  cloud: ["#fff1dc", "#f9d5e0"],
  hill: ["#cfe09a", "#8fd0b4", "#b9a9e8"],
  water: ["#9ccbe8", "#8fd0b4", "#a8d3e6"],
  rock: ["#cbbfd6", "#b9a9e8", "#dccabf"],
  capy: ["#c99b7a", "#d9b08c"],
  cream: ["#fff1dc", "#ffe08a"],
  nose: ["#8c6a5a", "#c99b7a"],
  pink: ["#f5a9c9", "#ff9e8a"],
  warm: ["#ff9e8a", "#ffc08a", "#f5a9c9"],
  leaf: ["#8fd0b4", "#cfe09a"],
  bloom: ["#f5a9c9", "#ff9e8a", "#b9a9e8", "#ffe08a"],
};

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const autoFill = (slot, by) => ({
  color: pick(LIKES[slot.kind]),
  brush: Math.random() < 0.75 ? "solid" : pick(BRUSHES).id,
  by,
});

/* ---------- The library ----------
 * To add a sheet: draw it on a 400 x 420 board as a list like the ones above,
 * then add one line here. sky = the background color used on its card.        */

const LIBRARY = [
  { id: "hot-spring-kisses", title: "Hot Spring Kisses", category: "Us", note: "New", sky: "#ffc08a", art: HOT_SPRING_KISSES },
  { id: "snuggle-bench", title: "Snuggle Bench", category: "Us", group: "Rats", note: "New", sky: "#8a86cf", art: SNUGGLE_BENCH },
  // "also" lists a sheet in a second category
  { id: "love-gondola", title: "Love Gondola", category: "My Poopy", also: "Us", note: "New", sky: "#8a86cf", art: LOVE_GONDOLA },
  { id: "sewage-spa", title: "VIP Sewage Spa", category: "My Poopy", also: "Us", note: "New", sky: "#ffc08a", art: SEWAGE_SPA },
  { id: "camp-poopy", title: "Camp Poopy", category: "My Poopy", also: "Us", note: "New", sky: "#ffc08a", art: CAMP_POOPY },
  { id: "flush-vortex", title: "Flush Vortex", category: "My Poopy", also: "Us", note: "New", sky: "#9ccbe8", art: FLUSH_VORTEX },
  { id: "potty-party", title: "Potty Party", category: "My Poopy", also: "Us", note: "New", sky: "#9ccbe8", art: POTTY_PARTY },
  { id: "royal-christmas", title: "Royal Christmas", category: "Us", group: "Rats", note: "New", sky: "#8a86cf", art: ROYAL_CHRISTMAS },
  { id: "moonlit-walk", title: "Moonlit Walk", category: "Us", group: "Raccoons", note: "New", sky: "#b9a9e8", art: MOONLIT_WALK },
  { id: "pizza-picnic", title: "Pizza Picnic", category: "Us", group: "Raccoons", note: "New", sky: "#ffc08a", art: PIZZA_PICNIC },
  { id: "dumpster-date", title: "Dumpster Date", category: "Us", group: "Raccoons", note: "New", sky: "#9ccbe8", art: DUMPSTER_DATE },
  { id: "game-night", title: "Game Night", category: "Us", group: "Rats", note: "New", sky: "#f5a9c9", art: GAME_NIGHT },
  { id: "our-swing", title: "Our Swing", category: "Us", group: "Rats", note: "New", sky: "#cfe09a", art: OUR_SWING },
  { id: "snow-day", title: "Snow Day", category: "Winter", also: "Us", note: "New", sky: "#9ccbe8", art: SNOW_DAY_WAVE },
  { id: "reindeer-stable", title: "Reindeer Stable", category: "Winter", note: "New", sky: "#8a86cf", art: SANTAS_WORKSHOP },
  { id: "trim-the-tree", title: "Trim the Tree", category: "Winter", note: "New", sky: "#8a86cf", art: TRIM_THE_TREE },
  { id: "cocoa-buddies", title: "Cocoa Buddies", category: "Winter", note: "New", sky: "#b9a9e8", art: COCOA_BUDDIES },
  { id: "space-smores", title: "Space S'mores", category: "Space", note: "New", sky: "#8a86cf", art: SPACE_SMORES },
  { id: "forest-creek", title: "Forest Creek", category: "Nature", note: "New", sky: "#ffc08a", art: FOREST_CREEK },
  { id: "storybook-nook", title: "Storybook Nook", category: "Cozy", note: "New", sky: "#fff1dc", art: STORYBOOK_NOOK },
  // "old: true" tucks a sheet away: it only shows under Old. Delete it to bring the sheet back.
  { id: "capy-spring", old: true, title: "Capybara Hot Spring", category: "Funny Animals", sky: "#ffc08a", art: CAPY_SPRING },
  { id: "astro-capy", title: "Astro Capybara", category: "Space", note: "New", sky: "#8a86cf", art: ASTRO_CAPY },
  { id: "dj-duck", old: true, title: "DJ Duck", category: "Funny Animals", sky: "#f9bfd3", art: DJ_DUCK },
  {
    id: "forest-river",
    old: true,
    title: "Hidden Forest River",

    category: "Nature",
    note: "Popular",
    sky: "#bfe0f0",
    art: FOREST_RIVER,
  },
  { id: "alien-tea", old: true, title: "Alien Tea Party", category: "Space", sky: "#7f8fd0", art: ALIEN_TEA },
  { id: "treehouse", old: true, title: "Cozy Treehouse", category: "Cozy", sky: "#ffd9a8", art: TREEHOUSE },
  { id: "camping", old: true, title: "Starlight Camping", category: "Nature", sky: "#8a86cf", art: CAMPING },
  { id: "cloud-castle", old: true, title: "Dreamy Cloud Castle", category: "Cozy", sky: "#fbd3df", art: CLOUD_CASTLE },
  { id: "midnight-snack", old: true, title: "Midnight Snack", category: "Raccoons", note: "New", sky: "#8a86cf", art: MIDNIGHT_SNACK },
  {
    id: "pancake-raccoon",
    old: true,
    title: "Pancake Raccoon",

    category: "Raccoons",
    note: "New",
    sky: "#ffe9b8",
    art: PANCAKE_RACCOON,
  },
  { id: "rainy-cat", old: true, title: "Rainy Day Cat", category: "Cats", note: "New", sky: "#b9a9e8", art: RAINY_CAT },
  { id: "boba-cats", old: true, title: "Boba Cats", category: "Cats", note: "New", sky: "#f9bfd3", art: BOBA_CATS },
  { id: "rat-king", old: true, title: "The Rat King", category: "Rats", note: "New", sky: "#b9a9e8", art: RAT_KING },
  { id: "rat-queen", old: true, title: "The Rat Queen", category: "Rats", note: "New", sky: "#ffc9b0", art: RAT_QUEEN },
  { id: "cheese-date", old: true, title: "Cheese Date", category: "Rats", note: "New", sky: "#f9bfd3", art: CHEESE_DATE },
  { id: "rooftop-rats", old: true, title: "Rooftop Rats", category: "Rats", note: "New", sky: "#7f8fd0", art: ROOFTOP_RATS },
];

const CATEGORIES = [
  ["Us"],
  ["My Poopy"],
  ["Winter"],
  ["Space"],
  ["Nature"],
  ["Funny Animals"],
  ["Raccoons"],
  ["Cats"],
  ["Rats"],
  ["Cozy"],
  ["All Sheets"],
  ["Old"],
];
const sideOf = (a) => (a.both ? "both" : a.at[0] < W / 2 ? "left" : "right");

// A "slot" is one thing you can fill. In 50/50 mode, shapes on the center line give two.
function prepare(sheet) {
  const regions = sheet.art.filter((a) => a.id);
  const whole = regions.map((a) => ({ key: a.id, kind: a.kind, at: a.at }));
  const half = regions.flatMap((a) => {
    const s = sideOf(a);
    const left = { key: `${a.id}|left`, kind: a.kind, at: a.at, side: "left" };
    const right = { key: `${a.id}|right`, kind: a.kind, side: "right", at: a.both ? a.at2 || [W - a.at[0], a.at[1]] : a.at };
    return s === "both" ? [left, right] : [s === "left" ? left : right];
  });
  const preview = {};
  regions.forEach((a, i) => {
    preview[a.id] = { color: i === 0 && !a.bare ? sheet.sky : LIKES[a.kind][0], brush: "solid", by: "leader" };
  });
  return { ...sheet, regions, whole, half, left: half.filter((h) => h.side === "left"), right: half.filter((h) => h.side === "right"), preview };
}

const SHEETS = LIBRARY.map((s) => prepare(s.old ? { ...s, category: "Old", also: undefined, note: undefined } : s));
// Categories with nothing in them stay hidden
// The headings inside Us. Drawings with no "group" go under More.
const US_GROUPS = ["Poopy's", "Rats", "Raccoons", "More"];
const usGroup = (s) => (s.category === "My Poopy" ? "Poopy's" : s.group || "More");
const SHOWN_CATEGORIES = CATEGORIES.filter(([name]) => name === "All Sheets" || SHEETS.some((s) => s.category === name || s.also === name));
const sheetById = (id) => SHEETS.find((x) => x.id === id) || SHEETS[0];

/* ---------- Comparing two colors the way eyes do (CIE Lab) ---------- */

function toLab(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92;
  });
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

function compare(regions, mine, theirs) {
  const shared = regions.filter((r) => mine[r.id] && theirs[r.id]);
  let harmony = 0;
  let twins = 0;
  shared.forEach((r) => {
    const a = toLab(mine[r.id].color);
    const b = toLab(theirs[r.id].color);
    const gap = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    harmony += Math.max(0, 1 - gap / 70);
    if (gap < 14) twins += 1;
  });
  return {
    shared: shared.length,
    twins,
    harmony: shared.length ? Math.round((harmony / shared.length) * 100) : 0,
    coverage: Math.round((Object.keys(mine).length / regions.length) * 100),
  };
}

/* ---------- SVG canvas ---------- */

const patternId = (prefix, f) => `${prefix}${f.brush}-${f.color.slice(1)}`;
const paintOf = (prefix, f) => (!f ? PAPER : f.brush === "solid" ? f.color : `url(#${patternId(prefix, f)})`);

function BrushPattern({ id, brush, color }) {
  const box = { id, patternUnits: "userSpaceOnUse" };
  if (brush === "crayon")
    return (
      <pattern {...box} width="7" height="7" patternTransform="rotate(38)">
        <rect width="7" height="7" fill={PAPER} />
        <rect width="7" height="7" fill={color} opacity=".45" />
        <path d="M0 1.6H7M0 5H7" stroke={color} strokeWidth="2.1" />
      </pattern>
    );
  if (brush === "dots")
    return (
      <pattern {...box} width="11" height="11">
        <rect width="11" height="11" fill={color} />
        <circle cx="3" cy="3" r="1.7" fill="#fff" opacity=".8" />
        <circle cx="8.5" cy="8.5" r="1.7" fill="#fff" opacity=".8" />
      </pattern>
    );
  return (
    <pattern {...box} width="15" height="15">
      <rect width="15" height="15" fill={color} />
      <path d="M7.5 11C2 7.5 4 3.5 7.5 6C11 3.5 13 7.5 7.5 11Z" fill="#fff" opacity=".8" />
    </pattern>
  );
}

const Artwork = memo(function Artwork({ art, fills, onTap, split = false, merged = false, apart = false, prefix = "", mySide = "left", label }) {
  const patterns = useMemo(() => {
    const seen = {};
    Object.values(fills).forEach((f) => {
      if (f.brush !== "solid") seen[patternId(prefix, f)] = f;
    });
    return Object.entries(seen);
  }, [fills, prefix]);

  const layer = (side) =>
    art.map((a, i) => {
      if (a.ink) return <path key="ink" d={a.d} fill={INK} pointerEvents="none" />;
      if (!a.id)
        return (
          <path
            key={`line-${i}`}
            d={a.d}
            fill="none"
            stroke={a.light ? "#fff" : INK}
            strokeWidth={a.w || 2.4}
            strokeLinecap="round"
            pointerEvents="none"
          />
        );
      const s = sideOf(a);
      if (side && s !== "both" && s !== side) return null;
      const key = side ? `${a.id}|${side}` : a.id;
      const domId = prefix + (side && s === "both" ? `${a.id}-${side}` : a.id);
      return (
        <path
          key={key}
          id={domId}
          data-region={a.id}
          d={a.d}
          fill={paintOf(prefix, fills[key])}
          stroke={a.bare ? "transparent" : INK}
          strokeWidth={a.bare ? a.grab || 0 : 2.6}
          strokeLinejoin="round"
          className={onTap ? "cw-region" : undefined}
          onClick={onTap ? () => onTap(key) : undefined}
          onKeyDown={
            onTap
              ? (e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onTap(key);
                  }
                }
              : undefined
          }
          tabIndex={onTap && (!side || side === mySide) ? 0 : undefined}
          role={onTap ? "button" : undefined}
          aria-label={onTap ? `${a.id.replace(/-/g, " ")}, ${fills[key] ? "colored" : "blank"}` : undefined}
        />
      );
    });

  const clip = `${prefix}clip`;
  // apart = both halves held up side by side, just before they slide together
  const place = (side) => {
    const way = side === "left" ? -1 : 1;
    if (apart) return `translateX(${way * 30}px) rotate(${way * 5}deg) scale(.8)`;
    return `translateX(${way * (merged ? -0.4 : 5)}px)`;
  };
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="group"
      aria-label={label}
      data-artwork=""
      className="block h-auto w-full select-none"
      style={{ touchAction: "manipulation" }}
    >
      <defs>
        <clipPath id={`${clip}-left`}>
          <rect x="-10" y="-10" width={W / 2 + 10 + (merged ? 1 : 0)} height={H + 20} />
        </clipPath>
        <clipPath id={`${clip}-right`}>
          <rect x={W / 2} y="-10" width={W / 2 + 10} height={H + 20} />
        </clipPath>
        {patterns.map(([id, f]) => (
          <BrushPattern key={id} id={id} brush={f.brush} color={f.color} />
        ))}
      </defs>
      {split ? (
        ["left", "right"].map((side) => (
          <g key={side} className="cw-half" style={{ transform: place(side), transformBox: "view-box", transformOrigin: "center" }}>
            <g clipPath={`url(#${clip}-${side})`}>{layer(side)}</g>
          </g>
        ))
      ) : (
        <g>{layer(null)}</g>
      )}
      {split && !merged && !apart && <path d={`M${W / 2} 4V${H - 4}`} stroke={INK} strokeWidth="2.5" strokeDasharray="2 9" strokeLinecap="round" />}
    </svg>
  );
});

/* ---------- Zooming into the page ---------- */

const MAX_ZOOM = 5;

// Two fingers zoom the drawing and nothing else. Once zoomed in, one finger moves it around and a tap still paints.
// `children` sit on the drawing and move with it; `over` stays put on top.
function ZoomSheet({ handle, zoomed, onZoomed, enabled, home, focus = 0.5, onPoint, over, children }) {
  const boxRef = useRef(null);
  const layerRef = useRef(null);
  const view = useRef({ k: 1, x: 0, y: 0 });
  const draggedAt = useRef(0); // so letting go after a drag doesn't paint
  const busy = useRef(false);

  const move = useCallback(
    (k, x, y, glide) => {
      const { clientWidth: w, clientHeight: h } = boxRef.current;
      const scale = Math.min(MAX_ZOOM, Math.max(1, k));
      const next = { k: scale, x: Math.min(0, Math.max(w - w * scale, x)), y: Math.min(0, Math.max(h - h * scale, y)) };
      view.current = next;
      const layer = layerRef.current;
      layer.style.transition = glide ? "transform .25s ease-out" : "none";
      layer.style.transform = scale === 1 ? "" : `translate(${next.x}px, ${next.y}px) scale(${scale})`;
      layer.style.setProperty("--unzoom", 1 / scale);
      onZoomed(scale > 1);
      return next;
    },
    [onZoomed],
  );
  // Zoom so that the spot under (px, py) stays where it is
  const zoomAt = useCallback(
    (factor, px, py, glide) => {
      const v = view.current;
      const k = Math.min(MAX_ZOOM, Math.max(1, v.k * factor));
      move(k, px - ((px - v.x) / v.k) * k, py - ((py - v.y) / v.k) * k, glide);
    },
    [move],
  );
  handle.current = {
    zoomIn: () => {
      const { clientWidth: w, clientHeight: h } = boxRef.current;
      zoomAt(2, w * (view.current.k === 1 ? focus : 0.5), h / 2, true);
    },
    zoomOut: () => move(1, 0, 0, true),
  };

  // A new page, the countdown or the finished picture always starts from the full view
  useEffect(() => {
    move(1, 0, 0, false);
  }, [home, move]);

  useEffect(() => {
    if (!enabled) return undefined;
    const box = boxRef.current;
    let from = null; // where the fingers were a moment ago
    let travelled = 0;
    const read = (touches) => {
      const b = box.getBoundingClientRect();
      const [p, q = p] = touches;
      return {
        n: Math.min(2, touches.length),
        x: (p.clientX + q.clientX) / 2 - b.left - box.clientLeft,
        y: (p.clientY + q.clientY) / 2 - b.top - box.clientTop,
        gap: Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY),
      };
    };
    const start = (e) => {
      if (!busy.current) travelled = 0;
      from = read(e.touches);
      if (from.n === 2) {
        busy.current = true;
        draggedAt.current = Date.now();
        if (e.cancelable) e.preventDefault();
      }
    };
    const drag = (e) => {
      if (!from) return;
      const now = read(e.touches);
      if (now.n !== from.n) {
        from = now;
        return;
      }
      const v = view.current;
      if (now.n === 2) {
        if (e.cancelable) e.preventDefault();
        const k = Math.min(MAX_ZOOM, Math.max(1, v.k * (now.gap / (from.gap || 1))));
        move(k, now.x - ((from.x - v.x) / v.k) * k, now.y - ((from.y - v.y) / v.k) * k);
        draggedAt.current = Date.now();
      } else if (v.k > 1) {
        const [dx, dy] = [now.x - from.x, now.y - from.y];
        travelled += Math.hypot(dx, dy);
        if (!busy.current && travelled < 8) {
          from = now;
          return; // a tap that wobbled a little
        }
        busy.current = true;
        if (e.cancelable) e.preventDefault();
        const next = move(v.k, v.x + dx, v.y + dy);
        const extra = v.y + dy - next.y; // already at the edge: scroll the screen instead
        draggedAt.current = Date.now();
        if (Math.abs(extra) > 0.5) {
          window.scrollBy(0, -extra);
          from = read(e.touches);
          return;
        }
      }
      from = now;
    };
    const end = (e) => {
      from = e.touches.length ? read(e.touches) : null;
      if (from) return;
      if (busy.current) draggedAt.current = Date.now();
      busy.current = false;
      if (view.current.k > 1 && view.current.k < 1.08) move(1, 0, 0, true);
    };
    // Trackpad pinch on a computer
    const wheel = (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const b = box.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY / 120), e.clientX - b.left - box.clientLeft, e.clientY - b.top - box.clientTop);
    };
    const never = (e) => e.preventDefault(); // Safari would zoom the whole page
    const events = { touchstart: start, touchmove: drag, touchend: end, touchcancel: end, wheel, gesturestart: never };
    Object.entries(events).forEach(([name, fn]) => box.addEventListener(name, fn, { passive: false }));
    const fit = () => move(view.current.k, view.current.x, view.current.y);
    window.addEventListener("resize", fit);
    return () => {
      Object.entries(events).forEach(([name, fn]) => box.removeEventListener(name, fn));
      window.removeEventListener("resize", fit);
      busy.current = false;
    };
  }, [enabled, move, zoomAt]);

  // The same with a mouse: hold and drag
  const mouse = useRef(null);
  const point = (e) => {
    if (e.pointerType === "mouse") {
      if (e.type === "pointerdown") mouse.current = { x: e.clientX, y: e.clientY, far: false };
      const m = mouse.current;
      if (m && e.buttons === 1 && view.current.k > 1) {
        const [dx, dy] = [e.clientX - m.x, e.clientY - m.y];
        if (m.far || Math.hypot(dx, dy) > 5) {
          move(view.current.k, view.current.x + dx, view.current.y + dy);
          mouse.current = { x: e.clientX, y: e.clientY, far: true };
          draggedAt.current = Date.now();
          return;
        }
      }
    }
    if (!busy.current) onPoint(e, layerRef.current);
  };

  return (
    <div
      ref={boxRef}
      className="cw-sheet cw-wobble relative mx-auto overflow-hidden border-[3px] border-[#3a1c3c] bg-[#fffdfa]"
      style={{ touchAction: !enabled ? undefined : zoomed ? "none" : "pan-y" }}
      onPointerMove={point}
      onPointerDown={point}
      onClickCapture={(e) => {
        if (Date.now() - draggedAt.current < 350 && layerRef.current.contains(e.target)) {
          e.stopPropagation();
          e.preventDefault();
        }
      }}
    >
      <div ref={layerRef} style={{ transformOrigin: "0 0" }}>
        {children}
      </div>
      {over}
      {zoomed && (
        <button
          type="button"
          aria-label="Back to the full picture"
          onClick={() => handle.current.zoomOut()}
          className="cw-glass cw-pop absolute right-2 top-2 inline-flex min-h-[44px] items-center gap-1.5 !rounded-full px-3.5 text-[15px] font-bold"
        >
          <Minimize2 size={18} strokeWidth={2.8} aria-hidden="true" /> Full picture
        </button>
      )}
    </div>
  );
}

/* ---------- Small pieces ---------- */

// Each player keeps one color on both phones: the leader is cyan, the partner is pink
const COLORS = {
  leader: { strong: "#127c78", face: "#35c4d6", soft: "#c5f0f5" },
  guest: { strong: "#c9346b", face: "#f07aa6", soft: "#ffb3cf" },
};
const AVATARS = ["🐹", "💩", "👽", "🦝", "🐰", "🐱"]; // the server accepts the same list
const LOVE = "#c9346b";

const BTN =
  "cw-wobble inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap border-[2.5px] border-[#3a1c3c] px-2.5 font-bold disabled:opacity-50";
const ICON_BTN = `${BTN} w-11 !px-0 flex-none`;
const HEAD_BTN = "cw-press grid h-11 w-10 flex-none place-items-center rounded-full";
const BIG_BTN =
  "cw-wobble cw-display min-h-[52px] border-[3px] border-[#3a1c3c] bg-[#c9346b] px-5 text-[19px] leading-tight text-white disabled:bg-[#eadfe4] disabled:text-[#6e5672]";
const FIELD = "h-12 w-full border-[2.5px] border-[#3a1c3c] bg-[#fffdfa] px-4 text-[16px] placeholder:text-[#7d6480]";

// The handwriting font draws bullets oddly, so borrow a plain one
const BULLET = <span style={{ fontFamily: "Arial, sans-serif" }}> • </span>;
function Avatar({ emoji, role, size = 36 }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} className="flex-none" aria-hidden="true">
      <path d={blob(20, 20, 17.5, 17, role === "leader" ? 7 : 3)} fill={COLORS[role].face} stroke={INK} strokeWidth="2.4" />
      <text x="20" y="21" fontSize="19" textAnchor="middle" dominantBaseline="central">
        {emoji}
      </text>
    </svg>
  );
}

function OnlinePill({ online }) {
  return (
    <span
      className={`inline-flex min-h-[19px] flex-none items-center gap-1 rounded-full px-1.5 text-[13px] font-semibold ${online ? "bg-[#d9f2dc] text-[#1d5c34]" : "bg-[#ffe08a] text-[#3a1c3c]"}`}
    >
      {online ? <Wifi size={12} strokeWidth={3} aria-hidden="true" /> : <WifiOff size={12} strokeWidth={3} aria-hidden="true" />}
      <span className="max-sm:sr-only">{online ? "Connected" : "Away"}</span>
    </span>
  );
}

function Player({ player, role, label, online, status }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Avatar emoji={player.avatar} role={role} />
      <div className="min-w-0 leading-tight">
        <div className="flex min-w-0 items-center gap-1.5 font-bold">
          <span className="truncate">{label}</span>
          <OnlinePill online={online} />
        </div>
        <div className="truncate text-[13px]">{status}</div>
      </div>
    </div>
  );
}

function BrushSample({ brush, color }) {
  const id = `sample-${brush}`;
  return (
    <svg viewBox="0 0 28 28" width="26" height="26" aria-hidden="true">
      {brush !== "solid" && (
        <defs>
          <BrushPattern id={id} brush={brush} color={color} />
        </defs>
      )}
      <path d={blob(14, 14, 11, 11, 4)} fill={brush === "solid" ? color : `url(#${id})`} stroke={INK} strokeWidth="2" />
    </svg>
  );
}

function Hearts({ value, onChange, label }) {
  return (
    <div className="flex justify-center" role="group" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => {
        const icon = <Heart size={20} color={LOVE} fill={n <= value ? LOVE : "transparent"} strokeWidth={2.4} />;
        return onChange ? (
          <button
            key={n}
            type="button"
            aria-label={`${n} of 5 hearts`}
            aria-pressed={n <= value}
            onClick={() => onChange(n)}
            className="grid h-11 min-w-0 flex-1 place-items-center"
          >
            {icon}
          </button>
        ) : (
          <span key={n} className="grid h-11 flex-1 place-items-center">
            {icon}
          </span>
        );
      })}
    </div>
  );
}

function Rating({ label, value, note }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-bold">{label}</span>
        <span className="text-right">{note}</span>
      </div>
      <div className="mt-1 h-3 overflow-hidden rounded-full border-2 border-[#3a1c3c] bg-white">
        <div className="h-full bg-[#ff9e8a]" style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

function LeaveDialog({ code, isLeader, onStay, onLeave }) {
  return (
    <div
      role="alertdialog"
      aria-label="Leave this lobby?"
      className="cw-wobble cw-pop mt-2 border-[3px] border-[#3a1c3c] bg-[#fffdfa] p-3 text-center"
    >
      <p className="m-0 font-bold">Leave this lobby?</p>
      <p className="m-0 text-[15px]">
        {isLeader ? "It closes for both of you, and the chat and pages are gone." : `You can come back with the code ${code}.`}
      </p>
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={onStay} className={`${BTN} flex-1 bg-[#ffcfba]`}>
          Stay
        </button>
        <button type="button" onClick={onLeave} className={`${BTN} flex-1 bg-[#c9346b] text-white`}>
          Leave lobby
        </button>
      </div>
    </div>
  );
}

/* ---------- Blind Duet reveal ---------- */

function medalsFor(mine, theirs) {
  const count = (fills) => {
    const list = Object.values(fills);
    return { colors: new Set(list.map((f) => f.color)).size, patterns: list.filter((f) => f.brush !== "solid").length };
  };
  const [a, b] = [count(mine), count(theirs)];
  if (a.colors === b.colors) return ["Color Twin", "Color Twin"];
  const second = (x, y) => (x.patterns > y.patterns ? "Pattern Star" : "Coziest Palette");
  return a.colors > b.colors ? ["Most Colorful", second(b, a)] : [second(a, b), "Most Colorful"];
}

function HeartMedal() {
  return (
    <svg viewBox="0 0 44 54" width="42" height="52" className="cw-pop absolute -bottom-3 -right-1" aria-hidden="true">
      <path d="M12 2L22 20L32 2L40 4L28 26H16L4 4Z" fill="#ffe08a" stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M22 50C-4 34 6 12 22 25C38 12 48 34 22 50Z" fill={LOVE} stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
      <path d="M13 29Q14 25 18 26" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

function Reveal({ sheet, role, mateName, mine, theirs, gave, got, onRate }) {
  const c = useMemo(() => compare(sheet.regions, mine, theirs), [sheet, mine, theirs]);
  const [myMedal, theirMedal] = useMemo(() => medalsFor(mine, theirs), [mine, theirs]);
  const verdict =
    c.harmony >= 75 ? "Same brain, two brushes" : c.harmony >= 55 ? "Different, but they belong together" : "Total opposites, very cute";
  const mate = role === "leader" ? "guest" : "leader";
  return (
    <div className="cw-pop p-3 sm:p-5">
      <h2 className="cw-display m-0 text-center text-[32px] leading-none sm:text-[42px]">Harmony: {c.harmony}%</h2>
      <p className="m-0 mt-1.5 text-center">{verdict}</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {[
          { key: "me", title: "Yours", color: COLORS[role].strong, fills: mine, medal: myMedal },
          { key: "mate", title: `${mateName}'s`, color: COLORS[mate].strong, fills: theirs, medal: theirMedal },
        ].map((p) => (
          <figure key={p.key} className="m-0 min-w-0">
            <div className="relative">
              <div className="cw-wobble overflow-hidden border-[3px]" style={{ borderColor: p.color }}>
                <Artwork art={sheet.art} fills={p.fills} prefix={`${p.key}-`} label={`${p.title} finished picture`} />
              </div>
              <HeartMedal />
            </div>
            <figcaption className="mt-3 text-center">
              <span className="block truncate font-bold" style={{ color: p.color }}>
                {p.title}
              </span>
              <span className="block text-[14px]">{p.medal}</span>
              {p.key === "me" ? (
                <Hearts value={got} label={got ? `${mateName} gave you ${got} hearts` : `${mateName} hasn't rated yours yet`} />
              ) : (
                <Hearts value={gave} onChange={onRate} label={`Rate ${mateName}'s picture`} />
              )}
              <span className="block text-[13px] leading-snug">
                {p.key === "me" ? (got ? `${mateName} gave you ${got}` : `${mateName} is deciding...`) : gave ? `You gave ${gave}` : "Tap to rate it"}
              </span>
            </figcaption>
          </figure>
        ))}
      </div>
      <div className="mt-4">
        <Rating label="Twin spots" value={c.shared ? (c.twins / c.shared) * 100 : 0} note={`${c.twins} of ${c.shared} matched`} />
      </div>
    </div>
  );
}

/* ---------- Remembering you on this phone ---------- */

function load(store, key, fallback) {
  try {
    return JSON.parse(window[store].getItem(key)) ?? fallback;
  } catch (e) {
    return fallback;
  }
}
function save(store, key, value) {
  try {
    if (value === null) window[store].removeItem(key);
    else window[store].setItem(key, JSON.stringify(value));
  } catch (e) {
    /* storage unavailable: the game still works, it just won't be remembered */
  }
}

const NEW_PLAYER = { name: "", avatar: "", pearls: 173, custom: [], lastSheet: null };

/* ---------- The connection to server.js ----------
 * The server is the boss: it sends STATE (the whole room) whenever a screen,
 * pick or player changes, and small messages (FILL, CURSOR, CHAT...) in between. */

// Only needed if the app and the server live at different addresses (see README)
const SERVER_URL = import.meta.env?.VITE_SERVER_URL || undefined;
const URL_ROOM = (new URLSearchParams(window.location.search).get("room") || "").replace(/\D/g, "").slice(0, 4);
const SEAT = "colorwme-seat"; // { code, token }: proves which seat is yours

/* ---------- Coloring solo ----------
 * Just you: no lobby, no partner, no server. Every page stays on this phone,
 * so you can stop halfway and come back to it later. */

const SOLO = "colorwme-solo"; // this tab: { screen, canvas }. This phone, under -pages: canvas -> fills

function soloStep(s, event, data) {
  const pages = { ...s.pages };
  const done = s.screen === "REVEAL";
  if (event === "pickCanvas") return [{ ...s, canvas: data.canvas }];
  if (event === "startGame" && s.canvas) {
    if (done) delete pages[s.canvas];
    return [{ screen: "GAMEPLAY", canvas: s.canvas, pages }, "GAME_STARTED", { mode: "live", canvas: s.canvas }];
  }
  if (event === "goTo") {
    if (done) delete pages[s.canvas];
    return [{ screen: "CANVAS_SELECTION", canvas: done ? null : s.canvas, pages }, "GAME_RESET"];
  }
  if (event === "fill" && s.screen === "GAMEPLAY") {
    const page = { ...pages[s.canvas] };
    Object.entries(data.fills).forEach(([key, f]) => {
      if (f) page[key] = f;
      else delete page[key];
    });
    if (Object.keys(page).length) pages[s.canvas] = page;
    else delete pages[s.canvas];
    return [{ ...s, pages }];
  }
  if (event === "finish" && s.screen === "GAMEPLAY") return [{ ...s, screen: "REVEAL" }, "FINISHED", { mode: "live" }];
  return [s];
}

// The same shape the server sends, so every screen can show it
const soloGame = (s, who) => ({
  code: "",
  players: { leader: { ...who, connected: true }, guest: null },
  messages: [],
  screen: s.screen,
  mode: "live",
  canvas: s.canvas,
  vote: null,
  fills: s.pages[s.canvas] || {},
  blind: { leader: { count: 0, ready: false }, guest: { count: 0, ready: false } },
  reveal: null,
  ratings: { leader: 0, guest: 0 },
  round: 1,
  progress: Object.fromEntries(Object.entries(s.pages).map(([id, fills]) => [id, { live: Object.keys(fills).length }])),
});

function useSolo(onEvent) {
  const [state, setState] = useState(() => {
    const open = !URL_ROOM && load("sessionStorage", SOLO, null);
    return open ? { ...open, pages: load("localStorage", `${SOLO}-pages`, {}) } : null;
  });
  const now = useRef(state);
  const eventRef = useRef(onEvent);
  eventRef.current = onEvent;
  const put = useCallback((s) => {
    now.current = s;
    setState(s);
    save("sessionStorage", SOLO, s && { screen: s.screen, canvas: s.canvas });
    if (s) save("localStorage", `${SOLO}-pages`, s.pages);
  }, []);
  const send = useCallback(
    (event, data = {}) => {
      const [next, type, news] = soloStep(now.current, event, data);
      if (next !== now.current) put(next);
      if (type) eventRef.current(type, news || {});
    },
    [put],
  );
  return {
    state,
    send,
    fill: useCallback((fills) => send("fill", { fills }), [send]),
    open: () => {
      window.history.replaceState(null, "", window.location.pathname);
      put({ screen: "CANVAS_SELECTION", canvas: null, pages: load("localStorage", `${SOLO}-pages`, {}) });
    },
    close: () => put(null),
  };
}

function useRoom(onEvent) {
  const [online, setOnline] = useState(false);
  const [game, setGame] = useState(null);
  const [role, setRole] = useState(() => load("sessionStorage", SEAT, null)?.role || null);
  const [problem, setProblem] = useState("");
  const [seat, setSeatState] = useState(() => {
    const s = load("sessionStorage", SEAT, null);
    return s && (!URL_ROOM || URL_ROOM === s.code) ? s : null;
  });
  const seatRef = useRef(seat);
  const socketRef = useRef(null);
  const eventRef = useRef(onEvent);
  eventRef.current = onEvent;
  const mine = useRef({}); // key -> number of my latest fill, so an older echo can't undo a newer tap
  const n = useRef(0);

  const setSeat = useCallback((s) => {
    seatRef.current = s;
    setSeatState(s);
    if (s) setRole(s.role);
    save("sessionStorage", SEAT, s);
    if (s) save("localStorage", SEAT, s);
    window.history.replaceState(null, "", s ? `?room=${s.code}` : window.location.pathname);
  }, []);

  const applyFills = (changes) =>
    setGame((g) => {
      if (!g) return g;
      const fills = { ...g.fills };
      Object.entries(changes).forEach(([key, f]) => {
        if (f) fills[key] = f;
        else delete fills[key];
      });
      return { ...g, fills };
    });

  useEffect(() => {
    const socket = io(SERVER_URL, {
      auth: (send) => send(seatRef.current ? { code: seatRef.current.code, token: seatRef.current.token } : {}),
    });
    socketRef.current = socket;
    socket.on("connect", () => setOnline(true));
    socket.on("disconnect", () => setOnline(false));
    socket.on("STATE", (state) => {
      setGame(state);
      setProblem("");
    });
    socket.on("CHAT", (m) => {
      setGame((g) => g && { ...g, messages: [...g.messages.filter((x) => x.id !== m.id), m].slice(-100) });
      eventRef.current("CHAT", m);
    });
    socket.on("FILL", (data) => {
      const own = data.by === seatRef.current?.role;
      const changes = Object.fromEntries(Object.entries(data.fills).filter(([key]) => !own || mine.current[key] === data.n));
      applyFills(changes);
      if (!own) eventRef.current("FILL", data);
    });
    socket.on("ROOM_GONE", ({ reason, moved }) => {
      if (!moved) save("localStorage", SEAT, null);
      setSeat(null);
      setGame(null);
      setProblem(reason);
    });
    ["PLAYER_JOINED", "PLAYER_LEFT", "MODE_PICKED", "GAME_STARTED", "GAME_RESET", "CURSOR", "REACTION", "TYPING", "FINISHED", "REVEAL_BOTH"].forEach(
      (type) => socket.on(type, (data) => eventRef.current(type, data || {})),
    );
    return () => socket.disconnect();
  }, [setSeat]);

  const send = useCallback((event, data = {}) => socketRef.current?.emit(event, data), []);
  // For things that are pointless when late, such as cursor moves
  const sendNow = useCallback((event, data = {}) => socketRef.current?.connected && socketRef.current.volatile.emit(event, data), []);

  const enter = (event, data, extra) => {
    setProblem("");
    socketRef.current.timeout(8000).emit(event, data, (err, answer) => {
      if (err) setProblem("The server didn't answer. Try again.");
      else if (answer.error) setProblem(answer.error);
      else setSeat({ ...answer, ...extra });
    });
  };

  const fill = useCallback(
    (changes) => {
      n.current += 1;
      Object.keys(changes).forEach((key) => (mine.current[key] = n.current));
      applyFills(changes);
      send("fill", { fills: changes, n: n.current });
    },
    [send],
  );

  return {
    online,
    game,
    role,
    seated: Boolean(seat),
    practice: Boolean(seat?.practice), // playing with Buddy
    problem,
    send,
    sendNow,
    fill,
    create: (who) => enter("createRoom", who),
    createPractice: (who) => enter("createRoom", who, { practice: true }),
    join: (code, who) => enter("joinRoom", { code, ...who }),
    rejoin: () => {
      setProblem("");
      setSeat(load("localStorage", SEAT, null));
      socketRef.current.disconnect().connect();
    },
    leave: () => {
      send("leaveRoom");
      save("localStorage", SEAT, null);
      setSeat(null);
      setGame(null);
    },
  };
}

/* ---------- Practice: Buddy, a pretend partner ----------
 * Buddy joins your lobby through the same server as a real player would, so
 * everything you try alone behaves like it will with two phones. */

const BUDDY_CHATS = [
  "Hehe okay!",
  "Ooh, nice one",
  "I'm just a practice buddy, but I love it",
  "Beep boop",
  "Samuel is the best!",
  "Samuel made me to keep you company!",
];

function useBuddy(code) {
  useEffect(() => {
    if (!code) return undefined;
    const socket = io(SERVER_URL, { forceNew: true });
    let room = null;
    let page = "";
    let secret = {};
    let tries = 0;
    const waits = new Set();
    const wait = (fn, ms) => {
      const t = setTimeout(() => {
        waits.delete(t);
        fn();
      }, ms);
      waits.add(t);
    };
    const join = () =>
      socket.emit("joinRoom", { code, name: "Buddy", avatar: "🦝" }, (answer) => {
        tries += 1;
        if (answer.error && tries < 8) wait(join, 1500);
      });
    socket.on("connect", join);
    socket.on("STATE", (state) => (room = state));
    socket.on("FILL", ({ fills }) => {
      if (!room) return;
      Object.entries(fills).forEach(([key, f]) => {
        if (f) room.fills[key] = f;
        else delete room.fills[key];
      });
    });
    socket.on("CHAT", ({ sender }) => {
      if (sender !== "leader") return;
      wait(() => socket.emit("typing"), 500);
      wait(() => socket.emit("chat", { text: pick(BUDDY_CHATS) }), 1800);
    });
    const turn = setInterval(() => {
      if (!room || !socket.connected) return;
      if (room.screen === "CANVAS_SELECTION" && room.canvas && room.vote !== room.canvas) socket.emit("vote", { canvas: room.canvas });
      if (room.screen === "REVEAL" && room.mode === "blind" && !room.ratings.guest) socket.emit("rate", { hearts: 5 });
      if (room.screen !== "GAMEPLAY") return;
      const sheet = sheetById(room.canvas);
      const now = `${room.round}:${room.mode}:${room.canvas}`;
      if (now !== page) {
        page = now;
        secret = {};
      }
      if (room.mode === "live") {
        // Paints up to half of the page, so there is always plenty left for you
        const blank = sheet.whole.filter((s) => !room.fills[s.key]);
        const mine = Object.values(room.fills).filter((f) => f.by === "guest").length;
        if (!blank.length || mine >= sheet.whole.length / 2) return;
        const slot = pick(blank);
        const paint = autoFill(slot, "guest");
        socket.volatile.emit("cursor", { x: slot.at[0], y: slot.at[1], color: paint.color, down: false });
        wait(() => socket.emit("fill", { fills: { [slot.key]: paint }, n: 0 }), 350);
        return;
      }
      if (room.blind.guest.ready) return;
      const blank = (room.mode === "split" ? sheet.right : sheet.whole).filter((s) => !secret[s.key]);
      // As soon as you're ready, Buddy finishes up so you never have to wait
      const batch = room.blind.leader.ready ? blank : blank.slice(0, 1);
      batch.forEach((s) => (secret[s.key] = autoFill(s, "guest")));
      if (room.blind.leader.ready) socket.emit("revealReady", { canvas: secret });
      else if (batch.length) socket.emit("blindProgress", { count: Object.keys(secret).length });
    }, 1100);
    return () => {
      clearInterval(turn);
      waits.forEach(clearTimeout);
      socket.disconnect();
    };
  }, [code]);
}

/* ---------- First stop: your name, then create or join ---------- */

const COVER_FILLS = Object.fromEntries(Object.entries(COVER_COLORS).map(([id, color]) => [id, { color, brush: "solid", by: "leader" }]));

function Welcome({ me, setMe, online, problem, onGallery, onCreate, onSolo, onPractice, onJoin, onRejoin }) {
  const [code, setCode] = useState(URL_ROOM);
  const [slow, setSlow] = useState(false);
  const last = useMemo(() => load("localStorage", SEAT, null), []);
  useEffect(() => {
    if (online) return undefined;
    const t = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(t);
  }, [online]);
  const invited = Boolean(URL_ROOM);
  const ready = online && me.name.trim() && me.avatar;

  const join = (e) => {
    e.preventDefault();
    if (ready && code.length === 4) onJoin(code);
  };
  const createButton = (
    <button type="button" disabled={!ready} onClick={onCreate} className={invited ? `${BTN} w-full bg-[#fffdfa]` : `${BIG_BTN} w-full`}>
      Create a lobby
    </button>
  );
  const joinForm = (
    <form onSubmit={join} className="flex gap-2">
      <input
        id="room-code"
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
        inputMode="numeric"
        autoComplete="off"
        placeholder="Code"
        aria-label="4-digit lobby code"
        className={`cw-wobble ${FIELD} min-w-0 !w-[104px] flex-none text-center !text-[20px] font-bold tabular-nums`}
      />
      <button type="submit" disabled={!ready || code.length !== 4} className={invited ? `${BIG_BTN} flex-1` : `${BTN} flex-1 bg-[#fffdfa]`}>
        Join lobby
      </button>
    </form>
  );

  return (
    <div className="cw-screen mx-auto w-full max-w-[460px] flex-1 px-4 pb-3 pt-3 flex flex-col relative">
      <button
        type="button"
        onClick={onGallery}
        className="cw-press absolute right-3 top-2 grid min-h-[48px] min-w-[52px] place-items-center text-[13px] font-bold leading-none"
        aria-label="Our Gallery"
      >
        <Images size={25} strokeWidth={2.4} aria-hidden="true" />
        Gallery
      </button>
      <h1 className="cw-display m-0 text-center text-[40px] leading-none">Colorwme</h1>
      <p className="m-0 mt-1 text-center">{invited ? `You're invited to lobby #${URL_ROOM}` : "Color together, each on your own phone."}</p>
      <div className="cw-wobble cw-hello mx-auto mt-2 overflow-hidden border-[3px] border-[#3a1c3c]">
        <Artwork art={sheetById(COVER_SHEET).art} fills={COVER_FILLS} prefix="welcome-" label="Two rats snuggling on a bench under the moon" />
      </div>
      <label htmlFor="player-name" className="mt-2 block font-bold">
        Your name
      </label>
      <input
        id="player-name"
        value={me.name}
        maxLength={16}
        onChange={(e) => setMe({ name: e.target.value })}
        autoComplete="nickname"
        placeholder="What should we call you?"
        className={`cw-wobble mt-1 ${FIELD}`}
      />
      <div className="mt-2 font-bold" id="avatar-label">
        Your avatar
      </div>
      <div className="mt-1 grid grid-cols-6 gap-1.5" role="radiogroup" aria-labelledby="avatar-label">
        {AVATARS.map((a) => (
          <button
            key={a}
            type="button"
            role="radio"
            aria-checked={me.avatar === a}
            aria-label={{ "🐹": "Capybara", "💩": "Poop", "👽": "Alien", "🦝": "Raccoon", "🐰": "Bunny", "🐱": "Cat" }[a]}
            onClick={() => setMe({ avatar: a })}
            className={`cw-press grid h-12 place-items-center rounded-2xl border-[2.5px] border-[#3a1c3c] text-[25px] ${me.avatar === a ? "bg-[#35c4d6]" : "bg-[#fffdfa]"}`}
          >
            {a}
          </button>
        ))}
      </div>
      <p role="status" className="m-0 mt-1.5 min-h-[22px] text-center text-[15px] font-bold">
        {problem || (!online && slow ? "Waking the server up. This can take a minute..." : !online ? "Connecting..." : "")}
      </p>
      <div className="mt-1.5 grid gap-2">
        {last && (!invited || last.code === URL_ROOM) && (
          <button type="button" disabled={!online} onClick={onRejoin} className={`cw-back ${BTN} w-full bg-[#ffe08a]`}>
            Rejoin lobby #{last.code}
          </button>
        )}
        {invited ? joinForm : createButton}
        {invited ? createButton : joinForm}
        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" onClick={onSolo} className={`${BTN} bg-[#c5f0f5] !px-1`}>
            Color solo
          </button>
          <button type="button" disabled={!online} onClick={onPractice} className={`${BTN} whitespace-nowrap bg-[#c5f0f5] !px-1`}>
            Play with Buddy
          </button>
        </div>
      </div>
      <footer className="mt-auto flex items-center justify-between pt-2.5 text-[15px] font-bold">
        <span>Made by Samuel</span>
        <span className="cw-display text-[20px]" aria-label="D plus S">
          D+S
        </span>
      </footer>
    </div>
  );
}

/* ---------- Duo chat: docked at the bottom of every screen ---------- */

const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const QUICK_CHATS = ["Ready?", "Let's color!"];

function DuoChat({ messages, role, mateName, typing, onSend, onTyping, home }) {
  const [open, setOpen] = useState(home);
  const [draft, setDraft] = useState("");
  const [seenId, setSeenId] = useState(messages[messages.length - 1]?.id);
  const listRef = useRef(null);
  const lastTyped = useRef(0);

  // Open in the lobby, tucked away once you start picking and painting
  useEffect(() => setOpen(home), [home]);
  useEffect(() => {
    if (open) {
      setSeenId(messages[messages.length - 1]?.id);
      if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [open, messages, typing]);

  const fresh = messages.slice(messages.findIndex((m) => m.id === seenId) + 1);
  const unread = open ? 0 : fresh.filter((m) => m.sender !== role && m.sender !== "system").length;
  const last = messages[messages.length - 1];
  const nameOf = (m) => (m.sender === role ? "You" : mateName);
  const sendText = (text) => {
    if (!text.trim()) return;
    onSend(text.trim());
    setDraft("");
  };

  return (
    <section className="cw-chat sticky bottom-0 z-40 border-t-[3px] border-[#3a1c3c] bg-[#ffd9e4]" aria-label="Duo chat">
      {open && (
        <div className={`bg-[#ffd9e4] ${home ? "" : "absolute inset-x-0 bottom-full border-t-[3px] border-[#3a1c3c]"}`}>
          <div className="mx-auto max-w-[720px] px-3 pb-1 pt-2">
            <div
              ref={listRef}
              role="log"
              aria-label="Messages"
              tabIndex={0}
              className={`flex flex-col gap-1.5 overflow-y-auto overscroll-contain ${home ? "h-[84px] lg:h-[132px]" : "h-[min(34vh,280px)]"}`}
            >
              {messages.map((m) =>
                m.sender === "system" ? (
                  <p key={m.id} className="m-0 self-center text-center text-[13px] leading-snug">
                    {m.text}
                    {BULLET}
                    {clock(m.timestamp)}
                  </p>
                ) : (
                  <p
                    key={m.id}
                    title={clock(m.timestamp)}
                    className={`cw-bubble m-0 max-w-[85%] break-words border-2 border-[#3a1c3c] px-3 py-1 text-[15px] leading-snug ${m.sender === role ? "self-end" : "self-start"}`}
                    style={{ background: m.sender === role ? COLORS[role].soft : PAPER }}
                  >
                    <b>{nameOf(m)}:</b> {m.text}
                  </p>
                ),
              )}
              {typing && <p className="m-0 self-start text-[14px]">{mateName} is typing...</p>}
            </div>
            {!home && (
              <div className="cw-scroll mt-2 flex gap-2 overflow-x-auto">
                {QUICK_CHATS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => sendText(q)}
                    className="min-h-[40px] flex-none whitespace-nowrap rounded-full border-2 border-[#3a1c3c] bg-[#fffdfa] px-3 text-[14px]"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
            <form
              className="mt-2 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                sendText(draft);
              }}
            >
              <input
                id="chat-draft"
                value={draft}
                maxLength={200}
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (Date.now() - lastTyped.current > 1500) {
                    lastTyped.current = Date.now();
                    onTyping();
                  }
                }}
                placeholder={`Message ${mateName}`}
                aria-label={`Message ${mateName}`}
                autoComplete="off"
                enterKeyHint="send"
                className="h-11 min-w-0 flex-1 rounded-full border-[2.5px] border-[#3a1c3c] bg-[#fffdfa] px-4 text-[16px] placeholder:text-[#7d6480]"
              />
              <button
                type="submit"
                aria-label="Send"
                disabled={!draft.trim()}
                className="grid h-11 w-11 flex-none place-items-center rounded-full border-[2.5px] border-[#3a1c3c] bg-[#c9346b] text-white disabled:bg-[#eadfe4] disabled:text-[#6e5672]"
              >
                <Send size={18} strokeWidth={2.6} aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      )}
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="block h-[46px] w-full px-3 text-left">
        <span className="mx-auto flex max-w-[1096px] items-center gap-2">
          <MessageCircle size={21} strokeWidth={2.6} className="flex-none" aria-hidden="true" />
          <span className="flex-none font-bold">Duo chat</span>
          <span className="min-w-0 flex-1 truncate text-[14px]">
            {!open && (typing ? `${mateName} is typing...` : last && `${last.sender === "system" ? "" : `${nameOf(last)}: `}${last.text}`)}
          </span>
          {unread > 0 && (
            <span
              className="cw-pop grid h-6 min-w-6 flex-none place-items-center rounded-full bg-[#c9346b] px-1.5 text-[13px] font-bold text-white"
              aria-label={`${unread} new`}
            >
              {unread}
            </span>
          )}
          <ChevronUp size={22} strokeWidth={3} className="flex-none" style={{ transform: open ? "rotate(180deg)" : "none" }} aria-hidden="true" />
        </span>
      </button>
    </section>
  );
}

/* ---------- Screen 1: Party Lobby ---------- */

function copyText(text) {
  try {
    return navigator.clipboard.writeText(text);
  } catch (e) {
    return Promise.reject(e);
  }
}

function PartyLobby({ practice, code, role, me, mate, online, onNext, onLeave }) {
  const [copied, setCopied] = useState(""); // "" | link | code | failed
  const [leaving, setLeaving] = useState(false);
  const isLeader = role === "leader";
  const invite = `${window.location.origin}/?room=${code}`;

  const copy = (what) =>
    copyText(what === "code" ? code : invite).then(
      () => setCopied(what),
      () => setCopied("failed"),
    );
  const share = () => {
    if (!navigator.share) {
      copy("link");
      return;
    }
    navigator.share({ title: "Colorwme", text: `Come color with me! Lobby #${code}`, url: invite }).catch((e) => {
      if (e.name !== "AbortError") copy("link");
    });
  };
  const boxText = { "": "Your invite link", link: "Invite link copied!", code: `Code ${code} copied!`, failed: "Press and hold to copy" }[copied];
  const status = !mate
    ? practice
      ? "Buddy is on the way"
      : "Waiting for your partner to join"
    : isLeader
      ? "Waiting for you to start"
      : "Waiting for leader to start";

  return (
    <div className="cw-screen mx-auto w-full max-w-[1000px] flex-1 px-3 pb-4 pt-2 sm:px-5">
      <header className="flex items-center">
        <button type="button" onClick={() => setLeaving(true)} aria-label="Leave lobby" className={`${HEAD_BTN} -ml-1`}>
          <X size={26} strokeWidth={2.8} aria-hidden="true" />
        </button>
        <div className="flex min-w-0 flex-1 flex-col items-center pr-10 sm:flex-row sm:justify-center sm:gap-4">
          <h1 className="cw-display m-0 text-[25px] leading-tight sm:text-[34px]">Party Lobby</h1>
          <span className="max-w-full truncate rounded-full border-2 border-[#3a1c3c] bg-[#ffe08a] px-2.5 text-[13px] font-bold leading-[21px]">
            {isLeader ? "You are Party Leader" : `${mate?.name} is Party Leader`}
          </span>
        </div>
      </header>

      {leaving && <LeaveDialog code={code} isLeader={isLeader} onStay={() => setLeaving(false)} onLeave={onLeave} />}

      <div className="mt-2 px-1 leading-tight">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="m-0 text-[19px] font-bold">Lobby #{code}</h2>
        </div>
        <p className="m-0 text-[14px]">Status: {status}</p>
      </div>

      <div className="mt-2 grid gap-3 lg:grid-cols-2 lg:gap-5">
        {practice && (
          <section className="cw-card border-[3px] border-[#3a1c3c] bg-[#c5f0f5] p-3 text-center">
            <h2 className="cw-display m-0 text-[21px]">Practice with Buddy</h2>
            <p className="m-0 mt-1 text-[15px] leading-snug">
              Buddy plays the other side, so you can try every mode and sheet by yourself. To play with a real person, leave this lobby and create a
              new one.
            </p>
          </section>
        )}
        {isLeader && !practice && !mate?.connected && (
          <section className="cw-card border-[3px] border-[#3a1c3c] bg-[#fffdfa] p-3">
            <h2 className="cw-display m-0 text-center text-[19px]">INVITE YOUR PARTNER</h2>
            <div className="mt-2 rounded-2xl border-[2.5px] border-dashed border-[#3a1c3c] bg-[#ffe7d4] px-3 py-2 text-center" aria-live="polite">
              <span className="block text-[14px]">{boxText}</span>
              <span className="block select-all break-words text-[15px] font-bold leading-snug">{invite.replace(/^https?:\/\//, "")}</span>
            </div>
            <div className="mt-2 grid grid-cols-[1.35fr_1fr] gap-2">
              <button type="button" onClick={share} className={`${BTN} min-h-[50px] bg-[#ff8a75] text-[15px]`}>
                Share Invite Link
              </button>
              <button type="button" onClick={() => copy("code")} className={`${BTN} min-h-[50px] bg-[#fffdfa] text-[15px]`}>
                Copy Code
              </button>
            </div>
          </section>
        )}

        <section className="cw-card border-[3px] border-[#3a1c3c] bg-[#fffdfa] p-3">
          <h2 className="m-0 font-bold">Players {mate ? "2/2" : "1/2"}</h2>
          <ul className="m-0 mt-2 grid list-none gap-2 p-0">
            <li className="flex items-center gap-3">
              <Avatar emoji={me.avatar} role={role} size={44} />
              <span className="min-w-0 leading-tight">
                <b className="block truncate">{me.name} (You)</b>
                <span className="text-[14px]">
                  {online ? "Connected" : "Reconnecting..."}
                  {online && BULLET}
                  {online && "Ready"}
                </span>
              </span>
            </li>
            {mate ? (
              <li className="cw-pop flex items-center gap-3">
                <Avatar emoji={mate.avatar} role={isLeader ? "guest" : "leader"} size={44} />
                <span className="min-w-0 leading-tight">
                  <b className="block truncate">
                    {mate.name} {isLeader ? "(Partner)" : "(Leader)"}
                  </b>
                  <span className="text-[14px]">
                    {mate.connected ? "Connected" : "Away, waiting for them to come back"}
                    {mate.connected && BULLET}
                    {mate.connected && "Ready"}
                  </span>
                </span>
              </li>
            ) : (
              <li className="flex items-center gap-3">
                <span
                  className="grid h-11 w-11 flex-none place-items-center rounded-full border-[2.5px] border-dashed border-[#3a1c3c] text-[20px]"
                  aria-hidden="true"
                >
                  ?
                </span>
                <span className="min-w-0 flex-1 text-[14px] leading-tight">
                  {practice ? "Buddy is joining..." : "Send the link or the code. They'll pop up here."}
                </span>
              </li>
            )}
          </ul>
        </section>
      </div>

      <button type="button" disabled={!isLeader || !mate} onClick={onNext} className={`${BIG_BTN} mt-3 w-full`}>
        {!mate ? (practice ? "Waiting for Buddy..." : "Waiting for your partner...") : isLeader ? "Pick a mode 🎮" : `Waiting for ${mate.name}...`}
      </button>
    </div>
  );
}

/* ---------- Screen 2: Pick a Mode ---------- */

const HALF_PAINTED = Object.fromEntries(sheetById("capy-spring").left.map((s) => [s.key, sheetById("capy-spring").preview[s.key.split("|")[0]]]));
const SOME_PAINTED = Object.fromEntries(Object.entries(sheetById("dj-duck").preview).filter((_, i) => i % 5 !== 0 && i % 7 !== 3));

function ModePicture({ id }) {
  const frame = "block overflow-hidden rounded-xl border-2 border-[#3a1c3c] bg-[#fffdfa]";
  if (id === "blind")
    return (
      <span className="relative block h-full w-full" aria-hidden="true">
        <span className={`${frame} absolute left-0 top-0 w-[70%]`}>
          <Artwork art={sheetById("astro-capy").art} fills={sheetById("astro-capy").preview} prefix="mode-blind-" label="" />
        </span>
        <span className={`${frame} absolute bottom-0 right-0 grid aspect-[400/420] w-[70%] place-items-center !bg-[#f5a9c9]`}>
          <EyeOff size={30} strokeWidth={2.6} />
        </span>
      </span>
    );
  if (id === "split")
    return (
      <span className={`${frame} relative`} aria-hidden="true">
        <Artwork art={sheetById("capy-spring").art} fills={HALF_PAINTED} split prefix="mode-split-" label="" />
        <span className="absolute inset-y-0 right-0 grid w-1/2 place-items-center border-l-2 border-[#3a1c3c] bg-[#f5a9c9]">
          <EyeOff size={26} strokeWidth={2.6} />
        </span>
      </span>
    );
  return (
    <span className={frame} aria-hidden="true">
      <Artwork art={sheetById("dj-duck").art} fills={SOME_PAINTED} prefix="mode-live-" label="" />
    </span>
  );
}

function ModeScreen({ mode, isLeader, mateName, onPick, onNext, onBack }) {
  return (
    <div className="cw-screen flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-[1000px] flex-1 px-3 pb-4 pt-2 sm:px-5">
        <header className="flex min-h-[44px] items-center">
          {isLeader && (
            <button type="button" onClick={onBack} aria-label="Back to Party Lobby" className={`${HEAD_BTN} -ml-1`}>
              <ChevronLeft size={28} strokeWidth={3} aria-hidden="true" />
            </button>
          )}
          <h1 className="cw-display m-0 pl-1 text-[25px] leading-tight sm:text-[34px]">Pick a Mode 🎮</h1>
        </header>
        <p className="m-0 mb-3 mt-1 px-1" aria-live="polite">
          {isLeader ? (
            "You're party leader, you pick! 😌"
          ) : mode ? (
            <b key={mode} className="cw-pop inline-block rounded-full border-2 border-[#3a1c3c] bg-[#ffe08a] px-3 py-0.5">
              Leader picked {MODES[mode].name}!
            </b>
          ) : (
            `${mateName} is choosing a mode...`
          )}
        </p>
        <div className="grid gap-3 md:grid-cols-3" role="radiogroup" aria-label="Game mode">
          {Object.entries(MODES).map(([id, m]) => {
            const on = mode === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={!isLeader}
                onClick={() => onPick(id)}
                className="cw-card relative flex w-full items-center gap-3 border-[3px] bg-[#fffdfa] p-2.5 text-left md:flex-col md:p-4"
                style={{ borderColor: on ? "#14a3b8" : INK, boxShadow: on ? "0 0 0 3px #35c4d6" : "none" }}
              >
                <span className="block aspect-[400/420] w-[108px] flex-none md:w-full md:max-w-[220px]">
                  <ModePicture id={id} />
                </span>
                <span className="min-w-0 leading-snug md:text-center">
                  <span className="cw-display block text-[20px] leading-tight">{m.name}</span>
                  <span className="block text-[14px] font-bold">{m.sub}</span>
                  <span className="mt-0.5 block text-[14px]">
                    {id !== "split"
                      ? m.about
                      : isLeader
                        ? `You color the left half, ${mateName} colors the right. No peeking until the halves join!`
                        : `${mateName} colors the left half, you color the right. No peeking until the halves join!`}
                  </span>
                  <span className="mt-1 inline-block rounded-full bg-[#ffd3e2] px-2.5 text-[13px] font-bold leading-[21px]">{m.tag}</span>
                </span>
                {on && (
                  <span className="cw-pop absolute -right-1 -top-1.5 grid h-9 w-9 place-items-center rounded-full border-[2.5px] border-[#3a1c3c] bg-[#35c4d6]">
                    <Check size={20} strokeWidth={4} aria-hidden="true" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <div className="cw-bar sticky z-10 border-t-[3px] border-[#3a1c3c] bg-[#fffdfa] px-3 py-2.5 sm:px-5">
        <button type="button" disabled={!isLeader || !mode} onClick={onNext} className={`${BIG_BTN} mx-auto block w-full max-w-[960px]`}>
          {!isLeader ? `Waiting for ${mateName}...` : mode ? "Pick a canvas" : "Choose a mode first"}
        </button>
      </div>
    </div>
  );
}

/* ---------- Screen 3: Pick a Canvas ---------- */

const BLANK = {}; // the little pictures stay black and white, like a fresh coloring page

function SheetThumb({ sheet, prefix }) {
  return (
    <span className="block" aria-hidden="true">
      <Artwork art={sheet.art} fills={BLANK} prefix={`${prefix}${sheet.id}-`} label={sheet.title} />
    </span>
  );
}

function SelectScreen({ alone, code, lastSheet, progress, mode, role, me, mate, chosen, vote, notify, onPick, onVote, onStart, onBack }) {
  // Starts as a menu of categories. Remembers your last one while this tab is open.
  const [picked, setPicked] = useState(() => {
    const last = load("sessionStorage", "colorwme-category", null);
    return SHOWN_CATEGORIES.some(([name]) => name === last) ? last : null;
  });
  const [menu, setMenu] = useState(!picked);
  const category = picked || "All Sheets";
  const setCategory = (name) => {
    setPicked(name);
    setMenu(false);
    save("sessionStorage", "colorwme-category", name);
  };
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const isLeader = role === "leader";
  const mateRole = isLeader ? "guest" : "leader";
  const guestName = isLeader ? mate?.name : "You";

  const words = query.trim().toLowerCase();
  const inCategory = (s, name) => (name === "All Sheets" ? s.category !== "Old" : s.category === name || s.also === name);
  const shown = SHEETS.filter((s) => inCategory(s, category) && (!words || `${s.title} ${s.category} ${s.also ?? ""}`.toLowerCase().includes(words)));
  // Us has headings of its own. All Sheets shows each sheet once, under its main category.
  const groups = (category === "Us" ? US_GROUPS : category === "All Sheets" ? CATEGORIES.map(([name]) => name) : [""])
    .map((name) => ({
      name,
      sheets: category === "Us" ? shown.filter((s) => usGroup(s) === name) : name ? shown.filter((s) => s.category === name) : shown,
    }))
    .filter((g) => g.sheets.length);
  const browsing = menu && !words; // the menu is open, so the drawings wait
  const sheet = chosen && sheetById(chosen);
  const agreed = Boolean(chosen) && vote === chosen;
  // Your partner picked: show you that drawing, big, until you'd like to suggest another
  const [suggesting, setSuggesting] = useState(false);
  useEffect(() => setSuggesting(false), [chosen, vote]);
  const deciding = !isLeader && Boolean(sheet) && !suggesting;
  const voteText = alone
    ? sheet
      ? sheet.category
      : "Unfinished pages stay on this phone"
    : agreed
      ? `${guestName} agreed!`
      : vote
        ? `${guestName} suggested ${sheetById(vote).title}`
        : isLeader
          ? `Waiting for ${guestName} to agree`
          : "Tap a drawing to suggest it";
  const mateText = isLeader ? (agreed ? "Agreed!" : vote ? "Suggested" : "Browsing...") : chosen ? "Picked!" : "Choosing...";
  const mateBadge = !mate?.connected
    ? "Away"
    : isLeader
      ? vote
        ? sheetById(vote).title
        : sheet
          ? "Deciding"
          : "Waiting for you"
      : chosen
        ? sheet.title
        : "Leader";

  // A random drawing from the category you're in, or from everything but Old
  const surprise = () => {
    const from = SHEETS.filter((s) => inCategory(s, category));
    const others = from.filter((s) => s.id !== chosen);
    const pick = others[Math.floor(Math.random() * others.length)] || from[0];
    setQuery("");
    setSearching(false);
    onPick(pick.id);
    setTimeout(() => document.getElementById(`sheet-${pick.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 60);
  };

  const shareCode = () =>
    copyText(code).then(
      () => notify("Lobby code copied"),
      () => notify(`Lobby code: ${code}`),
    );

  const card = (s) => {
    const isPick = chosen === s.id;
    const voted = vote === s.id;
    const note = progress[s.id] ? `${progress[s.id]}% colored` : s.id === lastSheet ? "Last Played" : s.note;
    return (
      <li key={s.id} id={`sheet-${s.id}`} className="min-w-0">
        <button
          type="button"
          aria-pressed={isLeader ? isPick : voted}
          onClick={() => (isLeader ? onPick(isPick ? null : s.id) : onVote(voted ? null : s.id))}
          className="cw-card relative flex h-full w-full flex-col justify-start border-[3px] bg-[#fffdfa] p-1.5 text-left"
          style={{ borderColor: isPick ? "#14a3b8" : INK, boxShadow: isPick ? "0 0 0 3px #35c4d6" : "none" }}
        >
          <span className="block overflow-hidden rounded-[15px] border-2 border-[#3a1c3c]">
            <SheetThumb sheet={s} prefix="card-" />
          </span>
          <span className="block px-1 pb-1 pt-1.5 leading-tight">
            <span className="block text-[15px] font-bold sm:text-[17px]">{s.title}</span>
            <span className="mt-0.5 block text-[13px]">
              {s.category}
              {note && BULLET}
              {note}
            </span>
          </span>
          {isPick && (
            <span className="cw-pop absolute -right-1.5 -top-1.5 grid h-9 w-9 place-items-center rounded-full border-[2.5px] border-[#3a1c3c] bg-[#35c4d6]">
              <Check size={20} strokeWidth={4} aria-label="Leader's pick" />
            </span>
          )}
          {voted && (
            <span className="cw-pop absolute -left-1.5 -top-1.5 flex h-9 max-w-[70%] items-center gap-1 rounded-full border-[2.5px] border-[#3a1c3c] bg-[#c9346b] px-2 text-[13px] font-bold text-white">
              <Heart size={16} fill="currentColor" className="flex-none" aria-hidden="true" />
              <span className="truncate">{guestName}</span>
            </span>
          )}
        </button>
      </li>
    );
  };

  return (
    <div className="cw-screen flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-[1120px] flex-1 px-3 pb-4 pt-2 sm:px-5">
        <header className="flex min-h-[44px] items-center">
          {isLeader && (
            <button
              type="button"
              onClick={onBack}
              aria-label={alone ? "Back to the first screen" : "Back to Pick a Mode"}
              className={`${HEAD_BTN} -ml-1`}
            >
              <ChevronLeft size={28} strokeWidth={3} aria-hidden="true" />
            </button>
          )}
          <h1 className="cw-display m-0 min-w-0 flex-1 truncate pl-1 text-[22px] leading-tight min-[380px]:text-[25px] sm:text-[34px]">
            Pick a Canvas
          </h1>
          {!deciding && (
            <button
              type="button"
              aria-label="Search sheets"
              aria-expanded={searching}
              onClick={() => {
                setSearching(!searching);
                setQuery("");
              }}
              className={`${HEAD_BTN} ${searching ? "bg-[#ffcfba]" : ""}`}
            >
              <Search size={22} strokeWidth={2.6} aria-hidden="true" />
            </button>
          )}
          {!alone && (
            <button type="button" aria-label="Copy lobby code" onClick={shareCode} className={HEAD_BTN}>
              <Share2 size={21} strokeWidth={2.6} aria-hidden="true" />
            </button>
          )}
        </header>

        {searching && !deciding && (
          <input
            id="sheet-search"
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Try pizza, moon or poopy"
            aria-label="Search sheets"
            className={`cw-wobble mt-1 ${FIELD}`}
          />
        )}

        <div className="mt-1 flex items-center justify-between">
          <span className="text-[15px] leading-tight sm:text-[17px]">
            <b className="block">{alone ? "Coloring solo" : `Lobby #${code}`}</b>
            {alone ? "Just you, at your own pace" : MODES[mode].name}
          </span>
          {isLeader && (
            <button type="button" onClick={surprise} className={`${BTN} flex-none bg-[#c5f0f5] text-[15px]`}>
              <Shuffle size={18} strokeWidth={2.6} aria-hidden="true" /> {alone ? "Surprise me" : "Surprise us"}
            </button>
          )}
        </div>
        {!alone && (
          <div className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-2 sm:max-w-[520px]">
            <div className="cw-wobble flex flex-none items-center gap-2 border-[2.5px] border-[#3a1c3c] bg-[#fffdfa] px-2 py-1.5">
              <Avatar emoji={me.avatar} role={role} size={34} />
              <span className="text-[14px] font-bold leading-tight">
                You
                {BULLET}Ready
                <span className="mt-0.5 flex h-[19px] w-[19px] items-center justify-center rounded-full bg-[#35c4d6]">
                  <Check size={14} strokeWidth={4} aria-hidden="true" />
                </span>
              </span>
            </div>
            <div className="cw-wobble flex min-w-0 items-center gap-2 border-[2.5px] border-[#3a1c3c] bg-[#fffdfa] px-2 py-1.5" aria-live="polite">
              <Avatar emoji={mate.avatar} role={mateRole} size={34} />
              <span className="min-w-0 text-[14px] font-bold leading-tight">
                <span className="block truncate">
                  {mate.name}
                  {BULLET}
                  {mateText}
                </span>
                <span
                  className={`mt-0.5 inline-block max-w-full truncate rounded-full px-2 text-[13px] leading-[19px] ${agreed ? "bg-[#c9346b] text-white" : "bg-[#ffc4d9]"}`}
                >
                  {mateBadge}
                </span>
              </span>
            </div>
          </div>
        )}

        {isLeader && vote && !agreed && (
          <div className="cw-wobble cw-pop mt-2 flex items-center gap-2.5 border-[2.5px] border-[#3a1c3c] bg-[#ffc4d9] p-2 sm:max-w-[520px]">
            <span className="block w-12 flex-none overflow-hidden rounded-xl border-2 border-[#3a1c3c] bg-[#fffdfa]">
              <SheetThumb sheet={sheetById(vote)} prefix="wish-" />
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-[14px]">{guestName} suggests</span>
              <b className="block truncate">{sheetById(vote).title}</b>
            </span>
            <button type="button" onClick={() => onPick(vote)} className={`${BTN} flex-none bg-[#fffdfa] !px-4`}>
              Pick it
            </button>
          </div>
        )}

        {deciding ? (
          <section className="cw-pop mt-3 text-center" aria-label={`${mate.name}'s pick`}>
            <p className="m-0 text-[15px]">{mate.name} picked</p>
            <h2 className="cw-display m-0 text-[25px] leading-tight">{sheet.title}</h2>
            <div className="cw-pick cw-wobble mx-auto mt-2 overflow-hidden border-[3px] border-[#3a1c3c] bg-[#fffdfa]">
              <SheetThumb sheet={sheet} prefix="big-" />
            </div>
            <div className="mx-auto mt-3 grid max-w-[420px] gap-2">
              {agreed ? (
                <p className="m-0 flex min-h-[52px] items-center justify-center font-bold text-[#a81f55]" role="status">
                  You agreed! Waiting for {mate.name} to start.
                </p>
              ) : (
                <button type="button" onClick={() => onVote(sheet.id)} className={BIG_BTN}>
                  Agree
                </button>
              )}
              <button type="button" onClick={() => setSuggesting(true)} className={`${BTN} bg-[#fffdfa]`}>
                {vote && !agreed ? `You suggested ${sheetById(vote).title}` : "Suggest another"}
              </button>
            </div>
          </section>
        ) : (
          <>
            <button
              type="button"
              aria-expanded={menu}
              aria-label={picked ? `Category: ${picked}. Change it` : "Choose a category"}
              onClick={() => setMenu(!menu || !picked)}
              className="cw-wobble mt-3 flex min-h-[52px] w-full items-center justify-between border-[3px] border-[#3a1c3c] bg-[#fffdfa] px-4 text-left sm:max-w-[520px]"
            >
              <span className="cw-display text-[20px]">{picked || "Choose a category"}</span>
              <ChevronDown
                size={24}
                strokeWidth={3}
                className="flex-none"
                style={{ transform: menu ? "rotate(180deg)" : "none" }}
                aria-hidden="true"
              />
            </button>
            {browsing && (
              <div
                className="cw-pop mt-2 overflow-hidden rounded-3xl border-[3px] border-[#3a1c3c] bg-[#fffdfa] sm:max-w-[520px]"
                role="group"
                aria-label="Categories"
              >
                {SHOWN_CATEGORIES.map(([name], i) => (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={picked === name}
                    onClick={() => setCategory(name)}
                    className={`flex min-h-[50px] w-full items-center justify-between px-4 text-left font-bold ${i ? "border-t-2 border-[#3a1c3c26]" : ""} ${picked === name ? "bg-[#ffc7b3]" : ""}`}
                  >
                    {name}
                    <span className="text-[14px] font-medium tabular-nums">{SHEETS.filter((s) => inCategory(s, name)).length}</span>
                  </button>
                ))}
              </div>
            )}

            {!browsing && shown.length === 0 && (
              <div className="py-12 text-center">
                <p className="m-0">
                  No sheets match “{query}”{picked && picked !== "All Sheets" && ` in ${picked}`}.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setCategory("All Sheets");
                  }}
                  className={`${BTN} mt-3 bg-[#fffdfa] !px-5`}
                >
                  Show all sheets
                </button>
              </div>
            )}
            {!browsing && (
              <div className={`grid gap-x-4 ${groups.length > 1 ? "lg:grid-cols-2" : ""}`}>
                {groups.map((g) => (
                  <section key={g.name} aria-label={g.name || category}>
                    {g.name && <h2 className="cw-display m-0 mt-4 text-[20px] leading-tight">{g.name}</h2>}
                    <ul className={`m-0 grid list-none grid-cols-2 gap-3 p-0 ${g.name ? "mt-1.5" : "mt-3 lg:grid-cols-4"}`}>{g.sheets.map(card)}</ul>
                  </section>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Start bar: a glass card that floats over the sheets */}
      <div className="cw-bar pointer-events-none sticky z-10 px-3 pb-3 pt-2 sm:px-5">
        <div
          className={`cw-glass pointer-events-auto mx-auto min-h-[60px] max-w-[560px] items-center gap-2.5 p-2 ${deciding || (browsing && !sheet && isLeader) ? "hidden" : "flex"}`}
        >
          {sheet && (
            <span className="cw-pop block w-11 flex-none overflow-hidden rounded-xl border-2 border-[#3a1c3c] bg-[#fffdfa]">
              <SheetThumb sheet={sheet} prefix="mini-" />
            </span>
          )}
          <span className={`min-w-0 flex-1 leading-tight ${sheet ? "" : "px-2 text-center"}`} aria-live="polite">
            <span className="block truncate font-bold">
              {sheet ? sheet.title : isLeader ? "Tap a drawing to pick it" : `${mate.name} is picking a drawing`}
            </span>
            {(sheet || vote) && (
              <span className={`block truncate text-[14px] ${agreed ? "font-bold text-[#a81f55]" : ""}`}>
                {isLeader || agreed || !sheet ? voteText : `${mate.name}'s pick`}
              </span>
            )}
          </span>
          {isLeader && sheet && (
            <button type="button" onClick={onStart} aria-label="Start!" className={`${BIG_BTN} cw-pop !min-h-[46px] flex-none !px-5`}>
              Start!
            </button>
          )}
          {!isLeader && sheet && (
            <button type="button" onClick={() => setSuggesting(false)} className={`${BTN} cw-pop flex-none bg-[#fffdfa] !px-4`}>
              Back to it
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- Saving the finished picture as a JPG ---------- */

const KEEPSAKE_BG = "#FFE7D4";
const slug = (text) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// Turn a drawing that is on screen into a picture a <canvas> can draw
function svgToImage(svg, width, height) {
  const copy = svg.cloneNode(true);
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("width", width);
  copy.setAttribute("height", height);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("The drawing could not be read"));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
  });
}

// pictures: [{ svg, title, color }]: one for Split and Co-Op, two for Blind Duet
async function makeKeepsake({ pictures, heading, footer, signature }) {
  // The lettering has to be loaded before a canvas can use it. Without it, a plain font is used.
  await Promise.all([document.fonts?.load("600 80px Gluten"), document.fonts?.load("700 50px Mali")]).catch(() => {});
  const duo = pictures.length > 1;
  const [artW, artH] = duo ? [1200, 1260] : [1600, 1680];
  const edge = 90;
  const top = heading ? 250 : edge;
  const names = duo ? 110 : 0;
  const canvas = document.createElement("canvas");
  canvas.width = edge + pictures.length * (artW + edge);
  const tall = signature?.length > 1 ? 50 : 0; // room for a two-line signature
  canvas.height = top + artH + names + 210 + tall;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = KEEPSAKE_BG;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textBaseline = "middle";

  // Shrinks to fit. Bullets use a plain font because the handwriting one draws them oddly.
  const write = (text, x, y, size, font, color, maxWidth, align = 0.5) => {
    const parts = text.split(/(•)/);
    const fontAt = (part, px) =>
      part === "•" ? `700 ${px}px Arial, sans-serif` : `${font === "Gluten" ? 600 : 700} ${px}px ${font}, ui-rounded, sans-serif`;
    const widths = (px) =>
      parts.map((part) => {
        ctx.font = fontAt(part, px);
        return ctx.measureText(part).width;
      });
    const sum = (list) => list.reduce((a, b) => a + b, 0);
    let px = size;
    while (px > 24 && sum(widths(px)) > maxWidth) px -= 2;
    const sizes = widths(px);
    let left = x - sum(sizes) * align;
    ctx.fillStyle = color;
    ctx.textAlign = "left";
    parts.forEach((part, i) => {
      ctx.font = fontAt(part, px);
      ctx.fillText(part, left, y);
      left += sizes[i];
    });
  };
  const rounded = (x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  if (heading) write(heading, canvas.width / 2, 135, 120, "Gluten", INK, canvas.width - edge * 2);
  for (const [i, p] of pictures.entries()) {
    const x = edge + i * (artW + edge);
    const img = await svgToImage(p.svg, artW, artH);
    ctx.save();
    rounded(x, top, artW, artH, 60);
    ctx.clip();
    ctx.fillStyle = PAPER;
    ctx.fillRect(x, top, artW, artH);
    ctx.drawImage(img, x, top, artW, artH);
    ctx.restore();
    rounded(x, top, artW, artH, 60);
    ctx.lineWidth = 14;
    ctx.strokeStyle = p.color;
    ctx.stroke();
    if (duo) write(p.title, x + artW / 2, top + artH + 70, 64, "Mali", p.color, artW);
  }
  const base = canvas.height - 105 - tall / 2;
  const room = canvas.width - edge * 2;
  if (signature) {
    const [initials, pet] = signature;
    const right = canvas.width - edge;
    write(footer, edge, base, 62, "Mali", INK, room - (pet ? 440 : 330), 0);
    write(initials, right, pet ? base - 32 : base, 120, "Gluten", INK, 270, 1);
    if (pet) write(pet, right, base + 56, 60, "Gluten", INK, 390, 1);
  } else write(footer, canvas.width / 2, base, 62, "Mali", INK, room);
  return canvas.toDataURL("image/jpeg", 0.95);
}

// The JPG of a finished page: { canvas, mode, solo, me, mate, role, at, mine, theirs }
async function picture(page, drawings) {
  const sheet = sheetById(page.canvas);
  const date = dayOf(page.at);
  const duet = page.mode === "blind";
  const url = await makeKeepsake({
    pictures: drawings.map((svg, i) => ({
      svg,
      title: i === 0 ? page.me : page.mate,
      color: duet ? COLORS[(i === 0) === (page.role === "leader") ? "leader" : "guest"].strong : INK,
    })),
    heading: duet ? `Harmony: ${compare(sheet.regions, page.mine, page.theirs).harmony}%` : "",
    footer: {
      blind: `Colorwme • Blind Duet with ${page.mate} • ${date}`,
      split: `Merged Masterpiece • 50/50 Mode • ${date}`,
      live: page.solo ? `Colorwme • ${page.me ? `Colored by ${page.me} • ` : ""}${date}` : `Colorwme • Co-Op Brawl with ${page.mate} • ${date}`,
    }[page.mode],
    signature: { Us: ["D+S"], "My Poopy": ["D+S", "My Poopy ❤️"] }[sheet.category] ?? (sheet.also === "Us" ? ["D+S"] : undefined),
  });
  return { url, name: `colorwme-${slug(sheet.title)}-${page.solo ? "solo" : slug(MODES[page.mode].name)}.jpg` };
}
const dayOf = (ms) => new Date(ms).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });

/* ---------- Our Gallery: every finished page, kept on this phone ---------- */

const GALLERY = "colorwme-gallery"; // newest first
const small = (fills) => Object.fromEntries(Object.entries(fills || {}).map(([k, f]) => [k, [f.color, f.brush]]));
const big = (fills) => Object.fromEntries(Object.entries(fills || {}).map(([k, [color, brush]]) => [k, { color, brush }]));
const readGallery = () => load("localStorage", GALLERY, []).filter((p) => SHEETS.some((s) => s.id === p.canvas));
const openPage = (p) => ({ ...p, mine: big(p.mine), theirs: big(p.theirs) });

// "added" | "there" (already kept) | "full"
function keepPage(page) {
  const kept = { ...page, mine: small(page.mine), theirs: small(page.theirs) };
  const print = JSON.stringify([page.canvas, page.mode, kept.mine, kept.theirs]);
  // Reloading the finished screen must not add the page twice, or bring back one you removed
  if (load("sessionStorage", `${GALLERY}-last`, "") === print) return "there";
  const all = load("localStorage", GALLERY, []);
  if (!all.slice(0, 40).some((p) => JSON.stringify([p.canvas, p.mode, p.mine, p.theirs]) === print)) {
    try {
      window.localStorage.setItem(GALLERY, JSON.stringify([{ ...kept, id: `${page.at}-${Math.random().toString(36).slice(2, 7)}` }, ...all]));
      navigator.storage?.persist?.().catch(() => {}); // ask the phone not to tidy it away
    } catch (e) {
      return "full";
    }
  }
  save("sessionStorage", `${GALLERY}-last`, print);
  return "added";
}

function GalleryArt({ page, prefix }) {
  const sheet = sheetById(page.canvas);
  const title = `${sheet.title}, colored ${dayOf(page.at)}`;
  if (page.mode !== "blind")
    return <Artwork art={sheet.art} fills={page.mine} split={page.mode === "split"} merged={page.mode === "split"} prefix={prefix} label={title} />;
  return (
    <div className="grid grid-cols-2 divide-x-[3px] divide-[#3a1c3c]">
      <Artwork art={sheet.art} fills={page.mine} prefix={`${prefix}a-`} label={`${title}, by ${page.me}`} />
      <Artwork art={sheet.art} fills={page.theirs} prefix={`${prefix}b-`} label={`${title}, by ${page.mate}`} />
    </div>
  );
}

// Draws a picture only while it's near the screen, so a big gallery stays quick
function WhenSeen({ ratio, children }) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { rootMargin: "400px" });
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={ref} style={{ aspectRatio: ratio }}>
      {seen && children}
    </div>
  );
}

function Gallery({ onClose, onSaved, onShow }) {
  const [pages, setPages] = useState(readGallery);
  const [openId, setOpenId] = useState(null);
  const [asking, setAsking] = useState(false); // sure you want to remove it?
  const [saving, setSaving] = useState(false);
  const artRef = useRef(null);
  const topRef = useRef(null);
  const page = useMemo(() => {
    const found = pages.find((p) => p.id === openId);
    return found && openPage(found);
  }, [pages, openId]);
  useEffect(() => {
    topRef.current?.focus();
  }, [openId]);
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, []);
  const back = () => {
    setAsking(false);
    if (openId) setOpenId(null);
    else onClose();
  };
  const who = (p) => (p.solo ? p.me || "Solo" : `${p.me} & ${p.mate}`);
  const remove = () => {
    if (!asking) {
      setAsking(true);
      return;
    }
    const left = load("localStorage", GALLERY, []).filter((p) => p.id !== openId);
    save("localStorage", GALLERY, left);
    setAsking(false);
    setOpenId(null);
    setPages(readGallery());
  };
  const saveIt = async () => {
    setSaving(true);
    try {
      const { url, name } = await picture(page, [...artRef.current.querySelectorAll("svg[data-artwork]")]);
      const result = await saveToPhone(url, name);
      if (result === "show") onShow({ url, name });
      if (result === "saved") onSaved("Saved to your phone!");
    } catch (e) {
      onSaved("That didn't save. Try again.");
    }
    setSaving(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Our Gallery"
      onKeyDown={(e) => e.key === "Escape" && back()}
      className="fixed inset-0 z-[45] overflow-y-auto overscroll-contain bg-[#ffe7d4]"
    >
      <div className="mx-auto w-full max-w-[1000px] px-3 pb-8 pt-2 sm:px-5">
        <header className="flex min-h-[44px] items-center">
          <button
            ref={topRef}
            type="button"
            onClick={back}
            aria-label={page ? "Back to the gallery" : "Close the gallery"}
            className={`${HEAD_BTN} -ml-1`}
          >
            {page ? <ChevronLeft size={28} strokeWidth={3} aria-hidden="true" /> : <X size={26} strokeWidth={2.8} aria-hidden="true" />}
          </button>
          <h1 className="cw-display m-0 min-w-0 flex-1 truncate pl-1 text-[25px] leading-tight sm:text-[34px]">
            {page ? sheetById(page.canvas).title : "Our Gallery"}
          </h1>
        </header>

        {page ? (
          <div key={page.id} className="cw-pop mx-auto mt-1 max-w-[560px]">
            <p className="m-0 mb-2 text-[15px]">
              <b>{who(page)}</b>
              {BULLET}
              {page.solo ? "Solo" : MODES[page.mode].name}
              {BULLET}
              {dayOf(page.at)}
            </p>
            <div ref={artRef} className="cw-wobble overflow-hidden border-[3px] border-[#3a1c3c] bg-[#fffdfa]">
              <GalleryArt page={page} prefix="open-" />
            </div>
            {page.mode === "blind" && (
              <p className="cw-display m-0 mt-2 text-center text-[24px]">
                Harmony: {compare(sheetById(page.canvas).regions, page.mine, page.theirs).harmony}%
              </p>
            )}
            <button type="button" disabled={saving} onClick={saveIt} className={`${BIG_BTN} mt-3 w-full !bg-[#ffe08a] !text-[#3a1c3c]`}>
              {saving ? "Saving..." : "Save to Phone"}
            </button>
            <div className="mt-2 flex gap-2">
              {asking && (
                <button type="button" onClick={() => setAsking(false)} className={`${BTN} flex-1 bg-[#fffdfa]`}>
                  Keep it
                </button>
              )}
              <button type="button" onClick={remove} className={`${BTN} flex-1 ${asking ? "bg-[#c9346b] text-white" : "bg-[#fffdfa]"}`}>
                <Trash2 size={18} aria-hidden="true" /> {asking ? "Yes, remove it" : "Remove from gallery"}
              </button>
            </div>
          </div>
        ) : pages.length ? (
          <>
            <p className="m-0 mt-1 text-[15px]">
              {pages.length} finished {pages.length === 1 ? "picture" : "pictures"}, kept on this phone.
            </p>
            <ul className="m-0 mt-3 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 lg:grid-cols-4">
              {pages.map((p) => (
                <li key={p.id} className={`min-w-0 ${p.mode === "blind" ? "col-span-2" : ""}`}>
                  <button
                    type="button"
                    onClick={() => setOpenId(p.id)}
                    className="cw-card block h-full w-full border-[3px] border-[#3a1c3c] bg-[#fffdfa] p-1.5 text-left"
                  >
                    <span className="block overflow-hidden rounded-[15px] border-2 border-[#3a1c3c]">
                      <WhenSeen ratio={p.mode === "blind" ? "800 / 420" : "400 / 420"}>
                        <GalleryArt page={openPage(p)} prefix={`${p.id}-`} />
                      </WhenSeen>
                    </span>
                    <span className="block px-1 pb-1 pt-1.5 leading-tight">
                      <span className="block truncate text-[15px] font-bold">{sheetById(p.canvas).title}</span>
                      <span className="mt-0.5 block truncate text-[13px]">{who(p)}</span>
                      <span className="block text-[13px]">{dayOf(p.at)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="px-4 py-20 text-center">
            <Images size={48} strokeWidth={1.8} className="mx-auto" aria-hidden="true" />
            <h2 className="cw-display m-0 mt-3 text-[23px]">Nothing here yet</h2>
            <p className="m-0 mt-1">Finish a drawing and it shows up here by itself.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function dataUrlToFile(url, name) {
  const bytes = Uint8Array.from(atob(url.split(",")[1]), (c) => c.charCodeAt(0));
  return new File([bytes], name, { type: "image/jpeg" });
}
function download(url, name) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// "saved" | "cancelled" | "show" (the phone can't share files, so show the picture to press and hold)
async function saveToPhone(url, name) {
  if (!window.matchMedia("(pointer: coarse)").matches) {
    download(url, name);
    return "saved";
  }
  const file = dataUrlToFile(url, name);
  if (!navigator.canShare?.({ files: [file] })) return "show";
  try {
    await navigator.share({ files: [file] });
    return "saved";
  } catch (e) {
    return e.name === "AbortError" ? "cancelled" : "show";
  }
}

function KeepsakeSheet({ url, name, onClose }) {
  const closeRef = useRef(null);
  useEffect(() => {
    closeRef.current?.focus();
  }, []);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Save your picture"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 overflow-y-auto bg-[#3a1c3cf2] p-4 text-center text-white"
    >
      <p className="m-0 text-[17px] font-bold">Press and hold the picture, then tap Save to Photos</p>
      <img src={url} alt="Your finished coloring page" className="cw-save max-h-[64vh] max-w-full rounded-2xl border-[3px] border-white" />
      <div className="flex gap-2">
        <button type="button" onClick={() => download(url, name)} className={`${BTN} bg-[#ffe08a] !px-4 text-[#3a1c3c]`}>
          Download JPG
        </button>
        <button ref={closeRef} type="button" onClick={onClose} className={`${BTN} bg-[#fffdfa] !px-5 text-[#3a1c3c]`}>
          Done
        </button>
      </div>
    </div>
  );
}

/* ---------- Choosing a palette ---------- */

function PalettePicker({ current, onPick, onClose }) {
  const currentRef = useRef(null);
  useEffect(() => {
    currentRef.current?.focus({ preventScroll: true });
    currentRef.current?.scrollIntoView({ block: "center" });
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#3a1c3c99] sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pick a palette"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        className="flex max-h-[78vh] w-full max-w-[520px] flex-col rounded-t-3xl border-[3px] border-[#3a1c3c] bg-[#fffdfa] sm:rounded-3xl"
      >
        <div className="flex items-center justify-between pl-4 pr-2 pt-1.5">
          <h2 className="cw-display m-0 text-[22px]">Pick a palette</h2>
          <button type="button" onClick={onClose} aria-label="Close" className={HEAD_BTN}>
            <X size={24} strokeWidth={2.8} aria-hidden="true" />
          </button>
        </div>
        <div className="flex flex-col gap-1 overflow-y-auto overscroll-contain px-2 pb-4">
          {PALETTES.map((p, i) => (
            <button
              key={p.name}
              ref={i === current ? currentRef : undefined}
              type="button"
              aria-pressed={i === current}
              onClick={() => onPick(i)}
              className={`flex-none rounded-2xl px-2 pb-2 pt-1 text-left ${i === current ? "bg-[#ffc7b3]" : ""}`}
            >
              <span className="flex items-center gap-1.5 font-bold">
                {p.name}
                {i === current && <Check size={18} strokeWidth={4} aria-hidden="true" />}
              </span>
              <span className="mt-1 flex h-8 overflow-hidden rounded-full border-[2.5px] border-[#3a1c3c]" aria-hidden="true">
                {p.colors.map((c) => (
                  <span key={c} className="flex-1" style={{ background: c }} />
                ))}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- App ---------- */

export default function Colorwme() {
  const [me, setMeState] = useState(() => {
    const saved = { ...NEW_PLAYER, ...load("localStorage", "colorwme-me", {}) };
    return AVATARS.includes(saved.avatar) ? saved : { ...saved, avatar: "" }; // an avatar we no longer offer: pick again
  });
  const setMe = useCallback((patch) => setMeState((m) => ({ ...m, ...(typeof patch === "function" ? patch(m) : patch) })), []);
  useEffect(() => save("localStorage", "colorwme-me", me), [me]);

  const paletteIdx = Math.max(
    0,
    PALETTES.findIndex((p) => p.name === String(me.palette).replace(/ [^\w ]+$/u, "")),
  ); // remembered on this phone
  const [choosing, setChoosing] = useState(false); // the list of palettes is open
  const [color, setColor] = useState(() => PALETTES[paletteIdx].colors[0]);
  const [brush, setBrush] = useState("solid");
  const [erasing, setErasing] = useState(false);
  const [cursor, setCursor] = useState(null); // your partner's brush { x, y, down, color }
  const zoom = useRef(null); // { zoomIn, zoomOut }
  const [zoomed, setZoomed] = useState(false);
  const [gallery, setGallery] = useState(false);
  const [reacting, setReacting] = useState(false); // the reactions are showing in place of the colors
  const [ripples, setRipples] = useState([]);
  const [floats, setFloats] = useState([]);
  const [notice, setNotice] = useState("");
  const [typing, setTyping] = useState(false);
  const [count, setCount] = useState(0); // reveal countdown
  const [apart, setApart] = useState(false); // Split Canvas: the halves are about to slide together
  const [confirmClear, setConfirmClear] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [keepsake, setKeepsake] = useState(null); // { url, name } while the press-and-hold picture is open
  const pageRef = useRef(null);
  const [history, setHistory] = useState([]); // your taps, for Undo

  const currentScreenRef = useRef(null);
  const nextId = useRef(1);
  const timers = useRef(new Set());
  const cursorTimer = useRef(0);
  const typingTimer = useRef(0);
  const latest = useRef({});

  const later = useCallback((fn, ms) => {
    const t = setTimeout(() => {
      timers.current.delete(t);
      fn();
    }, ms);
    timers.current.add(t);
  }, []);
  useEffect(() => {
    const all = timers.current;
    return () => {
      all.forEach(clearTimeout);
      clearTimeout(cursorTimer.current);
      clearTimeout(typingTimer.current);
    };
  }, []);

  const float = useCallback(
    (emoji, by) => {
      const id = nextId.current++;
      const x = (by === "leader" ? 12 : 58) + Math.random() * 28;
      setFloats((f) => [...f, { id, emoji, x, by }].slice(-20));
      later(() => setFloats((f) => f.filter((o) => o.id !== id)), 2000);
    },
    [later],
  );
  const ripple = useCallback(
    (at, by) => {
      const id = nextId.current++;
      setRipples((r) => [...r, { id, at, by }].slice(-20));
      later(() => setRipples((r) => r.filter((o) => o.id !== id)), 600);
    },
    [later],
  );
  const celebrate = useCallback(() => {
    ["🔥", "🥰", "❤️", "🔥", "🥰", "❤️"].forEach((e, i) => later(() => float(e, i % 2 ? "guest" : "leader"), i * 130));
  }, [float, later]);
  const moveCursor = useCallback((c) => {
    setCursor(c);
    clearTimeout(cursorTimer.current);
    cursorTimer.current = setTimeout(() => setCursor(null), 5000);
  }, []);
  const tidyUp = () => {
    setCount(0);
    setApart(false);
    setCursor(null);
    setFloats([]);
    setRipples([]);
    setHistory([]);
    setErasing(false);
    setConfirmClear(false);
    setLeaving(false);
    setChoosing(false);
  };

  /* ----- News from the server ----- */
  const onNews = (type, data) => {
    const { role, sheet, mode } = latest.current;
    if (type === "PLAYER_JOINED" && role === "leader") setNotice(`${data.name} joined!`);
    if (type === "PLAYER_LEFT") {
      tidyUp();
      setNotice(`${data.name} left the lobby`);
    }
    if (type === "MODE_PICKED" && role === "guest") setNotice(`Leader picked ${MODES[data.mode].name}!`);
    if (type === "GAME_STARTED") {
      tidyUp();
      setMe({ lastSheet: data.canvas });
    }
    if (type === "GAME_RESET") tidyUp();
    if (type === "CURSOR") moveCursor(data);
    if (type === "REACTION") float(data.emoji, data.by);
    if (type === "TYPING") {
      setTyping(true);
      clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setTyping(false), 2500);
    }
    if (type === "CHAT" && data.sender !== role) setTyping(false);
    if (type === "FILL") {
      const slots = mode === "split" ? sheet.half : sheet.whole;
      Object.entries(data.fills)
        .slice(0, 3)
        .forEach(([key, f]) => {
          const slot = slots.find((s) => s.key === key);
          if (!slot) return;
          ripple(slot.at, data.by);
          moveCursor({ x: slot.at[0], y: slot.at[1], down: true, color: f ? f.color : PAPER });
        });
      later(() => setCursor((c) => c && { ...c, down: false }), 180);
    }
    if (type === "FINISHED" || type === "REVEAL_BOTH") {
      setMe((m) => ({ pearls: m.pearls + 25 }));
      setCursor(null);
      if (type === "FINISHED") celebrate();
      else {
        setCount(3);
        setApart(mode === "split");
      }
    }
  };
  const room = useRoom(onNews);
  const solo = useSolo(onNews);
  const alone = Boolean(solo.state) && !room.seated; // coloring solo, with nobody else in the game
  const { sendNow, online } = room;
  const game = alone ? soloGame(solo.state, { name: me.name.trim(), avatar: me.avatar || AVATARS[0] }) : room.game;
  const role = alone ? "leader" : room.role;
  const { send, fill } = alone ? solo : room;
  useBuddy(room.practice && game ? game.code : null);

  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(""), 2000 + notice.length * 35);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (!confirmClear) return undefined;
    const t = setTimeout(() => setConfirmClear(false), 3000);
    return () => clearTimeout(t);
  }, [confirmClear]);
  useEffect(() => {
    if (!count) return undefined;
    const t = setTimeout(() => {
      setCount(count - 1);
      if (count === 1 && !apart) celebrate();
    }, 700);
    return () => clearTimeout(t);
  }, [count, apart, celebrate]);
  // Show both halves for a moment, then let them join
  useEffect(() => {
    if (count || !apart || currentScreenRef.current !== "REVEAL") return undefined;
    const t = setTimeout(() => {
      setApart(false);
      later(celebrate, 1100);
    }, 1300);
    return () => clearTimeout(t);
  }, [count, apart, celebrate, later]);

  // LOBBY_SETUP > MODE_SELECTION > CANVAS_SELECTION > GAMEPLAY > REVEAL, the same on both phones
  const currentScreen = game?.screen;
  currentScreenRef.current = currentScreen;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [currentScreen]);

  const isLeader = role === "leader";
  const mateRole = isLeader ? "guest" : "leader";
  const mate = game?.players[mateRole];
  const mateName = mate?.name || "your partner";
  const activeMode = game?.mode;
  const activeCanvas = game?.canvas;
  const mode = activeMode || "live";
  const sheet = sheetById(activeCanvas);
  const playing = currentScreen === "GAMEPLAY";
  const modeDone = currentScreen === "REVEAL" && count === 0;

  /* ----- In Blind Duet and Split Canvas, your painting stays on this phone until you both reveal ----- */
  const secret = activeMode === "blind" || activeMode === "split";
  const blindKey = game && secret && activeCanvas ? `colorwme-${activeMode}:${game.code}:${game.round}:${activeCanvas}:${role}` : null;
  const [blind, setBlind] = useState({ key: null, fills: {} });
  useEffect(() => {
    if (blindKey && blind.key !== blindKey) setBlind({ key: blindKey, fills: load("sessionStorage", blindKey, {}) });
  }, [blindKey, blind.key]);
  useEffect(() => {
    if (blind.key) save("sessionStorage", blind.key, blind.fills);
  }, [blind]);
  const blindFills = blind.key === blindKey ? blind.fills : {};
  const blindCount = Object.keys(blindFills).length;
  const iAmReady = Boolean(game?.blind[role]?.ready);
  useEffect(() => {
    if (playing && secret && blind.key === blindKey) send("blindProgress", { count: blindCount });
  }, [playing, secret, blind.key, blindKey, blindCount, online, send]);

  const joined = useMemo(() => (game?.reveal ? { ...game.reveal.leader, ...game.reveal.guest } : null), [game?.reveal]);
  const fills = mode === "split" && modeDone && joined ? joined : secret ? blindFills : game?.fills || {};
  const mySide = isLeader ? "left" : "right";
  const mySlots = mode === "split" ? sheet[mySide] : sheet.whole;

  latest.current = { fills, mode, color, brush, erasing, role, sheet, mySide, mateName, mySlots, locked: !playing || iAmReady };
  const paid = useRef(new Set());

  /* ----- Painting ----- */
  const paint = useCallback(
    (changes) => {
      if (latest.current.mode === "live") {
        fill(changes);
        return;
      }
      setBlind((b) => {
        const next = { ...b.fills };
        Object.entries(changes).forEach(([key, f]) => {
          if (f) next[key] = f;
          else delete next[key];
        });
        return { ...b, fills: next };
      });
    },
    [fill],
  );

  const tap = useCallback(
    (key) => {
      const s = latest.current;
      if (s.locked) return;
      if (s.mode === "split" && !key.endsWith(`|${s.mySide}`)) {
        setNotice(`That half is ${s.mateName}'s. Yours is on the ${s.mySide}.`);
        return;
      }
      const prev = s.fills[key] || null;
      if (s.erasing ? !prev : prev && prev.by === s.role && prev.color === s.color && prev.brush === s.brush) return;
      paint({ [key]: s.erasing ? null : { color: s.color, brush: s.brush, by: s.role } });
      setHistory((h) => [...h, { key, prev }].slice(-60));
      const tag = `${s.mode}:${s.sheet.id}:${key}`;
      if (!s.erasing && !paid.current.has(tag)) {
        paid.current.add(tag);
        setMe((m) => ({ pearls: m.pearls + 1 }));
      }
    },
    [paint, setMe],
  );

  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    paint({ [last.key]: last.prev });
    setHistory(history.slice(0, -1));
  };
  const finishMyPart = () => {
    paint(Object.fromEntries(mySlots.filter((s) => !fills[s.key]).map((s) => [s.key, autoFill(s, role)])));
    setHistory([]);
  };
  const clearPage = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    paint(Object.fromEntries(mySlots.filter((s) => fills[s.key]).map((s) => [s.key, null])));
    setHistory([]);
  };

  // Tell your partner where your finger or mouse is, at most 20 times a second
  const lastMove = useRef(0);
  const point = (e, page) => {
    if (!playing || secret) return;
    const down = e.type === "pointerdown";
    if (!down && Date.now() - lastMove.current < 50) return;
    lastMove.current = Date.now();
    const box = page.getBoundingClientRect();
    sendNow("cursor", { x: ((e.clientX - box.left) / box.width) * W, y: ((e.clientY - box.top) / box.height) * H, color, down });
  };

  /* ----- Our Gallery ----- */
  const finishedPage = () => ({
    canvas: activeCanvas,
    mode,
    solo: alone || undefined,
    role,
    me: alone ? me.name.trim() : game.players[role].name,
    mate: alone ? undefined : mateName,
    at: Date.now(),
    mine: mode === "blind" ? game.reveal[role] : fills,
    theirs: mode === "blind" ? game.reveal[mateRole] : undefined,
  });
  const [kept, setKept] = useState("");
  const finished = modeDone && !apart && Boolean(alone || mate) && (mode === "live" || Boolean(game?.reveal));
  useEffect(() => {
    setKept(finished ? keepPage(finishedPage()) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  /* ----- Progress ----- */
  const total = mode === "blind" ? sheet.whole.length * 2 : mode === "split" ? sheet.half.length : sheet.whole.length;
  const painted = Object.values(fills);
  const yours = painted.filter((f) => f.by === role).length;
  const mateTotal = mode === "split" ? sheet[isLeader ? "right" : "left"].length : sheet.whole.length;
  const theirs = secret ? Math.min(game?.blind[mateRole]?.count || 0, mateTotal) : painted.length - yours;
  const percent = Math.round(((yours + theirs) / total) * 100);
  const full = yours + theirs >= total;
  const part = { [role]: yours, [mateRole]: theirs };

  useEffect(() => {
    if (playing && mode === "live" && full) send("finish");
  }, [playing, mode, full, send]);

  const keepCustom = () => {
    if (!me.custom.includes(color) && !PALETTES[paletteIdx].colors.includes(color)) setMe((m) => ({ custom: [...m.custom, color].slice(-6) }));
  };
  const swatches = [...PALETTES[paletteIdx].colors, ...me.custom];
  const goTo = (screen) => send("goTo", { screen });

  // Every screen sits in the same frame, so the chat keeps its place and your draft
  const frame = (screen) => (
    <div className={`cw ${alone ? "cw-alone" : ""} flex min-h-svh flex-col bg-[#ffe7d4] text-[16px] leading-normal text-[#3a1c3c]`}>
      <style>{CSS}</style>
      {game && !alone && (!online || (mate && !mate.connected)) && (
        <p role="status" className="sticky top-0 z-30 m-0 border-b-[3px] border-[#3a1c3c] bg-[#ffe08a] px-3 py-1 text-center text-[14px] font-bold">
          {!online ? "Lost the connection. Reconnecting..." : `${mateName} is away. The game waits for them.`}
        </p>
      )}
      {screen}
      {notice && (
        <div
          role="status"
          className="cw-pop pointer-events-none fixed inset-x-3 top-16 z-50 mx-auto max-w-[420px] rounded-2xl bg-[#3a1c3c] px-4 py-2.5 text-center font-bold text-white"
        >
          {notice}
        </div>
      )}
      {choosing && playing && (
        <PalettePicker
          current={paletteIdx}
          onPick={(i) => {
            setMe({ palette: PALETTES[i].name });
            setColor(PALETTES[i].colors[0]);
            setErasing(false);
            setChoosing(false);
          }}
          onClose={() => setChoosing(false)}
        />
      )}
      {gallery && <Gallery onClose={() => setGallery(false)} onSaved={setNotice} onShow={setKeepsake} />}
      {keepsake && <KeepsakeSheet {...keepsake} onClose={() => setKeepsake(null)} />}
      {game && !alone && (
        <DuoChat
          messages={game.messages}
          role={role}
          mateName={mateName}
          typing={typing}
          onSend={(text) => send("chat", { text })}
          onTyping={() => sendNow("typing")}
          home={currentScreen === "LOBBY_SETUP" && Boolean(mate)}
        />
      )}
    </div>
  );

  if (!room.seated && !alone)
    return frame(
      <Welcome
        key="welcome"
        me={me}
        setMe={setMe}
        online={online}
        problem={room.problem}
        onSolo={solo.open}
        onGallery={() => setGallery(true)}
        onPractice={() => room.createPractice({ name: me.name.trim() || "Player", avatar: me.avatar || AVATARS[0] })}
        onCreate={() => room.create({ name: me.name, avatar: me.avatar })}
        onJoin={(code) => room.join(code, { name: me.name, avatar: me.avatar })}
        onRejoin={room.rejoin}
      />,
    );

  if (!game)
    return frame(
      <p key="loading" className="m-auto p-6 text-center font-bold">
        Opening your lobby...
      </p>,
    );

  if (currentScreen === "LOBBY_SETUP" || (!mate && !alone))
    return frame(
      <PartyLobby
        key="lobby"
        practice={room.practice}
        code={game.code}
        role={role}
        me={game.players[role]}
        mate={mate}
        online={online}
        onNext={() => goTo("MODE_SELECTION")}
        onLeave={() => {
          tidyUp();
          room.leave();
        }}
      />,
    );

  if (currentScreen === "MODE_SELECTION")
    return frame(
      <ModeScreen
        key="mode"
        mode={activeMode}
        isLeader={isLeader}
        mateName={mateName}
        onPick={(m) => send("pickMode", { mode: m })}
        onNext={() => goTo("CANVAS_SELECTION")}
        onBack={() => goTo("LOBBY_SETUP")}
      />,
    );

  if (currentScreen === "CANVAS_SELECTION")
    return frame(
      <SelectScreen
        key="canvas"
        alone={alone}
        code={game.code}
        lastSheet={me.lastSheet}
        progress={Object.fromEntries(
          Object.entries(game.progress).map(([id, p]) => {
            const s = sheetById(id);
            return [id, Math.round(((p.live || 0) / s.whole.length) * 100)];
          }),
        )}
        mode={mode}
        role={role}
        me={game.players[role]}
        mate={mate}
        chosen={activeCanvas}
        vote={game.vote}
        notify={setNotice}
        onPick={(canvas) => send("pickCanvas", { canvas })}
        onVote={(canvas) => send("vote", { canvas })}
        onStart={() => send("startGame")}
        onBack={() => {
          if (!alone) return goTo("MODE_SELECTION");
          tidyUp();
          return solo.close();
        }}
      />,
    );

  const saveJpg = async () => {
    setSaving(true);
    try {
      const { url, name } = await picture(finishedPage(), [...pageRef.current.querySelectorAll("svg[data-artwork]")]);
      const result = await saveToPhone(url, name);
      if (result === "show") setKeepsake({ url, name });
      if (result === "saved") setNotice("Saved to your phone!");
    } catch (e) {
      setNotice("That didn't save. Try again.");
    }
    setSaving(false);
  };

  const canZoom = playing || (modeDone && mode !== "blind" && !apart);
  // Reactions and the countdown stay put while the drawing moves underneath
  const sheetTop = (
    <>
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {floats.map((f) => (
          <span key={f.id} className="cw-float" style={{ left: `${f.x}%`, borderColor: COLORS[f.by].strong }}>
            {f.emoji}
          </span>
        ))}
      </div>
      {count > 0 && (
        <div className="absolute inset-0 grid place-items-center bg-[#3a1c3ce6] text-white" role="status">
          <span key={count} className="cw-display cw-pop text-[120px] leading-none">
            {count}
          </span>
        </div>
      )}
    </>
  );

  const reactions = (size, after) =>
    REACTIONS.map(([emoji, label]) => (
      <button
        key={emoji}
        type="button"
        aria-label={label}
        onClick={() => {
          send("react", { emoji });
          after?.();
        }}
        className={`cw-press grid h-11 place-items-center text-[24px] ${size}`}
      >
        {emoji}
      </button>
    ));

  const NEED = 5;
  const myTotal = mySlots.length;
  const helper = iAmReady
    ? `Waiting for ${mateName} to tap Reveal. ${theirs} of ${mateTotal} spots painted.`
    : {
        blind:
          yours < NEED
            ? `${game.blind[mateRole].ready ? `${mateName} is ready to reveal! ` : ""}Paint ${NEED - yours} more ${NEED - yours === 1 ? "spot" : "spots"} to unlock the reveal.`
            : game.blind[mateRole].ready
              ? `${mateName} is ready to reveal!`
              : `${mateName} can't see your page. Reveal when you're ready.`,
        split:
          yours < NEED
            ? `${game.blind[mateRole].ready ? `${mateName} is ready to reveal! ` : ""}Paint ${NEED - yours} more ${NEED - yours === 1 ? "spot" : "spots"} to unlock the reveal.`
            : `${game.blind[mateRole].ready ? `${mateName} is ready to reveal! ` : ""}${yours >= myTotal ? "Your half is done! Tap Reveal." : `${myTotal - yours} spots left on your half.`}`,
        live: alone ? "Your page, your pace. It saves on this phone as you go." : "One page, two brushes. Paint over each other if you dare.",
      }[mode];
  const statusOf = (r) =>
    modeDone
      ? "Admiring it"
      : secret
        ? game.blind[r].ready
          ? "Ready to reveal"
          : `${part[r]} of ${r === role ? myTotal : mateTotal} in secret`
        : r === role && erasing
          ? "Erasing"
          : `${part[r]} painted`;

  return frame(
    <div key="game" className="cw-screen mx-auto w-full max-w-[1120px] flex-1 px-3 pt-3 sm:px-5 lg:pb-6">
      <header>
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center">
            <button
              type="button"
              onClick={() => (isLeader ? goTo("CANVAS_SELECTION") : setLeaving(true))}
              aria-label={isLeader ? "Back to Pick a Canvas" : "Leave lobby"}
              className="cw-press -ml-2 mr-0.5 grid h-11 w-9 flex-none place-items-center"
            >
              {isLeader ? <ChevronLeft size={28} strokeWidth={3} aria-hidden="true" /> : <X size={25} strokeWidth={2.8} aria-hidden="true" />}
            </button>
            <div className="min-w-0">
              <h1 className="cw-display m-0 text-[30px] leading-none sm:text-[40px]">Colorwme</h1>
              <span className="block truncate text-[14px]">
                {sheet.title}
                {BULLET}
                {alone ? `${yours} of ${total} spots` : MODES[mode].name}
              </span>
            </div>
          </div>
          {canZoom && (
            <button
              type="button"
              onClick={() => zoom.current.zoomIn()}
              className="cw-press -mr-1 inline-flex min-h-[44px] flex-none items-center gap-1 px-1 text-[14px] font-bold"
            >
              <ZoomIn size={20} strokeWidth={2.6} aria-hidden="true" /> Zoom in
            </button>
          )}
        </div>

        {leaving && (
          <LeaveDialog
            code={game.code}
            isLeader={isLeader}
            onStay={() => setLeaving(false)}
            onLeave={() => {
              tidyUp();
              room.leave();
            }}
          />
        )}

        {!alone && (
          <div className="mt-2 grid grid-cols-2 gap-3">
            {["leader", "guest"].map((r) => (
              <Player
                key={r}
                player={game.players[r]}
                role={r}
                label={r === role ? "You" : mateName}
                online={r === role ? online : mate.connected}
                status={statusOf(r)}
              />
            ))}
          </div>
        )}

        <div className="mt-2 flex items-center gap-3">
          <div
            className="flex h-4 flex-1 overflow-hidden rounded-full border-[2.5px] border-[#3a1c3c] bg-[#fffdfa]"
            role="progressbar"
            aria-label="Page colored"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            {["leader", "guest"].map((r) => (
              <div key={r} className="cw-grow h-full" style={{ width: `${(part[r] / total) * 100}%`, background: COLORS[r].strong }} />
            ))}
          </div>
          <span className="w-11 text-right font-bold tabular-nums">{percent}%</span>
        </div>
      </header>

      <main className="mt-2.5 grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[minmax(0,1fr)_370px] lg:gap-5">
        <section ref={pageRef} className="min-w-0" aria-label="Coloring page">
          <ZoomSheet
            handle={zoom}
            zoomed={zoomed}
            onZoomed={setZoomed}
            enabled={canZoom}
            home={`${activeCanvas} ${mode} ${currentScreen} ${count > 0}`}
            focus={mode === "split" && playing ? (isLeader ? 0.25 : 0.75) : 0.5}
            onPoint={point}
            over={sheetTop}
          >
            {mode === "blind" && modeDone && game.reveal ? (
              <Reveal
                sheet={sheet}
                role={role}
                mateName={mateName}
                mine={game.reveal[role]}
                theirs={game.reveal[mateRole]}
                gave={game.ratings[role]}
                got={game.ratings[mateRole]}
                onRate={(hearts) => send("rate", { hearts })}
              />
            ) : (
              <Artwork
                key={`${activeCanvas}-${mode}`}
                art={sheet.art}
                fills={fills}
                onTap={playing ? tap : undefined}
                split={mode === "split"}
                apart={mode === "split" && modeDone && apart}
                merged={mode === "split" && modeDone}
                mySide={mySide}
                label={`${sheet.title}. Tap a shape to color it.`}
              />
            )}

            {mode === "split" && !modeDone && (
              <>
                <span
                  className={`pointer-events-none absolute top-2 rounded-full px-2.5 text-[14px] font-bold text-white ${isLeader ? "left-2" : "right-2"}`}
                  style={{ background: COLORS[role].strong }}
                >
                  Your half
                </span>
                <button
                  type="button"
                  onClick={() => setNotice(`No peeking! ${mateName}'s half is a secret until the reveal`)}
                  className={`absolute inset-y-0 flex w-1/2 flex-col items-center justify-center gap-2 border-[#3a1c3c] p-3 text-center leading-tight ${isLeader ? "right-0 border-l-[3px]" : "left-0 border-r-[3px]"}`}
                  style={{ background: `repeating-linear-gradient(45deg, ${COLORS[mateRole].soft} 0 16px, ${PAPER} 16px 32px)` }}
                >
                  <span className="cw-wobble flex max-w-full flex-col items-center gap-1 border-[2.5px] border-[#3a1c3c] bg-[#fffdfa] px-3 py-2">
                    <EyeOff size={28} strokeWidth={2.6} aria-hidden="true" />
                    <b className="max-w-full truncate">{mateName}'s half</b>
                    <span className="text-[14px]">{game.blind[mateRole].ready ? "Ready to reveal!" : `${theirs} of ${mateTotal} painted`}</span>
                  </span>
                </button>
              </>
            )}

            {/* Your partner's brush and taps */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
              {ripples.map((r) => (
                <span
                  key={r.id}
                  className="cw-ripple"
                  style={{ left: `${(r.at[0] / W) * 100}%`, top: `${(r.at[1] / H) * 100}%`, borderColor: COLORS[r.by].strong }}
                />
              ))}
              {cursor && playing && (
                <div className="cw-cursor" style={{ left: `${(cursor.x / W) * 100}%`, top: `${(cursor.y / H) * 100}%` }}>
                  <svg viewBox="0 0 34 40" width="34" height="40" style={{ transform: cursor.down ? "scale(.82)" : "none" }}>
                    <path d="M2 2C11 2 16 8 14 15C8 19 3 13 2 2Z" fill={cursor.color} stroke={INK} strokeWidth="2.2" strokeLinejoin="round" />
                    <path
                      d="M14 15L18 12L31 32C33 36 28 39 25 35L11 17Z"
                      fill={COLORS[mateRole].strong}
                      stroke={INK}
                      strokeWidth="2.2"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span className="cw-tag" style={{ background: COLORS[mateRole].strong, ...(cursor.x > 300 ? { right: 4 } : { left: 28 }) }}>
                    {mateName}
                  </span>
                </div>
              )}
            </div>
          </ZoomSheet>

          {/* What to do next */}
          <div className="mx-auto mt-2 flex max-w-[620px] flex-wrap items-center justify-center gap-2 text-center">
            {currentScreen === "REVEAL" ? (
              <>
                {mode !== "blind" && (
                  <p className="m-0 w-full font-bold">
                    {alone
                      ? `All done! You colored all ${total} spots.`
                      : mode === "split"
                        ? "Two halves, one picture."
                        : `Finished together! You painted ${yours}, ${mateName} painted ${theirs}.`}{" "}
                  </p>
                )}
                {kept && (
                  <button
                    type="button"
                    onClick={() => setGallery(true)}
                    className="cw-press inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 text-[15px]"
                  >
                    <Images size={20} strokeWidth={2.4} aria-hidden="true" />
                    {kept === "full" ? (
                      "Your gallery is full. Remove a few to add more."
                    ) : (
                      <span>
                        Added to <b className="underline underline-offset-4">Our Gallery</b>
                      </span>
                    )}
                  </button>
                )}
                {isLeader && (
                  <>
                    <button type="button" onClick={() => send("startGame")} className={`${BTN} bg-[#ffcfba] !px-4`}>
                      <RotateCcw size={18} aria-hidden="true" /> Color it again
                    </button>
                    {!alone && (
                      <button type="button" onClick={() => goTo("CANVAS_SELECTION")} className={`${BTN} bg-[#ffcfba] !px-4`}>
                        New canvas
                      </button>
                    )}
                  </>
                )}
              </>
            ) : (
              <>
                <p className="m-0 w-full text-[15px] leading-snug" aria-live="polite">
                  {helper}
                </p>
                {iAmReady ? (
                  <button type="button" onClick={() => send("keepPainting")} className={`${BTN} bg-[#ffcfba] !px-5`}>
                    Keep painting
                  </button>
                ) : (
                  <>
                    {secret && (
                      <button
                        type="button"
                        disabled={yours < NEED}
                        onClick={() => send("revealReady", { canvas: blindFills })}
                        className={`${BTN} flex-1 bg-[#3a1c3c] text-white`}
                      >
                        <Eye size={19} aria-hidden="true" /> Reveal!
                      </button>
                    )}
                    <button type="button" onClick={finishMyPart} disabled={yours >= myTotal} className={`${BTN} flex-1 bg-[#ffcfba]`}>
                      <Wand2 size={18} aria-hidden="true" /> Fill the rest
                    </button>
                    {(mode !== "live" || isLeader) && (
                      <button
                        type="button"
                        onClick={clearPage}
                        aria-label={confirmClear ? "Tap again to clear" : mode === "split" ? "Clear my half" : "Clear the page"}
                        className={confirmClear ? `${BTN} bg-[#c9346b] text-white` : `${ICON_BTN} bg-[#ffcfba]`}
                      >
                        {confirmClear ? "Clear it?" : <RotateCcw size={19} />}
                      </button>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </section>

        {/* Colors and brushes */}
        <aside
          className="cw-tray sticky min-w-0 z-10 -mx-3 border-t-[3px] border-[#3a1c3c] bg-[#fffdfa] px-3 pb-1.5 pt-1 sm:-mx-5 sm:px-5 lg:static lg:mx-0 lg:border-[3px] lg:p-4"
          aria-label="Colors and brushes"
        >
          <div className={`items-center justify-between gap-2 ${currentScreen === "REVEAL" ? "flex" : "hidden lg:flex"}`}>
            {currentScreen === "REVEAL" ? (
              <span className="cw-display text-[20px]">{alone ? "Keep it forever" : "Reactions"}</span>
            ) : (
              <button
                type="button"
                aria-label={`Palette: ${PALETTES[paletteIdx].name}. Change it`}
                aria-haspopup="dialog"
                onClick={() => setChoosing(true)}
                className={`cw-display cw-press flex min-h-[44px] min-w-0 items-center gap-0.5 text-left ${alone ? "text-[20px]" : "text-[15.5px] min-[380px]:text-[16.5px] sm:text-[20px]"}`}
              >
                <span className="truncate">{alone ? PALETTES[paletteIdx].name : PALETTES[paletteIdx].name}</span>
                <ChevronDown size={19} strokeWidth={3} className="flex-none" aria-hidden="true" />
              </button>
            )}
            <div className={alone ? "hidden" : "flex"}>{reactions("w-[38px] min-[380px]:w-10")}</div>
          </div>

          {currentScreen === "REVEAL" && (
            <div className="mt-1 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!modeDone || apart || saving}
                onClick={saveJpg}
                className={`${BIG_BTN} !bg-[#ffe08a] whitespace-nowrap !px-1 !text-[15.5px] !text-[#3a1c3c]`}
              >
                {saving ? "Saving..." : "Save to Phone"}
              </button>
              <button type="button" disabled={!isLeader} onClick={() => goTo("LOBBY_SETUP")} className={`${BIG_BTN} truncate !px-1 !text-[15.5px]`}>
                {alone ? "New Canvas" : isLeader ? "Pick New Game" : `${mateName} picks next`}
              </button>
            </div>
          )}
          {currentScreen !== "REVEAL" && (
            <>
              {reacting && <div className="flex lg:hidden">{reactions("flex-1", () => setReacting(false))}</div>}
              <div className={`items-center gap-1 lg:flex ${reacting ? "hidden" : "flex"}`}>
                <button
                  type="button"
                  aria-label={`Palette: ${PALETTES[paletteIdx].name}. Change it`}
                  aria-haspopup="dialog"
                  onClick={() => setChoosing(true)}
                  className="cw-press grid h-11 w-10 flex-none place-items-center lg:hidden"
                >
                  <PaletteIcon size={26} strokeWidth={2.4} aria-hidden="true" />
                </button>
                <div
                  key={paletteIdx}
                  className="cw-scroll -mr-3 flex min-w-0 flex-1 gap-1 overflow-x-auto border-l-2 border-[#3a1c3c26] pl-1 pr-3 lg:mr-0 lg:flex-wrap lg:gap-2 lg:border-0 lg:px-0 lg:py-1"
                >
                  {swatches.map((c, i) => {
                    const on = !erasing && color === c;
                    return (
                      <button
                        key={`${c}-${i}`}
                        type="button"
                        aria-label={`Color ${c}`}
                        aria-pressed={on}
                        onClick={() => {
                          setColor(c);
                          setErasing(false);
                        }}
                        className="cw-press relative h-11 w-11 flex-none"
                      >
                        <svg viewBox="0 0 44 44" className="h-full w-full" aria-hidden="true">
                          <path d={blob(22, 22, on ? 20 : 16.5, on ? 20 : 16.5, i + 1)} fill={c} stroke={INK} strokeWidth={on ? 3.4 : 2} />
                        </svg>
                        {on && <Check size={20} strokeWidth={3.5} className="absolute inset-0 m-auto" aria-hidden="true" />}
                      </button>
                    );
                  })}
                  <label
                    className="cw-press relative grid h-11 w-11 flex-none cursor-pointer place-items-center rounded-full border-[2.5px] border-dashed border-[#3a1c3c]"
                    title="Mix your own color"
                  >
                    <Plus size={20} aria-hidden="true" />
                    <input
                      id="custom-color"
                      type="color"
                      aria-label="Mix your own color"
                      value={color}
                      onChange={(e) => {
                        setColor(e.target.value);
                        setErasing(false);
                      }}
                      onBlur={keepCustom}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </label>
                </div>
              </div>

              <div className="mt-0.5 flex gap-0.5 lg:mt-3 lg:grid lg:grid-cols-3 lg:gap-2">
                {BRUSHES.map((b) => {
                  const on = !erasing && brush === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setBrush(b.id);
                        setErasing(false);
                      }}
                      className={`grid min-h-[44px] min-w-0 flex-1 place-items-center rounded-xl py-0.5 text-[12px] leading-none lg:min-h-[52px] lg:py-1 lg:text-[13px] ${on ? "bg-[#ffc7b3] font-bold" : ""}`}
                    >
                      <BrushSample brush={b.id} color={color} />
                      {b.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  aria-pressed={erasing}
                  onClick={() => setErasing(!erasing)}
                  className={`grid min-h-[44px] min-w-0 flex-1 place-items-center rounded-xl py-0.5 text-[12px] leading-none lg:min-h-[52px] lg:py-1 lg:text-[13px] ${erasing ? "bg-[#ffc7b3] font-bold" : ""}`}
                >
                  <Eraser size={24} aria-hidden="true" />
                  Eraser
                </button>
                <button
                  type="button"
                  onClick={undo}
                  disabled={!history.length || iAmReady}
                  className="grid min-h-[44px] min-w-0 flex-1 place-items-center rounded-xl py-0.5 text-[12px] leading-none lg:min-h-[52px] lg:py-1 lg:text-[13px] disabled:opacity-40"
                >
                  <Undo2 size={24} aria-hidden="true" />
                  Undo
                </button>
                {!alone && (
                  <button
                    type="button"
                    aria-expanded={reacting}
                    onClick={() => setReacting(!reacting)}
                    className={`grid min-h-[44px] min-w-0 flex-1 place-items-center rounded-xl py-0.5 text-[12px] leading-none lg:hidden ${reacting ? "bg-[#ffc7b3] font-bold" : ""}`}
                  >
                    <SmilePlus size={24} aria-hidden="true" />
                    React
                  </button>
                )}
              </div>
            </>
          )}
        </aside>
      </main>
    </div>,
  );
}

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Gluten:wght@600&family=Mali:wght@500;700&display=swap');
.cw { font-family: 'Mali', 'Comic Sans MS', ui-rounded, sans-serif; font-weight: 500; color-scheme: light; overflow-x: clip; }
.cw-display { font-family: 'Gluten', 'Mali', ui-rounded, cursive; font-weight: 600; }
.cw-wobble { border-radius: 18px 26px 16px 24px / 24px 16px 26px 18px; }
.cw button:focus-visible, .cw select:focus-visible, .cw label:focus-within { outline: 3px solid ${FOCUS}; outline-offset: 2px; }
.cw-region { cursor: pointer; outline: none; -webkit-tap-highlight-color: transparent; }
.cw-region:focus-visible { stroke: ${FOCUS}; stroke-width: 5; }
@media (hover: hover) { .cw-region:hover { stroke-width: 4; } }
.cw-half { transition: transform 1.3s cubic-bezier(.6, 0, .25, 1.12); }
.cw-grow { transition: width .3s; }
.cw-press { transition: transform .12s; }
.cw-press:active { transform: scale(.86); }
.cw-scroll { scrollbar-width: none; }
.cw-scroll::-webkit-scrollbar { display: none; }
.cw-cursor { position: absolute; width: 0; height: 0; transform: scale(var(--unzoom, 1)); transition: left .15s linear, top .15s linear; }
.cw-cursor svg { position: absolute; transform-origin: 0 0; transition: transform .12s; }
.cw-tag { position: absolute; top: 34px; white-space: nowrap; border-radius: 99px; padding: 0 8px; color: #fff; font-weight: 700; font-size: 13px; }
.cw-ripple { position: absolute; width: 56px; height: 56px; margin: -28px; border: 4px solid; border-radius: 50%; animation: cw-ripple .55s ease-out both; }
.cw-float { position: absolute; bottom: 10px; display: grid; place-items: center; width: 50px; height: 50px; font-size: 26px; background: ${PAPER}; border: 3px solid; border-radius: 50%; animation: cw-float 1.9s ease-out both; }
.cw-sheet { overflow: clip; }
.cw-bar, .cw-tray { bottom: 48px; }
.cw-alone .cw-bar, .cw-alone .cw-tray { bottom: 0; }
.cw-save { -webkit-touch-callout: default; user-select: auto; }
.cw-glass { border-radius: 24px; border: 2.5px solid ${INK}; background: rgba(255, 253, 250, .58); -webkit-backdrop-filter: blur(7px) saturate(1.4); backdrop-filter: blur(7px) saturate(1.4); box-shadow: inset 0 1.5px 0 rgba(255, 255, 255, .9), 0 8px 22px rgba(58, 28, 60, .2); }
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) { .cw-glass { background: ${PAPER}; } }
.cw-pick { width: clamp(150px, calc((100svh - 420px) * .95), 360px); }
.cw-hello { width: clamp(72px, calc((100svh - 508px) * .95), 190px); }
.cw-hello:has(~ div .cw-back) { width: clamp(72px, calc((100svh - 564px) * .95), 190px); }
.cw-bubble { border-radius: 16px 20px 14px 18px; }
.cw-screen { animation: cw-screen .3s ease-out both; }
.cw-card { border-radius: 24px 30px 22px 28px / 28px 22px 30px 24px; transition: transform .15s; }
.cw-card:active { transform: scale(.97); }
.cw-pop { animation: cw-pop .4s cubic-bezier(.3, 1.6, .5, 1) both; }
@keyframes cw-ripple { from { transform: scale(.2); } to { transform: scale(1.2); opacity: 0; } }
@keyframes cw-float { 0% { transform: translateY(20px) scale(.4); opacity: 0; } 15% { transform: translateY(0) scale(1.1); opacity: 1; } 70% { opacity: 1; } 100% { transform: translateY(-230px) rotate(10deg); opacity: 0; } }
@keyframes cw-screen { from { opacity: 0; } }
@keyframes cw-pop { from { transform: scale(.85); opacity: 0; } }
@media (min-width: 1024px) {
  .cw-sheet { max-width: max(420px, calc((100vh - 300px) * .952)); }
  .cw-tray { border-radius: 18px 26px 16px 24px / 24px 16px 26px 18px; }
}
@media (prefers-reduced-motion: reduce) {
  .cw *, .cw *::before { animation-duration: .01ms !important; transition: none !important; }
  .cw-float { animation: none !important; }
}
`;
