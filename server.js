'use strict';
// H O N S E server. No dependencies: run with `node server.js`.

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { HONSE_ITEMS: ITEMS, HONSE_COMBOS: COMBOS } = require('./public/items.js');
const { HONSE_RULES: RULES } = require('./public/rules.js');
const FX = require('./effects.js');
const { startMdns } = require('./mdns.js');

// Port 80 gives phones the shortest address (http://honse.local). If 80 is
// taken or not allowed, fall back to 3000. Set PORT to force one.
const PORTS = process.env.PORT ? [Number(process.env.PORT)] : [80, 3000];
const MDNS_NAME = 'honse.local';
let port = null;
let mdnsUp = false;
const PUBLIC_DIR = path.join(__dirname, 'public');
// HONSE_DATA lets a test run use its own file instead of the real one.
const DATA_FILE = process.env.HONSE_DATA ? path.resolve(process.env.HONSE_DATA) : path.join(__dirname, 'data.json');
const START_CARROTS = 30;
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

let db = { players: {}, honses: {}, offers: [] };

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
  queueBoard(); // whatever changed may have moved the leaderboard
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
  { w: 3, h: 3, label: 'Smol', weight: 3 },
  { w: 4, h: 3, label: 'Loaf', weight: 4 },
  { w: 3, h: 4, label: 'Upright Loaf', weight: 3 },
  { w: 4, h: 4, label: 'Square', weight: 5 },
  { w: 5, h: 4, label: 'Wide', weight: 4 },
  { w: 4, h: 5, label: 'Tall', weight: 4 },
  { w: 5, h: 5, label: 'Chonk', weight: 3 },
  { w: 2, h: 6, label: 'Noodle', weight: 2 },
  { w: 6, h: 2, label: 'Long Boi', weight: 2 },
  { w: 3, h: 6, label: 'Tower', weight: 2 },
  { w: 6, h: 3, label: 'Bench', weight: 2 },
  { w: 7, h: 3, label: 'Limo', weight: 1 },
  { w: 2, h: 4, label: 'Stick', weight: 1 },
  { w: 6, h: 6, label: 'Absolute Unit', weight: 1 },
];

const HONSE_COLORS = ['#ff4fa3', '#22d3ee', '#84e11c', '#ff8a1f', '#9b5cff', '#ff3b3b', '#3b6bff', '#ffffff', '#00c48c', '#ffd400'];

const NAME_FIRST = [
  'Sir', 'Lil', 'Big', 'Captain', 'Doctor', 'Lady', 'Turbo', 'Sad', 'Mega', 'Beefy', 'Professor',
    'Baron', 'Tiny', 'Old', 'Sweet', 'Grand', 'Moist', 'Saint', 'Agent', 'DJ', 'Count', 'Wet', 'Lord', 'Princess', 'Colonel', 'Major', 'General', 'Admiral', 'Chief', 'Master', 'Duke',
    'King', 'Queen', 'Emperor', 'Empress', 'Baroness', 'Viscount', 'Viscountess', 'Marquis', 'Marchioness', 'Earl', 'Countess', 'Archduke', 'Archduchess', 'Prince', 'Princess', 'Sultan', 'Sultana',
    'John', 'Jane', 'Alex', 'Sam', 'Taylor', 'Jordan', 'Casey', 'Morgan', 'Riley', 'Cameron', 'Drew', 'Quinn', 'Avery', 'Parker', 'Reese', 'Rowan', 'Skyler', 'Emery', 'Finley', 'Harper', 'Jesse', 'Sexy',
    'Fluffy', 'Spicy', 'Chonky', 'Bouncy', 'Wobbly', 'Snuggly', 'Fuzzy', 'Squishy', 'Jumpy', 'Silly', 'Goofy', 'Happy', 'Grumpy', 'Sleepy', 'Lazy', 'Crazy', 'Wild', 'Zany', 'Nutty',
];
const NAME_LAST = [
  'Clompers', 'Haybale', 'Hoofington', 'Neighbors', 'Gallop', 'Stompy', 'Boxy', 'Trotsworth',
  'Squarebutt', 'Honk', 'Mane', 'Carrotface', 'Glue Dodger', 'McHonse', 'Sugarcube', 'Fetlock',
    'Whinny', 'Saddlebags', 'Bucket', 'Corners', 'Brick', 'Oats', 'Nosebag', 'Stablemate',
    'Flapjack', 'Pancake', 'Waffles', 'Syrup', 'Butter', 'Jam', 'Toast', 'Biscuit', 'Muffin', 'Croissant',
    'Bellbottoms', 'Featherfoot', 'Snuffleupagus', 'Wobblebottom', 'Fuzzybutt', 'Snickerdoodle', 
    'Atticous', 'Wellington', 'Montgomery', 'Harrington', 'Fitzgerald', 'Abernathy', 'Kingsley', 'Throckmorton',
    'Horse Toucher', 'Haystack', 'Carrot Top', 'Mr. Ed', 'Seabiscuit', 'Secretariat', 'Black Beauty', 'Silver', 'Shadowfax',
    'Kneesocks', 'Whiskers', 'Fluffy', 'Snickers', 'Sprinkles', 'Cupcake', 'Marshmallow', 'Pudding', 'Brownie', 'Cookie',
    'Undeniable', 'Unstoppable', 'Incredible', 'Magnificent', 'Majestic', 'Glorious', 'Fabulous', 'Spectacular', 'Phenomenal', 'Extraordinary',
    'Beautiful', 'Gorgeous', 'Stunning', 'Radiant', 'Dazzling', 'Brilliant', 'Splendid', 'Marvelous', 'Wonderful', 'Fantastic',
    'Lasty', 'Fatty', 'Terrible', 'Leebowhitz', 'McFluffington', 'Oatsworth', 'Carrotmuncher', 'Haybale', 'Snuffleupagus', 'Wobblebottom', 'Fuzzybutt', 'Snickerdoodle',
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
    age: randInt(1, 4),
    price,
  };
}

// Only offered to players in debt: wild shapes, clashing stripes, and the
// shop pays you 0 to 5 carrots to take one.
const CRAZY_SHAPES = [
  { w: 1, h: 6, label: 'Pole' },
  { w: 7, h: 1, label: 'Train' },
  { w: 6, h: 6, label: 'Mega Block' },
  { w: 2, h: 7, label: 'Skyscraper' },
  { w: 1, h: 1, label: 'Speck' },
  { w: 7, h: 3, label: 'Bus' },
];

function rollCrazyHonse() {
  const shape = pick(CRAZY_SHAPES);
  const base = {};
  for (const s of STATS) base[s] = pick([0, 0, 1, 5, 7]);
  const colors = [...HONSE_COLORS].sort(() => Math.random() - 0.5);
  return {
    ...rollHonse(),
    shape: shape.label,
    w: shape.w,
    h: shape.h,
    color: colors[0],
    color2: colors[1],
    crazy: true,
    base,
    price: randInt(-5, -1), 
  };
}

// All you can get once your last honse has died.
const CRAPPY_SHAPES = [
  { w: 1, h: 2, label: 'Stump' },
  { w: 2, h: 1, label: 'Brick' },
  { w: 2, h: 2, label: 'Lump' },
  { w: 3, h: 1, label: 'Plank' },
  { w: 1, h: 3, label: 'Twig' },
];
const CRAPPY_FIRST = ['Soggy', 'Used', 'Expired', 'Damp', 'Lopsided', 'Mostly', 'Discount', 'Crusty', 'Second-Hand', 'Unwanted', 'Bulk-Bin', 'Cheap', 'Sour', 'Rusty', 'Shoddy', 'Limp', 'Defective'];
const CRAPPY_COLORS = ['#8a7a5c', '#9c9c8a', '#7d8471', '#a08b7a'];

function rollCrappyHonse(free) {
  const shape = pick(CRAPPY_SHAPES);
  const base = {};
  for (const s of STATS) base[s] = pick([0, 0, 1]);
  return {
    ...rollHonse(),
    name: `${pick(CRAPPY_FIRST)} ${pick(NAME_LAST)}`,
    shape: shape.label,
    w: shape.w,
    h: shape.h,
    color: pick(CRAPPY_COLORS),
    base,
    age: randInt(4, 7),
    price: free ? 0 : randInt(1, 5),
  };
}

// No honse left that can race, after having had one.
const isWiped = (p) => !!p.owned && !p.honses.some((id) => db.honses[id] && !RULES.tooOld(db.honses[id]));

const DEBT_DEALS = 2; // crazy honses and cheap items offered to players in debt

function fillHonseShop(p) {
  if (!Array.isArray(p.shop)) p.shop = [];
  if (isWiped(p)) {
    while (p.shop.length < SHOP_HONSES) p.shop.push(rollCrappyHonse(p.shop.length === 0));
    return;
  }
  const crazy = p.carrots < 0 ? DEBT_DEALS : 0;
  while (p.shop.length < SHOP_HONSES) p.shop.push(p.shop.length < crazy ? rollCrazyHonse() : rollHonse());
}

// ---------- items ----------

const SHOP_ITEMS = 8;
const COMBO_CHANCE = 0.2; // how often a shop slot goes to an item that helps with a combo

function rollItemKey(keys = Object.keys(ITEMS)) {
  const total = keys.reduce((s, k) => s + ITEMS[k].weight, 0);
  let r = Math.random() * total;
  for (const k of keys) if ((r -= ITEMS[k].weight) < 0) return k;
  return keys[0];
}

// Shop items that would finish a combo with what's in `have`, or if there are
// none, ones that get a combo closer. Players are never told about this.
function comboHelpers(have) {
  const finish = new Set();
  const closer = new Set();
  for (const { needs } of COMBOS) {
    const left = [...have];
    const missing = needs.filter((key) => {
      const i = left.indexOf(key);
      if (i >= 0) left.splice(i, 1);
      return i < 0;
    });
    if (!missing.length || missing.length === needs.length) continue;
    const into = missing.length === 1 ? finish : closer;
    for (const key of missing) if (ITEMS[key].weight > 0) into.add(key);
  }
  return [...(finish.size ? finish : closer)];
}

