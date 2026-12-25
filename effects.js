'use strict';
// H O N S E race effects: statuses, and what items do during a race.
// Item data (public/items.js) says which effects an item has:
//
//   fx: { every: 14, acts: [{ do: 'blast', to: 'leader', n: 12 }] }
//     every: roughly how many seconds between triggers. Pretty makes it
//            happen more often, and so does being behind.
//     acts:  all happen together. `to` is who it hits (see pickTargets).
//   bump: [acts]  happen to a honse this one bumps (some of the time)
//   guard: n      survives n knockouts
//   bumpMult: n   every bump hurts this many times more

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

// secs: how long it lasts. speed: multiplier on top speed.
const STATUS = {
  depressed: { secs: 4, speed: 0.45, bad: true },
  fire: { secs: 4, speed: 1.3, bad: true, burn: 2.5 }, // HP per second
  sticky: { secs: 4, speed: 0.65, bad: true },
  haunted: { secs: 1.6, bad: true }, // runs backwards
  greased: { secs: 4, speed: 1.1 }, // can't bump or be bumped
  caffeinated: { secs: 3.5, speed: 1.6 }, // then naps
  nap: { secs: 1.6, speed: 0, bad: true },
  love: { secs: 5, bad: true }, // follows another honse
  tiny: { secs: 6, speed: 0.95, bad: true }, // small, hits weakly
  possessed: { secs: 5, speed: 1.15, bad: true }, // hunts the nearest honse
  dread: { secs: 1.8, speed: 0, bad: true }, // stops to think
  ratking: { secs: 5 }, // steady, can't be slowed
  zoom: { secs: 2.5, speed: 1.55 },
};
const RAT_SPEED = 8;
const SHRUG_S = 5; // can't catch the same status again this soon
const NEAR = 14; // track units that count as nearby
const BUMP_CHANCE = 0.5;
const PACE = 0.5; // scales every item's `every`: one lap is short

const active = (r) => !r.place && !r.diedAt;
const has = (r, s) => !!r.st[s];

function setup(r, items) {
  r.st = {}; // status -> { until, by }
  r.shrug = {}; // status -> time it can be caught again
  r.loot = 0; // carrots found or stolen
  r.charge = 1; // damage multiplier for the next bump
  r.guard = 0;
  r.bumpMult = 1;
  r.depressedAt = null;
  r.fx = [];
  r.bumpFx = [];
  for (const it of r.items || []) addItem(r, it.key, items);
}

// Switch on an item's effects: at the start, or when picked up off the track.
function addItem(r, key, items) {
  const item = items[key];
  if (!item) return;
  if (item.fx) r.fx.push({ key, ...item.fx, wait: item.fx.every * PACE * rand(0.3, 1) });
  if (item.bump) r.bumpFx.push({ key, acts: item.bump });
  r.guard += item.guard || 0;
  r.bumpMult = Math.max(r.bumpMult, item.bumpMult || 1);
}

function addStatus(race, r, name, by, secs) {
  if (!active(r) || has(r, name) || race.t < (r.shrug[name] || 0)) return;
  if (has(r, 'ratking') && STATUS[name].speed < 1) return;
  const until = race.t + (secs || STATUS[name].secs);
  r.st[name] = { until, by };
  r.shrug[name] = until + SHRUG_S;
  if (name === 'depressed' && r.depressedAt === null) r.depressedAt = race.t;
  if (name === 'love') r.crush = pickTargets(race, r, 'random')[0] || null;
}

// Who an act hits. Never honses that are out or already home.
function pickTargets(race, r, to) {
  if (to === 'self') return [r];
  const others = race.runners.filter((x) => x !== r && active(x));
  if (!others.length) return [];
  const by = (score) => others.reduce((a, b) => (score(b) > score(a) ? b : a));
  switch (to) {
    case 'all': return others;
    case 'everyone': return [...others, r];
    case 'near': return others.filter((x) => Math.abs(x.d - r.d) < NEAR);
    case 'leader': return [by((x) => x.d)];
    case 'random': return [others[Math.floor(Math.random() * others.length)]];
    case 'ahead': {
      const list = others.filter((x) => x.d > r.d).sort((a, b) => a.d - b.d);
      return list.slice(0, 1);
    }
    case 'behind': {
      const list = others.filter((x) => x.d <= r.d).sort((a, b) => b.d - a.d);
      return list.slice(0, 1);
    }
    case 'uglier': {
      const list = others.filter((x) => x.stats.pretty < r.stats.pretty);
      return list.length ? [list[Math.floor(Math.random() * list.length)]] : [];
    }
    default: return [];
  }
}

