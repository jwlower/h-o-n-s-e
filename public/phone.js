'use strict';
// H O N S E phone client.

const MAX_PROFILES = 3;
const LS_PROFILES = 'honse.profiles'; // [{ token, me }]
const LS_CURRENT = 'honse.current'; // token of the profile in use

const state = {
  profiles: loadProfiles(),
  token: null,
  me: null,
  tab: 'stable',
  stableMode: 'honses', // 'honses' or 'items'
  sel: {}, // selected entry per strip
  page: {}, // page number per strip
  editing: null, // id of the honse open in the item editor
  petting: null, // id of the honse open in the pet zone
  report: null, // id of the honse whose race reports are open
  reportAt: 0, // which report: 0 is the latest race
  raceMode: 'enter', // 'enter' or 'bet'
  board: null, // { players, history } from the server
  boardMode: 'players', // 'players', 'history' or 'grave'
  graveMode: 'dead', // 'dead' or 'knocked'
  vet: null, // id of the dead honse at the vet
  younger: 0, // years to take off when reviving
  reviveMix: 0, // shuffles the words on the revive buttons
  deal: null, // open deals screen
  tradeKind: 'honse',
  dealTo: null, // player id for trades and gifts
  dealPrice: 5,
  giftAmt: 1,
  offerIdx: 0,
  emailed: null, // { name, code } of the honse just emailed
  importCode: '',
  betCall: 'win',
  betAmount: 1,
  editItem: null, // item key picked in the tray
  editSel: null, // index of the placed item that is selected
  rot: 0, // rotation of the picked item, quarter turns
  busy: false,
};

const app = document.getElementById('app');

// ---------- storage ----------

function loadProfiles() {
  try {
    const list = JSON.parse(localStorage.getItem(LS_PROFILES) || '[]');
    return Array.isArray(list) ? list.filter((p) => p && p.token && p.me) : [];
  } catch {
    return [];
  }
}

function saveProfiles() {
  localStorage.setItem(LS_PROFILES, JSON.stringify(state.profiles));
}

// Keep the phone's cached copy of a profile up to date. The server can
// rebuild a profile from this copy if its own data was lost.
function cacheMe(token, me) {
  const i = state.profiles.findIndex((p) => p.token === token);
  if (i >= 0) state.profiles[i].me = me;
  else state.profiles.push({ token, me });
  saveProfiles();
}

// ---------- server ----------

async function api(action, data = {}) {
  let res;
  try {
    res = await fetch('/api/' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: state.token, ...data }),
    });
  } catch {
    return { ok: false, error: "Can't reach the H O N S E server. Same Wi-Fi?" };
  }
  try {
    return await res.json();
  } catch {
    return { ok: false, error: `Server error (${res.status})` };
  }
}

// ---------- actions ----------

async function createProfile(name) {
  if (state.profiles.length >= MAX_PROFILES) return toast('3 profiles max on this phone');
  state.busy = true;
  render();
  const r = await api('create', { name, token: undefined });
  state.busy = false;
  if (!r.ok) {
    render();
    return toast(r.error);
  }
  cacheMe(r.token, r.me);
  enter(r.token, r.me);
}

async function playProfile(token) {
  const saved = state.profiles.find((p) => p.token === token);
  if (!saved) return;
  state.busy = true;
  render();
  const r = await api('login', { token, backup: saved.me });
  state.busy = false;
  if (!r.ok) {
    render();
    return toast(r.error);
  }
  if (r.restored) toast('Server forgot you, restored from this phone');
  cacheMe(token, r.me);
  enter(token, r.me);
}

function enter(token, me) {
  state.token = token;
  state.me = me;
  state.tab = 'stable';
  state.report = null;
  localStorage.setItem(LS_CURRENT, token);
  connectLive();
  render();
}

function switchProfile() {
  state.token = null;
  state.me = null;
  state.world = null;
  state.board = null;
  if (state.live) state.live.close();
  state.live = null;
  localStorage.removeItem(LS_CURRENT);
  render();
}

// Live updates from the server: race status ('world') and our own profile
// ('me', for example new shops after a race).
function connectLive() {
  if (state.live) state.live.close();
  const live = new EventSource('/events?token=' + encodeURIComponent(state.token));
  live.addEventListener('world', (e) => {
    const before = state.world && state.world.phase;
    state.world = JSON.parse(e.data);
    state.worldAt = Date.now();
    render();
    if (state.world.phase === 'results' && before === 'racing') {
      const out = state.world.results.filter((r) => r.ko && r.ownerId === state.me.id);
      if (out.length) toast(out.map((r) => `${r.name} ${r.dead ? 'died' : 'got knocked out'}`).join('. '));
    }
  });
  live.addEventListener('board', (e) => {
    state.board = JSON.parse(e.data);
    if (state.tab === 'board') render();
  });
  live.addEventListener('me', (e) => setMe(JSON.parse(e.data)));
  state.live = live;
}

// Deletes the profile on the server too: its honses leave the next race.
async function forgetProfile(token) {
  const p = state.profiles.find((x) => x.token === token);
  if (!p) return;
  const ok = confirm(`Delete ${p.me.name}?\n\nTheir honses and items are gone for good.`);
  if (!ok) return;
  state.busy = true;
  render();
  const r = await api('deleteProfile', { token });
  state.busy = false;
  if (!r.ok && !r.gone) {
    render();
    return toast(r.error);
  }
  state.profiles = state.profiles.filter((x) => x.token !== token);
  saveProfiles();
  if (localStorage.getItem(LS_CURRENT) === token) localStorage.removeItem(LS_CURRENT);
  render();
  toast(`${p.me.name} deleted`);
}

// ---------- views ----------
// Rule: every screen fits on one phone screen. No scrolling. Long lists
// become a strip of thumbnails (paged) with one detail panel below.

const ITEMS = window.HONSE_ITEMS;
const RULES = window.HONSE_RULES;
const PAGE_SIZE = 5;

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function carrots(n) {
  return `<span class="carrots${n < 0 ? ' neg' : ''}">${n}</span>`;
}

function priceTag(price) {
  if (price < 0) return `<span class="price neg">Pays you ${-price}</span>`;
  if (price === 0) return `<span class="price">Free</span>`;
  return `<span class="price">${price}</span>`;
}

function titleHtml() {
  return `<div class="title">${'HONSE'
    .split('')
    .map((c) => `<span>${c}</span>`)
    .join('')}</div>
    <p class="tagline">the H is for honse</p>`;
}

function pickView() {
  const slots = state.profiles
    .map(
      (p) => `
      <div class="slot">
        <button class="play" data-act="play" data-token="${esc(p.token)}" ${state.busy ? 'disabled' : ''}>
          <span>${esc(p.me.name)}</span>${carrots(p.me.carrots)}
        </button>
        <button class="ghost small" data-act="forget" data-token="${esc(p.token)}" aria-label="Delete ${esc(p.me.name)}">X</button>
      </div>`
    )
    .join('');

  const full = state.profiles.length >= MAX_PROFILES;
  const form = full
    ? `<p class="muted">3 profiles max on this phone. Delete one to make another.</p>`
    : `<form id="newForm">
         <input type="text" id="newName" maxlength="20" placeholder="Your name" autocomplete="off" required>
         <button class="pink wide" type="submit" ${state.busy ? 'disabled' : ''}>Make profile</button>
       </form>`;

  return `
    <div class="pick">
      ${titleHtml()}
      ${state.profiles.length ? `<section class="box"><h2>Play as</h2>${slots}</section>` : ''}
      <section class="box">
        <h2>New profile</h2>
        ${form}
      </section>
    </div>`;
}

// [key, label, built yet]
const TABS = [
  ['stable', 'Stable', true],
  ['honses', 'Honses', true],
  ['items', 'Items', true],
  ['race', 'Race', true],
  ['deals', 'Deals', true],
  ['board', 'Board', true],
];

const STATS = [
  ['fast', 'Fast'],
  ['hit', 'Hit'],
  ['horse', 'Horse'],
  ['pretty', 'Pretty'],
  ['winning', 'Winning'],
  ['shoe', 'Shoe'],
];

// A honse drawn as its slot grid with a big H on top.
function honseArt(h, maxPx = 96) {
  const cell = Math.max(4, Math.min(26, Math.floor(maxPx / Math.max(h.w, h.h))));
  const occ = RULES.occupancy(h, ITEMS);
  const slots = occ
    .flat()
    .map((i) => (i < 0 ? '<i></i>' : `<i class="full" style="background:${esc(ITEMS[h.items[i].key].color)}"></i>`))
    .join('');
  return `
    <div class="honse ${RULES.tooOld(h) ? 'old' : ''} ${h.crazy ? 'crazy' : ''}" style="--c:${esc(h.color)};--c2:${esc(h.color2 || h.color)};--cell:${cell}px;--w:${h.w};--h:${h.h}">
      <div class="body">${slots}<b>H</b></div>
      <div class="legs"><span></span><span></span></div>
    </div>`;
}

// An item drawn as its slot shape.
function itemArt(key, cell = 18, rot = 0) {
  const item = ITEMS[key];
  const shape = RULES.itemCells(ITEMS, key, rot);
  const w = Math.max(...shape.map((c) => c[0])) + 1;
  const h = Math.max(...shape.map((c) => c[1])) + 1;
  const cells = shape
    .map(([x, y]) => `<i style="grid-column:${x + 1};grid-row:${y + 1}"></i>`)
    .join('');
  return `<div class="item-art" style="--c:${esc(item.color)};--cell:${cell}px;--w:${w};--h:${h}">${cells}</div>`;
}

function statBars(base) {
  return `<div class="stats">${STATS.map(
    ([key, label]) => `
      <div class="stat">
        <span class="label">${label}</span>
        <span class="bar">${'<i></i>'.repeat(Math.max(0, Math.min(11, base[key])))}</span>
        <span class="num">${base[key]}</span>
      </div>`
  ).join('')}</div>`;
}

