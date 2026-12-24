'use strict';
// H O N S E server. No dependencies: run with `node server.js`.

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { HONSE_ITEMS: ITEMS } = require('./public/items.js');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_FILE = path.join(__dirname, 'data.json');
const START_CARROTS = 15;
const MAX_NAME = 20;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

// ---------- saving ----------

let db = { players: {}, honses: {} };

function loadDb() {
  let text;
  try {
    text = fs.readFileSync(DATA_FILE, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    return; // first run
  }
  try {
    db = Object.assign(db, JSON.parse(text));
  } catch (e) {
    // Keep the broken file instead of overwriting it on the next save.
    const keep = DATA_FILE.replace(/\.json$/, `.broken-${Date.now()}.json`);
    fs.renameSync(DATA_FILE, keep);
    console.error(`data.json could not be read, moved it to ${path.basename(keep)}`);
  }
}

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const tmp = DATA_FILE + '.tmp';
    fs.writeFile(tmp, JSON.stringify(db, null, 1), (err) => {
      if (err) return console.error('Save failed:', err.message);
      fs.rename(tmp, DATA_FILE, (err2) => err2 && console.error('Save failed:', err2.message));
    });
  }, 250);
}

// ---------- helpers ----------

const newId = () => crypto.randomBytes(6).toString('hex');
const newToken = () => crypto.randomBytes(18).toString('hex');
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1)); // inclusive
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

// ---------- honses ----------

const STATS = ['fast', 'hit', 'horse', 'pretty', 'winning', 'shoe'];
const SHOP_HONSES = 5;
const HONSE_PRICE_MIN = -1;
const HONSE_PRICE_MAX = 20;

// Body shapes. `weight` is how often each shows up in the shop.
const SHAPES = [
  { w: 2, h: 2, label: 'Smol', weight: 3 },
  { w: 3, h: 2, label: 'Loaf', weight: 4 },
  { w: 2, h: 3, label: 'Upright Loaf', weight: 3 },
  { w: 3, h: 3, label: 'Square', weight: 5 },
  { w: 4, h: 3, label: 'Wide', weight: 4 },
  { w: 3, h: 4, label: 'Tall', weight: 4 },
  { w: 4, h: 4, label: 'Chonk', weight: 3 },
  { w: 1, h: 5, label: 'Noodle', weight: 2 },
  { w: 5, h: 1, label: 'Long Boi', weight: 2 },
  { w: 2, h: 5, label: 'Tower', weight: 2 },
  { w: 5, h: 2, label: 'Bench', weight: 2 },
  { w: 6, h: 2, label: 'Limo', weight: 1 },
  { w: 1, h: 3, label: 'Stick', weight: 1 },
  { w: 5, h: 5, label: 'Absolute Unit', weight: 1 },
];

const HONSE_COLORS = ['#ff4fa3', '#22d3ee', '#84e11c', '#ff8a1f', '#9b5cff', '#ff3b3b', '#3b6bff', '#ffffff', '#00c48c', '#ffd400'];

const NAME_FIRST = [
  'Sir', 'Lil', 'Big', 'Captain', 'Doctor', 'Lady', 'Turbo', 'Sad', 'Mega', 'Beefy', 'Professor',
  'Baron', 'Tiny', 'Old', 'Sweet', 'Grand', 'Moist', 'Saint', 'Agent', 'DJ', 'Count', 'Wet',
];
const NAME_LAST = [
  'Clompers', 'Haybale', 'Hoofington', 'Neighbors', 'Gallop', 'Stompy', 'Boxy', 'Trotsworth',
  'Squarebutt', 'Honk', 'Mane', 'Carrotface', 'Glue Dodger', 'McHonse', 'Sugarcube', 'Fetlock',
  'Whinny', 'Saddlebags', 'Bucket', 'Corners', 'Brick', 'Oats', 'Nosebag', 'Stablemate',
];

function weightedShape() {
  const total = SHAPES.reduce((s, x) => s + x.weight, 0);
  let r = Math.random() * total;
  for (const s of SHAPES) if ((r -= s.weight) < 0) return s;
  return SHAPES[0];
}

function honseName() {
  return `${pick(NAME_FIRST)} ${pick(NAME_LAST)}`;
}

// A fresh honse for the shop. Not owned by anyone yet.
function rollHonse() {
  const shape = weightedShape();
  const { w, h } = shape;
  const cells = w * h;
  const base = {};
  for (const s of STATS) base[s] = randInt(0, 3);

  // Shape nudges: tall is pretty, long is fast, big hits hard, small is nimble.
  if (h >= w * 1.5) base.pretty += 2;
  if (w >= h * 1.5) base.fast += 2;
  if (cells >= 16) { base.hit += 2; base.horse += 1; }
  if (cells <= 4) { base.shoe += 1; base.fast += 1; }
  for (const s of STATS) base[s] = clamp(base[s], 0, 8);

  // Weird shapes are discounted because lots of items won't fit.
  const weird = w === 1 || h === 1 || Math.max(w, h) / Math.min(w, h) >= 2.5;
  const statSum = STATS.reduce((sum, s) => sum + base[s], 0);
  const price = clamp(
    Math.round(statSum * 0.7 + cells * 0.4 - (weird ? 4 : 0) + rand(-3, 3)),
    HONSE_PRICE_MIN,
    HONSE_PRICE_MAX
  );

  return {
    id: newId(),
    name: honseName(),
    shape: shape.label,
    w,
    h,
    color: pick(HONSE_COLORS),
    base,
    items: [],
    happiness: 0,
    wins: 0,
    races: 0,
    kills: 0,
    earnings: 0,
    price,
  };
}

