# H O N S E - Scope

A party game for a holiday get-together, played like a single Jackbox game. One big screen shows the races. Everyone else plays on their phones in a browser. Friends buy square honses, fit shape-items into them, race them, bet on them, and earn (or lose) carrots.

Source material: `honse game art.bmp` and `main menus.txt`.

**Status, December 27, 2026:** almost everything here is built and playable. Parts that aren't are marked **Not built yet**. `TODO.md` has the list of what's left, `DONE.md` has what's built, and `README.md` says how to run the game.

## 1. How it runs

- One laptop runs the server (`node server.js`, no installs needed).
- The big screen (TV or projector) opens `http://localhost/screen` on the laptop.
- Phones on the same Wi-Fi open `http://honse.local` (the server announces that name itself). The laptop's IP address also works, for phones that can't resolve `.local`. The screen shows both.
- Game data is saved to `data.json` on the laptop, so a restart keeps everyone's progress.
- Up to 20 players. It should be a wonderful chaotic mess.
- The big screen is the host's control panel: every player's name and which honses they entered, the upcoming sponsors (with a button to show them big on the track), and the track.
- The host starts a race whenever they like, or turns on auto mode: a number of races with a set time between them (default 5 minutes). The timer shows on the big screen and on phones.
- In auto mode, when every player who is online has entered a honse, the timer drops to 10 seconds. Players who have not entered by then miss that race.
- Ready check: each player taps Ready on their phone's race tab, and the big screen marks who is ready. The host can set races to start 5 seconds after every player online is ready, with or without auto mode. If someone takes it back or a player joins who isn't ready, the countdown stops. While this is on, it replaces the 10 second rule above. Everyone starts each race not ready.

## 2. Profiles

- Make a profile by typing a name. You start with 30 carrots and no honse: your first honse has to be bought.
- Profiles are cached on the phone, so players keep their honses on later days.
- Each phone holds up to 3 profiles. Players can make a new one or switch between them.
- If the server's data was lost, the phone's cached copy restores the profile.

## 3. The core loop

1. **Shop**: buy honses and items with carrots.
2. **Customize**: fit items into your honse's grid. Pet your honse. Petting is also when items combine (section 6).
3. **Enter the race**: send up to 2 honses before the 5 minute timer runs out.
4. **Bet**: bet on honses, with the 3 sponsor goals for this race in mind (section 8).
5. **Race**: plays on the big screen. Every entered honse races. If fewer than 8 are entered, AI honses fill up to 8.
6. **Payout**: places, eliminations, pickups, bets and sponsors. Payouts can be negative.
7. **Deal**: trade, gift carrots, sell items, glue factory, email a honse. Then back to step 1.

## 4. Economy

The economy runs on small numbers.

| Thing | Carrots |
|---|---|
| Starting carrots | 30 |
| Honse prices | -1 to 20 |
| Crazy honses and items (only when you are in debt) | -5 to 0 |
| Sponsor payouts | -1 to 20 each |
| Race payouts | small, and can be negative |

- A negative price is a catch-up mechanic: you get carrots for "buying" it.
- Players can go into debt (negative carrots).
- When a player is in debt, crazy honses and negative-cost items worth -5 to 0 appear in their shop so they can climb back out. Crazy honses always look wild: extreme shapes and clashing colours.

## 5. Honses

- A honse is a rectangle with an H on it, a bright colour, and a funny name (for example "Sir Clompers", "Turbo Haybale").
- Its body is a grid of slots. Sizes range from tiny (2x2) to huge (5x5), plus weird ones like a 1x5 noodle or a 5x1 long boi.
- Price: more slots cost more. Weird shapes are discounted, since many items will not fit.
- Each honse has random base stats, nudged by shape: tall honses are prettier, long honses are faster, big honses hit harder.
- The shop shows 5 random honses, refreshed after every race.
- Honses age 1 per race they run. Some items age them faster, some make them younger. At age 10 they are too old to race: all that is left is the happy farm (1 carrot after every race) or the glue factory.
- No genetics or breeding. Honses do learn from racing (section 9).

### Stats