// Each player has their own 8-item shop. Entries get an id so two of the
// same item can sit in the shop at once.
// Players in debt also get items that pay them 0 to 5 carrots to take.
function rollItemShop(p) {
  p.itemShop = [];
  const have = [...(p.inventory || [])];
  for (const id of p.honses || []) if (db.honses[id]) have.push(...db.honses[id].items.map((it) => it.key));
  for (let i = 0; i < SHOP_ITEMS; i++) {
    // Items already in this shop count too, so a new player can find a pair.
    const helpers = Math.random() < COMBO_CHANCE ? comboHelpers([...have, ...p.itemShop.map((e) => e.key)]) : [];
    const entry = { id: newId(), key: helpers.length ? rollItemKey(helpers) : rollItemKey() };
    if (p.carrots < 0 && i < DEBT_DEALS) entry.price = randInt(-5, 0);
    p.itemShop.push(entry);
  }
}

const itemPrice = (entry) => (Number.isFinite(entry.price) ? entry.price : ITEMS[entry.key].price);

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
    bets: game.bets.get(p.id) || [],
    inventory: p.inventory,
    wiped: isWiped(p),
    farm: farmOf(p).map((h) => ({ id: h.id, name: h.name, w: h.w, h: h.h, color: h.color, color2: h.color2, crazy: h.crazy, items: [], age: h.age })),
    grave: graveOf(p),
    friends: p.friends,
    offersIn: db.offers.filter((o) => o.toId === p.id).map(offerInfo),
    offersOut: db.offers.filter((o) => o.fromId === p.id).map(offerInfo),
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
  p.owned = true;
  honse.ownerId = p.id;
  honse.ownerName = p.name;
  honse.status = 'stable';
  db.honses[honse.id] = honse;
  if (!p.honses.includes(honse.id)) p.honses.push(honse.id);
}

// Sanity-check a honse that came from a phone's cached copy.
// Keep only real items that still fit, in order.
function cleanItems(list, w, h) {
  const test = { w, h, items: [] };
  for (const it of Array.isArray(list) ? list : []) {
    if (!it || !ITEMS[it.key]) continue;
    const x = Math.round(it.x), y = Math.round(it.y), rot = ((Math.round(it.rot) % 4) + 4) % 4;
    if (RULES.canPlace(test, ITEMS, it.key, x, y, rot)) test.items.push({ key: it.key, x, y, rot });
  }
  return test.items;
}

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
    ...(raw.crazy && /^#[0-9a-f]{6}$/i.test(raw.color2) ? { crazy: true, color2: raw.color2 } : {}),
    base,
    items: cleanItems(raw.items, w, h),
    happiness: clamp(num(raw.happiness), 0, 100),
    wins: num(raw.wins),
    races: num(raw.races),
    kills: num(raw.kills),
    earnings: num(raw.earnings),
    learned: clamp(num(raw.learned), 0, 99),
    age: Number.isFinite(raw.age) ? clamp(num(raw.age), 0, 99) : 3,
    price: num(raw.price),
  };
}

// ---------- deals ----------

const MAX_PRICE = 999;
const MAX_OFFERS = 10; // open offers one player can have out

function offerInfo(o) {
  const from = db.players[o.fromId];
  const to = db.players[o.toId];
  return {
    id: o.id,
    kind: o.kind,
    key: o.key,
    honse: o.kind === 'honse' ? db.honses[o.honseId] : null,
    price: o.price,
    fromName: from ? from.name : '?',
    toName: to ? to.name : '?',
  };
}

const offeredHonse = (id) => db.offers.some((o) => o.honseId === id);

function addFriend(p, name) {
  if (!Array.isArray(p.friends)) p.friends = [];
  if (!p.friends.includes(name)) p.friends.push(name);
}

// Hand an open offer's honse or item back to its sender.
function returnOffer(o) {
  db.offers = db.offers.filter((x) => x !== o);
  const from = db.players[o.fromId];
  if (o.kind === 'item' && from) from.inventory.push(o.key);
}

// What the AI buyer pays: half price, never less than 0.
const sellPrice = (key) => Math.max(0, Math.floor(ITEMS[key].price / 2));

const gluePrice = RULES.gluePrice;

// Honses travel by email as a code: base64 of their JSON, tagged.
const CODE_TAG = 'HONSE1:';
function honseCode(h) {
  const { ownerId, ownerName, status, log, ...rest } = h;
  return CODE_TAG + Buffer.from(JSON.stringify(rest), 'utf8').toString('base64');
}
function honseFromCode(code) {
  const text = String(code || '').replace(/\s+/g, '');
  const at = text.indexOf(CODE_TAG);
  if (at < 0) return null;
  try {
    return honseFromBackup(JSON.parse(Buffer.from(text.slice(at + CODE_TAG.length), 'base64').toString('utf8')));
  } catch {
    return null;
  }
}

// Honses this player retired to the happy farm. Each sends a carrot home
// after every race.
const FARM_CARROTS = 1;
const farmOf = (p) => Object.values(db.honses).filter((h) => h.status === 'farm' && h.farmerId === p.id);

// This player's dead honses, newest first. They can pay the vet to revive them.
const byDeath = (a, b) => (b.diedRace || 0) - (a.diedRace || 0);
const graveOf = (p) => Object.values(db.honses).filter((h) => h.status === 'dead' && h.graveOwnerId === p.id).sort(byDeath);

// Take a honse out of its owner's stable (glue, email). Pulls it from the race.
function removeHonse(p, h, status) {
  p.honses = p.honses.filter((id) => id !== h.id);
  game.entries = game.entries.filter((e) => e.honseId !== h.id);
  h.status = status;
  h.ownerId = null;
}

// ---------- race night ----------
// Phases: 'lobby' (entries open) -> 'racing' -> 'results' -> 'lobby'.
// The host starts races by hand, or turns on auto mode: N races with a
// timer between them. In the race honses change lanes, bump, lose HP and get
// knocked out. Statuses and item effects live in effects.js.

const MAX_ENTRIES = 2; // per player per race
const MIN_RUNNERS = 8; // AI honses fill up to this
const RESULTS_MS = 12000;
const EARLY_START_MS = 10000; // auto mode: everyone online has entered
const READY_START_MS = 5000; // ready check: everyone online is ready
const DEFAULT_GAP_MS = 5 * 60 * 1000;
const LAP = 100;
const LAPS = 1;
const TRACK_LEN = LAP * LAPS;
const TICK_MS = 50;

// Race feel. Change these to tune the chaos.
const GRACE_S = 1; // no bumps while the pack leaves the line
const BUMP_GAP_S = 0.7; // a honse can only be in one bump this often
const HP_BASE = 34;
const RISK = 1.5; // how much more damage strong honses take
const CROWD_RATE = 0.6; // how often the crowd throws things at strong honses
const GRAB_DELAY_S = 0.6; // dropped items can be picked up after this
const LATE_S = 12; // stragglers get this long after the first finisher
const MAX_RACE_S = 60;
const LUCK = 0.15; // how much a good or bad day changes speed, so favourites can lose
const KO_BOUNTY = 2; // carrots for knocking a honse out, more for strong ones
const KILL_BOUNTY = 5; // carrots for killing one

const topSpeed = (fast) => 4.5 + (2.2 * fast) / (fast + 14); // never past 6.7
const bumpDamage = (hit) => 3 + (24 * hit) / (hit + 16); // never past 27
const maxHp = (r) => Math.round(HP_BASE + r.w * r.h + (90 * r.stats.shoe) / (r.stats.shoe + 25));

const SPONSOR_BRANDS = [
  'NotCoke Soda', 'Hydrox Knockoff Cookies', 'Glue Co.', 'Big Carrot', 'Stable Genius LLC',
  'Lofi Playlist Radio', 'Melted Tuna Inc.', 'The Snail', 'Zorthoth Amulets', 'Wax Wings Air',
    'Pig and Grease', 'Certificate of Completion Co.', 'Bowl of Worms', 'Special Soap', 'The Honse Times',
    'Bouncy Castle Rentals', 'The Honse Whisperer', 'Honse Yoga', 'Honseflix', 'Honsebook', 'Honsebook Marketplace',
    'Honsebook Dating', 'Honsebook Gaming', 'Honsebook Live', 'Honsebook Watch', 'Honsebook News', 'Honsebook Sports',
    'Honsebook Marketplace', 'Honsebook Dating', 'Honsebook Gaming', 'Honsebook Live', 'Honsebook Watch', 'Honsebook News',
    'Honsebook Sports', 'Haystack Airlines', 'Carrot Airlines', 'Honse Airlines', 'Honse Airlines Express', 'Honse Airlines Plus',
    'Honse Airlines Premium', 'Honse Airlines Elite', 'Honse Airlines Ultra', 'Honse Airlines Supreme', 'Honse Airlines Ultimate', 'Honse Airlines Infinity',
    'Unlimited Winneys', 'Unlimited Winneys Plus', 'Unlimited Winneys Premium', 'Unlimited Winneys Elite', 'Unlimited Winneys Ultra', 'Unlimited Winneys Supreme',
    'Brush Masters', 'Brush Masters Plus', 'Brush Masters Premium', 'Brush Masters Elite', 'Brush Masters Ultra', 'Wild Oats', 'eXtreme Oats', 'Oatopia', 'Oatopia Plus', 'Oatopia Premium', 'Oatopia Elite', 'Oatopia Ultra', 'Oatopia Supreme',
    'Ten Thousand Carrots', 'People for the Ethical Treatment of Honses', 'The Honse Liberation Front', 'Honse Liberation Army', 'Honse Liberation Party', 'Honse Liberation Movement', 'Honse Liberation Society', 'Honse Liberation Foundation', 'Honse Liberation Institute', 'Honse Liberation Council', 'Honse Liberation Committee',
    'Vegan Alternatives', 'Unfiltered Words', 'Your Mothers Honse',
];
// Runner with the most (or least) of something, or null. Ties go to the
// better finisher.
function most(order, score, { min = 1e-9, least = false } = {}) {
  let best = null;
  let bestScore = 0;
  for (const r of order) {
    const v = score(r);
    if (!(v >= min)) continue;
    if (!best || (least ? v < bestScore : v > bestScore)) {
      best = r;
      bestScore = v;
    }
  }
  return best;
}