function statChips(stats) {
  return STATS.filter(([key]) => stats[key])
    .map(([key, label]) => {
      const v = stats[key];
      return `<span class="chip ${v < 0 ? 'bad' : ''}">${v > 0 ? '+' : ''}${v} ${label}</span>`;
    })
    .join('');
}

function ageChip(item) {
  if (!item.age) return '';
  return `<span class="chip ${item.age > 0 ? 'bad' : ''}">${item.age > 0 ? '+' : ''}${item.age} age${item.once ? '' : ' a race'}</span>`;
}

// Slot size that keeps big combo items inside the detail panel.
function itemCell(key) {
  const size = Math.max(...ITEMS[key].cells.map((p) => Math.max(p[0], p[1]))) + 1;
  return Math.min(24, Math.floor(104 / size) - 2);
}

// Item thumbnails: small items get bigger cells so they stay visible.
function itemThumb(key, rot = 0) {
  const c = ITEMS[key].cells;
  const size = Math.max(...c.map((p) => Math.max(p[0], p[1]))) + 1;
  return itemArt(key, Math.min(16, Math.floor(40 / size)), rot);
}

// A strip of thumbnails with paging arrows when there are more than fit.
// entries: [{ id, thumb, badge }]
// `all` shows every entry at once, in rows of 4, instead of paging.
function strip(group, entries, selId, all) {
  const pages = all ? 1 : Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
  const page = Math.min(state.page[group] || 0, pages - 1);
  const shown = all ? entries : entries.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  const arrow = (dir, enabled) =>
    pages > 1
      ? `<button class="arrow" data-act="page" data-group="${group}" data-dir="${dir}" ${enabled ? '' : 'disabled'}>${dir < 0 ? '&lt;' : '&gt;'}</button>`
      : '';
  return `
    <div class="strip ${all ? 'rows' : ''}">
      ${arrow(-1, page > 0)}
      ${shown
        .map(
          (e) => `
          <button class="thumb ${e.id === selId ? 'on' : ''}" data-act="sel" data-group="${group}" data-id="${esc(e.id)}">
            ${e.thumb}${e.badge ? `<span class="badge">${e.badge}</span>` : ''}
          </button>`
        )
        .join('')}
      ${arrow(1, page < pages - 1)}
    </div>
    ${pages > 1 ? `<div class="pageno">${page + 1} / ${pages}</div>` : ''}`;
}

// Which entry is selected in a group, falling back to the first one.
function selected(group, ids) {
  if (!ids.includes(state.sel[group])) state.sel[group] = ids[0];
  return state.sel[group];
}

const ageText = (h) => (RULES.tooOld(h) ? `Age ${h.age}: too old to race` : `Age ${h.age || 0} of ${RULES.MAX_AGE}`);

// Full width Buy button for the bottom of a store panel.
function buyButton(act, id, price) {
  const short = price > 0 && state.me.carrots < price;
  const cost = `${price} carrot${price === 1 ? '' : 's'}`;
  let label = `Buy for ${cost}`;
  if (short) label = `Too pricey: ${cost}`;
  else if (price === 0) label = 'Buy for free';
  else if (price < 0) label = `Buy: pays you ${-price}`;
  return `<button class="lime wide" data-act="${act}" data-id="${esc(id)}" ${short || state.busy ? 'disabled' : ''}>${label}</button>`;
}

// Full width buttons for the bottom of the stable: too old to race, or not.
function stableButtons(h) {
  const id = esc(h.id);
  return RULES.tooOld(h)
    ? `<button class="lime wide" data-act="farm" data-id="${id}">Happy farm</button>
       <button class="pink wide" data-act="glue" data-id="${id}">Glue ${gluePrice(h)}</button>`
    : `<button class="lime wide" data-act="edit" data-id="${id}">Fit items</button>
       <button class="pink wide" data-act="petzone" data-id="${id}">Pet</button>`;
}

function honseDetail(h) {
  return `
    <div class="detail">
      <div class="detail-top">
        <div class="detail-art">${honseArt(h, 104)}</div>
        <div class="detail-info">
          <div class="name">${esc(h.name)}</div>
          <div class="muted">${esc(h.shape)} ${h.w}x${h.h}, ${h.w * h.h} slots</div>
          <div class="muted">${ageText(h)}</div>
          ${(h.log || []).length ? `<button class="small" data-act="report" data-id="${esc(h.id)}">Past races</button>` : ''}
        </div>
      </div>
      ${statBars(RULES.honseStats(h, ITEMS))}
    </div>`;
}

// What an item does: stats, age, lethal, and its effect.
function itemBenefits(key) {
  const item = ITEMS[key];
  return `
    <div class="chips">${statChips(item.stats)}${ageChip(item)}${item.lethal ? '<span class="chip bad">Lethal</span>' : ''}</div>
    ${item.effect ? `<div class="effect">${esc(item.effect)}</div>` : ''}`;
}

function itemDetail(key, count) {
  const item = ITEMS[key];
  return `
    <div class="detail">
      <div class="detail-top">
        <div class="detail-art item">${itemArt(key, itemCell(key))}</div>
        <div class="detail-info">
          <div class="name">${esc(item.name)}${count > 1 ? ` <span class="muted">x${count}</span>` : ''}</div>
          ${itemBenefits(key)}
        </div>
      </div>
    </div>`;
}

function empty(msg, button) {
  return `<div class="empty"><div class="empty-honse">H</div><p>${msg}</p>${button || ''}</div>`;
}

// ----- Stable: your honses, or your items -----

function stableView() {
  const me = state.me;
  const mode = state.stableMode;
  const toggle = `
    <div class="seg">
      <button class="${mode === 'honses' ? 'on' : ''}" data-act="mode" data-mode="honses">Honses (${me.honses.length})</button>
      <button class="${mode === 'items' ? 'on' : ''}" data-act="mode" data-mode="items">Items (${me.inventory.length})</button>
    </div>`;

  let body;
  let foot = '';
  if (mode === 'honses') {
    if (!me.honses.length) {
      body = empty('No honses yet. Your first honse has to be bought.', `<button class="pink" data-act="tab" data-tab="honses">Buy a honse</button>`);
    } else {
      const sel = selected('stable', me.honses.map((h) => h.id));
      const h = me.honses.find((x) => x.id === sel);
      body =
        strip('stable', me.honses.map((h) => ({ id: h.id, thumb: honseArt(h, 30) })), sel) +
        honseDetail(h);
      foot = `<div class="panel-foot stable-foot">${stableButtons(h)}</div>`;
    }
  } else {
    const counts = {};
    for (const key of me.inventory) if (ITEMS[key]) counts[key] = (counts[key] || 0) + 1;
    const keys = Object.keys(counts);
    if (!keys.length) {
      body = empty('No items yet.', `<button class="pink" data-act="tab" data-tab="items">Buy items</button>`);
    } else {
      const sel = selected('inv', keys);
      body =
        strip('inv', keys.map((k) => ({ id: k, thumb: itemThumb(k), badge: counts[k] > 1 ? `x${counts[k]}` : '' })), sel) +
        itemDetail(sel, counts[sel]);
    }
  }
  return `<section class="panel">${toggle}${body}${foot}</section>`;
}

// ----- Item editor: fit items into a honse -----

function editorView() {
  const me = state.me;
  const h = me.honses.find((x) => x.id === state.editing);
  if (!h) {
    state.editing = null;
    return stableView();
  }
  const occ = RULES.occupancy(h, ITEMS);
  const tall = Math.max(92, Math.min(176, window.innerHeight - 490)); // room for the grid
  const cell = Math.max(12, Math.min(48, Math.floor(296 / h.w), Math.floor(tall / h.h)));

  if (state.editSel !== null && !h.items[state.editSel]) state.editSel = null;
  const sel = state.editSel === null ? null : h.items[state.editSel];

  if (state.editItem && !me.inventory.includes(state.editItem)) state.editItem = null;
  const pickedKey = sel ? sel.key : state.editItem;
  const zones = pickedKey ? fitZones(h, pickedKey, sel ? sel.rot : state.rot, state.editSel) : null;

  // The grid: drag items around, or tap one to select it. Slots the picked
  // item can go in light up.
  const slots = [];
  for (let y = 0; y < h.h; y++) {
    for (let x = 0; x < h.w; x++) {
      const i = occ[y][x];
      if (i < 0) slots.push(`<button class="slot-cell ${zones && zones.has(`${x},${y}`) ? 'fits' : ''}" data-act="cell" data-x="${x}" data-y="${y}"></button>`);
      else {
        const it = h.items[i];
        // Thick edges only where the item ends, so each item reads as one shape.
        const same = (dx, dy) => occ[y + dy] && occ[y + dy][x + dx] === i;
        const edges = [same(0, -1) ? 't' : '', same(1, 0) ? 'r' : '', same(0, 1) ? 'b' : '', same(-1, 0) ? 'l' : ''].join(' ');
        slots.push(
          `<button class="slot-cell full ${edges} ${i === state.editSel ? 'picked' : ''}" style="background:${esc(ITEMS[it.key].color)}" data-act="pickItem" data-index="${i}"></button>`
        );
      }
    }
  }

  // Your items, grouped, with the picked one shown at its rotation.
  const counts = {};
  for (const key of me.inventory) if (ITEMS[key]) counts[key] = (counts[key] || 0) + 1;
  const keys = Object.keys(counts);
  const tray = keys.length
    ? strip(
        'edit',
        keys.map((k) => ({ id: k, thumb: itemThumb(k, k === state.editItem ? state.rot : 0), badge: counts[k] > 1 ? `x${counts[k]}` : '' })),
        state.editItem
      )
    : `<p class="hint">No items left. Buy more in the Items tab.</p>`;

  const picked = pickedKey ? ITEMS[pickedKey] : null;
  const stats = RULES.honseStats(h, ITEMS);
  return `
    <section class="panel editor">
      <div class="editor-head">
        <button class="ghost small" data-act="back">Back</button>
        <div class="name">${esc(h.name)}</div>
      </div>
      <div class="grid-wrap">
        <div class="slot-grid ${picked ? 'placing' : ''}" style="--c:${esc(h.color)};--cell:${cell}px;--w:${h.w};--h:${h.h}">${slots.join('')}<b>H</b></div>
      </div>
      <div class="stat-mini">${STATS.map(([key, label]) => `<span>${label} <b>${stats[key]}</b></span>`).join('')}</div>
      <div class="tray-head">
        <span class="mini-title" id="pickedName">${picked ? esc(picked.name) : 'Pick an item'}</span>
        <span class="tray-buttons">
          ${sel ? '<button class="small ghost" data-act="takeOut">Take out</button>' : ''}
          <button class="small" data-act="rotate" ${picked ? '' : 'disabled'}>Rotate</button>
        </span>
      </div>
      <div class="picked-info" id="pickedInfo">${picked ? itemBenefits(pickedKey) : ''}</div>
      ${tray}
      <p class="hint">${sel ? 'Drag it around. Drag it off to take it out.' : picked && !zones.size ? 'No room for it this way. Try Rotate.' : 'Drag items into your honse.'}</p>
    </section>`;
}