| Stat | Effect |
|---|---|
| Fast | Top speed |
| Hit | Damage dealt when bumping other honses |
| Horse | Multiplier on all item bonuses, and helps hold on to items when knocked out |
| Pretty | Chance for items to trigger their special effect |
| Winning | Multiplier on carrots earned |
| Shoe | Recovery after getting hit (acceleration), toughness, and helps hold on to items when knocked out |

## 6. Items (the main gimmick)

Items are shapes, Tetris-style, that you place into a honse's grid. Rotation allowed, no overlaps. Some items need a tall or wide honse to fit.

On the phone: drag an item into the grid, and use the Rotate button to turn it. Drag a placed item to move it, or drag it off the honse to take it out. Picking an item shows its stats and effect, and lights up the slots it can go in. Items you remove go back to your inventory.

### Getting items

- Each player gets their own item shop of 8 random items, refreshed after every race. About one slot in five quietly favors items that help finish a combo with something the player already has, or with something else in the shop. The game never says so.
- Reshuffling the shop costs carrots on the Fibonacci sequence: 1, 1, 2, 3, 5, 8, 13 and so on. The cost resets after each race.
- Items can be bought, traded with other players, and sold to an AI buyer or to other players.

### Item list

The full list is the 149 items in the appendix. All of them are in the game, plus the Bazooka Reflector. Each item gets:

- A shape (1 to 6 slots).
- Stat bonuses (for example sneakers give Shoe, the physics text book gives Horse).
- Sometimes a special effect that fires during races.

Effects come from a shared pool of about 20 to 30 effect types, for example:

- Speed burst.
- Blast the leader.
- Trip the honse behind.
- Heal.
- Steal carrots.
- Make a honse depressed.

Each item maps to one effect, so 149 items do not need 149 separate pieces of code. All item data lives in one file that is easy to edit (`public/items.js`).

### Lethal items and trump cards

- Most items can only knock a honse out. About 1 in 10 is lethal: if its attack lands the last hit, the honse dies. The phone marks these "Lethal".
- Every lethal item is one of six kinds, and other items trump that kind:

| Kind | Lethal items | Trump cards |
|---|---|---|
| Boom | Bazooka, C4 | Bazooka Reflector, Bazooka (Gum), Police Officer Costume |
| Laser | Laser Gun | Sunglasses, Paint (Lead), Police Officer Costume |
| Zap | Electric Net, Toaster, Soldering Iron | Rubber Walrus Protector |
| Beast | Venus Fly Trap, Grizzly Bear Arms, The Snail, Boa | Milk Bone, Rat Costume |
| Ride | Sedan (Car), Lawnmower | Large Painting |
| Hex | Magic Wand (Red), The Amulet of Zorthoth | Magic Wand (Blue), Table |

- A trump does one of three things: reflect it (the attack hits whoever used it, twice as hard, still lethal), take it (the weapon changes owner for good), or block it.
- A trump always works for the honse being attacked. Half the time it also works when someone else is the target. It never works against your own honses.
- Other items protect against one status, give an extra life, soften damage, save items from being dropped, make lethal hits only knock out, or make a honse try to hold a certain place.

### Combos

- Some items placed together in the same honse combine into a greater item.
- Combos only happen inside honses, and only after petting.
- The combined item takes up about 20% fewer slots than the two (or more) items that made it, and has a crazier effect.
- Examples:
  - **Avatar Jordons** = water + earth + fire + air jordons.
  - **Ten Thousand Flies** = rat poison + 4136 rats.
- We went nuts on these: there are 114 recipes. The newest 40 are hyper specific ("Divorce, By Text, With Photos" = wedding ring + cellphone + camera). Many use the result of another combo, so they chain into bigger and bigger ones. Players find them by experimenting; the game does not list recipes.

## 7. Petting and happiness

- Each honse page has a pet zone. Tap the honse to pet it. Hearts float up and a happiness meter fills.
- Petting checks for combos. If matching items are in the honse, they combine with a big animation.
- When a honse enters a race with happiness at half or more, it gets a boost to one random stat for that race. A full meter gives a bigger boost.
- The boost uses up the happiness. Unpetted honses lose a little happiness each race.
- The big screen announces boosts at the start ("Sir Clompers is HAPPY: +5 Fast").