const ALWAYS_SHARE = 0.75; // "always" means at least 75% of the race in that spot

// place(order, race) picks the runner who meets the goal, or null for nobody.
// Goals with `sure` always pay if anyone finishes in that spot. Goals without
// place aren't rolled. `pays` is the payout range, if not the usual -1 to 20:
// sponsors who want blood pay more than sponsors who want a knockout.
const KO_PAYS = [1, 9];
const KILL_PAYS = [12, 20];
const finisher = (order, i) => (order[i] && order[i].place ? order[i] : null);
const SPONSOR_GOALS = [
  { goal: 'First to finish', sure: true, place: (order) => finisher(order, 0) },
  { goal: 'Second to finish', sure: true, place: (order) => finisher(order, 1) },
    { goal: 'Exactly third place', sure: true, place: (order) => finisher(order, 2) },
    { goal: 'Exactly fourth place', sure: true, place: (order) => finisher(order, 3) },
{ goal: 'Third to last', place: (order) => order[order.length - 3] },
  { goal: 'Second to last', place: (order) => order[order.length - 2] },
  { goal: 'Dead last', place: (order) => order[order.length - 1] },
  // Led for a while, but didn't win.
  { goal: 'First for a bit', place: (order) => most(order.slice(1), (r) => r.time.first) },
  { goal: 'Second to last for a long while', place: (order) => most(order, (r) => r.time.secondLast) },
  // Led, but for the shortest time of anyone who led.
  { goal: 'First for a second', place: (order) => most(order, (r) => r.time.first, { least: true }) },
  // Lost the most places in the last stretch.
  { goal: 'Last minute fail', place: (order, race) => (race.late ? most(order, (r) => order.indexOf(r) + 1 - r.lateStart) : null) },
  // Gained the most places in the last stretch.
  { goal: 'Last minute win', place: (order, race) => (race.late ? most(order, (r) => r.lateStart - (order.indexOf(r) + 1)) : null) },
  { goal: 'Always last', place: (order, race) => most(order, (r) => r.time.last, { min: race.t * ALWAYS_SHARE }) },
  { goal: 'Always first', place: (order, race) => most(order, (r) => r.time.first, { min: race.t * ALWAYS_SHARE }) },
  { goal: 'Mostly first', place: (order) => most(order, (r) => r.time.first) },
  { goal: 'Mostly last', place: (order) => most(order, (r) => r.time.last) },
  { goal: 'Most knockouts, nobody hurt', pays: KO_PAYS, place: (order) => most(order, (r) => (r.killCount ? 0 : r.koCount)) },
  { goal: 'First to knock a honse out', pays: KO_PAYS, place: (order) => most(order, (r) => r.firstKoAt || 0, { least: true }) },
  { goal: 'First honse knocked out', pays: KO_PAYS, place: (order) => most(order, (r) => (r.diedAt ? 0 : r.outAt || 0), { least: true }) },
  { goal: 'Killingest honse', pays: KILL_PAYS, place: (order) => most(order, (r) => r.killCount) },
  { goal: 'First to kill a honse', pays: KILL_PAYS, place: (order) => most(order, (r) => r.firstKillAt || 0, { least: true }) },
  { goal: 'First honse to die', pays: KILL_PAYS, place: (order) => most(order, (r) => r.diedAt || 0, { least: true }) },
  { goal: 'Died to its own weapon', pays: KILL_PAYS, place: (order) => most(order, (r) => (r.ownGoal ? r.diedAt : 0), { least: true }) },
  { goal: 'Best trump card', place: (order) => most(order, (r) => r.trumps) },
  // The last honse still going, if anyone went out.
  { goal: 'Last honse standing', place: (order) => (order.some((r) => r.outAt) ? order.filter((r) => !r.outAt).pop() || null : null) },
  { goal: 'First honse to become depressed', place: (order) => most(order, (r) => r.depressedAt || 0, { least: true }) },
  { goal: 'Most bumped honse', place: (order) => most(order, (r) => r.bumped) },
];

// ----- petting and combos -----

const PET_GAIN = 10; // happiness per pet, out of 100
const PET_GAP_MS = 70; // ignore pets faster than this (auto-clickers)
const HAPPY_AT = 50; // happiness needed for a race boost
const SAD_PER_RACE = 20; // happiness lost each race without a boost
const lastPet = new Map(); // playerId -> time of last pet

// Combine items that make a recipe, if they all sit in this honse. The
// result goes where the ingredients were if it fits there, else anywhere.
function tryCombos(h) {
  const made = [];
  for (let guard = 0; guard < 10; guard++) {
    let combined = false;
    for (const combo of COMBOS) {
      const used = new Set();
      for (const need of combo.needs) {
        const j = h.items.findIndex((it, k) => it.key === need && !used.has(k));
        if (j < 0) break;
        used.add(j);
      }
      if (used.size !== combo.needs.length) continue;
      const rest = h.items.filter((_, k) => !used.has(k));
      const test = { ...h, items: rest };
      const spots = [...used].map((k) => ({ x: h.items[k].x, y: h.items[k].y }));
      for (let y = 0; y < h.h; y++) for (let x = 0; x < h.w; x++) spots.push({ x, y });
      let spot = null;
      for (const s of spots) {
        for (let rot = 0; rot < 4 && !spot; rot++) {
          if (RULES.canPlace(test, ITEMS, combo.result, s.x, s.y, rot)) spot = { x: s.x, y: s.y, rot };
        }
        if (spot) break;
      }
      if (!spot) continue; // no room for the result: they stay apart
      h.items = [...rest, { key: combo.result, ...spot }];
      made.push({ result: combo.result, used: combo.needs });
      combined = true;
    }
    if (!combined) break;
  }
  return made;
}

// Honses on the track can't be changed until the race is over.
function honseIsRacing(id) {
  return game.phase !== 'lobby' && !!game.race && game.race.runners.some((r) => r.id === id);
}

function rollSponsors() {
  const ready = SPONSOR_GOALS.filter((g) => g.place);
  const goals = [...ready].sort(() => Math.random() - 0.5).slice(0, 3);
  const brands = [...SPONSOR_BRANDS].sort(() => Math.random() - 0.5);
  return goals.map((g, i) => ({ brand: brands[i], goal: g.goal, payout: randInt(...(g.pays || (g.sure ? [1, 20] : [-1, 20]))) }));
}

// ----- payouts and bets -----

const PLACE_PRIZES = [10, 6, 4, 2]; // 1st to 4th; everyone else who finishes gets 1
const LAST_PLACE = -1; // dead last loses a carrot
const WINNING_MAX = 3; // and never more than triples them
const WINNING_MULT = 0.1; // each point of Winning adds 10% to positive payouts
const BET_MAX = 5;
const MAX_BETS = 3; // per player per race

const withWinning = (n, stats) => (n > 0 ? Math.round(n * Math.min(WINNING_MAX, 1 + WINNING_MULT * (stats.winning || 0))) : n);

// Odds follow how strong each honse is, with a small cut for the house.
//   win:  a right call pays this many times the bet, a wrong one costs the bet
//   lose: a right call pays `pay` times the bet, a wrong one costs `cost` times
const ODDS_K = 9; // how much strength decides a race (fitted to simulated races)
const HOUSE = 0.15;
const LOSE_COST_MAX = 8;
function fieldOdds(honses) {
  const weight = honses.map((h) => Math.exp(ODDS_K * RULES.strength(RULES.honseStats(h, ITEMS))));
  const total = weight.reduce((a, b) => a + b, 0);
  const odds = {};
  honses.forEach((h, i) => {
    const p = clamp(weight[i] / total, 0.005, 0.95);
    const fair = (1 - p) / p;
    const cost = fair * (1 + HOUSE);
    odds[h.id] = {
      win: Math.round(clamp(fair * (1 - HOUSE), 0.2, 40) * 10) / 10,
      lose: { pay: Math.min(1, LOSE_COST_MAX / cost), cost: Math.min(LOSE_COST_MAX, Math.round(cost * 10) / 10) },
    };
  });
  return odds;
}

// Who runs if the race starts now: entries, then AI honses to fill.
function upcomingField() {
  const field = [];
  for (const e of game.entries) {
    const h = db.honses[e.honseId];
    const p = db.players[e.playerId];
    if (h && p) field.push({ honse: h, owner: p.name, ownerId: p.id, ai: false });
  }
  for (const h of game.ai) {
    if (field.length >= MIN_RUNNERS) break;
    field.push({ honse: h, owner: 'AI', ai: true });
  }
  return field;
}

// AI honses bring a few items of their own.
const AI_ITEMS_MAX = 3;
function rollAiHonse() {
  const h = rollHonse();
  for (let i = randInt(0, AI_ITEMS_MAX); i > 0; i--) {
    const key = rollItemKey();
    const spots = [];
    for (let y = 0; y < h.h; y++) {
      for (let x = 0; x < h.w; x++) {
        for (let rot = 0; rot < 4; rot++) if (RULES.canPlace(h, ITEMS, key, x, y, rot)) spots.push({ key, x, y, rot });
      }
    }
    if (spots.length) h.items.push(pick(spots));
  }
  return h;
}

