'use strict';
// H O N S E server. No dependencies: run with `node server.js`.

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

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

let db = { players: {} };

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

// ---------- players ----------

const newId = () => crypto.randomBytes(6).toString('hex');
const newToken = () => crypto.randomBytes(18).toString('hex');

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
function publicMe(p) {
  return {
    id: p.id,
    name: p.name,
    carrots: p.carrots,
    honses: p.honses,
    inventory: p.inventory,
    friends: p.friends,
    createdAt: p.createdAt,
  };
}

function makePlayer(name, token, id) {
  return {
    id: id || newId(),
    token: token || newToken(),
    name,
    carrots: START_CARROTS,
    honses: [],
    inventory: [],
    friends: [],
    createdAt: Date.now(),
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
    if (p) return { me: publicMe(p) };

    const b = body.backup;
    if (!body.token || !b || typeof b !== 'object') return { error: 'Profile not found', gone: true };

    let name = cleanName(b.name) || 'Honse Fan';
    for (let i = 2; nameTaken(name); i++) name = `${cleanName(b.name).slice(0, MAX_NAME - 3)} ${i}`;
    const id = typeof b.id === 'string' && !db.players[b.id] ? b.id : undefined;
    const r = makePlayer(name, String(body.token), id);
    if (Number.isFinite(b.carrots)) r.carrots = Math.round(b.carrots);
    if (Array.isArray(b.honses)) r.honses = b.honses;
    if (Array.isArray(b.inventory)) r.inventory = b.inventory;
    if (Array.isArray(b.friends)) r.friends = b.friends.map(cleanName).filter(Boolean);
    if (Number.isFinite(b.createdAt)) r.createdAt = b.createdAt;
    db.players[r.id] = r;
    save();
    console.log(`Restored profile from phone cache: ${r.name}`);
    return { me: publicMe(r), restored: true };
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
