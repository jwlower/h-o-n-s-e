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
  localStorage.setItem(LS_CURRENT, token);
  render();
}

function switchProfile() {
  state.token = null;
  state.me = null;
  localStorage.removeItem(LS_CURRENT);
  render();
}

function forgetProfile(token) {
  const p = state.profiles.find((x) => x.token === token);
  if (!p) return;
  const ok = confirm(
    `Forget ${p.me.name} on this phone?\n\nTheir honses stay on the server, but this phone can't log back in as ${p.me.name}.`
  );
  if (!ok) return;
  state.profiles = state.profiles.filter((x) => x.token !== token);
  saveProfiles();
  if (localStorage.getItem(LS_CURRENT) === token) localStorage.removeItem(LS_CURRENT);
  render();
}

// ---------- views ----------

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function carrots(n) {
  return `<span class="carrots${n < 0 ? ' neg' : ''}">${n}</span>`;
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
        <button class="ghost small" data-act="forget" data-token="${esc(p.token)}" aria-label="Forget ${esc(p.me.name)}">X</button>
      </div>`
    )
    .join('');

  const full = state.profiles.length >= MAX_PROFILES;
  const form = full
    ? `<p class="muted">3 profiles max on this phone. Forget one to make another.</p>`
    : `<form id="newForm">
         <input type="text" id="newName" maxlength="20" placeholder="Your name" autocomplete="off" required>
         <button class="pink wide" type="submit" ${state.busy ? 'disabled' : ''}>Make profile</button>
       </form>`;

  return `
    ${titleHtml()}
    ${state.profiles.length ? `<section class="box"><h2>Play as</h2>${slots}</section>` : ''}
    <section class="box">
      <h2>New profile</h2>
      ${form}
    </section>`;
}

// [key, label, built yet]
const TABS = [
  ['stable', 'Stable', true],
  ['store', 'Store', true],
  ['race', 'Race', false],
  ['deals', 'Deals', false],
  ['board', 'Board', false],
];

const STATS = [
  ['fast', 'Fast', 'top speed'],
  ['hit', 'Hit', 'bump damage'],
  ['horse', 'Horse', 'multiplies item bonuses'],
  ['pretty', 'Pretty', 'chance for item effects'],
  ['winning', 'Winning', 'multiplies carrots earned'],
  ['shoe', 'Shoe', 'recovery and toughness'],
];

// A honse drawn as its slot grid with a big H on top.
function honseArt(h, maxPx = 96) {
  const cell = Math.max(10, Math.min(26, Math.floor(maxPx / Math.max(h.w, h.h))));
  const slots = '<i></i>'.repeat(h.w * h.h);
  return `
    <div class="honse" style="--c:${esc(h.color)};--cell:${cell}px;--w:${h.w};--h:${h.h}">
      <div class="body">${slots}<b>H</b></div>
      <div class="legs"><span></span><span></span></div>
    </div>`;
}

function statBars(base) {
  return `<div class="stats">${STATS.map(
    ([key, label]) => `
      <div class="stat">
        <span class="label">${label}</span>
        <span class="bar">${'<i></i>'.repeat(base[key])}</span>
        <span class="num">${base[key]}</span>
      </div>`
  ).join('')}</div>`;
}

function stableView() {
  const me = state.me;
  if (!me.honses.length) {
    return `
      <section class="box">
        <h2>Stable</h2>
        <div class="empty-honse">H</div>
        <p>No honses yet. Your first honse has to be bought.</p>
        <button class="pink wide" data-act="tab" data-tab="store">Go to the store</button>
      </section>`;
  }
  const cards = me.honses
    .map(
      (h) => `
      <div class="card">
        <div class="art">${honseArt(h)}</div>
        <div class="info">
          <div class="name">${esc(h.name)}</div>
          <div class="muted">${esc(h.shape)} ${h.w}x${h.h}, ${h.w * h.h} slots</div>
          ${statBars(h.base)}
        </div>
      </div>`
    )
    .join('');
  return `<section class="box"><h2>Stable (${me.honses.length})</h2>${cards}</section>`;
}

function priceTag(price) {
  if (price < 0) return `<span class="price neg">Pays you ${-price}</span>`;
  if (price === 0) return `<span class="price">Free</span>`;
  return `<span class="price">${price}</span>`;
}

function storeView() {
  const me = state.me;
  const cards = (me.shop || [])
    .map((h) => {
      const short = h.price > 0 && me.carrots < h.price;
      return `
      <div class="card">
        <div class="art">${honseArt(h)}</div>
        <div class="info">
          <div class="name">${esc(h.name)}</div>
          <div class="muted">${esc(h.shape)} ${h.w}x${h.h}, ${h.w * h.h} slots</div>
          ${statBars(h.base)}
          <div class="buyrow">
            ${priceTag(h.price)}
            <button class="lime small" data-act="buyHonse" data-id="${esc(h.id)}" ${short || state.busy ? 'disabled' : ''}>
              ${short ? 'Too pricey' : 'Buy'}
            </button>
          </div>
        </div>
      </div>`;
    })
    .join('');

  return `
    <section class="box">
      <h2>Honses for sale</h2>
      <p class="muted">A new batch arrives after every race.</p>
      ${cards || '<p>Sold out. More after the next race.</p>'}
      <details class="legend">
        <summary>What do the stats do?</summary>
        ${STATS.map(([, label, what]) => `<div><b>${label}</b>: ${what}</div>`).join('')}
      </details>
    </section>
    <section class="box">
      <h2>Items</h2>
      <p class="muted">The item shop opens in step 3.</p>
    </section>`;
}

function homeView() {
  const me = state.me;
  const body = state.tab === 'store' ? storeView() : stableView();
  return `
    <header class="topbar">
      <div class="who">${esc(me.name)}</div>
      ${carrots(me.carrots)}
      <button class="ghost small" data-act="switch">Switch</button>
    </header>
    ${body}
    <nav class="tabs">
      ${TABS.map(
        ([key, label, built]) =>
          `<button class="${state.tab === key ? 'on' : ''}" data-act="tab" data-tab="${key}" ${built ? '' : 'disabled'}>${label}</button>`
      ).join('')}
    </nav>`;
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

function setMe(me) {
  state.me = me;
  cacheMe(state.token, me);
  render();
}

function render() {
  app.innerHTML = state.me ? homeView() : pickView();
}

// ---------- events ----------

app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const { act, token } = el.dataset;
  if (act === 'play') playProfile(token);
  else if (act === 'forget') forgetProfile(token);
  else if (act === 'switch') switchProfile();
  else if (act === 'tab') {
    state.tab = el.dataset.tab;
    render();
    window.scrollTo(0, 0);
  } else if (act === 'buyHonse') buyHonse(el.dataset.id);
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