const editedHonse = () => state.me.honses.find((h) => h.id === state.editing);

// Change the honse on screen right away, then let the server confirm it.
async function editCall(action, data, change) {
  if (state.busy) return;
  const undo = JSON.stringify(state.me);
  change();
  state.busy = true;
  render();
  const r = await api(action, { honseId: state.editing, ...data });
  state.busy = false;
  if (!r.ok) {
    state.editSel = null;
    toast(r.error);
  }
  setMe(r.me || JSON.parse(undo));
}

function placeItem(key, x, y, rot) {
  const h = editedHonse();
  return editCall('place', { key, x, y, rot }, () => {
    state.me.inventory.splice(state.me.inventory.indexOf(key), 1);
    h.items.push({ key, x, y, rot });
    state.editSel = h.items.length - 1; // ready to rotate
    state.editItem = null;
    state.rot = 0;
  });
}

function moveItem(index, x, y, rot) {
  const it = editedHonse().items[index];
  state.editSel = index;
  state.editItem = null;
  if (it.x === x && it.y === y && it.rot === rot) return render();
  return editCall('move', { index, key: it.key, x, y, rot }, () => Object.assign(it, { x, y, rot }));
}

function takeOut(index) {
  const h = editedHonse();
  return editCall('unplace', { index }, () => {
    state.me.inventory.push(h.items[index].key);
    h.items.splice(index, 1);
    state.editSel = null;
  });
}

// Every slot the item could cover somewhere, turned this way: a Set of "x,y".
// `index` is the item's own place in the honse, or null.
function fitZones(h, key, rot, index) {
  const test = { ...h, items: h.items.filter((_, i) => i !== index) };
  const cells = RULES.itemCells(ITEMS, key, rot);
  const zones = new Set();
  for (let y = 0; y < h.h; y++) {
    for (let x = 0; x < h.w; x++) {
      if (RULES.canPlace(test, ITEMS, key, x, y, rot)) for (const [cx, cy] of cells) zones.add(`${x + cx},${y + cy}`);
    }
  }
  return zones;
}

// The nearest spot to x, y (can be fractions) where the item fits, or null.
// `index` is the item's own place in the honse, so it doesn't block itself.
function nearestFit(key, rot, x, y, index, reach) {
  const h = editedHonse();
  const test = { ...h, items: h.items.filter((_, i) => i !== index) };
  let best = null;
  for (let cy = Math.floor(y - reach); cy <= Math.ceil(y + reach); cy++) {
    for (let cx = Math.floor(x - reach); cx <= Math.ceil(x + reach); cx++) {
      const far = Math.hypot(cx - x, cy - y);
      if (far > reach || (best && far >= best.far)) continue;
      if (RULES.canPlace(test, ITEMS, key, cx, cy, rot)) best = { x: cx, y: cy, far };
    }
  }
  return best;
}

const shapeSize = (cells) => [Math.max(...cells.map((c) => c[0])) + 1, Math.max(...cells.map((c) => c[1])) + 1];
const shapeText = (cells) => cells.map((c) => c.join()).sort().join(' ');

// Turn the selected item in place, nudging it over if it needs the room.
function rotatePlaced(index) {
  const it = editedHonse().items[index];
  const now = RULES.itemCells(ITEMS, it.key, it.rot);
  const [w, h] = shapeSize(now);
  for (let turn = 1; turn < 4; turn++) {
    const rot = (it.rot + turn) % 4;
    const cells = RULES.itemCells(ITEMS, it.key, rot);
    if (shapeText(cells) === shapeText(now)) continue;
    const [nw, nh] = shapeSize(cells);
    const spot = nearestFit(it.key, rot, it.x + (w - nw) / 2, it.y + (h - nh) / 2, index, 2.3);
    if (spot) return moveItem(index, spot.x, spot.y, rot);
  }
  toast('No room to turn');
}

// Taps in the editor: tray items, placed items and empty slots.
function editorTap(d) {
  if (state.busy) return;
  if (d.act === 'sel') {
    if (state.editItem !== d.id) state.rot = 0;
    state.editItem = d.id;
    state.editSel = null;
    return render();
  }
  if (d.act === 'pickItem') {
    // Tap to select, tap again to turn.
    if (state.editSel === Number(d.index)) return rotatePlaced(state.editSel);
    state.editSel = Number(d.index);
    state.editItem = null;
    return render();
  }
  const it = state.editSel === null ? null : editedHonse().items[state.editSel];
  const key = it ? it.key : state.editItem;
  if (!key) return toast('Pick an item first');
  const rot = it ? it.rot : state.rot;
  const spot = nearestFit(key, rot, Number(d.x), Number(d.y), state.editSel, 1.5);
  if (!spot) return toast("Doesn't fit there");
  return it ? moveItem(state.editSel, spot.x, spot.y, rot) : placeItem(key, spot.x, spot.y, rot);
}

// ----- dragging items -----

let drag = null; // { key, rot, index, startX, startY, offX, offY, on, ghost, spot }
let dragEndedAt = 0;
const DRAG_START = 7; // pixels before a press becomes a drag

app.addEventListener('pointerdown', (e) => {
  if (!state.editing || state.busy || drag || !e.isPrimary || e.button) return;
  const placed = e.target.closest('[data-act=pickItem]');
  const thumb = e.target.closest('[data-act=sel][data-group=edit]');
  const empty = e.target.closest('[data-act=cell]');
  if (!placed && !thumb && !empty) return;
  if (empty) {
    drag = { id: e.pointerId, tap: empty.dataset, startX: e.clientX, startY: e.clientY };
    return;
  }
  const index = placed ? Number(placed.dataset.index) : null;
  const it = placed ? editedHonse().items[index] : null;
  const key = it ? it.key : thumb.dataset.id;
  drag = { id: e.pointerId, tap: (placed || thumb).dataset, key, index, rot: it ? it.rot : key === state.editItem ? state.rot : 0, startX: e.clientX, startY: e.clientY, touch: e.pointerType !== 'mouse' };
});

function startDrag() {
  const grid = document.querySelector('.slot-grid');
  const cell = grid.querySelector('.slot-cell').getBoundingClientRect().width;
  const box = grid.getBoundingClientRect();
  const [w, h] = shapeSize(RULES.itemCells(ITEMS, drag.key, drag.rot));
  const it = drag.index === null ? null : editedHonse().items[drag.index];
  // Hold a placed item where it was grabbed, a tray item by its middle.
  // On touch it floats up a bit so the finger doesn't hide it.
  drag.offX = it ? drag.startX - (box.left + 4 + it.x * cell) : (w * cell) / 2;
  drag.offY = (it ? drag.startY - (box.top + 4 + it.y * cell) : (h * cell) / 2) + (drag.touch ? 34 : 0);
  Object.assign(drag, { on: true, grid, cell });
  const ghost = document.createElement('div');
  ghost.className = 'drag-ghost';
  ghost.innerHTML = RULES.itemCells(ITEMS, drag.key, drag.rot)
    .map(([x, y]) => `<i style="left:${x * cell}px;top:${y * cell}px;width:${cell}px;height:${cell}px;background:${ITEMS[drag.key].color}"></i>`)
    .join('');
  document.body.appendChild(ghost);
  drag.ghost = ghost;
  if (it) for (const el of grid.querySelectorAll(`[data-index="${drag.index}"]`)) el.classList.add('lifted');
  // Show this item's zones and benefits. Changed in place, because a full
  // render would remove the element the finger is on.
  const zones = fitZones(editedHonse(), drag.key, drag.rot, drag.index);
  grid.classList.add('placing');
  for (const el of grid.querySelectorAll('[data-act=cell]')) el.classList.toggle('fits', zones.has(`${el.dataset.x},${el.dataset.y}`));
  document.getElementById('pickedName').textContent = ITEMS[drag.key].name;
  document.getElementById('pickedInfo').innerHTML = itemBenefits(drag.key);
}

function moveDrag(e) {
  const left = e.clientX - drag.offX;
  const top = e.clientY - drag.offY;
  drag.ghost.style.transform = `translate(${left}px, ${top}px)`;
  const box = drag.grid.getBoundingClientRect();
  const x = (left - box.left - 4) / drag.cell;
  const y = (top - box.top - 4) / drag.cell;
  const [w, h] = shapeSize(RULES.itemCells(ITEMS, drag.key, drag.rot));
  const honse = editedHonse();
  // Over the honse if the item's middle is.
  drag.over = x + w / 2 > 0 && x + w / 2 < honse.w && y + h / 2 > 0 && y + h / 2 < honse.h;
  drag.spot = nearestFit(drag.key, drag.rot, x, y, drag.index, 1.5);
  drag.grid.querySelectorAll('.landing').forEach((el) => el.remove());
  drag.ghost.classList.toggle('bad', !drag.spot);
  if (!drag.spot) return;
  for (const [cx, cy] of RULES.itemCells(ITEMS, drag.key, drag.rot)) {
    const el = document.createElement('i');
    el.className = 'landing';
    el.style.cssText = `left:${(drag.spot.x + cx) * drag.cell}px;top:${(drag.spot.y + cy) * drag.cell}px;width:${drag.cell}px;height:${drag.cell}px`;
    drag.grid.appendChild(el);
  }
}