function rollAiField() {
  return Array.from({ length: MIN_RUNNERS }, rollAiHonse);
}

const game = {
  phase: 'lobby',
  raceNo: 1,
  entries: [], // { honseId, playerId }
  ai: [], // AI honses for the next race, rolled early so they can be bet on
  bets: new Map(), // playerId -> [{ honseId, call: 'win' | 'lose', amount, odds }]
  payouts: {}, // last race: playerId -> { places, kos, items, sponsors, bets, total }
  sponsorWins: [], // last race: who each sponsor paid
  sponsors: rollSponsors(),
  auto: { on: false, left: 0, gapMs: DEFAULT_GAP_MS },
  nextAt: null, // when the next race starts (auto mode)
  ready: new Set(), // ids of players who are ready for the next race
  readyAt: null, // when the race starts because everyone is ready
  race: null, // { runners, t }
  results: null, // last race's finishing order
  resultsUntil: null,
};

// ----- live updates (Server-Sent Events) -----

const clients = new Set(); // { res, playerId, host }

function sseSend(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function onlinePlayerIds() {
  const ids = new Set();
  for (const c of clients) if (c.playerId) ids.add(c.playerId);
  return ids;
}

// When the next race starts, by timer or because everyone is ready. Or null.
const startsAt = () => (game.nextAt && game.readyAt ? Math.min(game.nextAt, game.readyAt) : game.nextAt || game.readyAt);

// If the host turned it on (db.readyStart), start the countdown once every
// player online is ready, and call it off if that stops being true.
function checkReady(now) {
  const online = onlinePlayerIds();
  const all = !!db.readyStart && online.size > 0 && [...online].every((id) => game.ready.has(id));
  if (all === !!game.readyAt) return;
  game.readyAt = all ? now + READY_START_MS : null;
  broadcastWorld();
}

function runnerInfo(r) {
  return {
    id: r.id, name: r.name, w: r.w, h: r.h, color: r.color, color2: r.color2, crazy: r.crazy,
    owner: r.owner, ai: r.ai, boost: r.boost || null, stakes: r.stakes, maxHp: r.maxHp, ko: !!r.outAt, dead: !!r.diedAt,
  };
}

function worldState() {
  const odds = game.phase === 'lobby' ? fieldOdds(upcomingField().map((f) => f.honse)) : {};
  const now = Date.now();
  const online = onlinePlayerIds();
  const entered = {};
  for (const e of game.entries) entered[e.playerId] = (entered[e.playerId] || 0) + 1;
  return {
    phase: game.phase,
    raceNo: game.raceNo,
    maxEntries: MAX_ENTRIES,
    minRunners: MIN_RUNNERS,
    lap: LAP,
    laps: LAPS,
    auto: { on: game.auto.on, left: game.auto.left, gapMin: game.auto.gapMs / 60000 },
    nextInMs: startsAt() ? Math.max(0, startsAt() - now) : null,
    readyStart: !!db.readyStart,
    resultsInMs: game.resultsUntil ? Math.max(0, game.resultsUntil - now) : null,
    sponsors: game.sponsors,
    entries: game.entries
      .map((e) => {
        const h = db.honses[e.honseId];
        const p = db.players[e.playerId];
        if (!h || !p) return null;
        return { honseId: h.id, name: h.name, w: h.w, h: h.h, color: h.color, playerId: p.id, playerName: p.name };
      })
      .filter(Boolean),
    players: Object.values(db.players)
      .map((p) => ({ id: p.id, name: p.name, online: online.has(p.id), ready: game.ready.has(p.id), entered: entered[p.id] || 0 }))
      .sort((a, b) => b.online - a.online || a.name.localeCompare(b.name)),
    runners: game.race ? game.race.runners.map(runnerInfo) : null,
    field:
      game.phase === 'lobby'
        ? upcomingField().map((f) => ({
            id: f.honse.id,
            name: f.honse.name,
            w: f.honse.w,
            h: f.honse.h,
            color: f.honse.color,
            color2: f.honse.color2,
            crazy: f.honse.crazy,
            items: f.honse.items,
            owner: f.owner,
            ai: f.ai,
            odds: odds[f.honse.id],
          }))
        : null,
    payouts: game.payouts,
    sponsorWins: game.sponsorWins,
    betMax: BET_MAX,
    maxBets: MAX_BETS,
    results: game.results,
    urls: siteUrls(),
  };
}

function broadcastWorld() {
  const world = worldState();
  for (const c of clients) sseSend(c.res, 'world', world);
}

// ----- the board: leaderboard and honse history -----

const HISTORY_MAX = 50;

function boardState() {
  const players = Object.values(db.players)
    .sort((a, b) => b.carrots - a.carrots || a.name.localeCompare(b.name))
    .map((p) => ({
      id: p.id,
      name: p.name,
      carrots: p.carrots,
      honses: p.honses.map((id) => db.honses[id]).filter(Boolean).map((h) => h.name),
    }));
  // Tied carrots share a rank.
  players.forEach((p, i) => (p.rank = i && players[i - 1].carrots === p.carrots ? players[i - 1].rank : i + 1));

  // The winningest honses of all time, including ones that left the game.
  const history = Object.values(db.honses)
    .filter((h) => h.races > 0)
    .sort((a, b) => (b.wins || 0) - (a.wins || 0) || (b.earnings || 0) - (a.earnings || 0) || a.races - b.races)
    .slice(0, HISTORY_MAX)
    .map((h) => ({
      id: h.id, name: h.name, w: h.w, h: h.h, color: h.color, color2: h.color2, crazy: h.crazy,
      owner: h.ownerName, status: h.status,
      wins: h.wins || 0, races: h.races, kills: h.kills || 0, earnings: h.earnings || 0,
    }));

  // The graveyard: every dead honse, and the living ones that were only knocked out.
  const looks = (h) => ({ id: h.id, name: h.name, w: h.w, h: h.h, color: h.color, color2: h.color2, crazy: h.crazy, owner: h.ownerName });
  const all = Object.values(db.honses);
  const dead = all
    .filter((h) => h.status === 'dead')
    .sort(byDeath)
    .map((h) => ({ ...looks(h), race: h.diedRace || null }));
  const knocked = all
    .filter((h) => h.knockouts && (h.status === 'stable' || h.status === 'farm'))
    .sort((a, b) => b.koRace - a.koRace)
    .map((h) => ({ ...looks(h), race: h.koRace, times: h.knockouts }));
  return { players, history, dead, knocked };
}

// Sent on its own event, shortly after a change and only if it differs.
let boardTimer = null;
let lastBoard = '';
function queueBoard() {
  if (boardTimer) return;
  boardTimer = setTimeout(() => {
    boardTimer = null;
    const board = boardState();
    const text = JSON.stringify(board);
    if (text === lastBoard) return;
    lastBoard = text;
    for (const c of clients) sseSend(c.res, 'board', board);
  }, 300);
}

function pushMe(playerId) {
  const p = db.players[playerId];
  if (!p) return;
  const me = publicMe(p);
  for (const c of clients) if (c.playerId === playerId) sseSend(c.res, 'me', me);
}

function handleEvents(req, res, query) {
  const p = byToken(query.get('token'));
  const host = query.get('host') === '1';
  if (!p && !host) {
    res.writeHead(401);
    return res.end();
  }
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
  });
  res.write('retry: 2000\n\n');
  const client = { res, playerId: p ? p.id : null, host };
  clients.add(client);
  req.on('close', () => {
    clients.delete(client);
    broadcastWorld(); // online list changed
  });
  broadcastWorld();
  sseSend(res, 'board', boardState());
  if (p) sseSend(res, 'me', publicMe(p));
}

setInterval(() => {
  for (const c of clients) c.res.write(': ping\n\n');
}, 25000);

// ----- the race -----

function startRace() {
  if (game.phase !== 'lobby') return;
  const runners = upcomingField().map((f) => ({ ...f.honse, owner: f.owner, ownerId: f.ownerId || null, ai: f.ai }));
  // Lock the odds. Bets on honses that aren't running are dropped.
  const running = new Set(runners.map((r) => r.id));
  const odds = fieldOdds(runners);
  for (const [pid, bets] of game.bets) {
    const kept = bets.filter((b) => running.has(b.honseId));
    for (const b of kept) b.odds = odds[b.honseId];
    game.bets.set(pid, kept);
  }
  for (const r of runners) {
    r.d = 0;
    r.v = 0;
    r.luck = rand(1 - LUCK, 1 + LUCK); // having a good day or a bad day
    r.jit = rand(0.8, 1.2);
    r.place = null;
    r.stats = RULES.honseStats(r, ITEMS); // base stats plus items
    // A happy honse gets a boost to one random stat, once, this race.
    const h = !r.ai && db.honses[r.id];
    if (h && (h.happiness || 0) >= HAPPY_AT) {
      const stat = pick(STATS);
      const amount = h.happiness >= 100 ? 5 : 3;
      r.stats[stat] += amount;
      r.boost = { stat, amount };
      h.happiness = 0;
    }
  }
  // Lanes are drawn at random, 0 (inside) to 1 (outside).
  const lanes = runners.map((_, i) => (i + 0.5) / runners.length).sort(() => Math.random() - 0.5);
  // Body size on the track, matching how big the screen draws them.
  const n = runners.length;
  const cell = n <= 8 ? 7 : n <= 16 ? 5 : 4;
  runners.forEach((r, i) => {
    r.maxHp = r.hp = maxHp(r);
    r.y = r.ty = lanes[i];
    r.halfLen = (r.w * cell) / 36; // track units
    r.halfWid = (r.h * cell) / 2 / Math.max(70, Math.min(150, n * 6)); // share of the track's width
    r.nextBump = GRACE_S;
    r.outAt = null; // knocked out or dead
    r.diedAt = null; // dead
    r.koCount = 0; // honses it put out, dead ones included
    r.killCount = 0;
    r.bounty = 0;
    r.grabbed = []; // items picked up off the track
    r.strength = RULES.strength(r.stats);
    r.stakes = RULES.stakes(r.stats);
    FX.setup(r, ITEMS);
    r.bumped = 0;
  });
  for (const r of runners) {
    r.time = { first: 0, secondLast: 0, last: 0 }; // seconds spent in each spot
    r.lateStart = 0; // place when the leader hit the last stretch
  }
  game.race = { runners, t: 0, finished: 0, firstHome: null, frame: 0, late: false, events: [], drops: [], crowd: Math.min(1, (8 / n) ** 0.4) };
  // For effects.js: drop some of a honse's items, or give one to another honse.
  game.race.scatter = (r, keys) => scatter(game.race, r, keys);
  game.race.handOver = (from, to, key) => {
    if (!FX.loseItem(from, key, ITEMS)) return;
    to.grabbed.push(key);
    FX.addItem(to, key, ITEMS);
  };
  game.phase = 'racing';
  game.nextAt = null;
  game.readyAt = null;
  game.ready.clear();
  if (game.auto.on) game.auto.left = Math.max(0, game.auto.left - 1);
  console.log(`Race ${game.raceNo} started with ${runners.length} honses`);
  broadcastWorld();
}