const ACTS = {
  status: (race, r, x, act) => addStatus(race, x, act.status, r, act.secs),
  blast: (race, r, x, act, hurt) => hurt(race, x, Math.max(1, Math.round(act.n * race.crowd * rand(0.6, 1.4))), r),
  heal: (race, r, x, act) => (x.hp = Math.min(x.maxHp, x.hp + Math.round(x.maxHp * act.n))),
  cure: (race, r, x) => {
    for (const s of Object.keys(x.st)) if (STATUS[s].bad) delete x.st[s];
  },
  reel: (race, r, x) => {
    const gap = clamp(x.d - r.d, 0, 30);
    x.d -= gap * 0.6;
    r.d += gap * 0.3;
  },
  swap: (race, r, x) => {
    if (x.d > r.d) [x.d, r.d] = [r.d, x.d];
  },
  drag: (race, r, x, act) => (x.d = Math.max(0, x.d - act.n)),
  gather: (race, r, x) => (x.d += (r.d - x.d) * 0.6),
  jump: (race, r, x, act) => (x.d = Math.max(0, x.d + rand(act.min, act.max))),
  carrots: (race, r, x, act) => (x.loot += act.n),
  steal: (race, r, x, act) => {
    x.loot -= act.n;
    r.loot += act.n;
  },
  charge: (race, r, x, act) => (x.charge = act.n),
};

function run(race, r, acts, hurt, victim) {
  let hit = false;
  for (const act of acts) {
    let targets = victim ? [victim] : pickTargets(race, r, act.to || 'self');
    if (act.max && targets.length > act.max && act.do !== 'jump') targets = targets.sort((a, b) => b.d - a.d).slice(0, act.max);
    for (const x of targets) {
      ACTS[act.do](race, r, x, act, hurt);
      hit = true;
    }
  }
  return hit;
}

// Statuses wear off, fires burn, items go off.
function step(race, dt, hurt) {
  const field = race.runners.filter(active).sort((a, b) => b.d - a.d);
  field.forEach((r, i) => {
    if (!active(r)) return; // knocked out a moment ago
    for (const [s, info] of Object.entries(r.st)) {
      if (race.t < info.until) continue;
      delete r.st[s];
      if (s === 'caffeinated') addStatus(race, r, 'nap', r);
    }
    if (has(r, 'fire')) {
      r.burn = (r.burn || 0) + STATUS.fire.burn * dt;
      if (r.burn >= 1) {
        r.burn -= 1;
        hurt(race, r, 1, r.st.fire.by, true);
        if (!active(r)) return;
      }
    }
    if (race.t < 1) return;
    // Pretty honses trigger more. So do honses at the back.
    const pretty = 0.7 + (1.1 * r.stats.pretty) / (r.stats.pretty + 10);
    const back = field.length > 1 ? 0.7 + (0.8 * i) / (field.length - 1) : 1;
    for (const f of r.fx) {
      f.wait -= dt * pretty * back;
      if (f.wait > 0) continue;
      f.wait = f.every * PACE * rand(0.6, 1.4);
      if (run(race, r, f.acts, hurt)) race.events.push({ k: 'fx', a: race.runners.indexOf(r), key: f.key });
      if (!active(r)) return;
    }
  });
}

// Top speed after statuses. Negative means running backwards.
function speed(race, r, base) {
  if (has(r, 'ratking')) return RAT_SPEED;
  if (has(r, 'dread') || has(r, 'nap')) return 0;
  if (has(r, 'haunted')) return -4;
  let v = base;
  for (const s of Object.keys(r.st)) if (STATUS[s].speed) v *= STATUS[s].speed;
  if (has(r, 'love') && r.crush && active(r.crush)) {
    r.ty = r.crush.y;
    v = clamp(Math.max(0, r.crush.v) + (r.crush.d - r.d) * 0.5, 1, base * 1.2);
  } else if (has(r, 'possessed')) {
    let prey = null;
    for (const x of race.runners) if (x !== r && active(x) && (!prey || Math.abs(x.d - r.d) < Math.abs(prey.d - r.d))) prey = x;
    if (prey) {
      r.ty = prey.y;
      v = prey.d > r.d ? base * 1.3 : base * 0.5;
    }
  }
  return v;
}

// Damage multiplier for r's side of a bump. Uses up a charged hit.
function bumpPower(r) {
  const n = Math.max(r.charge, r.bumpMult) * (has(r, 'tiny') ? 0.4 : 1) * (has(r, 'possessed') ? 1.5 : 1);
  r.charge = 1;
  return n;
}

// r just bumped x: item effects, spreading fire, sticking together.
function onBump(race, r, x, hurt) {
  for (const f of r.bumpFx) {
    if (Math.random() < BUMP_CHANCE && active(x)) {
      run(race, r, f.acts, hurt, x);
      race.events.push({ k: 'fx', a: race.runners.indexOf(r), key: f.key });
    }
  }
  if (has(r, 'fire') && Math.random() < 0.5) addStatus(race, x, 'fire', r.st.fire.by);
  if (has(r, 'sticky')) {
    addStatus(race, x, 'sticky', r, 2);
    x.d += clamp(r.d - x.d, -3, 3);
  }
}

module.exports = { setup, addItem, step, speed, has, bumpPower, onBump };
