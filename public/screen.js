'use strict';
// H O N S E big screen: host controls, players, sponsors and the track.

const $ = (id) => document.getElementById(id);
const canvas = $('track');
const ctx = canvas.getContext('2d');

let world = null;
let worldAt = 0;
let frames = { prev: null, cur: null }; // race positions, interpolated between
let pops = []; // bump and knockout text on the track: { i, text, color, at }
let feed = []; // latest knockouts: { text, at }
let showSponsors = false;
let board = null; // { players, history }
let showBoard = false;
let boardTimer = null;
const BOARD_MS = 15000; // leaderboard stays up this long after the results
let standingsAt = 0; // when the live standings last changed
const STANDINGS_MS = 400;
let showQr = false;
let qrFor = null; // the address the QR code currently shows

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function clock(ms) {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function nextInMs() {
  if (!world || world.nextInMs == null) return null;
  return Math.max(0, world.nextInMs - (Date.now() - worldAt));
}

// ---------- server ----------

async function host(action, body = {}) {
  try {
    const res = await fetch('/api/' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const r = await res.json();
    if (!r.ok) alert(r.error);
  } catch {
    alert("Can't reach the server");
  }
}

const live = new EventSource('/events?host=1');
live.addEventListener('world', (e) => {
  const prevPhase = world && world.phase;
  world = JSON.parse(e.data);
  worldAt = Date.now();
  if (world.phase === 'racing' && prevPhase !== 'racing') {
    frames = { prev: null, cur: null };
    pops = [];
    feed = [];
    showSponsors = false;
    showBoard = false;
    showQr = false;
  }
  // Results are done: show the leaderboard for a bit.
  if (world.phase === 'lobby' && prevPhase === 'results') {
    showBoard = true;
    clearTimeout(boardTimer);
    boardTimer = setTimeout(() => {
      showBoard = false;
      renderPanels();
    }, BOARD_MS);
  }
  renderPanels();
});
live.addEventListener('board', (e) => {
  board = JSON.parse(e.data);
  renderPanels();
});
live.addEventListener('frame', (e) => {
  frames.prev = frames.cur;
  frames.cur = { ...JSON.parse(e.data), at: performance.now() };
  addEvents(frames.cur.events || []);
  // Not every frame, or the names would jump around too fast to read.
  if (frames.cur.at - standingsAt > STANDINGS_MS) renderStandings();
});
const BONKS = ['BONK!', 'BUMP!', 'THWACK!', 'CLONK!', 'OOF!', 'NEIGH!'];
function addEvents(events) {
  const at = performance.now();
  for (const e of events) {
    const a = world.runners && world.runners[e.a];
    const b = world.runners && world.runners[e.b];
    if (!a) continue;
    if (e.k === 'fx') {
      const item = window.HONSE_ITEMS[e.key];
      if (!item) continue;
      pops.push({ i: e.a, text: `${item.name.toUpperCase()}!`, color: item.combo ? '#ff4fa3' : '#ffd400', combo: item.combo, at });
      if (item.combo) feed.unshift({ text: `${a.name}: ${item.name.toUpperCase()}!`, at });
    } else if (e.k === 'crowd') {
      pops.push({ i: e.a, text: ['TOMATO!', 'BOOOO!', 'SHOE!', 'CABBAGE!'][Math.floor(Math.random() * 4)], color: '#ff3b3b', at });
    } else if (e.k === 'grab') {
      const item = window.HONSE_ITEMS[e.key];
      if (!item) continue;
      pops.push({ i: e.a, text: `+${item.name}`, color: '#84e11c', at });
      if (item.combo) feed.unshift({ text: `${a.name} grabbed ${item.name.toUpperCase()}`, at });
    } else if (e.k === 'saved') {
      pops.push({ i: e.a, text: 'NOPE!', color: '#84e11c', big: true, at });
    } else if (e.k === 'trump') {
      const item = window.HONSE_ITEMS[e.key];
      if (!item || !b) continue;
      pops.push({ i: e.a, text: `${item.name.toUpperCase()}!`, color: '#22d3ee', big: true, at });
      feed.unshift({ text: `${a.name} trumped ${b.name}`, at });
    } else if (e.k === 'ko') {
      pops.push({ i: e.a, text: e.dead ? 'DEAD!' : 'KNOCKED OUT!', color: e.dead ? '#ff3b3b' : '#ffd400', big: true, at });
      const did = e.dead ? 'killed' : 'knocked out';
      feed.unshift({ text: b ? `${b.name} ${did} ${a.name}` : `${a.name} is ${e.dead ? 'dead' : 'knocked out'}`, at });
    } else if (e.n >= 8) pops.push({ i: e.a, text: BONKS[Math.floor(Math.random() * BONKS.length)], color: '#ffffff', at });
  }
  pops = pops.slice(-16);
  feed = feed.slice(0, 4);
}

live.addEventListener('error', () => {
  $('status').textContent = 'Reconnecting...';
});

// ---------- side panels ----------

function payout(n) {
  return `<span class="payout ${n < 0 ? 'neg' : ''}">${n > 0 ? '+' : ''}${n}</span>`;
}

function statusText() {
  if (!world) return 'Connecting...';
  if (world.phase === 'racing') return `Race ${world.raceNo}: GO!`;
  if (world.phase === 'results') return `Race ${world.raceNo}: results`;
  const left = nextInMs();
  return left != null ? `Race ${world.raceNo} in ${clock(left)}` : `Race ${world.raceNo}: entries open`;
}

function renderPanels() {
  if (!world) return;
  $('joinUrl').textContent = world.urls[0] || 'no network found';
  // QR code for the IP address: works on every phone, including Androids
  // that can't open honse.local.
  const ipUrl = world.urls.find((u) => !u.includes('.local')) || world.urls[0];
  if (ipUrl && ipUrl !== qrFor) {
    qrFor = ipUrl;
    $('qr').innerHTML = qrSvg(ipUrl);
  }
  $('joinAlt').textContent = world.urls.length > 1 ? `or ${world.urls.slice(1).join(' or ')}` : '';
  $('status').textContent = statusText();

  $('startBtn').disabled = world.phase !== 'lobby';
  $('stopBtn').disabled = !world.auto.on;
  $('autoStatus').textContent = world.auto.on
    ? `Auto on: ${world.auto.left} race${world.auto.left === 1 ? '' : 's'} to go, ${world.auto.gapMin} min apart`
    : 'Auto off: start races by hand';

  $('sponsors').innerHTML = world.sponsors
    .map((s) => `<div class="sponsor"><div><b>${esc(s.goal)}</b><div class="muted">${esc(s.brand)}</div></div>${payout(s.payout)}</div>`)
    .join('');
  $('showSponsorsBtn').textContent = showSponsors ? 'Hide' : 'Show';

  $('showBoardBtn').textContent = showBoard ? 'Hide board' : 'Board';
  $('showBoardBtn').disabled = world.phase !== 'lobby';

  // Every player, with the honses they've entered for the next race.
  const byPlayer = {};
  for (const e of world.entries) (byPlayer[e.playerId] = byPlayer[e.playerId] || []).push(e);
  const online = world.players.filter((p) => p.online).length;
  const ready = world.players.filter((p) => p.online && p.ready).length;
  $('playerCount').textContent = `${ready} of ${online} ready, ${world.entries.length} honses entered`;
  $('readyStart').checked = world.readyStart;
  // Try roomier layouts first and fall back until the list fits the box.
  const box = document.querySelector('.box.players');
  // During a race the live standings take the player list's place.
  const racing = world.phase !== 'lobby' && !!frames.cur;
  $('standingsBox').hidden = !racing;
  document.body.classList.toggle('racing', racing);
  box.hidden = racing;
  if (racing) renderStandings();
  const list = $('players');
  for (const mode of ['full', 'two', 'compact']) {
    list.className = mode;
    list.innerHTML = world.players
      .map((p) => {
        const mine = byPlayer[p.id] || [];
        let entered;
        if (mode === 'compact') entered = mine.map((e) => `<span class="honse-chip" style="background:${esc(e.color)}"></span>`).join('') || '-';
        else
          entered = mine.length
            ? mine.map((e) => `<span class="honse-chip" style="background:${esc(e.color)}"></span>${esc(e.name)}`).join(', ')
            : '<span class="muted">not entered</span>';
        return `<div class="player ${p.online ? 'online' : 'offline'} ${p.ready ? 'ready' : ''}"><span class="dot"></span><span class="pname">${esc(p.name)}</span><span class="entered">${entered}</span></div>`;
      })
      .join('') || '<p class="muted">Nobody yet. Join on your phone!</p>';
    if (box.scrollHeight <= box.clientHeight + 1) break;
  }

  renderOverlay();
}

// Who is where right now. Every honse gets a row that slides to its new spot.
function renderStandings() {
  const el = $('standings');
  if (!world || !world.runners || !frames.cur || !frames.cur.order) return;
  if ($('standingsBox').hidden) return world.phase === 'racing' ? renderPanels() : undefined;
  standingsAt = performance.now();
  const { runners } = world;
  const key = `${world.raceNo} ${runners.length}`;
  if (el.dataset.key !== key) {
    el.dataset.key = key;
    el.innerHTML = runners
      .map(
        (r) => `<div class="standing ${r.ai ? 'ai' : ''}"><span class="place"></span><span class="honse-chip" style="background:${esc(r.color)}"></span><span class="hname">${esc(r.name)}</span>${r.ai ? '' : `<span class="who">${esc(r.owner)}</span>`}</div>`
      )
      .join('');
  }
  // One column if the rows stay readable, two if there are too many honses.
  const n = runners.length;
  const cols = el.clientHeight / n >= 18 ? 1 : 2;
  const perCol = Math.ceil(n / cols);
  const rowH = Math.max(15, Math.min(28, el.clientHeight / perCol)); // never too small to read
  const fit = Math.floor(el.clientHeight / rowH + 0.01); // rows that fit in a column
  const more = Math.max(0, n - cols * Math.min(perCol, fit));
  $('standingsMore').textContent = more ? `top ${n - more} of ${n}` : '';
  const inCol = Math.min(perCol, fit);
  el.className = cols === 2 ? 'two' : '';
  el.style.setProperty('--row', `${rowH}px`);
  frames.cur.order.forEach((i, spot) => {
    const row = el.children[i];
    const out = frames.cur.hp[i] <= 0;
    const home = frames.cur.d[i] >= world.lap * world.laps;
    row.style.transform = `translate(${Math.floor(spot / inCol) * 100}%, ${(spot % inCol) * rowH}px)`;
    row.hidden = spot >= inCol * cols;
    row.classList.toggle('out', out);
    row.classList.toggle('home', home);
    row.firstChild.textContent = !out ? spot + 1 : frames.cur.dead[i] ? 'DEAD' : 'KO';
  });
}

function qrSvg(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

function renderOverlay() {
  const el = $('overlay');
  if (showQr && qrFor) {
    el.innerHTML = `<div class="card qr-card"><h1>Scan to join</h1>${qrSvg(qrFor)}<div class="qr-url">${esc(qrFor)}</div></div>`;
    el.hidden = false;
  } else if (world.phase === 'results' && world.results) {
    const rows = world.results
      .slice(0, 10)
      .map(
        (r) => `
        <div class="result ${r.place === 1 ? 'first' : ''}">
          <span class="place">${r.dead ? 'DEAD' : r.ko ? 'KO' : `#${r.place}`}</span>
          <span class="honse-chip" style="background:${esc(r.color)}"></span>${esc(r.name)}${r.kos > r.kills ? `<span class="kos">${r.kos - r.kills} KO</span>` : ''}${r.kills ? `<span class="kos">${r.kills} kill${r.kills === 1 ? '' : 's'}</span>` : ''}
          <span class="who">${r.ai ? 'AI' : esc(r.owner)}</span>
          <span class="won">${r.ai ? '' : payout(r.carrots)}</span>
        </div>`
      )
      .join('');
    const sponsorRows = (world.sponsorWins || [])
      .filter((s) => s.honse)
      .map((s) => `<div class="sponsor-win"><b>${esc(s.goal)}:</b> ${esc(s.honse)}${s.owner && s.owner !== 'AI' ? ` (${esc(s.owner)})` : ''} ${payout(s.carrots)}</div>`)
      .join('');
    el.innerHTML = `<div class="card"><h1>Race ${world.raceNo} results</h1>${rows}${sponsorRows ? `<div class="sponsor-wins">${sponsorRows}</div>` : ''}</div>`;
    el.hidden = false;
  } else if (showBoard && board && world.phase === 'lobby') {
    const rows = board.players
      .map(
        (p) => `
        <div class="leader ${p.rank === 1 ? 'first' : ''}">
          <span class="place">#${p.rank}</span>
          <div class="leader-info"><b>${esc(p.name)}</b><span>${p.honses.map(esc).join(', ') || 'No honses'}</span></div>
          <span class="payout ${p.carrots < 0 ? 'neg' : ''}">${p.carrots}</span>
        </div>`
      )
      .join('');
    // Two columns once there are more players than one column can hold.
    const n = board.players.length;
    el.innerHTML = `<div class="card board-card"><h1>Leaderboard</h1><div class="leaders ${n > 8 ? 'two' : ''}" style="--rows:${Math.ceil(n / 2)}">${rows || '<p>Nobody yet. Join on your phone!</p>'}</div></div>`;
    el.hidden = false;
  } else if (showSponsors && world.phase === 'lobby') {
    const rows = world.sponsors
      .map((s) => `<div class="big-sponsor"><div><b>${esc(s.goal)}</b><span class="muted">${esc(s.brand)}</span></div>${payout(s.payout)}</div>`)
      .join('');
    el.innerHTML = `<div class="card"><h1>Race ${world.raceNo} sponsors</h1>${rows}</div>`;
    el.hidden = false;
  } else {
    el.hidden = true;
  }
}

$('qr').onclick = () => {
  showQr = !showQr;
  renderPanels();
};
$('startBtn').onclick = () => host('hostStart');
$('autoBtn').onclick = () => host('hostAuto', { races: $('autoRaces').value, minutes: $('autoMinutes').value });
$('readyStart').onchange = () => host('hostReady', { on: $('readyStart').checked });
$('stopBtn').onclick = () => host('hostStop');
$('showSponsorsBtn').onclick = () => {
  showSponsors = !showSponsors;
  showBoard = false;
  renderPanels();
};

$('showBoardBtn').onclick = () => {
  clearTimeout(boardTimer);
  showBoard = !showBoard;
  showSponsors = false;
  showQr = false;
  renderPanels();
};

// Countdown text ticks on its own.
setInterval(() => {
  if (world) $('status').textContent = statusText();
}, 250);

// ---------- track ----------

// A stadium-shaped track. frac 0 is the start/finish line at the left end
// of the top straight; honses run clockwise.
function geometry(count) {
  const W = canvas.clientWidth;
  const H = canvas.clientHeight;
  const m = 20;
  const r = (H - 2 * m) / 2;
  const a = Math.max(0, (W - 2 * m) / 2 - r);
  const band = Math.min(r * 0.5, Math.max(70, count * 6));
  const rc = r - band / 2; // centre line of the track
  return { W, H, cx: W / 2, cy: H / 2, a, band, rc, P: 4 * a + 2 * Math.PI * rc };
}

function posAt(g, frac, off) {
  const R = g.rc + off;
  let L = (((frac % 1) + 1) % 1) * g.P;
  if (L < 2 * g.a) return { x: g.cx - g.a + L, y: g.cy - R };
  L -= 2 * g.a;
  const arc = Math.PI * g.rc;
  if (L < arc) {
    const th = -Math.PI / 2 + (L / arc) * Math.PI;
    return { x: g.cx + g.a + R * Math.cos(th), y: g.cy + R * Math.sin(th) };
  }
  L -= arc;
  if (L < 2 * g.a) return { x: g.cx + g.a - L, y: g.cy + R };
  L -= 2 * g.a;
  const th = Math.PI / 2 + (L / arc) * Math.PI;
  return { x: g.cx - g.a + R * Math.cos(th), y: g.cy + R * Math.sin(th) };
}

function stadiumPath(g, R) {
  ctx.beginPath();
  ctx.moveTo(g.cx - g.a, g.cy - R);
  ctx.lineTo(g.cx + g.a, g.cy - R);
  ctx.arc(g.cx + g.a, g.cy, R, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(g.cx - g.a, g.cy + R);
  ctx.arc(g.cx - g.a, g.cy, R, Math.PI / 2, (3 * Math.PI) / 2);
  ctx.closePath();
}

function drawTrack(g, lanes) {
  // Black edges, sand surface.
  stadiumPath(g, g.rc);
  ctx.lineWidth = g.band + 8;
  ctx.strokeStyle = '#1b1b1b';
  ctx.stroke();
  ctx.lineWidth = g.band;
  ctx.strokeStyle = '#f0c27b';
  ctx.stroke();

  // Lane lines for small fields.
  if (lanes > 1 && lanes <= 10) {
    ctx.setLineDash([10, 12]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    for (let i = 1; i < lanes; i++) {
      stadiumPath(g, g.rc - g.band / 2 + (g.band * i) / lanes);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  // Checkered start/finish line.
  const x = g.cx - g.a;
  const top = g.cy - g.rc - g.band / 2;
  const sq = 8;
  for (let y = 0; y < g.band; y += sq) {
    for (let c = 0; c < 2; c++) {
      ctx.fillStyle = (Math.floor(y / sq) + c) % 2 ? '#1b1b1b' : '#ffffff';
      ctx.fillRect(x - sq + c * sq, top + y, sq, Math.min(sq, g.band - y));
    }
  }
}

// y is 0 (inside) to 1 (outside). The margin keeps bodies on the sand.
function laneOffset(g, y) {
  return (y - 0.5) * (g.band - 16);
}

function drawHpBar(x, top, w, share) {
  const bw = Math.max(16, w);
  const left = Math.round(x - bw / 2);
  ctx.fillStyle = '#1b1b1b';
  ctx.fillRect(left - 1, top - 1, bw + 2, 5);
  ctx.fillStyle = share > 0.5 ? '#84e11c' : share > 0.25 ? '#ff8a1f' : '#ff3b3b';
  ctx.fillRect(left, top, Math.max(1, bw * share), 3);
}

function drawHonse(h, x, y, cell, label, t, moving) {
  const w = h.w * cell;
  const hh = h.h * cell;
  const left = Math.round(x - w / 2);
  const top = Math.round(y - hh / 2);
  // Legs, trotting when moving.
  const step = moving ? Math.sin(t * 18 + x) * 2 : 0;
  ctx.fillStyle = '#1b1b1b';
  ctx.fillRect(left + 1, top + hh, 3, 4 + step);
  ctx.fillRect(left + w - 4, top + hh, 3, 4 - step);
  // Body. Crazy honses get clashing stripes.
  ctx.fillStyle = h.color;
  ctx.fillRect(left, top, w, hh);
  if (h.crazy && h.color2) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, w, hh);
    ctx.clip();
    ctx.fillStyle = h.color2;
    const band = Math.max(3, cell / 2);
    for (let s = -hh; s < w; s += band * 2) {
      ctx.beginPath();
      ctx.moveTo(left + s, top + hh);
      ctx.lineTo(left + s + band, top + hh);
      ctx.lineTo(left + s + band + hh, top);
      ctx.lineTo(left + s + hh, top);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#1b1b1b';
  ctx.strokeRect(left, top, w, hh);
  if (Math.min(w, hh) >= 12) {
    ctx.fillStyle = '#1b1b1b';
    ctx.font = `900 ${Math.floor(Math.min(w, hh) * 0.75)}px "Arial Black", Impact, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('H', x, top + hh / 2 + 1);
  }
  if (label) {
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeText(label, x, top - 3);
    ctx.fillStyle = '#1b1b1b';
    ctx.fillText(label, x, top - 3);
  }
}

// ----- statuses, drawn as simple shapes around the honse -----

function dot(x, y, size, color) {
  ctx.fillStyle = '#1b1b1b';
  ctx.fillRect(x - size / 2 - 1, y - size / 2 - 1, size + 2, size + 2);
  ctx.fillStyle = color;
  ctx.fillRect(x - size / 2, y - size / 2, size, size);
}

// Behind the honse: puddles, speed lines, rats.
function drawUnder(st, r, x, y, cell, t) {
  const w = r.w * cell;
  const h = r.h * cell;
  const puddle = (color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y + h / 2 + 3, w / 2 + 9, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  if (st.includes('sticky')) puddle('#6b4a1f');
  if (st.includes('greased')) puddle('rgba(80,170,255,0.75)');
  if (st.includes('ratking')) {
    const rats = Math.max(4, Math.round(w / 6));
    for (let i = 0; i < rats; i++) dot(x - w / 2 - 4 + ((w + 8) * i) / (rats - 1), y + h / 2 + 4 + Math.sin(t * 25 + i * 2) * 2, 5, '#8a8a8a');
  }
  if (st.includes('zoom') || st.includes('caffeinated')) {
    ctx.strokeStyle = st.includes('zoom') ? '#ffffff' : '#7a4a21';
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const ring = ((t * 2 + i / 3) % 1) * 14;
      ctx.globalAlpha = 1 - ring / 14;
      ctx.strokeRect(x - w / 2 - ring, y - h / 2 - ring, w + ring * 2, h + ring * 2);
    }
    ctx.globalAlpha = 1;
  }
}

// In front: flames, rain clouds, hearts, thoughts.
function drawOver(st, r, x, y, cell, t) {
  const w = r.w * cell;
  const h = r.h * cell;
  const top = y - h / 2;
  if (st.includes('fire')) {
    const n = Math.max(3, Math.round(w / 6));
    for (let i = 0; i < n; i++) {
      const fx = x - w / 2 + (w * (i + 0.5)) / n;
      const fh = 9 + Math.sin(t * 20 + i * 2.3) * 4;
      for (const [k, color] of [[1, '#ff3b3b'], [0.55, '#ffd400']]) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(fx - 5 * k, top + 3);
        ctx.lineTo(fx, top + 3 - fh * k * 1.4);
        ctx.lineTo(fx + 5 * k, top + 3);
        ctx.fill();
      }
    }
  }
  const side = x + w / 2 + 9;
  if (st.includes('depressed')) {
    dot(x - 5, top - 8, 9, '#5a6b8c');
    dot(x + 5, top - 9, 11, '#5a6b8c');
    ctx.fillStyle = '#3b6bff';
    for (let i = 0; i < 4; i++) ctx.fillRect(x - 9 + i * 6, top - 1 + ((t * 30 + i * 5) % 14), 2, 5);
  }
  if (st.includes('love')) {
    for (let i = 0; i < 2; i++) {
      const up = (t * 18 + i * 9) % 18;
      dot(side - 3 + i * 6, top + 6 - up, 6, '#ff4fa3');
    }
  }
  if (st.includes('possessed')) {
    dot(x - Math.max(4, w / 4), y - 2, 4, '#ff0000');
    dot(x + Math.max(4, w / 4), y - 2, 4, '#ff0000');
  }
  const word = st.includes('nap') ? 'zzz' : st.includes('dread') ? 'why?' : st.includes('haunted') ? 'boo' : '';
  if (word) {
    ctx.font = '900 14px "Arial Black", Impact, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeText(word, side - 3, y + Math.sin(t * 4) * 2);
    ctx.fillStyle = '#5b1f8c';
    ctx.fillText(word, side - 3, y + Math.sin(t * 4) * 2);
  }
}

function infieldText(g, big, small) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(27,27,27,0.85)';
  ctx.font = `900 ${Math.min(64, g.rc * 0.35)}px "Arial Black", Impact, sans-serif`;
  ctx.fillText(big, g.cx, g.cy - 14);
  if (small) {
    ctx.font = `700 ${Math.min(24, g.rc * 0.14)}px system-ui, sans-serif`;
    ctx.fillText(small, g.cx, g.cy + Math.min(40, g.rc * 0.25));
  }
}

// Before a race: entered honses wait in the infield, each with its name.
function drawPaddock(g, list, t) {
  const inner = g.rc - g.band / 2;
  const boxW = 2 * g.a + inner * 1.3;
  const boxH = inner * 1.45;
  const top = g.cy - boxH / 2;
  const fill = Math.max(0, world.minRunners - list.length);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(27,27,27,0.85)';
  const titleSize = Math.min(56, boxH * 0.16);
  ctx.font = `900 ${titleSize}px "Arial Black", Impact, sans-serif`;
  ctx.fillText(`RACE ${world.raceNo}`, g.cx, top);
  ctx.font = `700 ${Math.min(20, boxH * 0.06)}px system-ui, sans-serif`;
  const sub = list.length
    ? `${list.length} entered${fill ? `, ${fill} AI honse${fill === 1 ? '' : 's'} will fill in` : ''}`
    : 'Waiting for honses. Enter yours on your phone!';
  ctx.fillText(sub, g.cx, top + titleSize + 4);
  if (!list.length) return;

  const gridTop = top + titleSize + 34;
  const gridH = boxH - (gridTop - top);
  const cols = Math.min(list.length, Math.max(1, Math.round(Math.sqrt((list.length * boxW) / gridH))));
  const rows = Math.ceil(list.length / cols);
  const cw = boxW / cols;
  const ch = gridH / rows;
  const cell = Math.max(3, Math.min(10, Math.floor(Math.min(cw / 8, (ch - 18) / 6))));
  const nameSize = Math.max(10, Math.min(15, ch * 0.18));
  list.forEach((e, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = g.cx - boxW / 2 + cw * (col + 0.5);
    const y = gridTop + ch * row + (ch - nameSize - 6) / 2;
    drawHonse(e, x, y + Math.sin(t * 2 + i) * 2, cell, '', t, false);
    ctx.font = `700 ${nameSize}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#1b1b1b';
    const label = `${e.name} (${e.playerName})`;
    ctx.fillText(fitText(label, cw - 8), x, y + (e.h * cell) / 2 + 8);
  });
}

function fitText(text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 3 && ctx.measureText(s + '...').width > maxW) s = s.slice(0, -1);
  return s + '...';
}

// Start of a race: announce the honses that were petted enough.
function drawHappy(g, happy) {
  const label = { fast: 'Fast', hit: 'Hit', horse: 'Horse', pretty: 'Pretty', winning: 'Winning', shoe: 'Shoe' };
  const size = Math.min(26, g.rc * 0.13);
  const shown = happy.slice(0, 5);
  const top = g.cy - ((shown.length + 1) * size * 1.3) / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#ff4fa3';
  ctx.font = `900 ${size * 1.4}px "Arial Black", Impact, sans-serif`;
  ctx.fillText('HAPPY HONSES', g.cx, top - size * 0.4);
  ctx.fillStyle = '#1b1b1b';
  ctx.font = `900 ${size}px "Arial Black", Impact, sans-serif`;
  shown.forEach((r, i) => {
    ctx.fillText(`${r.name}: +${r.boost.amount} ${label[r.boost.stat]}`, g.cx, top + size * 1.3 * (i + 1));
  });
  if (happy.length > shown.length) {
    ctx.fillText(`and ${happy.length - shown.length} more`, g.cx, top + size * 1.3 * (shown.length + 1));
  }
}

function cellSize(n) {
  return n <= 8 ? 7 : n <= 16 ? 5 : 4;
}

function draw(now) {
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth;
  const H = canvas.clientHeight;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const t = now / 1000;

  if (!world) return requestAnimationFrame(draw);

  if (world.phase === 'lobby') {
    const g = geometry(8);
    drawTrack(g, 8);
    drawPaddock(g, world.entries, t);
  } else if (world.runners) {
    const runners = world.runners;
    const n = runners.length;
    const g = geometry(n);
    drawTrack(g, n);
    const cell = cellSize(n);
    const { prev, cur } = frames;
    const alpha = cur ? Math.min(1, (now - cur.at) / 100) : 0;
    let leader = 0;
    const at = runners.map((r, i) => {
      const mix = (key) => (!cur ? 0 : prev ? prev[key][i] + (cur[key][i] - prev[key][i]) * alpha : cur[key][i]);
      const d = mix('d');
      const y = cur ? mix('y') : (i + 0.5) / n;
      leader = Math.max(leader, d);
      return { d, hp: cur ? cur.hp[i] : r.maxHp, ...posAt(g, d / world.lap, laneOffset(g, y)) };
    });
    // Dropped items, waiting to be run over.
    for (const [key, d, y] of (cur && cur.drops) || []) {
      const item = window.HONSE_ITEMS[key];
      if (!item) continue;
      const p = posAt(g, d / world.lap, laneOffset(g, y));
      const c = item.combo ? 5 : 4;
      const bob = Math.sin(t * 5 + d) * 2;
      const iw = Math.max(...item.cells.map((q) => q[0])) + 1;
      const ih = Math.max(...item.cells.map((q) => q[1])) + 1;
      for (const pass of [1, 0]) {
        ctx.fillStyle = pass ? '#1b1b1b' : item.color;
        for (const [cx, cy] of item.cells) ctx.fillRect(p.x + (cx - iw / 2) * c - pass * 2, p.y + (cy - ih / 2) * c + bob - pass * 2, c + pass * 4, c + pass * 4);
      }
    }
    // Dead honses lie on their backs, under everyone else. Knocked out ones
    // just sit there seeing stars.
    runners.forEach((r, i) => {
      if (at[i].hp > 0) return;
      if (!(cur && cur.dead && cur.dead[i])) {
        ctx.globalAlpha = 0.65;
        drawHonse(r, at[i].x, at[i].y, cell, '', t, false);
        ctx.globalAlpha = 1;
        for (let k = 0; k < 3; k++) {
          const turn = t * 3 + (k * Math.PI * 2) / 3;
          dot(at[i].x + Math.cos(turn) * (r.w * cell * 0.4 + 5), at[i].y - (r.h * cell) / 2 - 5 + Math.sin(turn) * 3, 2.5, '#ffd400');
        }
        return;
      }
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.translate(at[i].x, at[i].y);
      ctx.rotate(Math.PI);
      drawHonse(r, 0, 0, cell, '', t, false);
      ctx.restore();
    });
    runners.forEach((r, i) => {
      const p = at[i];
      if (p.hp <= 0) return;
      const moving = world.phase === 'racing' && p.d < world.lap * world.laps;
      const st = (cur && cur.st && cur.st[i]) || [];
      const size = st.includes('tiny') ? Math.max(2, cell / 2) : cell;
      const shake = st.includes('caffeinated') ? Math.sin(t * 70 + i) * 2 : 0;
      drawUnder(st, r, p.x, p.y, size, t);
      ctx.globalAlpha = st.includes('haunted') ? 0.5 : 1;
      drawHonse(r, p.x + shake, p.y, size, n <= 16 ? r.name : '', t, moving && !st.includes('dread') && !st.includes('nap'));
      ctx.globalAlpha = 1;
      drawOver(st, r, p.x, p.y, size, t);
      drawHpBar(p.x, p.y + (r.h * size) / 2 + 7, r.w * size, p.hp / r.maxHp);
    });
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    pops = pops.filter((p) => now - p.at < (p.big || p.combo ? 1400 : p.color === '#ffffff' ? 700 : 1100));
    for (const p of pops) {
      const age = now - p.at;
      const spot = at[p.i];
      if (!spot) continue;
      ctx.font = `900 ${p.big ? 30 : p.combo ? 22 : 15}px "Arial Black", Impact, sans-serif`;
      ctx.lineWidth = p.big ? 6 : 4;
      ctx.strokeStyle = '#1b1b1b';
      const half = ctx.measureText(p.text).width / 2 + 6; // keep long names on the track
      const px = Math.max(half, Math.min(W - half, spot.x));
      ctx.strokeText(p.text, px, Math.max(16, spot.y - 22 - age / 40));
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, px, Math.max(16, spot.y - 22 - age / 40));
    }
    const happy = runners.filter((r) => r.boost);
    if (world.phase === 'racing' && happy.length && cur && cur.t < 4) {
      drawHappy(g, happy);
    } else if (world.phase === 'racing') {
      const alive = at.filter((p) => p.hp > 0).length;
      const lap = Math.min(world.laps, Math.floor(leader / world.lap) + 1);
      infieldText(g, `RACE ${world.raceNo}`, `${alive} of ${n} still going${world.laps > 1 ? `. Lap ${lap} / ${world.laps}` : ''}`);
      const size = Math.min(18, g.rc * 0.09);
      ctx.font = `700 ${size}px system-ui, sans-serif`;
      feed.forEach((f, i) => {
        ctx.globalAlpha = 1 - i * 0.2;
        ctx.fillText(fitText(f.text, 2 * g.a + g.rc), g.cx, g.cy + Math.min(40, g.rc * 0.25) + (i + 1.6) * size * 1.25);
      });
      ctx.globalAlpha = 1;
    }
  }
  requestAnimationFrame(draw);
}

requestAnimationFrame(draw);