// Finishers first, then honses still running, then the knocked out (the
// longer they lasted the better).
function rankRunners(runners) {
  const group = (r) => (r.place ? 0 : r.outAt ? 2 : 1);
  return [...runners].sort(
    (a, b) => group(a) - group(b) || (a.place ? a.place - b.place : a.outAt ? b.outAt - a.outAt : b.d - a.d)
  );
}

function stepRace(dt) {
  const race = game.race;
  race.t += dt;
  FX.step(race, dt, hurt);
  for (const r of race.runners) {
    if (r.place || r.outAt) continue;
    // Chaos: every honse's mood swings all the time, and so does its lane.
    if (Math.random() < dt * 0.8) r.jit = rand(0.6, 1.4);
    if (Math.random() < dt * 0.6) r.ty = Math.random();
    r.y += clamp(r.ty - r.y, -0.25 * dt, 0.25 * dt);
    const target = FX.speed(race, r, topSpeed(r.stats.fast) * r.jit * r.luck);
    const accel = 2 + Math.min(12, r.stats.shoe * 0.5);
    r.v = r.v < target ? Math.min(target, r.v + accel * dt) : Math.max(target, r.v - (target <= 0 ? 25 : 4) * dt);
    r.d = Math.max(0, r.d + r.v * dt);
    if (r.d >= TRACK_LEN) {
      r.d = TRACK_LEN;
      r.place = ++race.finished;
      if (race.firstHome === null) race.firstHome = race.t;
    }
  }
  stepBumps(race);
  stepDrops(race);
  stepCrowd(race, dt);

  // Who is where right now, for the sponsor goals. Knocked out honses don't
  // hold a spot anymore.
  const all = rankRunners(race.runners);
  const now = all.filter((r) => !r.outAt);
  const n = now.length;
  if (n) {
    now[0].time.first += dt;
    now[n - 1].time.last += dt;
    if (n >= 2) now[n - 2].time.secondLast += dt;
    // The last stretch starts when the leader passes 80% of the race.
    if (!race.late && now[0].d >= TRACK_LEN * 0.8) {
      race.late = true;
      all.forEach((r, i) => (r.lateStart = i + 1));
    }
  }
  const running = now.some((r) => !r.place);
  const tooLate = race.t > MAX_RACE_S || (race.firstHome !== null && race.t > race.firstHome + LATE_S);
  if (!running || tooLate) finishRace();
}

// Honses that overlap hit each other. Laps don't matter: a leader can bump a
// honse it is lapping.
function stepBumps(race) {
  const list = race.runners;
  // Bigger fields bump far more often, so each bump hurts less.
  const crowd = race.crowd;
  const free = (r) => !r.place && !r.outAt && race.t >= r.nextBump && !FX.has(r, 'greased');
  const size = (r) => (FX.has(r, 'tiny') ? 0.5 : 1);
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      if (!free(a) || !free(b)) continue;
      let gap = (a.d - b.d) % LAP;
      if (gap > LAP / 2) gap -= LAP;
      if (gap < -LAP / 2) gap += LAP;
      if (Math.abs(gap) > a.halfLen * size(a) + b.halfLen * size(b)) continue;
      if (Math.abs(a.y - b.y) > a.halfWid * size(a) + b.halfWid * size(b)) continue;
      const toB = Math.max(1, Math.round(bumpDamage(a.stats.hit) * FX.bumpPower(a) * crowd * rand(0.5, 1.5)));
      const toA = Math.max(1, Math.round(bumpDamage(b.stats.hit) * FX.bumpPower(b) * crowd * rand(0.5, 1.5)));
      a.nextBump = b.nextBump = race.t + BUMP_GAP_S;
      race.events.push({ k: 'bump', a: i, b: j, n: Math.max(toA, toB) });
      hurt(race, a, toA, b);
      hurt(race, b, toB, a);
      FX.onBump(race, a, b, hurt);
      FX.onBump(race, b, a, hurt);
      // Shove them apart.
      const side = a.y === b.y ? (Math.random() < 0.5 ? 1 : -1) : Math.sign(a.y - b.y);
      a.ty = clamp(a.y + side * 0.3, 0, 1);
      b.ty = clamp(b.y - side * 0.3, 0, 1);
    }
  }
}

// The crowd hates a favourite. Ordinary honses are left alone.
function stepCrowd(race, dt) {
  if (race.t < GRACE_S) return;
  for (const r of race.runners) {
    if (r.place || r.outAt || Math.random() > dt * CROWD_RATE * r.strength ** 1.5) continue;
    race.events.push({ k: 'crowd', a: race.runners.indexOf(r) });
    hurt(race, r, Math.ceil(r.maxHp * rand(0.12, 0.28)), null, { exact: true });
  }
}

// Honses run over dropped items and take them. The effects start at once.
function stepDrops(race) {
  for (const drop of [...race.drops]) {
    if (race.t < drop.at) continue;
    const taker = race.runners.find((r) => {
      if (r.place || r.outAt) return false;
      const gap = Math.abs(r.d - drop.d) % LAP;
      return Math.min(gap, LAP - gap) < r.halfLen + 0.8 && Math.abs(r.y - drop.y) < r.halfWid + 0.08;
    });
    if (!taker) continue;
    race.drops.splice(race.drops.indexOf(drop), 1);
    taker.grabbed.push(drop.key);
    FX.addItem(taker, drop.key, ITEMS);
    race.events.push({ k: 'grab', a: race.runners.indexOf(taker), key: drop.key });
  }
}

// Items land on the track ahead of the honse that lost them.
function scatter(race, r, keys) {
  for (const key of keys) {
    if (!FX.loseItem(r, key, ITEMS)) continue;
    const d = clamp(r.d + rand(-2, 6), 0, TRACK_LEN - 1);
    race.drops.push({ key, d, y: clamp(r.y + rand(-0.4, 0.4), 0.05, 0.95), at: race.t + GRAB_DELAY_S });
  }
}

// How likely a knocked out honse is to hold on to each item: tough honses
// (Shoe) and ones that are good with items (Horse) keep more.
const KEEP_MIN = 0.35;
const KEEP_MAX = 0.9;
const keepChance = (stats) => {
  const grip = stats.shoe + stats.horse;
  return KEEP_MIN + ((KEEP_MAX - KEEP_MIN) * grip) / (grip + 12);
};

// The dead drop everything. The knocked out only drop some: a backpack saves
// the best items first, the rest are up to the honse's stats. With 2 items or
// more, it always keeps at least one.
function dropItems(race, r) {
  if (r.diedAt) return scatter(race, r, [...r.kit]);
  let saved = r.keep;
  const chance = keepChance(r.stats);
  const best = [...r.kit].sort((a, b) => ITEMS[b].price - ITEMS[a].price);
  const drop = best.filter((key) => {
    if (r.keep && (ITEMS[key].keep || saved-- > 0)) return false;
    return Math.random() > chance;
  });
  if (drop.length > 1 && drop.length === best.length) drop.splice(Math.floor(Math.random() * drop.length), 1);
  scatter(race, r, drop);
}

// Strong honses take more damage: big power, big target.
//   burn:   doesn't slow a honse or count as a bump
//   exact:  don't scale the damage
//   lethal: kills instead of knocking out
//   own:    r's own weapon, sent back at it
function hurt(race, r, damage, by, { burn, exact, lethal, own } = {}) {
  if (r.place || r.outAt) return;
  if (!exact) damage = Math.round(damage * (1 + RISK * r.strength * (burn ? 0 : r.maxHp / 45)));
  if (!burn) damage = Math.max(1, Math.round(damage * r.armor));
  r.hp = Math.max(0, r.hp - damage);
  if (!burn) {
    if (!exact) r.bumped++;
    if (!FX.has(r, 'ratking')) r.v *= 1 - Math.min(0.7, 0.2 + damage / 40);
  }
  if (r.hp > 0) return;
  const at = race.runners.indexOf(r);
  if (r.guard > 0) {
    r.guard--;
    r.hp = Math.round(r.maxHp * 0.5);
    race.events.push({ k: 'saved', a: at });
    return;
  }
  r.outAt = race.t;
  if (lethal && !r.soft) r.diedAt = race.t;
  r.ownGoal = !!(own && r.diedAt);
  r.v = 0;
  r.st = {};
  dropItems(race, r);
  const credit = by && by !== r;
  if (credit) {
    by.koCount++;
    by.firstKoAt = by.firstKoAt || race.t;
    if (r.diedAt) {
      by.killCount++;
      by.firstKillAt = by.firstKillAt || race.t;
    }
    by.bounty += (r.diedAt ? KILL_BOUNTY : KO_BOUNTY) * r.stakes;
  }
  race.events.push({ k: 'ko', dead: !!r.diedAt, a: at, b: credit ? race.runners.indexOf(by) : null });
}

