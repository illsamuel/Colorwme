/* ------------------------------------------------------------------ *
 *  Colorwme server: rooms for two players, synced with Socket.io.
 *  It also serves the built app (the dist folder), so one deploy is enough.
 *
 *  Rooms live in memory. Restarting the server ends every lobby.
 *  Settings (all optional, as environment variables):
 *    PORT        port to listen on (default 3001; Render sets this itself)
 *    CLIENT_URL  only if the app is hosted somewhere else, e.g. on Vercel
 * ------------------------------------------------------------------ */

import { randomInt, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import express from "express";
import { Server } from "socket.io";

const PORT = Number(process.env.PORT) || 3001;
const CLIENT_URL = process.env.CLIENT_URL?.split(",").map((u) => u.trim().replace(/\/$/, ""));
const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), "dist");

const app = express();
app.set("trust proxy", 1);
app.get("/health", (_req, res) => res.send("ok"));

// The drawings make the app's code file large, so send it compressed: about a third of the size.
// Each file is compressed once and kept. The names change with every build, so phones can keep them too.
const squeeze = promisify(gzip);
const squeezed = new Map();
app.get("/assets/:file", async (req, res, next) => {
  const { file } = req.params;
  if (!/^[\w-]+\.(js|css)$/.test(file) || !req.acceptsEncodings("gzip")) return next();
  try {
    if (!squeezed.has(file)) squeezed.set(file, await squeeze(await readFile(path.join(DIST, "assets", file))));
    res.set({ "Content-Encoding": "gzip", Vary: "Accept-Encoding", "Cache-Control": "public, max-age=31536000, immutable" });
    res.type(path.extname(file)).send(squeezed.get(file));
  } catch {
    next();
  }
});
app.use(express.static(DIST));

const http = createServer(app);
const io = new Server(http, {
  maxHttpBufferSize: 64 * 1024,
  ...(CLIENT_URL ? { cors: { origin: CLIENT_URL } } : {}),
});

/* ---------- Checking what players send ---------- */

const MODES = ["blind", "split", "live"];
const isSecret = (mode) => mode === "blind" || mode === "split"; // painted privately until both tap Reveal
const BRUSHES = ["solid", "crayon", "dots", "hearts"];
const EMOJI = ["🔥", "🥰", "❤️", "👀", "💩"];
const AVATARS = ["🐹", "💩", "👽", "🦝", "🐰", "🐱"];
const HOUR = 60 * 60 * 1000;

const cleanText = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const isSheet = (v) => typeof v === "string" && /^[a-z0-9-]{1,40}$/.test(v);
const isKey = (v) => /^[a-z0-9-]{1,60}(\|left|\|right)?$/.test(v);
const other = (role) => (role === "leader" ? "guest" : "leader");

// Keeps only well-formed fills. A null fill means "erase this shape".
function cleanFills(input, by) {
  const out = {};
  if (!input || typeof input !== "object") return out;
  for (const [key, f] of Object.entries(input).slice(0, 400)) {
    if (!isKey(key)) continue;
    if (f === null) out[key] = null;
    else if (f && typeof f.color === "string" && /^#[0-9a-f]{6}$/i.test(f.color) && BRUSHES.includes(f.brush)) {
      out[key] = { color: f.color.toLowerCase(), brush: f.brush, by: f.by === "leader" || f.by === "guest" ? f.by : by };
    }
  }
  return out;
}

/* ---------- Rooms ---------- */

const rooms = new Map(); // code -> room

function newCode() {
  for (let i = 0; i < 200; i++) {
    const code = String(randomInt(1000, 10000));
    if (!rooms.has(code)) return code;
  }
  return null;
}

const newPlayer = ({ name, avatar } = {}, fallback) => ({
  token: randomUUID(), // proves the seat is theirs when a phone reconnects
  name: cleanText(name, 16) || fallback,
  avatar: AVATARS.includes(avatar) ? avatar : AVATARS[0],
  socketId: null,
});
const freshBlind = () => ({ leader: { count: 0, canvas: null }, guest: { count: 0, canvas: null } });

function createRoom(player) {
  const code = newCode();
  if (!code) return null;
  const room = {
    code,
    players: { leader: player, guest: null },
    messages: [],
    screen: "LOBBY_SETUP",
    mode: null,
    canvas: null,
    vote: null, // the sheet the guest likes
    pages: {}, // "mode:canvas" -> fills, for Co-Op Brawl
    finished: null, // the finished page, wiped when you move on
    round: 1, // goes up after each finished game
    blind: freshBlind(),
    reveal: null, // both secret canvases, only once both are ready
    ratings: { leader: 0, guest: 0 }, // hearts each player GAVE
    touched: Date.now(),
  };
  rooms.set(code, room);
  return room;
}