## 8. Betting and sponsors

### Betting

- Before each race, players bet on any honse, including AI honses and other players' honses.
- A bet is a call ("to win" or "to lose") plus an amount from -5 to +5 carrots.
- Each honse has odds, shown before betting. They follow how strong the honse is, with a small cut for the house.
- To win: a right call pays the bet x the odds. A wrong one costs the bet.
- To lose: a small, likely win, and a big loss if the honse wins.
- A negative bet is the same bet on the opposite call. It is there to be stupid.
- 3 bets per race.
- Bets are not capped by what you have. Overbet and end up negative, and you are stuck buying negative-cost items and honses until you climb out.

### Sponsors

- Each race has 3 sponsors, picked at random from a pool of goals.
- Sponsors are modifiers on the race. Players do not talk to or pick sponsors.
- The 3 sponsors for the upcoming race show on the big screen (and on phones) before the race, so players can plan their honses and bets around them.
- Each sponsor pays -1 to 20 carrots to whoever's honse achieves its goal. A -1 sponsor is a trap: achieving it costs you 1 carrot.
- First to finish, second to finish, exactly third place and exactly fourth place always pay 1 to 20, never 0 or -1.
- Position goals, tracked through the race: first for a bit (led longest without winning), second to last for a long while, first for a second (led for the shortest time), last minute fail (lost the most places in the last 20%), last minute win (gained the most), always first and always last (75% of the race in that spot, or nobody gets it), mostly first, mostly last.
- Example goals:
  - Knockout goals, which pay 1 to 9: most knockouts with nobody hurt, first to knock a honse out, first honse knocked out.
  - Lethal goals, which pay 12 to 20: killingest honse, first to kill a honse, died to its own weapon.
  - Best trump card.
  - First honse to die.
  - Second to last.
  - Last honse standing.
  - First to finish.
  - First honse to become depressed.
- The pool is built to grow: more goals can be added in one file.

## 9. The race (big screen)

- Oval track like the drawing, 1 lap, about 20 to 30 seconds.
- Up to 40 honses on the track at once (20 players with 2 honses each). Lanes squeeze together and honses overlap. That is part of the mess.
- The race is a chaotic mess. Item effects and bumps should make it hard to predict a winner, even with good stats.
- Honses bounce along as their actual rectangle shapes with names and HP bars.
- Honses next to each other bump. Hits do damage and slow the target. A honse at 0 HP is knocked out: it is out of the race and just sits there, but it lives, ages and learns, and goes back to its stable. Only a lethal item can kill a honse for good. Bumps, fire and the crowd never do. A dead honse drops all its items on the track. A knocked out one only drops some: each item has a 35% to 90% chance to stay, higher with more Shoe and Horse, and with 2 items or more it always keeps at least one. Any honse that runs over a dropped item takes it. Items nobody takes are gone.
- Players whose last honse died can only buy crappy honses, or pay to revive a dead one.
- A dead honse goes to the graveyard. Its owner can pay the vet to bring it back, for 15 carrots plus twice its glue price. It comes back with its stats but no items, 3 years older (9 at most). Each year younger costs 5 more. This is the only way to pay for a younger honse. The button's word is random: Exhume, Un-deadify, and so on.
- Stronger honse, stronger reward, stronger risk: strong honses win up to 10x the prizes, take more damage, and get things thrown at them by the crowd.
- Honses that live learn from the race: base stats and glue price go up. Losers and weak honses learn more, as a catch-up mechanic.
- Each honse keeps a report of its last 10 races: stats before and after, what it learned, what its item changes did to its stats, and the items it lost, used up and found. Players open it from the race tab after a race, or from the honse in their stable.
- Honses get status effects during a race, mostly from items. Sponsor goals can use them too ("first honse to become depressed").
- Item effects fire with big pop-up text ("BAZOOKA!").
- Random pickups on the track: carrots, apples (heal), mystery boxes (random effect). **Not built yet.**
- The side panel shows the 3 sponsor goals. The middle of the track shows how many honses are still going and the latest knockouts and kills. During a race, live standings take the player list's place: every honse in order, with the knocked out and dead at the bottom.
- Ends with a results screen showing places, sponsor winners, and carrots earned or lost. Showing bets there is **not built yet**.