// What the big screen draws. Hands over the bumps and knockouts since the
// last frame.
function raceFrame() {
  const race = game.race;
  const events = race.events;
  race.events = [];
  return {
    t: race.t,
    d: race.runners.map((r) => Math.round(r.d * 10) / 10),
    y: race.runners.map((r) => Math.round(r.y * 100) / 100),
    hp: race.runners.map((r) => r.hp),
    dead: race.runners.map((r) => (r.diedAt ? 1 : 0)),
    order: rankRunners(race.runners).map((r) => race.runners.indexOf(r)), // first to last
    drops: race.drops.map((x) => [x.key, Math.round(x.d * 10) / 10, Math.round(x.y * 100) / 100]),
    st: race.runners.map((r) => (r.place ? [] : Object.keys(r.st))),
    events,
  };
}

function finishRace() {
  const race = game.race;
  const order = rankRunners(race.runners);
  settle(order);
  game.results = order.map((r, i) => ({ place: i + 1, ...runnerInfo(r), ownerId: r.ownerId, carrots: r.carrots || 0, kos: r.koCount, kills: r.killCount, retired: !!r.retired, report: r.report || null }));
  game.phase = 'results';
  game.resultsUntil = Date.now() + RESULTS_MS;
  console.log(`Race ${game.raceNo} won by ${order[0].name} (${order[0].owner})`);
  for (const c of clients) if (c.host) sseSend(c.res, 'frame', raceFrame());
  broadcastWorld();
}

// Honses that live learn from the race. Losing teaches more than winning, and
// weak honses learn fastest, so it helps players catch up.
const STAT_CAP = 12; // for base stats
function learn(h, r, i, count) {
  let points = i < count / 2 ? 1 : 2;
  if (STATS.reduce((sum, s) => sum + h.base[s], 0) < 9) points += 1;
  // What happened decides what it learns.
  const lessons = [...STATS];
  if (i === 0) lessons.push('winning', 'winning', 'pretty', 'pretty');
  else lessons.push('fast', 'fast');
  if (r.koCount) lessons.push('hit', 'hit', 'hit');
  if (r.bumped > 2) lessons.push('shoe', 'shoe', 'shoe');
  if (r.grabbed.length) lessons.push('horse', 'horse');
  const learned = {};
  for (let n = 0; n < points; n++) {
    const open = lessons.filter((s) => h.base[s] < STAT_CAP);
    if (!open.length) break;
    const s = pick(open);
    h.base[s] += 1;
    h.learned = (h.learned || 0) + 1;
    learned[s] = (learned[s] || 0) + 1;
  }
  return learned;
}

const LOG_MAX = 10; // races remembered per honse
// A list of item keys without the ones in `gone`, one for one.
function without(keys, gone) {
  const left = [...gone];
  return keys.filter((key) => {
    const i = left.indexOf(key);
    if (i >= 0) left.splice(i, 1);
    return i < 0;
  });
}

// What a race changed about a honse: its stats before and after, what it
// learned, and the items it lost, used up and found. Kept with the honse.
function logRace(h, r, place, count, before, had) {
  const found = r.diedAt ? [] : [...r.grabbed];
  // Something it dropped and picked up again isn't lost: it's with the player.
  const lost = r.diedAt ? had : without(r.lost, found);
  const used = r.diedAt ? [] : without(had, r.lost).filter((key) => ITEMS[key] && ITEMS[key].once);
  r.report = {
    raceNo: game.raceNo, place, count, ko: !!r.outAt, dead: !!r.diedAt,
    before, after: r.diedAt ? null : RULES.honseStats(h, ITEMS), learned: r.learned || {}, lost, used, found,
  };
  h.log = [r.report, ...(h.log || [])].slice(0, LOG_MAX);
}

// Pay out places, knockouts, sponsors and bets. Carrots can go negative.
function settle(order) {
  const payouts = {};
  const pay = (pid, kind, n) => {
    if (!pid || !db.players[pid] || !n) return;
    const row = (payouts[pid] = payouts[pid] || { places: 0, kos: 0, items: 0, sponsors: 0, bets: 0, total: 0 });
    row[kind] += n;
    row.total += n;
  };

  order.forEach((r, i) => {
    let prize = i < PLACE_PRIZES.length ? PLACE_PRIZES[i] : 1;
    if (r.outAt && i > 0) prize = 0; // honses that didn't make it win nothing
    if (i === order.length - 1) prize = LAST_PLACE;
    r.carrots = r.ai ? 0 : withWinning(Math.round(prize * r.stakes), r.stats);
    pay(r.ownerId, 'places', r.carrots);
    const bounty = r.ai ? 0 : withWinning(Math.round(r.bounty), r.stats);
    r.carrots += bounty;
    pay(r.ownerId, 'kos', bounty);
    const loot = r.ai ? 0 : withWinning(r.loot, r.stats); // found or stolen on the track
    r.carrots += loot;
    pay(r.ownerId, 'items', loot);
  });

  game.sponsorWins = game.sponsors.map((s) => {
    const goal = SPONSOR_GOALS.find((g) => g.goal === s.goal);
    const r = goal && goal.place ? goal.place(order, game.race) : null;
    if (!r) return { ...s, honse: null };
    const n = r.ai ? 0 : withWinning(s.payout, r.stats);
    r.carrots = (r.carrots || 0) + n;
    pay(r.ownerId, 'sponsors', n);
    return { ...s, honse: r.name, owner: r.owner, carrots: n };
  });

  // Bets.
  const winner = order[0].id;
  for (const [pid, bets] of game.bets) {
    for (const b of bets) {
      pay(pid, 'bets', RULES.betPays(b.call, b.amount, b.odds, b.honseId === winner));
    }
  }

  for (const [pid, row] of Object.entries(payouts)) db.players[pid].carrots += row.total;
  for (const r of order) {
    const h = !r.ai && db.honses[r.id];
    if (!h) continue;
    h.races = (h.races || 0) + 1;
    if (r === order[0]) h.wins = (h.wins || 0) + 1;
    h.kills = (h.kills || 0) + r.koCount;
    h.earnings = (h.earnings || 0) + (r.carrots || 0);
    const p = db.players[r.ownerId];
    if (!p || !p.honses.includes(h.id)) continue; // profile deleted mid-race
    const place = order.indexOf(r) + 1;
    const before = RULES.honseStats(h, ITEMS);
    const had = h.items.map((it) => it.key);
    if (!r.diedAt) {
      if (r.outAt) {
        h.knockouts = (h.knockouts || 0) + 1;
        h.koRace = game.raceNo;
      }
      p.inventory.push(...r.grabbed);
      r.learned = learn(h, r, order.indexOf(r), order.length);
      h.age = Math.max(0, h.age + RULES.yearsPerRace(h, ITEMS));
      // Whatever it dropped or had taken is gone.
      for (const key of r.lost) {
        const i = h.items.findIndex((it) => it.key === key);
        if (i >= 0) h.items.splice(i, 1);
      }
      h.items = h.items.filter((it) => !(ITEMS[it.key] && ITEMS[it.key].once));
      r.retired = RULES.tooOld(h);
      logRace(h, r, place, order.length, before, had);
      if (isWiped(p)) {
        p.shop = [];
        fillHonseShop(p);
      }
      continue;
    }
    logRace(h, r, place, order.length, before, had);
    h.items = [];
    removeHonse(p, h, 'dead');
    h.graveOwnerId = p.id;
    h.diedRace = game.raceNo;
    if (isWiped(p)) {
      p.shop = [];
      fillHonseShop(p);
    }
  }
  game.payouts = payouts;
  save();
  for (const pid of new Set([...Object.keys(payouts), ...order.map((r) => r.ownerId).filter(Boolean)])) pushMe(pid);
}

// After the results screen: new race number, sponsors and shops.
function endResults() {
  // Honses that didn't get a boost this race get a little sadder.
  const boosted = new Set(game.race ? game.race.runners.filter((r) => r.boost).map((r) => r.id) : []);
  for (const p of Object.values(db.players)) {
    for (const id of p.honses) {
      const h = db.honses[id];
      if (h && !boosted.has(id)) h.happiness = Math.max(0, (h.happiness || 0) - SAD_PER_RACE);
    }
  }
  game.phase = 'lobby';
  game.race = null;
  game.resultsUntil = null;
  game.raceNo += 1;
  db.raceNo = game.raceNo;
  game.entries = [];
  game.bets = new Map();
  game.ai = rollAiField();
  game.sponsors = rollSponsors();
  for (const p of Object.values(db.players)) {
    p.shop = [];
    fillHonseShop(p);
    rollItemShop(p);
    p.reshuffles = 0;
    p.carrots += farmOf(p).length * FARM_CARROTS;
  }
  save();
  if (game.auto.on && game.auto.left > 0) game.nextAt = Date.now() + game.auto.gapMs;
  else {
    game.auto.on = false;
    game.nextAt = null;
  }
  broadcastWorld();
  for (const id of onlinePlayerIds()) pushMe(id);
}