function fillHonseShop(p) {
  if (!Array.isArray(p.shop)) p.shop = [];
  while (p.shop.length < SHOP_HONSES) p.shop.push(rollHonse());
}

// ---------- items ----------

const SHOP_ITEMS = 4;

function rollItemKey() {
  const keys = Object.keys(ITEMS);
  const total = keys.reduce((s, k) => s + ITEMS[k].weight, 0);
  let r = Math.random() * total;
  for (const k of keys) if ((r -= ITEMS[k].weight) < 0) return k;
  return keys[0];
}

// Each player has their own 4-item shop. Entries get an id so two of the
// same item can sit in the shop at once.
function rollItemShop(p) {
  p.itemShop = [];
  for (let i = 0; i < SHOP_ITEMS; i++) p.itemShop.push({ id: newId(), key: rollItemKey() });
}

// Reshuffle cost follows Fibonacci: 1, 1, 2, 3, 5, 8, ... Resets after each race.
function fib(n) {
  let a = 1, b = 1;
  for (let i = 0; i < n; i++) [a, b] = [b, a + b];
  return a;
}

const reshuffleCost = (p) => fib(p.reshuffles || 0);

// ---------- players ----------

function cleanName(raw) {
  return String(raw || '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME);
}

function nameTaken(name, exceptId) {
  const n = name.toLowerCase();
  return Object.values(db.players).some((p) => p.id !== exceptId && p.name.toLowerCase() === n);
}

function byToken(token) {
  if (!token) return null;
  return Object.values(db.players).find((p) => p.token === token) || null;
}

// What the phone is allowed to see about its own player (never the token).
// Honses live in db.honses; a player keeps a list of their ids.
function publicMe(p) {
  return {
    id: p.id,
    name: p.name,
    carrots: p.carrots,
    honses: p.honses.map((id) => db.honses[id]).filter(Boolean),
    shop: p.shop,
    itemShop: p.itemShop,
    reshuffleCost: reshuffleCost(p),
    inventory: p.inventory,
    friends: p.friends,
    createdAt: p.createdAt,
  };
}

function makePlayer(name, token, id) {
  const p = {
    id: id || newId(),
    token: token || newToken(),
    name,
    carrots: START_CARROTS,
    honses: [],
    shop: [],
    itemShop: [],
    reshuffles: 0,
    inventory: [], // item keys
    friends: [],
    createdAt: Date.now(),
  };
  fillHonseShop(p);
  rollItemShop(p);
  return p;
}

// Put a honse into a player's stable.
function giveHonse(p, honse) {
  honse.ownerId = p.id;
  honse.ownerName = p.name;
  honse.status = 'stable';
  db.honses[honse.id] = honse;
  if (!p.honses.includes(honse.id)) p.honses.push(honse.id);
}

// Sanity-check a honse that came from a phone's cached copy.
function honseFromBackup(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') return null;
  const w = clamp(Math.round(raw.w) || 1, 1, 8);
  const h = clamp(Math.round(raw.h) || 1, 1, 8);
  const base = {};
  for (const s of STATS) base[s] = clamp(Math.round(raw.base && raw.base[s]) || 0, 0, 20);
  const num = (v) => (Number.isFinite(v) ? Math.round(v) : 0);
  return {
    id: raw.id,
    name: cleanName(raw.name) || honseName(),
    shape: cleanName(raw.shape) || `${w}x${h}`,
    w,
    h,
    color: /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : pick(HONSE_COLORS),
    base,
    items: Array.isArray(raw.items) ? raw.items : [],
    happiness: clamp(num(raw.happiness), 0, 100),
    wins: num(raw.wins),
    races: num(raw.races),
    kills: num(raw.kills),
    earnings: num(raw.earnings),
    price: num(raw.price),
  };
}

// ---------- API ----------

const actions = {
  // { name } -> new profile
  create(body) {
    const name = cleanName(body.name);
    if (!name) return { error: 'Type a name first' };
    if (nameTaken(name)) return { error: `"${name}" is taken, pick another name` };
    const p = makePlayer(name);
    db.players[p.id] = p;
    save();
    console.log(`New profile: ${p.name}`);
    return { token: p.token, me: publicMe(p) };
  },

  // { token, backup } -> log back in. If the server lost this profile,
  // rebuild it from the copy the phone cached.
  login(body) {
    const p = byToken(body.token);
    if (p) {
      // Profiles made before the stores existed.
      if (!Array.isArray(p.shop)) {
        fillHonseShop(p);
        save();
      }
      if (!Array.isArray(p.itemShop)) {
        rollItemShop(p);
        p.reshuffles = 0;
        save();
      }
      return { me: publicMe(p) };
    }

    const b = body.backup;
    if (!body.token || !b || typeof b !== 'object') return { error: 'Profile not found', gone: true };

    let name = cleanName(b.name) || 'Honse Fan';
    for (let i = 2; nameTaken(name); i++) name = `${cleanName(b.name).slice(0, MAX_NAME - 3)} ${i}`;
    const id = typeof b.id === 'string' && !db.players[b.id] ? b.id : undefined;
    const r = makePlayer(name, String(body.token), id);
    if (Number.isFinite(b.carrots)) r.carrots = Math.round(b.carrots);
    if (Array.isArray(b.honses)) {
      for (const raw of b.honses) {
        const honse = honseFromBackup(raw);
        // Skip a honse that already lives in someone else's stable.
        if (honse && !db.honses[honse.id]) giveHonse(r, honse);
      }
    }
    if (Array.isArray(b.inventory)) r.inventory = b.inventory.filter((k) => typeof k === 'string' && ITEMS[k]);
    if (Array.isArray(b.friends)) r.friends = b.friends.map(cleanName).filter(Boolean);
    if (Number.isFinite(b.createdAt)) r.createdAt = b.createdAt;
    db.players[r.id] = r;
    save();
    console.log(`Restored profile from phone cache: ${r.name}`);
    return { me: publicMe(r), restored: true };
  },

  // { token, honseId } -> buy a honse from your shop.
  // A negative price pays you carrots for taking it.
  buyHonse(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Log in again', gone: true };
    const i = (p.shop || []).findIndex((x) => x.id === body.honseId);
    if (i < 0) return { error: 'That honse is not for sale anymore' };
    const honse = p.shop[i];
    if (honse.price > 0 && p.carrots < honse.price) {
      return { error: `Not enough carrots: ${honse.name} costs ${honse.price}` };
    }
    p.shop.splice(i, 1);
    p.carrots -= honse.price;
    giveHonse(p, honse);
    save();
    console.log(`${p.name} bought ${honse.name} for ${honse.price}`);
    return { me: publicMe(p), bought: honse.name };
  },

  // { token, shopId } -> buy an item from your item shop into your inventory.
  buyItem(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Log in again', gone: true };
    const i = (p.itemShop || []).findIndex((x) => x.id === body.shopId);
    if (i < 0) return { error: 'That item is not for sale anymore' };
    const item = ITEMS[p.itemShop[i].key];
    if (item.price > 0 && p.carrots < item.price) {
      return { error: `Not enough carrots: ${item.name} costs ${item.price}` };
    }
    p.carrots -= item.price;
    p.inventory.push(p.itemShop[i].key);
    p.itemShop.splice(i, 1);
    save();
    console.log(`${p.name} bought ${item.name} for ${item.price}`);
    return { me: publicMe(p), bought: item.name };
  },

  // { token } -> pay the Fibonacci cost for 4 fresh items.
  reshuffleItems(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Log in again', gone: true };
    const cost = reshuffleCost(p);
    if (p.carrots < cost) return { error: `Reshuffling costs ${cost} carrots` };
    p.carrots -= cost;
    p.reshuffles = (p.reshuffles || 0) + 1;
    rollItemShop(p);
    save();
    return { me: publicMe(p), paid: cost };
  },
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 64 * 1024) {
        reject(new Error('too big'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch {
        reject(new Error('bad json'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

async function handleApi(req, res, action) {
  if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'POST only' });
  const fn = Object.prototype.hasOwnProperty.call(actions, action) ? actions[action] : null;
  if (!fn) return sendJson(res, 404, { ok: false, error: 'Unknown action' });
  let body;
  try {
    body = await readBody(req);
  } catch (e) {
    return sendJson(res, 400, { ok: false, error: 'Bad request' });
  }
  try {
    const out = fn(body) || {};
    sendJson(res, 200, { ok: !out.error, ...out });
  } catch (e) {
    console.error(`Action ${action} failed:`, e);
    sendJson(res, 500, { ok: false, error: 'Server error' });
  }
}

// ---------- static files ----------

function serveStatic(req, res, urlPath) {
  let rel = urlPath === '/' ? '/index.html' : urlPath;
  let file;
  try {
    file = path.normalize(path.join(PUBLIC_DIR, decodeURIComponent(rel)));
  } catch {
    res.writeHead(400);
    return res.end();
  }
  if (!file.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    return res.end();
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('Not found');
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}

// ---------- start ----------

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  }
  return out;
}

loadDb();

const server = http.createServer((req, res) => {
  const urlPath = new URL(req.url, 'http://x').pathname;
  if (urlPath.startsWith('/api/')) return handleApi(req, res, urlPath.slice(5));
  serveStatic(req, res, urlPath);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n  H O N S E is running\n');
  console.log(`  This laptop:  http://localhost:${PORT}`);
  for (const ip of lanAddresses()) console.log(`  Phones:       http://${ip}:${PORT}`);
  console.log(`\n  ${Object.keys(db.players).length} profile(s) loaded from data.json\n`);
});