### Status effects

A starting set of nonsense, all of it in the game. More get added as items need them.

| Status | What happens |
|---|---|
| Depressed | Slows to a sad shuffle |
| On fire | Faster, but loses HP over time and can spread fire on bumps |
| Sticky | Slows down and drags along any honse it bumps |
| Haunted | Randomly runs backwards for a moment |
| Greased | Slides around, cannot be hit, cannot hit anyone |
| Caffeinated | Very fast for a bit, then crashes and naps |
| In love | Follows another honse around instead of racing |
| Tiny | Shrinks: harder to hit, hits weakly |
| Possessed | Attacks the nearest honse no matter what |
| Existential dread | Stops completely to think about it, then carries on |
| Rat king | Rats carry it forward, slowly but unstoppably |

### Carrots earned

- Placing: 1st pays the most. Last place can lose carrots.
- Each elimination you cause pays a bounty: 2 for a knockout, 5 for a kill, more for strong honses.
- Pickups and item effects can add or take carrots.
- Bets and sponsors pay out after the race.
- Multiplied by Winning. AI honses earn nothing.

## 10. Phone screens

1. **Start**: H O N S E title with floating H squares. Pick a cached profile (up to 3) or make a new one.
2. **Stable**: your honses and your items (toggle), tap a honse to open it.
3. **Honse page**: item grid editor, stats breakdown, pet zone (combos happen here). Renaming is **not built yet**.
4. **Honse store**: 5 honses for sale.
5. **Item store**: your 8 items for sale, reshuffle button with its current cost.
6. **Race**: countdown timer, enter or pull out up to 2 honses, place bets, see sponsor goals, last results.
7. **Deals**: trade honses and items, gift carrots, sell items to the AI buyer, glue factory, auction house, friend wall, happy farm.
8. **Board**: leaderboard, history, and the graveyard (the dead, with a revive button on yours, and honses that were only knocked out).

## 11. Deals

- **Trade**: offer a honse or an item to another player for a carrot price. They accept or decline. Items inside a honse go with it.
- **Gift carrots**: send carrots to another player.
- **Friend wall**: anyone who sends you carrots (gift or trade) gets their name on your friend wall, as squares in Comic Sans that kinda fit.
- **Glue factory**: sell a honse for carrots. Its items return to your inventory. It stays in the history as "glued".
- **Auction house (email)**: removes a honse from your stable, downloads a `.honse` file, and opens your email app with a pre-written message asking your friend to send carrots back. The email includes a paste-able code. Your friend imports the file or code on their phone to get the honse. A honse can only exist in one stable at a time.

## 12. Leaderboard and history

- **Leaderboard**: player name, carrots, and their honse names. Shown on phones and on the big screen between races.
- **History**: the winningest honses of all time (wins, races, eliminations, carrots earned), including glued and emailed ones.

## 13. Look and feel

- Simple shapes, bright colours, chunky bold fonts, thick black outlines.
- Title animation: floating squares and rectangles with H's in mixed fonts and cases.
- Phone layout first, big tap targets.

## 14. Design rules

- **No scrolling, ever.** Every phone screen fits on one mobile screen. Long lists become a strip of thumbnails with a detail panel. The honse store and item store are separate screens.
- **Let players discover things.** The game never explains what the stats do. Combos are not listed. The less that is known, the better. The stats table above is for building the game, not for players.

## 15. Out of scope

- Genetics or breeding.
- Accounts, passwords, or security. Anyone on the Wi-Fi can open the big screen page.
- Internet hosting. This runs on the local network only.
- Real email sending. The game opens the phone's own email app.
- Item art. Items are coloured slot shapes with a short label.

## 16. Music and sound

- Music is in scope. Jacob's cousin is making it.
- **Not built yet:** the game has no sound code, so nothing plays today.
- Sound effects haven't been planned.

## 17. Build plan