const pageKey = (room) => `${room.mode}:${room.canvas}`;
const page = (room) => (room.mode && room.canvas ? (room.pages[pageKey(room)] ??= {}) : {});

// What both phones may see. A secret canvas is never included before the reveal.
function snapshot(room) {
  const seat = (p) => p && { name: p.name, avatar: p.avatar, connected: Boolean(p.socketId) };
  const progress = Object.create(null);
  for (const [key, fills] of Object.entries(room.pages)) {
    const [mode, canvas] = key.split(":");
    const count = Object.keys(fills).length;
    if (count && key !== room.finished) (progress[canvas] ??= {})[mode] = count;
  }
  return {
    code: room.code,
    players: { leader: seat(room.players.leader), guest: seat(room.players.guest) },
    messages: room.messages,
    screen: room.screen,
    mode: room.mode,
    canvas: room.canvas,
    vote: room.vote,
    fills: isSecret(room.mode) ? {} : page(room),
    blind: {
      leader: { count: room.blind.leader.count, ready: Boolean(room.blind.leader.canvas) },
      guest: { count: room.blind.guest.count, ready: Boolean(room.blind.guest.canvas) },
    },
    reveal: room.reveal,
    ratings: room.ratings,
    round: room.round,
    progress,
  };
}

const sync = (room) => io.to(room.code).emit("STATE", snapshot(room));

function say(room, sender, text) {
  const message = { id: randomUUID(), sender, text, timestamp: Date.now() };
  room.messages = [...room.messages, message].slice(-100);
  io.to(room.code).emit("CHAT", message);
}

function finish(room) {
  room.finished = pageKey(room);
  room.screen = "REVEAL";
}

// Leaving a finished game: wipe its page so it can be colored again
function clearFinished(room) {
  if (!room.finished) return;
  delete room.pages[room.finished];
  room.finished = null;
  room.round += 1;
}

function clearBlind(room) {
  room.blind = freshBlind();
  room.reveal = null;
  room.ratings = { leader: 0, guest: 0 };
}

// Forget rooms nobody has been in for 2 hours
setInterval(
  () => {
    for (const [code, room] of rooms) {
      const empty = !room.players.leader.socketId && !room.players.guest?.socketId;
      if (empty && Date.now() - room.touched > 2 * HOUR) rooms.delete(code);
    }
  },
  10 * 60 * 1000,
).unref();

/* ---------- Slowing down anyone guessing room codes ---------- */

const tries = new Map(); // ip -> { count, since }
function tooManyTries(ip) {
  const now = Date.now();
  if (tries.size > 5000) tries.clear();
  const t = tries.get(ip);
  if (!t || now - t.since > 60_000) {
    tries.set(ip, { count: 1, since: now });
    return false;
  }
  t.count += 1;
  return t.count > 15;
}

/* ---------- Connections ---------- */