function endDrag(drop) {
  const d = drag;
  drag = null;
  if (!d) return;
  dragEndedAt = Date.now();
  // Never became a drag: it was a tap. Handled here because phones don't
  // always send a click after a touch on the grid.
  if (!d.on) return drop ? editorTap(d.tap) : undefined;
  d.ghost.remove();
  if (!drop || !state.me || !editedHonse()) return render();
  if (d.spot) return d.index === null ? placeItem(d.key, d.spot.x, d.spot.y, d.rot) : moveItem(d.index, d.spot.x, d.spot.y, d.rot);
  if (d.index !== null && !d.over) return takeOut(d.index);
  if (d.over) toast("Doesn't fit there");
  render();
}

window.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  if (!drag.on) {
    if (!drag.key || Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < DRAG_START) return;
    startDrag();
  }
  moveDrag(e);
});
window.addEventListener('pointerup', (e) => drag && e.pointerId === drag.id && endDrag(true));
window.addEventListener('pointercancel', (e) => drag && e.pointerId === drag.id && endDrag(false));

// ----- Pet zone -----

function petView() {
  const h = state.me.honses.find((x) => x.id === state.petting);
  if (!h) {
    state.petting = null;
    return stableView();
  }
  const happy = h.happiness || 0;
  return `
    <section class="panel petzone">
      <div class="editor-head">
        <button class="ghost small" data-act="back">Back</button>
        <div class="name">${esc(h.name)}</div>
      </div>
      <div class="meter"><span class="mini-title">Happiness</span>
        <div class="meter-bar"><i id="happyFill" style="width:${happy}%"></i></div>
        <b id="happyNum">${happy}</b></div>
      <div class="pet-area" id="petArea" data-act="pet">${honseArt(h, 190)}</div>
      <p class="hint">Tap your honse</p>
    </section>`;
}

function setHappy(n) {
  const h = state.me.honses.find((x) => x.id === state.petting);
  if (h) h.happiness = n;
  const fill = document.getElementById('happyFill');
  const num = document.getElementById('happyNum');
  if (fill) fill.style.width = `${n}%`;
  if (num) num.textContent = n;
}

// Pets update the meter in place, so the hearts keep floating.
async function pet(e) {
  const area = document.getElementById('petArea');
  const box = area.getBoundingClientRect();
  for (let i = 0; i < 3; i++) {
    const heart = document.createElement('span');
    heart.className = 'heart';
    heart.style.left = `${e.clientX - box.left + (Math.random() * 40 - 20)}px`;
    heart.style.top = `${e.clientY - box.top}px`;
    heart.style.animationDelay = `${i * 0.08}s`;
    area.appendChild(heart);
    setTimeout(() => heart.remove(), 1200);
  }
  const art = area.querySelector('.honse');
  art.classList.remove('boing');
  void art.offsetWidth; // restart the bounce
  art.classList.add('boing');

  const r = await api('pet', { honseId: state.petting });
  if (!r.ok) return toast(r.error);
  setHappy(r.happiness);
  if (r.combos && r.combos.length) {
    setMe(r.me);
    showCombos(r.combos.map((c) => c.result));
  } else cacheMe(state.token, state.me);
}

// One pet can set off a chain: show each combo in turn.
function showCombos(keys) {
  clearTimeout(showCombos.timer);
  const next = (i) => {
    showCombo(keys[i], i);
    if (i + 1 < keys.length) showCombos.timer = setTimeout(() => next(i + 1), 1500);
  };
  next(0);
}

function showCombo(key, chain = 0) {
  const el = document.getElementById('combo');
  el.innerHTML = `<div class="combo-card"><div class="combo-title">COMBO${chain ? ` x${chain + 1}` : ''}!</div>${itemArt(key, 30)}<div class="name">${esc(ITEMS[key].name)}</div></div>`;
  el.classList.remove('show');
  void el.offsetWidth; // restart the pop
  el.classList.add('show');
  clearTimeout(showCombo.timer);
  showCombo.timer = setTimeout(() => el.classList.remove('show'), 2600);
}

// ----- Honse store -----

function honseStoreView() {
  const shop = state.me.shop || [];
  let body;
  let foot = '';
  if (!shop.length) body = empty('Sold out. A new batch arrives after the next race.');
  else {
    const sel = selected('shop', shop.map((h) => h.id));
    const entry = shop.find((h) => h.id === sel);
    body =
      strip('shop', shop.map((h) => ({ id: h.id, thumb: honseArt(h, 30) })), sel) +
      honseDetail(entry);
    foot = `<div class="panel-foot">${buyButton('buyHonse', entry.id, entry.price)}</div>`;
  }
  return `
    <section class="panel">
      <div class="panel-head"><h2>${state.me.wiped ? 'Crappy honses' : 'Honses for sale'}</h2><span class="muted">${state.me.wiped ? 'All you can get' : 'New every race'}</span></div>
      ${body}
      ${foot}
    </section>`;
}

// ----- Item store -----

function itemStoreView() {
  const me = state.me;
  const shop = (me.itemShop || []).filter((e) => ITEMS[e.key]);
  let body;
  let buy = '';
  if (!shop.length) body = empty('Sold out. Reshuffle or wait for the next race.');
  else {
    const sel = selected('itemShop', shop.map((e) => e.id));
    const entry = shop.find((e) => e.id === sel);
    body =
      strip('itemShop', shop.map((e) => ({ id: e.id, thumb: itemThumb(e.key) })), sel, true) +
      itemDetail(entry.key);
    buy = buyButton('buyItem', entry.id, Number.isFinite(entry.price) ? entry.price : ITEMS[entry.key].price);
  }
  const cost = me.reshuffleCost;
  return `
    <section class="panel">
      <div class="panel-head"><h2>Items for sale</h2><span class="muted">Yours only</span></div>
      ${body}
      <div class="panel-foot">
        ${buy}
        <button class="pink wide" data-act="reshuffle" ${me.carrots < cost || state.busy ? 'disabled' : ''}>
          Reshuffle for ${cost} carrot${cost === 1 ? '' : 's'}
        </button>
        <p class="hint">Costs 1, 1, 2, 3, 5, 8... Resets every race.</p>
      </div>
    </section>`;
}

function homeView() {
  const me = state.me;
  const views = { stable: stableView, honses: honseStoreView, items: itemStoreView, race: raceView, deals: dealsView, board: boardView };
  let body;
  if (state.report && reportsFor(state.report).length) body = reportView();
  else if (state.tab === 'stable' && state.editing) body = editorView();
  else if (state.tab === 'stable' && state.petting) body = petView();
  else body = (views[state.tab] || stableView)();
  return `
    <div class="screen">
      <header class="topbar">
        <div class="who">${esc(me.name)}</div>
        ${carrots(me.carrots)}
        <button class="ghost small" data-act="switch">Switch</button>
      </header>
      ${body}
      <nav class="tabs">
        ${TABS.map(
          ([key, label, built]) =>
            `<button class="${state.tab === key ? 'on' : ''}" data-act="tab" data-tab="${key}" ${built ? '' : 'disabled'}>${label}${
              key === 'deals' && (me.offersIn || []).length ? `<span class="dot">${me.offersIn.length}</span>` : ''
            }</button>`
        ).join('')}
      </nav>
    </div>`;
}

async function buyHonse(id) {
  state.busy = true;
  render();
  const r = await api('buyHonse', { honseId: id });
  state.busy = false;
  if (r.me) setMe(r.me);
  else render();
  toast(r.ok ? `${r.bought} is yours!` : r.error);
}

async function buyItem(id) {
  state.busy = true;
  render();
  const r = await api('buyItem', { shopId: id });
  state.busy = false;
  if (r.me) setMe(r.me);
  else render();
  toast(r.ok ? `Got ${r.bought}` : r.error);
}

async function reshuffle() {
  state.busy = true;
  render();
  const r = await api('reshuffleItems');
  state.busy = false;
  state.page.itemShop = 0;
  if (r.me) setMe(r.me);
  else render();
  toast(r.ok ? `Reshuffled for ${r.paid}` : r.error);
}

function setMe(me) {
  state.me = me;
  cacheMe(state.token, me);
  render();
}

// ----- Deals: trade, gift, sell, glue, email, import, friend wall -----

const DEALS = [
  ['trade', 'Trade'],
  ['gift', 'Gift carrots'],
  ['sell', 'Sell items'],
  ['glue', 'Glue factory'],
  ['email', 'Email a honse'],
  ['import', 'Import a honse'],
  ['out', 'Your offers'],
  ['wall', 'Friend wall'],
  ['farm', 'Happy farm'],
];

// Same formula as the server, so the button can show the price.
const sellPrice = (key) => Math.max(0, Math.floor(ITEMS[key].price / 2));
const gluePrice = RULES.gluePrice;

function otherPlayers() {
  return ((state.world && state.world.players) || []).filter((p) => p.id !== state.me.id);
}

function playerSelect() {
  const others = otherPlayers();
  if (!others.length) return `<p class="hint">Nobody else is here yet.</p>`;
  if (!others.some((p) => p.id === state.dealTo)) state.dealTo = others[0].id;
  return `<select data-bind="dealTo">${others
    .map((p) => `<option value="${esc(p.id)}" ${p.id === state.dealTo ? 'selected' : ''}>${esc(p.name)}${p.online ? '' : ' (away)'}</option>`)
    .join('')}</select>`;
}

function numberRow(label, key, min, max) {
  const v = state[key];
  return `
    <div class="num-row">
      <span class="mini-title">${label}</span>
      <button data-act="dealNum" data-key="${key}" data-dir="-1" ${v <= min ? 'disabled' : ''}>-</button>
      <input type="number" inputmode="numeric" data-bind="${key}" value="${v}" min="${min}" max="${max}">
      <button data-act="dealNum" data-key="${key}" data-dir="1" ${v >= max ? 'disabled' : ''}>+</button>
    </div>`;
}

