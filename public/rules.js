'use strict';
// H O N S E rules shared by the server and the phone: item shapes, rotation,
// fitting items into a honse, and a honse's total stats.

(function (root) {
  const STATS = ['fast', 'hit', 'horse', 'pretty', 'winning', 'shoe'];

  // How strongly each point of Horse multiplies item bonuses. Kept here, not
  // shown to players.
  const HORSE_MULT = 0.15;

  // Rotate a shape a quarter turn `rot` times, then shift it back to 0,0.
  function rotateCells(cells, rot) {
    let c = cells.map(([x, y]) => [x, y]);
    for (let i = 0; i < (((rot % 4) + 4) % 4); i++) c = c.map(([x, y]) => [-y, x]);
    const minX = Math.min(...c.map((p) => p[0]));
    const minY = Math.min(...c.map((p) => p[1]));
    return c.map(([x, y]) => [x - minX, y - minY]);
  }

  function itemCells(items, key, rot) {
    return rotateCells(items[key].cells, rot || 0);
  }

  // grid[y][x] = index of the placed item covering that slot, or -1.
  function occupancy(honse, items) {
    const grid = Array.from({ length: honse.h }, () => Array(honse.w).fill(-1));
    (honse.items || []).forEach((it, i) => {
      if (!items[it.key]) return;
      for (const [cx, cy] of itemCells(items, it.key, it.rot)) {
        const x = it.x + cx;
        const y = it.y + cy;
        if (y >= 0 && y < honse.h && x >= 0 && x < honse.w) grid[y][x] = i;
      }
    });
    return grid;
  }

  // Does item `key` fit with its top-left corner at x, y?
  function canPlace(honse, items, key, x, y, rot) {
    if (!items[key]) return false;
    const grid = occupancy(honse, items);
    return itemCells(items, key, rot).every(([cx, cy]) => {
      const X = x + cx;
      const Y = y + cy;
      return Y >= 0 && Y < honse.h && X >= 0 && X < honse.w && grid[Y][X] === -1;
    });
  }

  // Base stats plus item bonuses. Horse multiplies the other item bonuses.
  function honseStats(honse, items) {
    const bonus = {};
    for (const s of STATS) bonus[s] = 0;
    for (const it of honse.items || []) {
      const item = items[it.key];
      if (!item) continue;
      for (const s of STATS) bonus[s] += item.stats[s] || 0;
    }
    const horse = Math.max(0, (honse.base.horse || 0) + bonus.horse);
    const mult = 1 + HORSE_MULT * horse;
    const total = {};
    for (const s of STATS) {
      const fromItems = s === 'horse' ? bonus.horse : Math.round(bonus[s] * mult);
      total[s] = Math.max(0, (honse.base[s] || 0) + fromItems);
    }
    return total;
  }

  // How strong a honse is, 0 (ordinary) to just under 1 (absurd). Strong
  // honses win bigger prizes and take much more damage.
  function strength(stats) {
    const over = Math.max(0, STATS.reduce((sum, s) => sum + stats[s], 0) - 14);
    return over / (over + 60);
  }

  // Prize multiplier: 1 for an ordinary honse, up to 1 + STAKES.
  const STAKES = 9;
  const stakes = (stats) => Math.round((1 + STAKES * strength(stats)) * 10) / 10;

  // Glue factory price: size, base stats, and everything it learned racing.
  function gluePrice(h) {
    const statSum = STATS.reduce((sum, s) => sum + (h.base[s] || 0), 0);
    return Math.max(1, Math.round(h.w * h.h * 0.5 + statSum * 0.3)) + (h.learned || 0);
  }

  // What a bet pays, given the honse's odds and whether it won. A negative bet
  // is the same bet on the opposite call.
  function betPays(call, amount, odds, won) {
    const n = Math.abs(amount);
    const toWin = (call === 'win') === amount > 0;
    if (toWin) return won ? Math.floor(n * odds.win) : -n;
    return won ? -Math.ceil(n * odds.lose.cost) : Math.floor(n * odds.lose.pay);
  }

  // Honses age 1 per race. At MAX_AGE they are too old to race.
  const MAX_AGE = 10;
  const tooOld = (h) => (h.age || 0) >= MAX_AGE;

  // The vet can un-embalm a dead honse. It comes back older, but never too old
  // to race, and each year taken off costs extra.
  const REVIVE_YEARS = 3;
  const REVIVE_YEAR_COST = 5;
  const reviveAge = (h) => Math.min(MAX_AGE - 1, (h.age || 0) + REVIVE_YEARS);
  const revivePrice = (h, younger) => 15 + 2 * gluePrice(h) + REVIVE_YEAR_COST * younger;

  // How much a race ages this honse, items included. Can be negative.
  const yearsPerRace = (h, items) => (h.items || []).reduce((sum, it) => sum + ((items[it.key] && items[it.key].age) || 0), 1);

  root.HONSE_RULES = { MAX_AGE, tooOld, yearsPerRace, REVIVE_YEAR_COST, reviveAge, revivePrice, betPays, gluePrice, strength, stakes, STATS, rotateCells, itemCells, occupancy, canPlace, honseStats };
})(typeof module !== 'undefined' ? module.exports : window);
