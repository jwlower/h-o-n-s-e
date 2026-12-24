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

const TABS = [
  ['stable', 'Stable'],
  ['store', 'Store'],
  ['race', 'Race'],
  ['deals', 'Deals'],
  ['board', 'Board'],
];

function homeView() {
  const me = state.me;
  const stable = me.honses.length
    ? ''
    : `<div class="empty-honse">H</div>
       <p>No honses yet. Your first honse has to be bought.</p>
       <p class="muted">The store opens in step 2.</p>`;

  return `
    <header class="topbar">
      <div class="who">${esc(me.name)}</div>
      ${carrots(me.carrots)}
      <button class="ghost small" data-act="switch">Switch</button>
    </header>
    <section class="box">
      <h2>Stable</h2>
      ${stable}
    </section>
    <nav class="tabs">
      ${TABS.map(
        ([key, label]) =>
          `<button class="${state.tab === key ? 'on' : ''}" ${key === 'stable' ? '' : 'disabled'}>${label}</button>`
      ).join('')}
    </nav>`;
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
