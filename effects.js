'use strict';
// H O N S E race effects: statuses, and what items do during a race.
// Item data (public/items.js) says which effects an item has:
//
//   fx: { every: 14, acts: [{ do: 'blast', to: 'leader', n: 12 }] }
//     every: roughly how many seconds between triggers. Pretty makes it
//            happen more often, and so does being behind.
//     acts:  all happen together. `to` is who it hits (see pickTargets).
//   bump: [acts]  happen to a honse this one bumps (some of the time)
//   guard: n      an extra life: survives n knockouts (or deaths)
//   bumpMult: n   every bump hurts this many times more
//   armor: n      takes this share of all damage (0.8 = 20% less)
//   immune: [..]  can't catch these statuses
//   aim: n        tries to hold this place: 3 = third, -2 = second to last,
//                 'mid' = the middle of the pack
//   keep: n       knocked out, it always holds on to this item and n others
//   soft: true    lethal hits only knock it out
//
// Bumps, fire and most items only ever knock a honse out. An item with
// lethal: true kills if its blast lands the last hit. Every lethal item has a
// kind (boom, laser, zap, beast, ride, hex), and some items trump a kind:
//
//   trump: { boom: 'reflect' }
//     reflect: the attack hits whoever used it, twice as hard, still lethal
//     take:    the attack fizzles and the weapon changes owner
//     block:   the attack fizzles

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

const TRUMP_REACH = 0.5; // how often a trump works when someone else is the target
const TRUMP_POWER = 2; // reflected attacks hit this much harder
const AIM_UP = 1.25; // speed of a honse that is behind the place it wants
const AIM_DOWN = 0.7; // and of one that is too far ahead

const active = (r) => !r.place && !r.outAt;
const has = (r, s) => !!r.st[s];

function setup(r, items) {
  r.st = {}; // status -> { until, by }
  r.shrug = {}; // status -> time it can be caught again
  r.loot = 0; // carrots found or stolen
  r.charge = 1; // damage multiplier for the next bump
  r.guard = 0;
  r.pull = 1; // speed change from wanting a certain place
  r.trumps = 0; // lethal attacks it turned around
  r.kit = []; // every item it has right now
  r.lost = []; // its own items that are gone
  passives(r, items);
  r.depressedAt = null;
  r.fx = [];
  r.bumpFx = [];
  for (const it of r.items || []) addItem(r, it.key, items);
}

// Switch on an item's effects: at the start, or when picked up off the track.
function addItem(r, key, items) {
  const item = items[key];
  if (!item) return;
  r.kit.push(key);
  if (item.fx) r.fx.push({ key, lethal: item.lethal, kind: item.kind, ...item.fx, wait: item.fx.every * PACE * rand(0.3, 1) });
  if (item.bump) r.bumpFx.push({ key, acts: item.bump });
  r.guard += item.guard || 0;
  passives(r, items);
}

// Take an item away mid-race. Things it grabbed go before its own.
function loseItem(r, key, items) {
  const cut = (list, i) => i >= 0 && list.splice(i, 1).length > 0;
  if (!cut(r.kit, r.kit.indexOf(key))) return false;
  cut(r.fx, r.fx.findIndex((f) => f.key === key));
  cut(r.bumpFx, r.bumpFx.findIndex((f) => f.key === key));
  if (!cut(r.grabbed, r.grabbed.indexOf(key))) r.lost.push(key);
  passives(r, items);
  return true;
}

// Everything that is simply on while the item is there.
function passives(r, items) {
  r.bumpMult = 1;
  r.armor = 1;
  r.keep = 0;
  r.soft = false;
  r.aim = null;
  r.immune = new Set();
  r.trump = {};
  for (const key of r.kit) {
    const item = items[key];
    r.bumpMult = Math.max(r.bumpMult, item.bumpMult || 1);
    r.armor = Math.min(r.armor, item.armor || 1);
    r.keep = Math.max(r.keep, item.keep || 0);
    r.soft = r.soft || !!item.soft;
    if (r.aim === null && item.aim) r.aim = item.aim;
    for (const s of item.immune || []) r.immune.add(s);
    for (const [kind, how] of Object.entries(item.trump || {})) r.trump[kind] = { key, how };
  }
}