| Step | What | Status |
|---|---|---|
| 1 | Server, profiles (3 per phone), saving, join screen | Done |
| 2 | Store (with reshuffle), stable, item grid editor, stats | Done |
| 3 | Race timer, race simulation, big screen track for up to 40 honses | Done, except random pickups |
| 4 | Payouts, debt, crazy honses, leaderboard, history | Done |
| 5 | Item data: 149 items, effect pool, status effects | Done |
| 6 | Combos, petting trigger, animation | Done, with 114 recipes |
| 7 | Betting and sponsors | Done |
| 8 | Petting, trades, gifts, item selling, glue factory, email export/import | Done |
| 9 | Polish: title animation, pop-ups, balancing, a 20-phone test | Title animation and pop-ups done. Balancing is ongoing. No 20-phone test on record |
| 10 | Music | Tracks being made. Not in the game yet |

## 18. Open questions

- Where does the music play: the big screen, the phones, or both?
- Which moments get their own track (waiting for a race, the race, results)?

## Appendix: item list

Items in **bold** are in the game. The Bazooka Reflector is in the game too, and was not on the original list.

**lipstick**, **extra carrot**, **box**, **backpack**, **sneakers**, **kroks (shoes)**, **gloves (shoes)**, **electric net**, **gas powered hat**, **electric solar hat**, **sunglasses**, **sunglasses (cool)**, **reading glasses**, **small house**, **bowl of worms**, **bazooka**, **bazooka (gum)**, **excalibrrrrr**, **physics text book**, **palm reading hat**, **money necklace**, **extra heart**, **second stomach**, **rubber walrus protector**, **cellphone**, **anchor**, **live bass**, **astronaught icecream**, **friendship bracelet**, **C4 + detonator**, **pumpkin**, **pepper grinder**, **toaster**, **bowl**, **spoon**, **10ft pole**, **4136 rats**, **box of guinea pigs**, **blindfold**, **ninja star**, **lucky rabbit's foot**, **lint**, **human hair (head)**, **lofi-playlist**, **magic wand (red)**, **magic wand (blue)**, **the amulet of zorthoth**, **Necronomicon**, **venus fly trap**, **large painting**, **picture of mom**, **camera (film)**, **hydrox knockoff cookie**, **NotCoke Soda**, **cheese**, **cheese (smelly)**, **ectoplasm**, **laser gun**, **hoverboard**, **hourglass**, **rocket**, **wax wings**, **grizzly bear arms**, **tiger eyes**, **akimbo nunchaku**, **black belt**, **3d printer**, **soldering iron**, **e-scooter**, **skateboards**, **sedan (car)**, **sedan (grass)**, **feedbag**, **9v battery**, **burger**, **tuna melt**, **melted tuna**, **paint (red)**, **paint (blue)**, **paint (yellow)**, **paint (orange)**, **paint (white)**, **paint (lead)**, **paint (acrylic)**, **horsenail polish**, **the snail**, **teacup**, **pig and grease**, **olive oil**, **spatula**, **dishsoap**, **avocado**, **fishing rod**, **potato sack**, **hiking poles**, **boots**, **boots (walking)**, **boa**, **boa (feather)**, **chair**, **chair (comfy)**, **dead sea scrolls**, **live pond book**, **frog**, **certificate of completion**, **milk bone**, **milk**, **speed ball**, **cocaine**, **ciggy**, **beer**, **vodka**, **meth**, **subscription to video streaming service**, **depression**, **autism**, **adhd**, **another hones**, **pidgeon**, **sphaghetti**, **rat poison**, **table**, **ghost costume**, **rat costume**, **horse costume**, **police officer costume**, **hand cuffs**, **hand cuffs (bed)**, **stick**, **candles**, **lighter**, **crayons**, **computer**, **graphing calculator**, **wedding ring**, **ring (appendage)**, **special soap**, **vanilla beans**, **grass**, **lawnmower**, **dumbbells**, **coffee**, **TV**, **sand**, **basketball**, **water jordons (shoes)**, **earth jordons (shoes)**, **fire jordons (shoes)**, **air jordons (shoes)**