function dealHead(title) {
  return `<div class="editor-head"><button class="ghost small" data-act="dealBack">Back</button><div class="name">${title}</div></div>`;
}

function offerThing(o, px) {
  return o.kind === 'honse' && o.honse ? honseArt(o.honse, px) : o.key ? itemThumb(o.key) : '';
}

function offerName(o) {
  return o.kind === 'honse' ? (o.honse ? o.honse.name : 'a honse') : ITEMS[o.key] ? ITEMS[o.key].name : 'an item';
}

// One offer at a time with arrows, so any number fits.
function offerCard(list, incoming) {
  const i = Math.min(state.offerIdx, list.length - 1);
  const o = list[i];
  const price = o.price > 0 ? `for ${o.price} carrots` : o.price < 0 ? `and they pay you ${-o.price}` : 'for free';
  const who = incoming ? `${esc(o.fromName)} offers you` : `To ${esc(o.toName)}`;
  const buttons = incoming
    ? `<button class="ghost small" data-act="answer" data-id="${esc(o.id)}" data-yes="0">Decline</button>
       <button class="lime small" data-act="answer" data-id="${esc(o.id)}" data-yes="1" ${o.price > 0 && state.me.carrots < o.price ? 'disabled' : ''}>Accept</button>`
    : `<button class="pink small" data-act="cancelOffer" data-id="${esc(o.id)}">Cancel</button>`;
  const arrows =
    list.length > 1
      ? `<div class="offer-pages"><button class="arrow" data-act="offerPage" data-dir="-1" ${i ? '' : 'disabled'}>&lt;</button>
         ${i + 1} / ${list.length}
         <button class="arrow" data-act="offerPage" data-dir="1" ${i < list.length - 1 ? '' : 'disabled'}>&gt;</button></div>`
      : '';
  return `
    <div class="offer">
      <div class="offer-art">${offerThing(o, 40)}</div>
      <div class="detail-info"><div class="muted">${who}</div><div class="name">${esc(offerName(o))}</div><div class="muted">${price}</div></div>
      <div class="offer-buttons">${buttons}</div>
    </div>
    ${arrows}`;
}

function dealsView() {
  const me = state.me;
  const view = { trade: tradeView, gift: giftView, sell: sellView, glue: glueView, email: emailView, import: importView, out: outView, wall: wallView, farm: farmView }[state.deal];
  if (view) return `<section class="panel deals">${view()}</section>`;
  const inc = me.offersIn || [];
  return `
    <section class="panel deals">
      ${inc.length ? `<div class="mini-title">Offers for you</div>${offerCard(inc, true)}` : ''}
      <div class="deal-grid">
        ${DEALS.map(([key, label]) => {
          const n = key === 'out' ? (me.offersOut || []).length : 0;
          return `<button data-act="deal" data-deal="${key}">${label}${n ? ` (${n})` : ''}</button>`;
        }).join('')}
      </div>
    </section>`;
}

function tradeView() {
  const me = state.me;
  const kind = state.tradeKind;
  const toggle = `
    <div class="seg small-seg">
      <button class="${kind === 'honse' ? 'on' : ''}" data-act="tradeKind" data-kind="honse">Honse</button>
      <button class="${kind === 'item' ? 'on' : ''}" data-act="tradeKind" data-kind="item">Item</button>
    </div>`;
  let pickStrip, picked, blocked = '';
  const offered = new Set((me.offersOut || []).filter((o) => o.honse).map((o) => o.honse.id));
  if (kind === 'honse') {
    if (!me.honses.length) return dealHead('Trade') + toggle + empty('No honses to trade.');
    const sel = selected('tradeH', me.honses.map((h) => h.id));
    pickStrip = strip('tradeH', me.honses.map((h) => ({ id: h.id, thumb: honseArt(h, 30), badge: offered.has(h.id) ? '...' : '' })), sel);
    picked = me.honses.find((h) => h.id === sel);
    const racing = state.world && state.world.entries.some((e) => e.honseId === sel);
    if (offered.has(sel)) blocked = 'Already offered. Cancel it in Your offers.';
    else if (racing) blocked = 'Pull it out of the race first.';
  } else {
    const counts = {};
    for (const key of me.inventory) if (ITEMS[key]) counts[key] = (counts[key] || 0) + 1;
    const keys = Object.keys(counts);
    if (!keys.length) return dealHead('Trade') + toggle + empty('No items to trade.');
    const sel = selected('tradeI', keys);
    pickStrip = strip('tradeI', keys.map((k) => ({ id: k, thumb: itemThumb(k), badge: counts[k] > 1 ? `x${counts[k]}` : '' })), sel);
    picked = { id: sel, name: ITEMS[sel].name };
  }
  const others = otherPlayers();
  return `
    ${dealHead('Trade')}
    ${toggle}
    ${pickStrip}
    <div class="name">${esc(picked.name)}</div>
    <div class="field-row"><span class="mini-title">To</span>${playerSelect()}</div>
    ${numberRow('Price', 'dealPrice', -999, 999)}
    ${blocked ? `<p class="hint">${blocked}</p>` : ''}
    <button class="lime" data-act="offer" data-id="${esc(picked.id)}" ${blocked || !others.length || state.busy ? 'disabled' : ''}>Offer</button>`;
}

function giftView() {
  const max = Math.max(1, state.me.carrots);
  if (state.giftAmt > max) state.giftAmt = max;
  return `
    ${dealHead('Gift carrots')}
    <div class="field-row"><span class="mini-title">To</span>${playerSelect()}</div>
    ${numberRow('Carrots', 'giftAmt', 1, max)}
    <div class="grow"></div>
    <button class="lime" data-act="gift" ${state.me.carrots < 1 || !otherPlayers().length || state.busy ? 'disabled' : ''}>Send ${state.giftAmt}</button>`;
}

function sellView() {
  const counts = {};
  for (const key of state.me.inventory) if (ITEMS[key]) counts[key] = (counts[key] || 0) + 1;
  const keys = Object.keys(counts);
  if (!keys.length) return dealHead('Sell items') + empty('No items to sell.');
  const sel = selected('sell', keys);
  return `
    ${dealHead('Sell items')}
    ${strip('sell', keys.map((k) => ({ id: k, thumb: itemThumb(k), badge: counts[k] > 1 ? `x${counts[k]}` : '' })), sel)}
    ${itemDetail(sel, counts[sel])}
    <div class="grow"></div>
    <button class="lime" data-act="sellItem" data-id="${esc(sel)}" ${state.busy ? 'disabled' : ''}>Sell for ${sellPrice(sel)}</button>`;
}

// Glue and email both pick one of your honses.
function honsePicker(group, title, button) {
  const me = state.me;
  if (!me.honses.length) return dealHead(title) + empty('No honses.');
  const sel = selected(group, me.honses.map((h) => h.id));
  const h = me.honses.find((x) => x.id === sel);
  return `
    ${dealHead(title)}
    ${strip(group, me.honses.map((x) => ({ id: x.id, thumb: honseArt(x, 30) })), sel)}
    <div class="grid-wrap">${honseArt(h, 120)}</div>
    <div class="name center">${esc(h.name)}</div>
    ${button(h)}`;
}

function glueView() {
  return honsePicker(
    'glue',
    'Glue factory',
    (h) => `<p class="hint">Its items come back to you.</p>
      <button class="pink" data-act="glue" data-id="${esc(h.id)}" ${state.busy ? 'disabled' : ''}>Glue for ${gluePrice(h)}</button>`
  );
}

function emailView() {
  if (state.emailed) {
    const e = state.emailed;
    return `
      ${dealHead('Email a honse')}
      <p><b>${esc(e.name)}</b> has left your stable. Send your friend this code or the file.</p>
      <textarea readonly class="code">${esc(e.code)}</textarea>
      <div class="deal-grid">
        <button data-act="emailOpen">Open email</button>
        <button data-act="emailFile">Download file</button>
        <button data-act="emailCopy">Copy code</button>
        <button class="lime" data-act="emailDone">Done</button>
      </div>`;
  }
  return honsePicker(
    'email',
    'Email a honse',
    (h) => `<p class="hint">It leaves your stable for good. Your friend imports it.</p>
      <button class="pink" data-act="emailHonse" data-id="${esc(h.id)}" ${state.busy ? 'disabled' : ''}>Email it away</button>`
  );
}

function importView() {
  return `
    ${dealHead('Import a honse')}
    <p class="hint">Paste the code from the email, or pick the .honse file.</p>
    <textarea class="code grow" data-bind="importCode" placeholder="HONSE1:...">${esc(state.importCode)}</textarea>
    <label class="file-btn"><input type="file" accept=".honse,text/plain" data-file="import">Pick a .honse file</label>
    <button class="lime" data-act="importHonse" ${state.importCode.trim() && !state.busy ? '' : 'disabled'}>Import</button>`;
}

function outView() {
  const out = state.me.offersOut || [];
  return `
    ${dealHead('Your offers')}
    ${out.length ? offerCard(out, false) : empty('No open offers.')}`;
}

// Names of everyone who sent you carrots, squares in Comic Sans that kinda fit.
function wallView() {
  const names = state.me.friends || [];
  const colors = ['var(--pink)', 'var(--cyan)', 'var(--lime)', 'var(--orange)', 'var(--purple)', 'var(--blue)'];
  const size = names.length > 12 ? 13 : names.length > 6 ? 16 : 20;
  return `
    ${dealHead('Friend wall')}
    ${
      names.length
        ? `<div class="wall" style="--fs:${size}px">${names
            .map((n, i) => `<span style="background:${colors[i % colors.length]};transform:rotate(${((i * 37) % 9) - 4}deg)">${esc(n)}</span>`)
            .join('')}</div>`
        : empty('Nobody has sent you carrots yet.')
    }`;
}