function addStatus(race, r, name, by, secs) {
  if (!active(r) || r.immune.has(name) || has(r, name) || race.t < (r.shrug[name] || 0)) return;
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
  blast: (race, r, x, act, hurt, lethal) => hurt(race, x, blastDamage(race, act.n), r, { lethal }),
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
  // Knock an item loose: it lands on the track.
  strip: (race, r, x) => {
    if (active(x) && x.kit.length) race.scatter(x, [x.kit[Math.floor(Math.random() * x.kit.length)]]);
  },
  // Their items take longer to go off again.
  jam: (race, r, x, act) => {
    for (const f of x.fx) f.wait += act.n;
  },
};

const blastDamage = (race, n) => Math.max(1, Math.round(n * race.crowd * rand(0.6, 1.4)));

// A lethal item is about to go off. If an enemy has the trump card for it, the
// attack never lands. A target's own trump always works. Anyone else on the
// track gets in the way some of the time.
function trumped(race, r, f, hurt) {
  if (!f.lethal) return false;
  const aimed = new Set();
  let n = 0;
  for (const act of f.acts) {
    if (act.do !== 'blast') continue;
    n = Math.max(n, act.n);
    for (const x of pickTargets(race, r, act.to)) aimed.add(x);
  }
  const enemies = race.runners.filter((x) => x !== r && active(x) && x.trump[f.kind] && !(r.ownerId && x.ownerId === r.ownerId));
  const holder = enemies.find((x) => aimed.has(x)) || enemies.find(() => Math.random() < TRUMP_REACH);
  if (!holder) return false;
  const { key, how } = holder.trump[f.kind];
  holder.trumps++;
  race.events.push({ k: 'trump', a: race.runners.indexOf(holder), b: race.runners.indexOf(r), key });
  if (how === 'reflect') hurt(race, r, blastDamage(race, n * TRUMP_POWER), holder, { lethal: true, own: true });
  if (how === 'take') race.handOver(r, holder, f.key);
  return true;
}

function run(race, r, acts, hurt, victim, lethal) {
  let hit = false;
  for (const act of acts) {
    let targets = victim ? [victim] : pickTargets(race, r, act.to || 'self');
    if (act.max && targets.length > act.max && act.do !== 'jump') targets = targets.sort((a, b) => b.d - a.d).slice(0, act.max);
    for (const x of targets) {
      ACTS[act.do](race, r, x, act, hurt, lethal);
      hit = true;
    }
  }
  return hit;
}

// Statuses wear off, fires burn, items go off.
function step(race, dt, hurt) {
  const field = race.runners.filter(active).sort((a, b) => b.d - a.d);
  const total = race.finished + field.length;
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
        hurt(race, r, 1, r.st.fire.by, { burn: true });
        if (!active(r)) return;
      }
    }
    if (race.t < 1) return;
    if (r.aim) {
      const place = race.finished + i + 1;
      const want = r.aim === 'mid' ? Math.ceil(total / 2) : r.aim > 0 ? r.aim : total + 1 + r.aim;
      r.pull = place > want ? AIM_UP : place < want ? AIM_DOWN : 1;
    } else r.pull = 1;
    // Pretty honses trigger more. So do honses at the back.
    const pretty = 0.7 + (1.1 * r.stats.pretty) / (r.stats.pretty + 10);
    const back = field.length > 1 ? 0.7 + (0.8 * i) / (field.length - 1) : 1;
    for (const f of [...r.fx]) {
      f.wait -= dt * pretty * back;
      if (f.wait > 0) continue;
      f.wait = f.every * PACE * rand(0.6, 1.4);
      if (trumped(race, r, f, hurt)) {
        if (!active(r)) return;
        continue;
      }
      if (run(race, r, f.acts, hurt, null, f.lethal)) race.events.push({ k: 'fx', a: race.runners.indexOf(r), key: f.key });
      if (!active(r)) return;
    }
  });
}

// Top speed after statuses. Negative means running backwards.
function speed(race, r, base) {
  if (has(r, 'ratking')) return RAT_SPEED;
  if (has(r, 'dread') || has(r, 'nap')) return 0;
  if (has(r, 'haunted')) return -4;
  let v = base * r.pull;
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

module.exports = { setup, addItem, loseItem, step, speed, has, bumpPower, onBump };
