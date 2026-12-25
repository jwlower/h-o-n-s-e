'use strict';
// H O N S E item data. Shared by the server and the phone.
//
// cells:  the item's shape, as [x, y] slots. Rotation is handled in code.
// stats:  bonuses (can be negative) to fast, hit, horse, pretty, winning, shoe.
// effect: what it does in a race (wired up when races exist). null = none.
// price:  carrots in the item shop.
// weight: how often it shows up in the shop (higher = more common).
//
// This is the starter set (step 3). The full list from SCOPE.md comes later.

(function (root) {
  const ITEMS = {
    extra_carrot: {
      name: 'Extra Carrot', color: '#ff8a1f', price: 1, weight: 5,
      cells: [[0, 0]],
      stats: { fast: 1 },
      effect: null,
    },
    lipstick: {
      name: 'Lipstick', color: '#ff4fa3', price: 2, weight: 4,
      cells: [[0, 0]],
      stats: { pretty: 2 },
      effect: null,
    },
    coffee: {
      name: 'Coffee', color: '#7a4a21', price: 2, weight: 4,
      cells: [[0, 0]],
      stats: { fast: 1 },
      effect: 'Sometimes gets Caffeinated: very fast, then naps',
    },
    rat_poison: {
      name: 'Rat Poison', color: '#84e11c', price: 2, weight: 3,
      cells: [[0, 0]],
      stats: { hit: 1 },
      effect: 'Bumped honses may get Depressed',
    },
    ninja_star: {
      name: 'Ninja Star', color: '#9aa3ad', price: 3, weight: 3,
      cells: [[0, 0]],
      stats: { hit: 2 },
      effect: 'Throws itself at the honse ahead',
    },
    extra_heart: {
      name: 'Extra Heart', color: '#ff3b3b', price: 3, weight: 3,
      cells: [[0, 0]],
      stats: { shoe: 2 },
      effect: 'Heals a bit',
    },
    rabbits_foot: {
      name: "Lucky Rabbit's Foot", color: '#ffffff', price: 3, weight: 3,
      cells: [[0, 0]],
      stats: { winning: 2 },
      effect: 'Finds bonus carrots',
    },
    sneakers: {
      name: 'Sneakers', color: '#22d3ee', price: 2, weight: 4,
      cells: [[0, 0], [1, 0]],
      stats: { fast: 1, shoe: 1 },
      effect: null,
    },
    picture_of_mom: {
      name: 'Picture of Mom', color: '#ffd400', price: 2, weight: 3,
      cells: [[0, 0], [0, 1]],
      stats: { pretty: 1, shoe: 1 },
      effect: 'Cures Depressed',
    },
    water_jordons: {
      name: 'Water Jordons', color: '#3b6bff', price: 3, weight: 2,
      cells: [[0, 0], [1, 0]],
      stats: { shoe: 2 },
      effect: null,
    },
    earth_jordons: {
      name: 'Earth Jordons', color: '#00a35a', price: 3, weight: 2,
      cells: [[0, 0], [1, 0]],
      stats: { hit: 1, shoe: 1 },
      effect: null,
    },
    fire_jordons: {
      name: 'Fire Jordons', color: '#ff3b3b', price: 3, weight: 2,
      cells: [[0, 0], [1, 0]],
      stats: { fast: 1, hit: 1 },
      effect: null,
    },
    air_jordons: {
      name: 'Air Jordons', color: '#e8f6ff', price: 3, weight: 2,
      cells: [[0, 0], [1, 0]],
      stats: { fast: 2 },
      effect: null,
    },
    cool_sunglasses: {
      name: 'Sunglasses (Cool)', color: '#1b1b1b', price: 3, weight: 3,
      cells: [[0, 0], [1, 0], [2, 0]],
      stats: { pretty: 2, winning: 1 },
      effect: null,
    },
    hoverboard: {
      name: 'Hoverboard', color: '#9b5cff', price: 5, weight: 2,
      cells: [[0, 0], [1, 0], [2, 0]],
      stats: { fast: 3 },
      effect: null,
    },
    rats_4136: {
      name: '4136 Rats', color: '#8a8a8a', price: 3, weight: 3,
      cells: [[0, 0], [1, 0], [0, 1]],
      stats: { hit: 1, horse: 1 },
      effect: 'Sometimes becomes Rat King: carried forward by rats',
    },
    depression: {
      name: 'Depression', color: '#5a6b8c', price: 1, weight: 2,
      cells: [[0, 0], [1, 0], [0, 1], [1, 1]],
      stats: { fast: -2, pretty: 3 },
      effect: 'Sometimes gets Depressed itself',
    },
    physics_textbook: {
      name: 'Physics Text Book', color: '#00c48c', price: 4, weight: 3,
      cells: [[0, 0], [1, 0], [0, 1], [1, 1]],
      stats: { horse: 2 },
      effect: null,
    },
    fishing_rod: {
      name: 'Fishing Rod', color: '#c47a2c', price: 4, weight: 3,
      cells: [[0, 0], [1, 0], [2, 0], [2, 1]],
      stats: { hit: 1, shoe: 1 },
      effect: 'Reels in the honse ahead',
    },
    bazooka: {
      name: 'Bazooka', color: '#4f6b2a', price: 5, weight: 2,
      cells: [[0, 0], [1, 0], [2, 0], [3, 0]],
      stats: { hit: 3 },
      effect: 'Blasts the race leader',
    },
    money_necklace: {
      name: 'Money Necklace', color: '#ffd400', price: 4, weight: 2,
      cells: [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1]],
      stats: { winning: 3 },
      effect: null,
    },
    anchor: {
      name: 'Anchor', color: '#5c6670', price: 4, weight: 2,
      cells: [[1, 0], [1, 1], [0, 2], [1, 2], [2, 2]],
      stats: { hit: 3, shoe: 2, fast: -1 },
      effect: null,
    },
    rocket: {
      name: 'Rocket', color: '#ff3b3b', price: 6, weight: 1,
      cells: [[1, 0], [0, 1], [1, 1], [2, 1], [0, 2], [2, 2]],
      stats: { fast: 4 },
      effect: 'Speed burst',
    },
    excalibrrrrr: {
      name: 'Excalibrrrrr', color: '#7fe3ff', price: 7, weight: 1,
      cells: [[0, 0], [1, 0], [1, 1], [1, 2], [2, 2]],
      stats: { hit: 4, winning: 1 },
      effect: 'Next bump does triple damage',
    },
    small_house: {
      name: 'Small House', color: '#ffb3d9', price: 6, weight: 1,
      cells: [[1, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]],
      stats: { shoe: 4, horse: 1 },
      effect: null,
    },
  };

  // ----- Combo items: only made by combining items inside a honse -----
  // weight 0 keeps them out of the shop. Each takes about 20% fewer slots
  // than the items that made it.
  Object.assign(ITEMS, {
    avatar_jordons: {
      name: 'Avatar Jordons', color: '#b14fff', price: 20, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]],
      stats: { fast: 4, shoe: 4, hit: 2, pretty: 1 },
      effect: 'Bends all four elements at once',
    },
    ten_thousand_flies: {
      name: 'Ten Thousand Flies', color: '#3d3d1f', price: 8, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0]],
      stats: { hit: 3, horse: 1, pretty: -2 },
      effect: 'Swarms nearby honses',
    },
    goth_phase: {
      name: 'Goth Phase', color: '#3a2447', price: 5, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [0, 1], [1, 1]],
      stats: { pretty: 5, hit: 1, fast: -1 },
      effect: 'Makes everyone nearby Depressed. You would not get it',
    },
    heart_palpitations: {
      name: 'Heart Palpitations', color: '#c2185b', price: 11, weight: 0, combo: true,
      cells: [[0, 0], [1, 0]],
      stats: { fast: 4, shoe: 1 },
      effect: 'Caffeinated the whole race. This is fine',
    },
    ninja_rabbit: {
      name: 'Ninja Rabbit', color: '#dfe6ee', price: 13, weight: 0, combo: true,
      cells: [[0, 0], [0, 1], [1, 1]],
      stats: { fast: 3, hit: 3, winning: 2 },
      effect: 'Vanishes, then kicks whoever is ahead',
    },
    rocket_skates: {
      name: 'Rocket Skates', color: '#ff6a3b', price: 13, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [0, 2]],
      stats: { fast: 7, shoe: 1 },
      effect: 'Speed burst. No brakes',
    },
    grappling_hook: {
      name: 'Grappling Hook', color: '#7a8791', price: 13, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [1, 1], [1, 2], [0, 3], [1, 3]],
      stats: { hit: 5, shoe: 4 },
      effect: 'Reels in the leader and swaps places',
    },
    drive_by: {
      name: 'Drive-By', color: '#6b4fbf', price: 16, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]],
      stats: { fast: 4, hit: 5 },
      effect: 'Blasts everyone it passes',
    },
    quantum_physics: {
      name: 'Quantum Physics', color: '#00e0b0', price: 10, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [0, 1], [1, 1]],
      stats: { horse: 3, fast: 2 },
      effect: 'Teleports. Could be forward',
    },
    moms_house: {
      name: "Mom's House", color: '#ffa3c7', price: 13, weight: 0, combo: true,
      cells: [[1, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]],
      stats: { shoe: 6, horse: 2, pretty: 1 },
      effect: 'Heals and cures everything. Have you eaten?',
    },
    the_drip: {
      name: 'The Drip', color: '#ffe45c', price: 11, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [1, 2]],
      stats: { pretty: 4, winning: 5 },
      effect: 'Steals carrots from uglier honses',
    },
    carrot_cannon: {
      name: 'Carrot Cannon', color: '#ff9d2e', price: 10, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [3, 0]],
      stats: { hit: 4, winning: 2 },
      effect: 'Blasts the leader with produce',
    },
    professor_rat: {
      name: 'Professor Rat', color: '#6f7d74', price: 11, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]],
      stats: { horse: 4, hit: 2 },
      effect: '4136 rats with one PhD',
    },
    sword_in_the_anchor: {
      name: 'Sword in the Anchor', color: '#5fb8d6', price: 18, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [1, 2], [1, 3]],
      stats: { hit: 9, shoe: 3, winning: 1 },
      effect: 'Every bump does triple damage',
    },
    avatar_state: {
      name: 'The Avatar State', color: '#7df9ff', price: 27, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [1, 2]],
      stats: { fast: 8, shoe: 6, hit: 4, pretty: 2 },
      effect: 'All four elements, plus hovering, plus glowing eyes',
    },
    lord_of_the_flies: {
      name: 'Lord of the Flies', color: '#6b6b1a', price: 19, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]],
      stats: { hit: 9, horse: 3, winning: 2, pretty: -3 },
      effect: 'The flies have a king now. It is your honse',
    },
    moms_basement: {
      name: "Mom's Basement", color: '#5b4a63', price: 18, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]],
      stats: { shoe: 9, horse: 3, pretty: 4, fast: -2 },
      effect: 'Refuses to leave. Cannot be knocked out',
    },
    schrodingers_honse: {
      name: "Schrodinger's Honse", color: '#b8ffcf', price: 18, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1]],
      stats: { horse: 4, fast: 3, shoe: 4 },
      effect: 'Knocked out and winning at the same time',
    },
    nuclear_carrot: {
      name: 'Nuclear Carrot', color: '#c6ff00', price: 19, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]],
      stats: { hit: 10, horse: 2, winning: 3 },
      effect: 'Everyone is on fire. Everyone',
    },
    kraken: {
      name: 'Kraken', color: '#1f6f8b', price: 18, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2]],
      stats: { hit: 8, shoe: 7 },
      effect: 'Release it. It drags five honses backwards',
    },
    rats_on_the_moon: {
      name: 'Rats on the Moon', color: '#c9ced6', price: 21, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1]],
      stats: { fast: 9, horse: 5, hit: 3 },
      effect: 'One small step for rat',
    },
    influencer: {
      name: 'Influencer', color: '#ff7ad9', price: 18, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]],
      stats: { pretty: 8, winning: 8 },
      effect: 'Every other honse stops to take a selfie',
    },
    espresso_assassin: {
      name: 'Espresso Assassin', color: '#4a1f12', price: 24, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [0, 1], [1, 1]],
      stats: { fast: 8, hit: 5, winning: 2 },
      effect: 'Too fast to see. Too jittery to aim',
    },
    mecha_honse: {
      name: 'Mecha Honse', color: '#8f9bb3', price: 29, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1]],
      stats: { fast: 9, hit: 9, shoe: 2 },
      effect: 'Transforms. Still a rectangle',
    },
    four_honses: {
      name: 'Four Honses of the Apocalypse', color: '#b3122a', price: 38, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1]],
      stats: { hit: 16, horse: 5, fast: 6, winning: 4 },
      effect: 'Pestilence, War, Famine, and Kevin',
    },
    multiverse_of_moms: {
      name: 'Multiverse of Moms', color: '#ff5fa2', price: 35, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [0, 2]],
      stats: { shoe: 15, horse: 7, pretty: 8, fast: 3 },
      effect: 'Infinite moms. All of them are disappointed',
    },
    moon_kraken: {
      name: 'Moon Kraken', color: '#5a5fd6', price: 38, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [0, 2], [1, 2], [2, 2], [3, 2]],
      stats: { hit: 13, fast: 11, shoe: 9, horse: 5 },
      effect: 'Gravity is now optional and also angry',
    },
    cult_leader: {
      name: 'Cult Leader', color: '#ffd9f7', price: 45, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1]],
      stats: { pretty: 12, winning: 12, fast: 9, shoe: 6 },
      effect: 'Nearby honses are In Love and pay you dues',
    },
    gundam_barista: {
      name: 'Gundam Barista', color: '#a8703a', price: 53, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [0, 2]],
      stats: { fast: 17, hit: 14, shoe: 3, winning: 3 },
      effect: 'Your order is ready. Your order is a missile',
    },
    honse_singularity: {
      name: 'The Honse Singularity', color: '#0d0d1a', price: 74, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [0, 2], [1, 2], [2, 2], [3, 2], [4, 2], [0, 3], [1, 3]],
      stats: { hit: 20, shoe: 18, horse: 10, fast: 12, pretty: 8 },
      effect: 'Everything is H',
    },
    end_of_racing: {
      name: 'The End of Racing', color: '#f4f4ff', price: 83, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [0, 2], [1, 2], [2, 2], [3, 2], [4, 2], [0, 3], [1, 3], [2, 3], [3, 3]],
      stats: { fast: 22, winning: 14, hit: 15, pretty: 12, shoe: 12 },
      effect: 'The race wins you',
    },
    one_carrot: {
      name: 'One Carrot', color: '#ff8a1f', price: 75, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [0, 2], [1, 2], [2, 2], [3, 2]],
      stats: { fast: 25, hit: 25, horse: 12, pretty: 15, winning: 20, shoe: 25 },
      effect: 'It was a carrot all along',
    },
  });

  // Recipes: when every item in `needs` sits in the same honse and the honse
  // gets petted, they combine into `result`. Not shown to players. Combo
  // items can be ingredients too. Listed nuttiest first, because the first
  // recipe that matches wins.
  const COMBOS = [
    { result: 'one_carrot', needs: ['honse_singularity', 'extra_carrot'] },
    { result: 'end_of_racing', needs: ['moon_kraken', 'cult_leader'] },
    { result: 'honse_singularity', needs: ['four_honses', 'multiverse_of_moms'] },
    { result: 'gundam_barista', needs: ['mecha_honse', 'espresso_assassin'] },
    { result: 'cult_leader', needs: ['avatar_state', 'influencer'] },
    { result: 'moon_kraken', needs: ['kraken', 'rats_on_the_moon'] },
    { result: 'multiverse_of_moms', needs: ['moms_basement', 'schrodingers_honse'] },
    { result: 'four_honses', needs: ['lord_of_the_flies', 'nuclear_carrot'] },
    { result: 'mecha_honse', needs: ['rocket_skates', 'drive_by'] },
    { result: 'espresso_assassin', needs: ['ninja_rabbit', 'heart_palpitations'] },
    { result: 'influencer', needs: ['the_drip', 'lipstick', 'coffee'] },
    { result: 'rats_on_the_moon', needs: ['professor_rat', 'rocket'] },
    { result: 'kraken', needs: ['grappling_hook', 'water_jordons'] },
    { result: 'nuclear_carrot', needs: ['quantum_physics', 'carrot_cannon'] },
    { result: 'schrodingers_honse', needs: ['quantum_physics', 'rat_poison', 'extra_heart'] },
    { result: 'moms_basement', needs: ['moms_house', 'goth_phase'] },
    { result: 'lord_of_the_flies', needs: ['ten_thousand_flies', 'excalibrrrrr'] },
    { result: 'avatar_state', needs: ['avatar_jordons', 'hoverboard'] },
    { result: 'sword_in_the_anchor', needs: ['excalibrrrrr', 'anchor'] },
    { result: 'professor_rat', needs: ['rats_4136', 'physics_textbook'] },
    { result: 'carrot_cannon', needs: ['extra_carrot', 'bazooka'] },
    { result: 'the_drip', needs: ['cool_sunglasses', 'money_necklace'] },
    { result: 'moms_house', needs: ['picture_of_mom', 'small_house'] },
    { result: 'quantum_physics', needs: ['physics_textbook', 'coffee'] },
    { result: 'drive_by', needs: ['hoverboard', 'bazooka'] },
    { result: 'grappling_hook', needs: ['fishing_rod', 'anchor'] },
    { result: 'rocket_skates', needs: ['sneakers', 'rocket'] },
    { result: 'ninja_rabbit', needs: ['ninja_star', 'rabbits_foot', 'sneakers'] },
    { result: 'heart_palpitations', needs: ['coffee', 'coffee', 'extra_heart'] },
    { result: 'goth_phase', needs: ['lipstick', 'depression'] },
    { result: 'avatar_jordons', needs: ['water_jordons', 'earth_jordons', 'fire_jordons', 'air_jordons'] },
    { result: 'ten_thousand_flies', needs: ['rat_poison', 'rats_4136'] },
  ];

  root.HONSE_ITEMS = ITEMS;
  root.HONSE_COMBOS = COMBOS;
})(typeof module !== 'undefined' ? module.exports : window);