setInterval(() => {
  const now = Date.now();
  if (game.phase === 'lobby') {
    checkReady(now);
    // Auto mode, and everyone online has a honse in: don't make them wait the
    // full timer. With the ready check on, being ready decides that instead.
    const online = onlinePlayerIds();
    const enteredIds = new Set(game.entries.map((e) => e.playerId));
    if (!db.readyStart && game.nextAt && online.size && [...online].every((id) => enteredIds.has(id)) && game.nextAt - now > EARLY_START_MS) {
      game.nextAt = now + EARLY_START_MS;
      broadcastWorld();
    }
    if (startsAt() && now >= startsAt()) startRace();
  } else if (game.phase === 'racing') {
    stepRace(TICK_MS / 1000);
    if (game.phase === 'racing' && ++game.race.frame % 2 === 0) {
      const frame = raceFrame();
      for (const c of clients) if (c.host) sseSend(c.res, 'frame', frame);
    }
  } else if (game.phase === 'results' && now >= game.resultsUntil) {
    endResults();
  }
}, TICK_MS);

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

  // { token } -> delete this profile for good. Its honses leave the next
  // race (a race already running finishes with them) and leave the game.
  deleteProfile(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Profile not found', gone: true };
    game.entries = game.entries.filter((e) => e.playerId !== p.id);
    game.bets.delete(p.id);
    game.ready.delete(p.id);
    for (const o of db.offers.filter((x) => x.toId === p.id)) returnOffer(o);
    db.offers = db.offers.filter((x) => x.fromId !== p.id);
    for (const id of p.honses) {
      const h = db.honses[id];
      if (h) {
        h.status = 'deleted'; // kept for the history board
        h.ownerId = null;
      }
    }
    delete db.players[p.id];
    save();
    console.log(`Deleted profile: ${p.name}`);
    for (const c of clients) if (c.playerId === p.id) c.res.end();
    broadcastWorld();
    return {};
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
    const price = itemPrice(p.itemShop[i]);
    if (price > 0 && p.carrots < price) {
      return { error: `Not enough carrots: ${item.name} costs ${price}` };
    }
    p.carrots -= price;
    p.inventory.push(p.itemShop[i].key);
    p.itemShop.splice(i, 1);
    save();
    console.log(`${p.name} bought ${item.name} for ${price}`);
    return { me: publicMe(p), bought: item.name };
  },

  // { token } -> pay the Fibonacci cost for 8 fresh items.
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

  // { token, honseId, key, x, y, rot } -> fit an item from your inventory
  // into one of your honses, top-left corner at x, y.
  place(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Log in again', gone: true };
    const h = p.honses.includes(body.honseId) && db.honses[body.honseId];
    if (!h) return { error: 'That is not your honse' };
    if (honseIsRacing(h.id)) return { error: 'Wait until the race is over' };
    const key = String(body.key);
    const i = p.inventory.indexOf(key);
    if (i < 0) return { error: 'You do not have that item' };
    const x = Math.round(Number(body.x));
    const y = Math.round(Number(body.y));
    const rot = ((Math.round(Number(body.rot)) % 4) + 4) % 4;
    if (!RULES.canPlace(h, ITEMS, key, x, y, rot)) return { error: "Doesn't fit there" };
    p.inventory.splice(i, 1);
    h.items.push({ key, x, y, rot });
    save();
    return { me: publicMe(p) };
  },

  // { token, honseId, index, key, x, y, rot } -> move or turn an item that is
  // already in the honse.
  move(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Log in again', gone: true };
    const h = p.honses.includes(body.honseId) && db.honses[body.honseId];
    if (!h) return { error: 'That is not your honse' };
    if (honseIsRacing(h.id)) return { error: 'Wait until the race is over' };
    const it = h.items[Number(body.index)];
    if (!it || it.key !== body.key) return { error: 'Nothing there', me: publicMe(p) };
    const x = Math.round(Number(body.x));
    const y = Math.round(Number(body.y));
    const rot = ((Math.round(Number(body.rot)) % 4) + 4) % 4;
    const without = { ...h, items: h.items.filter((o) => o !== it) };
    if (!RULES.canPlace(without, ITEMS, it.key, x, y, rot)) return { error: "Doesn't fit there" };
    Object.assign(it, { x, y, rot });
    save();
    return { me: publicMe(p) };
  },

  // { token, honseId, index } -> take an item back out into your inventory.
  unplace(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Log in again', gone: true };
    const h = p.honses.includes(body.honseId) && db.honses[body.honseId];
    if (!h) return { error: 'That is not your honse' };
    if (honseIsRacing(h.id)) return { error: 'Wait until the race is over' };
    const it = h.items[Number(body.index)];
    if (!it) return { error: 'Nothing there' };
    h.items.splice(Number(body.index), 1);
    p.inventory.push(it.key);
    save();
    return { me: publicMe(p) };
  },

  // { token, honseId } -> pet a honse. Fills happiness, and combines any
  // recipe items sitting in it.
  pet(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Log in again', gone: true };
    const h = p.honses.includes(body.honseId) && db.honses[body.honseId];
    if (!h) return { error: 'That is not your honse' };
    const now = Date.now();
    if (now - (lastPet.get(p.id) || 0) < PET_GAP_MS) return { happiness: h.happiness || 0 };
    lastPet.set(p.id, now);
    h.happiness = Math.min(100, (h.happiness || 0) + PET_GAIN);
    const combos = honseIsRacing(h.id) ? [] : tryCombos(h);
    save();
    if (combos.length) {
      console.log(`${p.name}'s ${h.name} made ${combos.map((c) => c.result).join(', ')}`);
      return { happiness: h.happiness, combos, me: publicMe(p) };
    }
    return { happiness: h.happiness };
  },

  // { token, honseId } -> enter a honse in the next race.
  enter(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Log in again', gone: true };
    if (game.phase !== 'lobby') return { error: 'Entries open again after this race' };
    if (!p.honses.includes(body.honseId)) return { error: 'That is not your honse' };
    if (RULES.tooOld(db.honses[body.honseId])) return { error: 'Too old to race' };
    if (game.entries.some((e) => e.honseId === body.honseId)) return { error: 'Already entered' };
    if (offeredHonse(body.honseId)) return { error: 'Cancel its trade offer first' };
    if (game.entries.filter((e) => e.playerId === p.id).length >= MAX_ENTRIES) {
      return { error: `${MAX_ENTRIES} honses per race max` };
    }
    game.entries.push({ honseId: body.honseId, playerId: p.id });
    broadcastWorld();
    return {};
  },

  // { token, ready } -> say you're ready for the next race, or take it back.
  ready(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Log in again', gone: true };
    if (game.phase !== 'lobby') return { error: 'Wait until the race is over' };
    if (body.ready) game.ready.add(p.id);
    else game.ready.delete(p.id);
    checkReady(Date.now());
    broadcastWorld();
    return {};
  },

  // { token, honseId } -> pull a honse out of the next race.
  leave(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Log in again', gone: true };
    if (game.phase !== 'lobby') return { error: 'Too late, the race is on' };
    const before = game.entries.length;
    game.entries = game.entries.filter((e) => !(e.honseId === body.honseId && e.playerId === p.id));
    if (game.entries.length === before) return { error: 'That honse was not entered' };
    broadcastWorld();
    return {};
  },

  // { token, honseId, call: 'win' | 'lose', amount: -5..5 } -> bet on a honse
  // in the next race. Amount 0 removes the bet. Not capped by your carrots.
  bet(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Log in again', gone: true };
    if (game.phase !== 'lobby') return { error: 'Bets open again after this race' };
    if (!upcomingField().some((f) => f.honse.id === body.honseId)) return { error: 'That honse is not in the next race' };
    const call = body.call === 'lose' ? 'lose' : 'win';
    const amount = clamp(Math.round(Number(body.amount)) || 0, -BET_MAX, BET_MAX);
    const bets = (game.bets.get(p.id) || []).filter((b) => b.honseId !== body.honseId);
    if (amount && bets.length >= MAX_BETS) return { error: `${MAX_BETS} bets per race max` };
    if (amount) bets.push({ honseId: body.honseId, call, amount });
    game.bets.set(p.id, bets);
    broadcastWorld(); // odds changed
    return { me: publicMe(p) };
  },

  // ----- deals -----

  // { token, toId, kind: 'honse' | 'item', honseId | key, price } -> offer a
  // honse or item to another player. It is held until they answer.
  offer(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Log in again', gone: true };
    const to = db.players[body.toId];
    if (!to || to.id === p.id) return { error: 'Pick someone to trade with' };
    if (db.offers.filter((o) => o.fromId === p.id).length >= MAX_OFFERS) return { error: 'Too many open offers' };
    const price = clamp(Math.round(Number(body.price)) || 0, -MAX_PRICE, MAX_PRICE);
    const o = { id: newId(), fromId: p.id, toId: to.id, kind: body.kind === 'item' ? 'item' : 'honse', price, at: Date.now() };
    if (o.kind === 'honse') {
      const h = p.honses.includes(body.honseId) && db.honses[body.honseId];
      if (!h) return { error: 'That is not your honse' };
      if (RULES.tooOld(h)) return { error: 'Too old. Happy farm or glue' };
      if (offeredHonse(h.id)) return { error: 'Already offered' };
      if (game.entries.some((e) => e.honseId === h.id) || honseIsRacing(h.id)) return { error: 'Pull it out of the race first' };
      o.honseId = h.id;
    } else {
      const i = p.inventory.indexOf(String(body.key));
      if (i < 0) return { error: "You don't have that item" };
      o.key = p.inventory[i];
      p.inventory.splice(i, 1);
    }
    db.offers.push(o);
    save();
    pushMe(to.id);
    console.log(`${p.name} offered ${o.kind === 'honse' ? db.honses[o.honseId].name : ITEMS[o.key].name} to ${to.name} for ${price}`);
    return { me: publicMe(p) };
  },

  // { token, offerId, accept } -> answer an offer made to you.
  answer(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Log in again', gone: true };
    const o = db.offers.find((x) => x.id === body.offerId && x.toId === p.id);
    if (!o) return { error: 'That offer is gone' };
    const from = db.players[o.fromId];
    if (!body.accept || !from) {
      returnOffer(o);
      save();
      if (from) pushMe(from.id);
      return { me: publicMe(p) };
    }
    if (o.price > 0 && p.carrots < o.price) return { error: `Not enough carrots: costs ${o.price}` };
    if (o.kind === 'honse') {
      const h = db.honses[o.honseId];
      if (!h || !from.honses.includes(h.id)) {
        returnOffer(o);
        save();
        return { error: 'That honse is gone' };
      }
      from.honses = from.honses.filter((id) => id !== h.id);
      p.honses.push(h.id);
      h.ownerId = p.id;
      h.ownerName = p.name;
    } else {
      p.inventory.push(o.key);
    }
    db.offers = db.offers.filter((x) => x !== o);
    p.carrots -= o.price;
    from.carrots += o.price;
    if (o.price > 0) addFriend(from, p.name);
    if (o.price < 0) addFriend(p, from.name);
    save();
    pushMe(from.id);
    broadcastWorld();
    console.log(`${p.name} took ${from.name}'s offer for ${o.price}`);
    return { me: publicMe(p) };
  },

  // { token, offerId } -> take back an offer you made.
  cancelOffer(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Log in again', gone: true };
    const o = db.offers.find((x) => x.id === body.offerId && x.fromId === p.id);
    if (!o) return { error: 'That offer is gone' };
    returnOffer(o);
    save();
    pushMe(o.toId);
    return { me: publicMe(p) };
  },

  // { token, toId, amount } -> send carrots to another player.
  gift(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Log in again', gone: true };
    const to = db.players[body.toId];
    if (!to || to.id === p.id) return { error: 'Pick someone to gift' };
    const amount = Math.round(Number(body.amount)) || 0;
    if (amount < 1) return { error: 'Gift at least 1 carrot' };
    if (amount > p.carrots) return { error: "You don't have that many carrots" };
    p.carrots -= amount;
    to.carrots += amount;
    addFriend(to, p.name);
    save();
    pushMe(to.id);
    console.log(`${p.name} gifted ${amount} to ${to.name}`);
    return { me: publicMe(p) };
  },

  // { token, key } -> sell an item from your inventory to the AI buyer.
  sellItem(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Log in again', gone: true };
    const i = p.inventory.indexOf(String(body.key));
    if (i < 0) return { error: "You don't have that item" };
    const price = sellPrice(p.inventory[i]);
    p.inventory.splice(i, 1);
    p.carrots += price;
    save();
    return { me: publicMe(p), price };
  },

  // { token, honseId } -> sell a honse to the glue factory. Items come back.
  glue(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Log in again', gone: true };
    const h = p.honses.includes(body.honseId) && db.honses[body.honseId];
    if (!h) return { error: 'That is not your honse' };
    if (honseIsRacing(h.id)) return { error: 'Wait until the race is over' };
    if (offeredHonse(h.id)) return { error: 'Cancel its trade offer first' };
    const price = gluePrice(h);
    for (const it of h.items) p.inventory.push(it.key);
    h.items = [];
    removeHonse(p, h, 'glued');
    p.carrots += price;
    save();
    broadcastWorld();
    console.log(`${p.name} glued ${h.name} for ${price}`);
    return { me: publicMe(p), price };
  },

  // { token, honseId } -> retire an old honse to the happy farm. Items come back.
  farm(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Log in again', gone: true };
    const h = p.honses.includes(body.honseId) && db.honses[body.honseId];
    if (!h) return { error: 'That is not your honse' };
    if (honseIsRacing(h.id)) return { error: 'Wait until the race is over' };
    if (!RULES.tooOld(h)) return { error: 'It still has races left in it' };
    for (const it of h.items) p.inventory.push(it.key);
    h.items = [];
    removeHonse(p, h, 'farm');
    h.farmerId = p.id;
    save();
    broadcastWorld();
    console.log(`${p.name} sent ${h.name} to the happy farm`);
    return { me: publicMe(p), name: h.name };
  },

  // { token, honseId, younger } -> pay the vet to un-embalm one of your dead
  // honses. It comes back older, minus the `younger` years you pay extra for.
  revive(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Log in again', gone: true };
    const h = graveOf(p).find((x) => x.id === body.honseId);
    if (!h) return { error: 'That honse is not in your graveyard' };
    const age = RULES.reviveAge(h);
    const younger = clamp(Math.round(Number(body.younger)) || 0, 0, age);
    const price = RULES.revivePrice(h, younger);
    if (p.carrots < price) return { error: `Not enough carrots: the vet wants ${price}` };
    p.carrots -= price;
    h.age = age - younger;
    delete h.graveOwnerId;
    delete h.diedRace;
    giveHonse(p, h);
    save();
    broadcastWorld();
    console.log(`${p.name} revived ${h.name} for ${price}`);
    return { me: publicMe(p), name: h.name, price };
  },

  // { token, honseId } -> take a honse out of your stable as an email code.
  emailHonse(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Log in again', gone: true };
    const h = p.honses.includes(body.honseId) && db.honses[body.honseId];
    if (!h) return { error: 'That is not your honse' };
    if (honseIsRacing(h.id)) return { error: 'Wait until the race is over' };
    if (offeredHonse(h.id)) return { error: 'Cancel its trade offer first' };
    if (RULES.tooOld(h)) return { error: 'Too old. Happy farm or glue' };
    removeHonse(p, h, 'emailed');
    save();
    broadcastWorld();
    console.log(`${p.name} emailed ${h.name}`);
    return { me: publicMe(p), code: honseCode(h), name: h.name };
  },

  // { token, code } -> put an emailed honse into your stable.
  importHonse(body) {
    const p = byToken(body.token);
    if (!p) return { error: 'Log in again', gone: true };
    const h = honseFromCode(body.code);
    if (!h) return { error: "That code doesn't look like a honse" };
    const known = db.honses[h.id];
    if (known && known.status !== 'emailed') return { error: 'That honse already lives in a stable' };
    // A honse this server already knows keeps its own record, so editing the code can't change it.
    const honse = known || h;
    giveHonse(p, honse);
    save();
    broadcastWorld();
    console.log(`${p.name} imported ${honse.name}`);
    return { me: publicMe(p), name: honse.name };
  },

  // ----- host (big screen) controls -----

  hostStart() {
    if (game.phase !== 'lobby') return { error: 'A race is already on' };
    startRace();
    return {};
  },

  // { races, minutes } -> run this many races with this long between them.
  hostAuto(body) {
    const races = clamp(Math.round(Number(body.races)) || 0, 1, 99);
    const minutes = clamp(Number(body.minutes) || 0, 0.25, 60);
    game.auto = { on: true, left: races, gapMs: Math.round(minutes * 60000) };
    if (game.phase === 'lobby') game.nextAt = Date.now() + game.auto.gapMs;
    console.log(`Auto mode: ${races} races, ${minutes} min apart`);
    broadcastWorld();
    return {};
  },

  // { on } -> start races 5 seconds after every player online is ready, or don't.
  hostReady(body) {
    db.readyStart = !!body.on;
    save();
    broadcastWorld();
    return {};
  },

  hostStop() {
    game.auto.on = false;
    game.auto.left = 0;
    game.nextAt = null;
    broadcastWorld();
    return {};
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

function siteUrl(hostName) {
  return port === 80 ? `http://${hostName}` : `http://${hostName}:${port}`;
}

// Addresses phones can use, nicest first.
function siteUrls() {
  const ips = lanAddresses().map(siteUrl);
  return mdnsUp ? [siteUrl(MDNS_NAME), ...ips] : ips;
}

loadDb();
if (!Array.isArray(db.offers)) db.offers = [];
game.raceNo = db.raceNo || 1;
game.ai = rollAiField();
for (const p of Object.values(db.players)) if (p.honses.length) p.owned = true;
// Honses from before aging existed.
for (const h of Object.values(db.honses)) if (!Number.isFinite(h.age)) h.age = 3;
for (const p of Object.values(db.players)) for (const h of p.shop || []) if (!Number.isFinite(h.age)) h.age = 3;
// Honses from before the graveyard: match the dead to their owners by name,
// and get what can be known about knockouts from their race reports.
for (const h of Object.values(db.honses)) {
  const log = h.log || [];
  if (h.status === 'dead' && !h.graveOwnerId) {
    const owner = Object.values(db.players).find((p) => p.name === h.ownerName);
    if (owner) h.graveOwnerId = owner.id;
    if (log.length && log[0].dead) h.diedRace = log[0].raceNo;
  }
  const kos = log.filter((x) => x.ko && !x.dead);
  if (h.knockouts === undefined && kos.length) {
    h.knockouts = kos.length;
    h.koRace = kos[0].raceNo;
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const urlPath = url.pathname;
  if (urlPath.startsWith('/api/')) return handleApi(req, res, urlPath.slice(5));
  if (urlPath === '/events') return handleEvents(req, res, url.searchParams);
  if (urlPath === '/screen' || urlPath === '/screen/') return serveStatic(req, res, '/screen.html');
  serveStatic(req, res, urlPath);
});

function listen(i) {
  const tryPort = PORTS[i];
  server.once('error', (err) => {
    if ((err.code === 'EADDRINUSE' || err.code === 'EACCES') && i + 1 < PORTS.length) return listen(i + 1);
    console.error(`Could not start on port ${tryPort}: ${err.message}`);
    process.exit(1);
  });
  server.listen(tryPort, '0.0.0.0', () => {
    port = tryPort;
    const mdns = startMdns(MDNS_NAME, lanAddresses);
    mdns.once('listening', () => {
      mdnsUp = true;
      broadcastWorld();
    });
    console.log('\n  H O N S E is running\n');
    console.log(`  Phones:       ${siteUrl(MDNS_NAME)}  (iPhones, most laptops)`);
    for (const ip of lanAddresses()) console.log(`  or:           ${siteUrl(ip)}`);
    console.log(`  Big screen:   ${siteUrl('localhost')}/screen`);
    console.log(`\n  ${Object.keys(db.players).length} profile(s) loaded from data.json\n`);
  });
}

listen(0);