// Retired honses. Each sends home a carrot after every race.
function farmView() {
  const farm = state.me.farm || [];
  const px = farm.length > 12 ? 24 : farm.length > 6 ? 34 : 50;
  return `
    ${dealHead('Happy farm')}
    ${
      farm.length
        ? `<div class="farm">${farm.map((h) => `<div>${honseArt({ ...h, age: 0 }, px)}<span>${esc(h.name)}</span></div>`).join('')}</div>
           <p class="hint">They send you ${farm.length} carrot${farm.length === 1 ? '' : 's'} after every race.</p>`
        : empty('Honses that get too old to race can retire here.')
    }`;
}

async function dealCall(action, data, done) {
  state.busy = true;
  render();
  const r = await api(action, data);
  state.busy = false;
  if (r.me) {
    setMe(r.me);
    if (done) done(r);
  } else {
    render();
    toast(r.error || 'Something went wrong');
  }
}

function downloadHonse(e) {
  const blob = new Blob([e.code], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${e.name.replace(/[^a-z0-9]+/gi, '-')}.honse`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function openEmail(e) {
  const subject = `Want to buy my honse ${e.name}?`;
  const body = `I'm selling you my honse ${e.name}. Send me some carrots in H O N S E (Deals, Gift carrots), then import it on the Deals tab with this code:\n\n${e.code}\n`;
  const a = document.createElement('a');
  a.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  a.click();
}

// ----- Board: leaderboard and honse history -----

const GONE = { glued: 'glued', emailed: 'emailed away', deleted: 'retired', dead: 'dead', farm: 'happy farm' };

function signed(n) {
  return `${n > 0 ? '+' : ''}${n}`;
}

function boardView() {
  const b = state.board;
  const mode = state.boardMode;
  const toggle = `
    <div class="seg small-seg">
      <button class="${mode === 'players' ? 'on' : ''}" data-act="boardMode" data-mode="players">Leaderboard</button>
      <button class="${mode === 'history' ? 'on' : ''}" data-act="boardMode" data-mode="history">History</button>
      <button class="${mode === 'grave' ? 'on' : ''}" data-act="boardMode" data-mode="grave">Graveyard</button>
    </div>`;
  if (!b) return `<section class="panel">${toggle}${empty('Connecting...')}</section>`;
  if (mode === 'grave') return graveView(toggle, b);
  const list = mode === 'players' ? b.players : b.history;
  if (!list.length) return `<section class="panel">${toggle}${empty('No honse has raced yet.')}</section>`;
  return `<section class="panel">${toggle}${boardRows('board-' + mode, list, mode === 'players' ? playerRow : historyRow, 270)}</section>`;
}

// As many rows as this phone has room for, the rest on more pages. `used` is
// the height everything else on the screen takes.
function boardRows(group, list, row, used) {
  const size = Math.max(3, Math.floor((window.innerHeight - used) / 58));
  const pages = Math.ceil(list.length / size);
  const page = Math.min(state.page[group] || 0, pages - 1);
  const start = page * size;
  const rows = list
    .slice(start, start + size)
    .map((x, i) => row(x, start + i + 1))
    .join('');
  const pager =
    pages > 1
      ? `<div class="offer-pages"><button class="arrow" data-act="page" data-group="${group}" data-dir="-1" ${page ? '' : 'disabled'}>&lt;</button>
         ${page + 1} / ${pages}
         <button class="arrow" data-act="page" data-group="${group}" data-dir="1" ${page < pages - 1 ? '' : 'disabled'}>&gt;</button></div>`
      : '';
  return `<div class="board">${rows}</div>${pager}`;
}

// Every honse that died, yours first, and the ones that were only knocked out.
function graveView(toggle, b) {
  if (state.vet && myDead(state.vet)) return vetView(myDead(state.vet));
  const mode = state.graveMode;
  const dead = [...b.dead.filter((h) => myDead(h.id)), ...b.dead.filter((h) => !myDead(h.id))];
  const list = mode === 'dead' ? dead : b.knocked;
  return `
    <section class="panel">
      ${toggle}
      <div class="seg">
        <button class="${mode === 'dead' ? 'on' : ''}" data-act="graveMode" data-mode="dead">Dead (${dead.length})</button>
        <button class="${mode === 'knocked' ? 'on' : ''}" data-act="graveMode" data-mode="knocked">Knocked out (${b.knocked.length})</button>
      </div>
      ${list.length ? boardRows('grave-' + mode, list, graveRow, 320) : empty(mode === 'dead' ? 'Nobody has died yet.' : 'Nobody has been knocked out yet.')}
    </section>`;
}

// Every revive button gets one of these. They change each time the graveyard
// is opened, but not while you're looking at it.
const REVIVE_WORDS = ['Un-embalm', 'Exhume', 'Excavate', 'Re-live', 'Un-unalive', 'Un-deadify'];
function reviveWord(id) {
  let n = state.reviveMix;
  for (const c of id) n = (n * 31 + c.charCodeAt(0)) % 9973;
  return REVIVE_WORDS[n % REVIVE_WORDS.length];
}

const myDead = (id) => (state.me.grave || []).find((h) => h.id === id);

function graveRow(h) {
  const dead = state.graveMode === 'dead';
  const mine = dead ? myDead(h.id) : state.me.honses.some((x) => x.id === h.id);
  const when = dead ? (h.race ? `, race ${h.race}` : '') : `, last in race ${h.race}`;
  return `
    <div class="board-row ${mine ? 'mine' : ''}">
      <div class="board-art ${dead ? 'gone' : ''}">${honseArt({ ...h, items: [] }, 28)}</div>
      <div class="board-info"><div class="name">${esc(h.name)}</div>
        <div class="muted">${esc(h.owner || '?')}${when}</div></div>
      ${dead ? (mine ? `<button class="lime small" data-act="vet" data-id="${esc(h.id)}">${reviveWord(h.id)}</button>` : '') : `<div class="board-nums"><b>${h.times} time${h.times === 1 ? '' : 's'}</b></div>`}
    </div>`;
}

// The vet un-embalms a dead honse for a price. It comes back older, and this
// is the only place to pay to make a honse younger.
function vetView(h) {
  const age = RULES.reviveAge(h);
  const younger = Math.min(state.younger, age);
  const price = RULES.revivePrice(h, younger);
  const short = state.me.carrots < price;
  return `
    <section class="panel">
      <div class="editor-head">
        <button class="ghost small" data-act="back">Back</button>
        <div class="name">The vet</div>
      </div>
      ${honseDetail(h)}
      <div class="panel-foot">
        <div class="vet-age">
          <span>Comes back at age <b>${age - younger}</b></span>
          <div class="stepper">
            <button data-act="younger" data-n="${younger + 1}" ${younger < age ? '' : 'disabled'}>-</button>
            <button data-act="younger" data-n="${younger - 1}" ${younger > 0 ? '' : 'disabled'}>+</button>
          </div>
        </div>
        <p class="hint">Each year younger: ${RULES.REVIVE_YEAR_COST} carrots. Its items are gone.</p>
        <button class="lime wide" data-act="revive" data-id="${esc(h.id)}" data-n="${younger}" ${short || state.busy ? 'disabled' : ''}>${short ? `Too pricey: ${price} carrots` : `${reviveWord(h.id)} for ${price} carrots`}</button>
      </div>
    </section>`;
}

function playerRow(p) {
  return `
    <div class="board-row ${p.id === state.me.id ? 'mine' : ''}">
      <span class="rank">${p.rank}</span>
      <div class="board-info"><div class="name">${esc(p.name)}</div>
        <div class="muted">${p.honses.length ? p.honses.map(esc).join(', ') : 'No honses'}</div></div>
      ${carrots(p.carrots)}
    </div>`;
}

function historyRow(h, rank) {
  const mine = state.me.honses.some((x) => x.id === h.id);
  const gone = GONE[h.status];
  return `
    <div class="board-row ${mine ? 'mine' : ''}">
      <span class="rank">${rank}</span>
      <div class="board-art ${gone ? 'gone' : ''}">${honseArt({ ...h, items: [] }, 28)}</div>
      <div class="board-info"><div class="name">${esc(h.name)}</div>
        <div class="muted">${esc(h.owner || '?')}${gone ? `, ${gone}` : ''}</div></div>
      <div class="board-nums"><b>${h.wins} win${h.wins === 1 ? '' : 's'}</b>
        <span>${h.races} race${h.races === 1 ? '' : 's'}, ${h.kills} KO</span>
        <span>${signed(h.earnings)} carrots</span></div>
    </div>`;
}

// ----- Race: status, sponsors, enter your honses -----

function clock(ms) {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Time left on the world's countdown, counted down on this phone.
function nextInMs() {
  const w = state.world;
  if (!w || w.nextInMs == null) return null;
  return Math.max(0, w.nextInMs - (Date.now() - state.worldAt));
}

function raceStatus() {
  const w = state.world;
  if (!w) return 'Connecting...';
  if (w.phase === 'racing') return `Race ${w.raceNo}: watch the big screen!`;
  if (w.phase === 'results') return `Race ${w.raceNo}: results on the big screen`;
  const left = nextInMs();
  if (left != null) return `Race ${w.raceNo} in <span data-countdown>${clock(left)}</span>`;
  const online = w.players.filter((p) => p.online);
  return `Race ${w.raceNo}: ${online.filter((p) => p.ready).length} of ${online.length} ready`;
}

const imReady = () => !!state.world && state.world.players.some((p) => p.id === state.me.id && p.ready);

async function toggleReady() {
  if (state.busy) return;
  state.busy = true;
  render();
  const r = await api('ready', { ready: !imReady() });
  state.busy = false;
  if (!r.ok) toast(r.error);
  render();
}

function raceView() {
  const me = state.me;
  const w = state.world;
  const mine = w ? w.entries.filter((e) => e.playerId === me.id).map((e) => e.honseId) : [];
  const open = w && w.phase === 'lobby';

  const sponsors = w
    ? w.sponsors
        .map(
          (s) => `
          <div class="sponsor">
            <div><b>${esc(s.goal)}</b><div class="muted">${esc(s.brand)}</div></div>
            ${priceTag(s.payout)}
          </div>`
        )
        .join('')
    : '';

  // How you did last race.
  let last = '';
  if (w && w.results && w.phase === 'lobby') {
    const placed = w.results.filter((r) => r.ownerId === me.id);
    const pay = w.payouts && w.payouts[me.id];
    const parts = [];
    if (placed.length) parts.push(placed.map((r) => `${esc(r.name)} ${r.dead ? 'died' : r.ko ? 'got knocked out' : `#${r.place}`}`).join(', '));
    if (pay) parts.push(`${pay.total >= 0 ? '+' : ''}${pay.total} carrots`);
    for (const r of placed) if (r.retired) parts.push(`${esc(r.name)} is too old to race now`);
    const first = placed.find((r) => r.report);
    if (parts.length) {
      last = `
        <div class="last-row">
          <p class="hint last-race">Last race: ${parts.join('. ')}</p>
          ${first ? `<button class="small" data-act="report" data-id="${esc(first.id)}">Report</button>` : ''}
        </div>`;
    }
  }

  const bets = me.bets || [];
  const toggle = `
    <div class="seg">
      <button class="${state.raceMode === 'enter' ? 'on' : ''}" data-act="raceMode" data-mode="enter">Enter</button>
      <button class="${state.raceMode === 'bet' ? 'on' : ''}" data-act="raceMode" data-mode="bet">Bet${bets.length ? ` (${bets.length})` : ''}</button>
    </div>`;

  let body;
  if (state.raceMode === 'bet') {
    body = betView(open);
  } else if (!me.honses.length) {
    body = empty('You need a honse to race.', `<button class="pink" data-act="tab" data-tab="honses">Buy a honse</button>`);
  } else {
    const sel = selected('race', me.honses.map((h) => h.id));
    const h = me.honses.find((x) => x.id === sel);
    const isIn = mine.includes(h.id);
    const full = mine.length >= (w ? w.maxEntries : 2);
    const old = RULES.tooOld(h);
    const button = isIn
      ? `<button class="pink" data-act="leave" data-id="${esc(h.id)}" ${open && !state.busy ? '' : 'disabled'}>Pull out</button>`
      : `<button class="lime" data-act="enter" data-id="${esc(h.id)}" ${open && !full && !old && !state.busy ? '' : 'disabled'}>${old ? 'Too old' : full ? '2 max' : 'Enter'}</button>`;
    body = `
      <div class="panel-head"><h2>Your honses</h2><span class="muted">${mine.length} / ${w ? w.maxEntries : 2} entered</span></div>
      ${strip('race', me.honses.map((x) => ({ id: x.id, thumb: honseArt(x, 30), badge: mine.includes(x.id) ? 'IN' : '' })), sel)}
      <div class="enter-row">
        <div class="enter-art">${honseArt(h, 56)}</div>
        <div class="detail-info"><div class="name">${esc(h.name)}</div>
          <div class="muted">Prizes x${RULES.stakes(RULES.honseStats(h, ITEMS))}. ${old ? 'Happy farm or glue' : isIn ? 'Entered' : 'If it dies, it dies'}</div></div>
        ${button}
      </div>`;
  }

  return `
    <section class="panel">
      <div class="race-top">
        <div class="race-status">${raceStatus()}</div>
        ${open ? `<button class="${imReady() ? 'pink' : 'lime'}" data-act="ready" ${state.busy ? 'disabled' : ''}>${imReady() ? 'Ready!' : 'Ready?'}</button>` : ''}
      </div>
      ${toggle}
      ${state.raceMode === 'enter' ? `<div class="sponsors"><div class="mini-title">Sponsors</div>${sponsors}</div>` : ''}
      ${body}
      ${last}
    </section>`;
}

// ----- Race report: what each race did to a honse -----

// Newest first. A honse that died is in the graveyard, reports and all.
function reportsFor(id) {
  const h = state.me.honses.find((x) => x.id === id) || myDead(id);
  if (h) return h.log || [];
  const r = ((state.world && state.world.results) || []).find((x) => x.id === id && x.ownerId === state.me.id);
  return r && r.report ? [r.report] : [];
}

function reportView() {
  const id = state.report;
  const list = reportsFor(id);
  const at = Math.min(state.reportAt, list.length - 1);
  const x = list[at];
  const raced = ((state.world && state.world.results) || []).filter((r) => r.ownerId === state.me.id && r.report);
  const h = state.me.honses.find((y) => y.id === id) || myDead(id) || raced.find((r) => r.id === id);
  const how = x.dead ? 'died' : x.ko ? 'knocked out' : `#${x.place} of ${x.count}`;

  // From the race tab: switch between the honses you sent.
  const pick =
    state.tab === 'race' && raced.length > 1
      ? `<div class="seg">${raced.map((r) => `<button class="${r.id === id ? 'on' : ''}" data-act="report" data-id="${esc(r.id)}">${esc(r.name)}</button>`).join('')}</div>`
      : '';

  const num = (n) => (n ? `<b class="${n > 0 ? 'up' : 'down'}">${n > 0 ? '+' : ''}${n}</b>` : '<span>-</span>');
  const rows = STATS.map(([key, label]) => {
    const learned = x.learned[key] || 0;
    const now = x.after ? x.after[key] : null;
    return `<span>${label}</span><span>${x.before[key]}</span>${num(learned)}${now === null ? '<span>-</span>' : num(now - x.before[key] - learned)}<b>${now === null ? '-' : now}</b>`;
  }).join('');

  const items = (title, keys, kind) => {
    const names = keys.filter((k) => ITEMS[k]).map((k) => esc(ITEMS[k].name));
    return names.length ? `<p class="report-items ${kind}"><b>${title} (${names.length})</b> ${names.join(', ')}</p>` : '';
  };

  return `
    <section class="panel report">
      <div class="editor-head">
        <button class="ghost small" data-act="back">Back</button>
        <div class="name">${esc(h.name)}</div>
      </div>
      ${pick}
      <div class="report-nav">
        <button class="arrow" data-act="reportAt" data-at="${at + 1}" ${at + 1 < list.length ? '' : 'disabled'}>&lt;</button>
        <span>Race ${x.raceNo}: ${how}</span>
        <button class="arrow" data-act="reportAt" data-at="${at - 1}" ${at > 0 ? '' : 'disabled'}>&gt;</button>
      </div>
      <div class="report-grid"><i></i><i>Before</i><i>Learned</i><i>Items</i><i>Now</i>${rows}</div>
      ${items('Items lost', x.lost, 'down') || '<p class="report-items"><b>No items lost</b></p>'}
      ${items('Used up', x.used, 'down')}
      ${items('Found', x.found, 'up')}
    </section>`;
}

// Bet on any honse in the next race, yours, other players' or AI.
function betView(open) {
  const w = state.world;
  const field = (w && w.field) || [];
  if (!open || !field.length) return empty('Bets open again after this race.');
  const bets = state.me.bets || [];
  const betOn = (id) => bets.find((b) => b.honseId === id);
  const sel = selected('bet', field.map((f) => f.id));
  const f = field.find((x) => x.id === sel);
  const mine = betOn(f.id);
  const badge = (b) => (b ? `${b.call === 'win' ? 'W' : 'L'}${b.amount > 0 ? '+' : ''}${b.amount}` : '');
  const max = w.betMax || 5;
  const amt = state.betAmount;
  const signed = (n) => `${n > 0 ? '+' : ''}${n}`;
  const ifWins = RULES.betPays(state.betCall, amt, f.odds, true);
  const ifLoses = RULES.betPays(state.betCall, amt, f.odds, false);
  const full = !mine && bets.length >= (w.maxBets || 3);
  return `
    ${strip('bet', field.map((x) => ({ id: x.id, thumb: honseArt(x, 30), badge: badge(betOn(x.id)) })), sel)}
    <div class="bet-card">
      <div class="bet-head">
        <div class="enter-art">${honseArt(f, 36)}</div>
        <div class="detail-info"><div class="name">${esc(f.name)}</div>
          <div class="muted">${f.ai ? 'AI' : esc(f.owner)}. Odds x${f.odds.win}</div></div>
      </div>
      <div class="bet-row">
        <div class="seg small-seg">
          <button class="${state.betCall === 'win' ? 'on' : ''}" data-act="betCall" data-call="win">To win</button>
          <button class="${state.betCall === 'lose' ? 'on' : ''}" data-act="betCall" data-call="lose">To lose</button>
        </div>
        <div class="stepper">
          <button data-act="betAmt" data-dir="-1" ${amt <= -max ? 'disabled' : ''}>-</button>
          <b>${amt > 0 ? '+' : ''}${amt}</b>
          <button data-act="betAmt" data-dir="1" ${amt >= max ? 'disabled' : ''}>+</button>
        </div>
      </div>
      <div class="muted bet-math">Wins: ${signed(ifWins)}. Doesn't win: ${signed(ifLoses)}</div>
      <div class="buyrow">
        ${mine ? `<button class="ghost small" data-act="bet" data-id="${esc(f.id)}" data-clear="1">Cancel bet</button>` : '<span></span>'}
        <button class="lime" data-act="bet" data-id="${esc(f.id)}" ${amt === 0 || full || state.busy ? 'disabled' : ''}>${mine ? 'Change bet' : full ? `${w.maxBets} bets max` : 'Place bet'}</button>
      </div>
    </div>`;
}

async function placeBet(id, clear) {
  state.busy = true;
  const r = await api('bet', { honseId: id, call: state.betCall, amount: clear ? 0 : state.betAmount });
  state.busy = false;
  if (r.me) {
    setMe(r.me);
    toast(clear ? 'Bet cancelled' : 'Bet placed');
  } else toast(r.error);
}

async function enterRace(id, enterIt) {
  state.busy = true;
  render();
  const r = await api(enterIt ? 'enter' : 'leave', { honseId: id });
  state.busy = false;
  render();
  if (!r.ok) toast(r.error);
}

// Tick the countdown text without re-rendering the whole screen.
setInterval(() => {
  const el = document.querySelector('[data-countdown]');
  const left = nextInMs();
  if (el && left != null) el.textContent = clock(left);
}, 500);

function render() {
  if (drag && drag.on) return; // don't pull the page out from under a drag; it renders when it ends
  app.innerHTML = state.me ? homeView() : pickView();
}

// ---------- events ----------

app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  // The editor's taps and drags are already handled by then.
  if (e.detail && Date.now() - dragEndedAt < 500 && (['cell', 'pickItem'].includes(el.dataset.act) || el.dataset.group === 'edit')) return;
  const d = el.dataset;
  switch (d.act) {
    case 'play': return playProfile(d.token);
    case 'forget': return forgetProfile(d.token);
    case 'switch': return switchProfile();
    case 'tab':
      state.tab = d.tab;
      state.editing = null;
      state.report = null;
      state.petting = null;
      state.vet = null;
      state.reviveMix = Math.floor(Math.random() * 9973);
      state.deal = null;
      return render();
    case 'deal':
      state.deal = d.deal;
      state.offerIdx = 0;
      return render();
    case 'dealBack':
      state.deal = null;
      state.emailed = null;
      state.offerIdx = 0;
      return render();
    case 'tradeKind':
      state.tradeKind = d.kind;
      return render();
    case 'dealNum': {
      const lim = d.key === 'giftAmt' ? [1, Math.max(1, state.me.carrots)] : [-999, 999];
      state[d.key] = Math.max(lim[0], Math.min(lim[1], state[d.key] + Number(d.dir)));
      return render();
    }
    case 'offerPage':
      state.offerIdx = Math.max(0, state.offerIdx + Number(d.dir));
      return render();
    case 'offer':
      if (state.busy) return;
      return dealCall(
        'offer',
        { toId: state.dealTo, kind: state.tradeKind, honseId: d.id, key: d.id, price: state.dealPrice },
        () => toast('Offer sent')
      );
    case 'answer':
      if (state.busy) return;
      return dealCall('answer', { offerId: d.id, accept: d.yes === '1' }, () => {
        state.offerIdx = 0;
        toast(d.yes === '1' ? 'Deal!' : 'Declined');
      });
    case 'cancelOffer':
      if (state.busy) return;
      return dealCall('cancelOffer', { offerId: d.id }, () => {
        state.offerIdx = 0;
        toast('Offer cancelled');
      });
    case 'gift':
      if (state.busy) return;
      return dealCall('gift', { toId: state.dealTo, amount: state.giftAmt }, () => toast(`Sent ${state.giftAmt} carrots`));
    case 'sellItem':
      if (state.busy) return;
      return dealCall('sellItem', { key: d.id }, (r) => toast(`Sold for ${r.price}`));
    case 'glue': {
      if (state.busy) return;
      const h = state.me.honses.find((x) => x.id === d.id);
      if (!confirm(`Send ${h.name} to the glue factory?`)) return;
      return dealCall('glue', { honseId: d.id }, (r) => toast(`Glued for ${r.price}`));
    }
    case 'farm':
      if (state.busy) return;
      return dealCall('farm', { honseId: d.id }, (r) => toast(`${r.name} went to the happy farm`));
    case 'emailHonse': {
      if (state.busy) return;
      const h = state.me.honses.find((x) => x.id === d.id);
      if (!confirm(`Email ${h.name} away? It leaves your stable.`)) return;
      return dealCall('emailHonse', { honseId: d.id }, (r) => {
        state.emailed = { name: r.name, code: r.code };
        render();
        downloadHonse(state.emailed);
        openEmail(state.emailed);
      });
    }
    case 'emailOpen': return openEmail(state.emailed);
    case 'emailFile': return downloadHonse(state.emailed);
    case 'emailCopy':
      navigator.clipboard
        ? navigator.clipboard.writeText(state.emailed.code).then(() => toast('Copied'), () => toast('Select the code and copy it'))
        : toast('Select the code and copy it');
      return;
    case 'emailDone':
      state.emailed = null;
      state.deal = null;
      return render();
    case 'importHonse':
      if (state.busy) return;
      return dealCall('importHonse', { code: state.importCode }, (r) => {
        state.importCode = '';
        state.deal = null;
        render();
        toast(`${r.name} joined your stable`);
      });
    case 'petzone':
      state.petting = d.id;
      return render();
    case 'pet':
      return pet(e);
    case 'edit':
      state.editing = d.id;
      state.editItem = null;
      state.editSel = null;
      state.rot = 0;
      return render();
    case 'report':
      state.report = d.id;
      state.reportAt = 0;
      return render();
    case 'reportAt':
      state.reportAt = Number(d.at);
      return render();
    case 'back':
      if (state.report) {
        state.report = null;
        return render();
      }
      state.editing = null;
      state.petting = null;
      state.vet = null;
      return render();
    case 'rotate':
      if (state.editSel !== null) return state.busy ? undefined : rotatePlaced(state.editSel);
      state.rot = (state.rot + 1) % 4;
      return render();
    case 'cell':
    case 'pickItem':
      return editorTap(d);
    case 'takeOut':
      return takeOut(state.editSel);
    case 'mode':
      state.stableMode = d.mode;
      return render();
    case 'sel':
      if (d.group === 'edit') return editorTap(d);
      state.sel[d.group] = d.id;
      return render();
    case 'page':
      state.page[d.group] = Math.max(0, (state.page[d.group] || 0) + Number(d.dir));
      return render();
    case 'buyHonse': return buyHonse(d.id);
    case 'buyItem': return buyItem(d.id);
    case 'reshuffle': return reshuffle();
    case 'boardMode':
      state.boardMode = d.mode;
      state.reviveMix = Math.floor(Math.random() * 9973);
      return render();
    case 'graveMode':
      state.graveMode = d.mode;
      return render();
    case 'vet':
      state.vet = d.id;
      state.younger = 0;
      return render();
    case 'younger':
      state.younger = Number(d.n);
      return render();
    case 'revive':
      if (state.busy) return;
      return dealCall('revive', { honseId: d.id, younger: Number(d.n) }, (r) => {
        // Show it back in the stable.
        state.vet = null;
        state.tab = 'stable';
        state.stableMode = 'honses';
        state.sel.stable = d.id;
        state.page.stable = Math.floor(state.me.honses.findIndex((h) => h.id === d.id) / PAGE_SIZE);
        render();
        toast(`${r.name} is back from the dead`);
      });
    case 'raceMode':
      state.raceMode = d.mode;
      return render();
    case 'betCall':
      state.betCall = d.call;
      return render();
    case 'betAmt':
      state.betAmount = Math.max(-5, Math.min(5, state.betAmount + Number(d.dir)));
      return render();
    case 'bet':
      if (state.busy) return;
      return placeBet(d.id, d.clear === '1');
    case 'ready': return toggleReady();
    case 'enter': return enterRace(d.id, true);
    case 'leave': return enterRace(d.id, false);
  }
});

// Inputs bound to state keep their values across re-renders.
app.addEventListener('input', (e) => {
  const key = e.target.dataset && e.target.dataset.bind;
  if (!key) return;
  if (e.target.type === 'number') {
    const n = Math.round(Number(e.target.value));
    if (Number.isFinite(n)) state[key] = n;
  } else state[key] = e.target.value;
  if (key === 'importCode') {
    const btn = document.querySelector('[data-act=importHonse]');
    if (btn) btn.disabled = !state.importCode.trim();
  }
});

app.addEventListener('change', (e) => {
  const key = e.target.dataset && e.target.dataset.bind;
  if (key === 'dealTo') state.dealTo = e.target.value;
  if (key === 'dealPrice' || key === 'giftAmt') {
    const lim = key === 'giftAmt' ? [1, Math.max(1, state.me.carrots)] : [-999, 999];
    state[key] = Math.max(lim[0], Math.min(lim[1], state[key]));
    render();
  }
  if (e.target.dataset && e.target.dataset.file === 'import' && e.target.files[0]) {
    e.target.files[0].text().then((text) => {
      state.importCode = text.trim();
      render();
    });
  }
});

app.addEventListener('submit', (e) => {
  if (e.target.id !== 'newForm') return;
  e.preventDefault();
  createProfile(document.getElementById('newName').value);
});

let toastTimer = null;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

// ---------- floating H squares ----------

function makeFloaters() {
  const box = document.getElementById('floaters');
  const colors = ['#ff4fa3', '#22d3ee', '#84e11c', '#ff8a1f', '#9b5cff', '#ff3b3b', '#3b6bff', '#ffffff'];
  const fonts = [
    '"Arial Black", Impact, sans-serif',
    'Georgia, "Times New Roman", serif',
    '"Courier New", monospace',
    '"Comic Sans MS", "Comic Sans", cursive',
    'Impact, sans-serif',
    '"Trebuchet MS", sans-serif',
  ];
  const rand = (a, b) => a + Math.random() * (b - a);
  for (let i = 0; i < 16; i++) {
    const d = document.createElement('div');
    d.className = 'floater';
    const w = rand(30, 110);
    const h = w * rand(0.4, 1.8);
    d.style.cssText = `
      left:${rand(-10, 95)}vw; top:${rand(-10, 95)}vh;
      width:${w}px; height:${h}px;
      background:${colors[i % colors.length]};
      font:900 ${Math.min(w, h) * 0.7}px ${fonts[i % fonts.length]};
      --dur:${rand(6, 14)}s; --dx:${rand(-60, 60)}px; --dy:${rand(-80, 80)}px;
      --r0:${rand(-30, 30)}deg; --r1:${rand(-30, 30)}deg;`;
    d.textContent = Math.random() < 0.5 ? 'H' : 'h';
    box.appendChild(d);
  }
}

// ---------- start ----------

makeFloaters();
const last = localStorage.getItem(LS_CURRENT);
if (last && state.profiles.some((p) => p.token === last)) playProfile(last);
else render();