io.on("connection", (socket) => {
  const ip = String(socket.handshake.headers["x-forwarded-for"] || socket.handshake.address)
    .split(",")
    .pop()
    .trim();
  let room = null;
  let role = null;

  const sit = (r, as) => {
    const player = r.players[as];
    const old = player.socketId && player.socketId !== socket.id && io.sockets.sockets.get(player.socketId);
    room = r;
    role = as;
    player.socketId = socket.id;
    r.touched = Date.now();
    socket.join(r.code);
    if (old) {
      old.emit("ROOM_GONE", { reason: "This lobby was opened in another tab.", moved: true });
      old.disconnect(true);
    }
  };
  const stand = () => {
    if (room) socket.leave(room.code);
    room = null;
    role = null;
  };

  // A phone that reconnects sends its seat with the connection itself
  const { code, token } = socket.handshake.auth || {};
  if (code && token) {
    const r = rooms.get(String(code));
    const as = r && ["leader", "guest"].find((x) => r.players[x]?.token === token);
    if (as) {
      sit(r, as);
      sync(r);
    } else {
      socket.emit("ROOM_GONE", { reason: "That lobby has ended. Start a new one!" });
    }
  }

  // Every event: ignore floods, and ignore players without a seat
  let budget = 80;
  const refill = setInterval(() => (budget = 80), 1000);
  const on = (event, handler, { leaderOnly = false, open = false } = {}) =>
    socket.on(event, (data, ack) => {
      const reply = typeof data === "function" ? data : typeof ack === "function" ? ack : () => {};
      if (--budget < 0) return;
      if (!open && (!room || rooms.get(room.code) !== room)) return;
      if (leaderOnly && role !== "leader") return;
      if (room) room.touched = Date.now();
      handler(data && typeof data === "object" ? data : {}, reply);
    });

  /* ----- Rooms ----- */
  on(
    "createRoom",
    (data, reply) => {
      if (room && rooms.get(room.code) !== room) stand(); // the old lobby was closed
      if (room) return reply({ error: "You're already in a lobby." });
      if (tooManyTries(ip)) return reply({ error: "Too many tries. Wait a minute." });
      const player = newPlayer(data, "Leader");
      const r = createRoom(player);
      if (!r) return reply({ error: "The server is full. Try again soon." });
      sit(r, "leader");
      say(r, "system", `${player.name} created Lobby #${r.code}`);
      reply({ code: r.code, token: player.token, role });
      sync(r);
    },
    { open: true },
  );

  on(
    "joinRoom",
    (data, reply) => {
      if (room && rooms.get(room.code) !== room) stand(); // the old lobby was closed
      if (room) return reply({ error: "You're already in a lobby." });
      if (tooManyTries(ip)) return reply({ error: "Too many tries. Wait a minute." });
      const r = rooms.get(String(data.code));
      if (!r) return reply({ error: "No lobby with that code. Check it with your partner." });
      if (r.players.guest?.socketId) return reply({ error: "That lobby already has two players." });
      const player = newPlayer(data, "Partner");
      r.players.guest = player;
      sit(r, "guest");
      io.to(r.code).emit("PLAYER_JOINED", { role, name: player.name, avatar: player.avatar });
      say(r, "system", `${player.name} joined!`);
      reply({ code: r.code, token: player.token, role });
      sync(r);
    },
    { open: true },
  );

  on("leaveRoom", (_data, reply) => {
    const r = room;
    if (role === "leader") {
      socket.to(r.code).emit("ROOM_GONE", { reason: `${r.players.leader.name} closed the lobby.` });
      stand();
      io.in(r.code).socketsLeave(r.code);
      rooms.delete(r.code);
    } else {
      const { name } = r.players.guest;
      stand();
      r.players.guest = null;
      r.vote = null;
      clearFinished(r);
      clearBlind(r);
      r.screen = "LOBBY_SETUP";
      io.to(r.code).emit("PLAYER_LEFT", { name });
      say(r, "system", `${name} left the lobby`);
      sync(r);
    }
    reply({ ok: true });
  });

  /* ----- Chat ----- */
  on("chat", ({ text }) => {
    const clean = cleanText(text, 200);
    if (clean) say(room, role, clean);
  });
  on("typing", () => socket.to(room.code).volatile.emit("TYPING"));
  on("react", ({ emoji }) => {
    if (EMOJI.includes(emoji)) io.to(room.code).emit("REACTION", { emoji, by: role });
  });

  /* ----- Leader: moving both players between screens ----- */
  on(
    "goTo",
    ({ screen }) => {
      if (!["LOBBY_SETUP", "MODE_SELECTION", "CANVAS_SELECTION"].includes(screen)) return;
      if (screen !== "LOBBY_SETUP" && !room.players.guest) return;
      if (screen === "CANVAS_SELECTION" && !room.mode) return;
      const wasFinished = Boolean(room.finished);
      clearFinished(room);
      clearBlind(room);
      if (wasFinished) {
        room.canvas = null;
        room.vote = null;
        if (screen === "LOBBY_SETUP") room.mode = null;
        io.to(room.code).emit("GAME_RESET");
      }
      room.screen = screen;
      sync(room);
    },
    { leaderOnly: true },
  );

  on(
    "pickMode",
    ({ mode }) => {
      if (!MODES.includes(mode) || room.screen !== "MODE_SELECTION" || room.mode === mode) return;
      room.mode = mode;
      io.to(room.code).emit("MODE_PICKED", { mode });
      sync(room);
    },
    { leaderOnly: true },
  );

  on(
    "pickCanvas",
    ({ canvas }) => {
      if (room.screen !== "CANVAS_SELECTION" || (canvas !== null && !isSheet(canvas))) return;
      room.canvas = canvas;
      io.to(room.code).emit("CANVAS_PICKED", { canvas });
      sync(room);
    },
    { leaderOnly: true },
  );

  on("vote", ({ canvas }) => {
    if (role !== "guest" || room.screen !== "CANVAS_SELECTION" || (canvas !== null && !isSheet(canvas))) return;
    room.vote = canvas;
    sync(room);
  });

  // START COLORING, and also "Color it again" after a finished game
  on(
    "startGame",
    () => {
      if (!room.mode || !room.canvas || !room.players.guest || !["CANVAS_SELECTION", "REVEAL"].includes(room.screen)) return;
      clearFinished(room);
      clearBlind(room);
      room.screen = "GAMEPLAY";
      io.to(room.code).emit("GAME_STARTED", { mode: room.mode, canvas: room.canvas });
      sync(room);
    },
    { leaderOnly: true },
  );

  /* ----- Coloring: Co-Op Brawl ----- */
  on("fill", ({ fills, n }) => {
    if (room.screen !== "GAMEPLAY" || isSecret(room.mode)) return;
    const changes = cleanFills(fills, role);
    const current = page(room);
    for (const key of Object.keys(changes)) {
      if (key.includes("|") || (!(key in current) && Object.keys(current).length >= 400)) {
        delete changes[key];
        continue;
      }
      if (changes[key]) {
        current[key] = changes[key];
      } else delete current[key];
    }
    if (Object.keys(changes).length) io.to(room.code).emit("FILL", { fills: changes, by: role, n: Number(n) || 0 });
  });

  on("cursor", ({ x, y, color, down }) => {
    if (room.screen !== "GAMEPLAY" || isSecret(room.mode)) return;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !/^#[0-9a-f]{6}$/i.test(color)) return;
    socket.to(room.code).volatile.emit("CURSOR", { x, y, color, down: Boolean(down) });
  });

  on("finish", () => {
    if (room.screen !== "GAMEPLAY" || isSecret(room.mode) || !Object.keys(page(room)).length) return;
    finish(room);
    io.to(room.code).emit("FINISHED", { mode: room.mode });
    sync(room);
  });

  /* ----- Blind Duet and Split Canvas: each phone keeps its own painting until both tap Reveal ----- */
  on("blindProgress", ({ count }) => {
    if (room.screen !== "GAMEPLAY" || !isSecret(room.mode) || !Number.isInteger(count)) return;
    room.blind[role].count = Math.max(0, Math.min(400, count));
    sync(room);
  });

  on("revealReady", ({ canvas }) => {
    if (room.screen !== "GAMEPLAY" || !isSecret(room.mode)) return;
    const fills = cleanFills(canvas, role);
    for (const key of Object.keys(fills)) {
      // In Split Canvas, the leader owns the left half and the partner the right
      const mine = room.mode === "split" ? key.endsWith(role === "leader" ? "|left" : "|right") : !key.includes("|");
      if (!fills[key] || !mine) delete fills[key];
      else fills[key].by = role;
    }
    if (!Object.keys(fills).length) return;
    room.blind[role] = { count: Object.keys(fills).length, canvas: fills };
    const mate = room.blind[other(role)].canvas;
    if (mate) {
      room.reveal = { leader: room.blind.leader.canvas, guest: room.blind.guest.canvas };
      finish(room);
      io.to(room.code).emit("REVEAL_BOTH", { canvases: room.reveal });
    }
    sync(room);
  });

  on("keepPainting", () => {
    if (room.screen !== "GAMEPLAY" || !isSecret(room.mode)) return;
    room.blind[role].canvas = null;
    sync(room);
  });

  on("rate", ({ hearts }) => {
    if (room.screen !== "REVEAL" || !Number.isInteger(hearts) || hearts < 1 || hearts > 5) return;
    room.ratings = { ...room.ratings, [role]: hearts };
    sync(room);
  });

  /* ----- Phone locked, lost signal or closed ----- */
  socket.on("disconnect", () => {
    clearInterval(refill);
    if (!room) return;
    const player = room.players[role];
    if (player?.socketId !== socket.id) return; // already back on a newer connection
    player.socketId = null;
    room.touched = Date.now();
    sync(room);
  });
});

/* ---------- Start ---------- */

http.listen(PORT, () => {
  console.log(`\n  Colorwme is running\n\n  On this computer:   http://localhost:${PORT}`);
  if (!process.env.RENDER) {
    const lan = Object.values(networkInterfaces())
      .flat()
      .filter((n) => n && n.family === "IPv4" && !n.internal);
    for (const n of lan) console.log(`  On the same Wi-Fi:  http://${n.address}:${PORT}`);
  }
  console.log("");
});
