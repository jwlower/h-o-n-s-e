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
      name: 'Ten Thousand Flies', color: '#3d3d1f', price: 12, weight: 0, combo: true,
      cells: [[0, 0], [1, 0], [2, 0]],
      stats: { hit: 3, horse: 1, pretty: -2 },
      effect: 'Swarms nearby honses',
    },
  });

  // Recipes: when every item in `needs` sits in the same honse and the honse
  // gets petted, they combine into `result`. Not shown to players.
  const COMBOS = [
    { result: 'avatar_jordons', needs: ['water_jordons', 'earth_jordons', 'fire_jordons', 'air_jordons'] },
    { result: 'ten_thousand_flies', needs: ['rat_poison', 'rats_4136'] },
  ];

  root.HONSE_ITEMS = ITEMS;
  root.HONSE_COMBOS = COMBOS;
})(typeof module !== 'undefined' ? module.exports : window);
