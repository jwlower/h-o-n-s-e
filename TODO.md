# H O N S E - To do

Updated December 27, 2026.

The game can be played from start to finish. This is what's left. What's already built is in `DONE.md`, and the full design is in `SCOPE.md`.

## Next

1. **Test with real phones**, up to 20 players. There is no record of one yet.
2. **Balancing.** Ongoing, and best done after the phone test.

## To build

| What | Where it stands |
|---|---|
| Bets on the results screen | Not built. Phones show each player's total for the race |
| Random pickups on the track (carrots, apples, mystery boxes) | Not built. Honses can only pick up items dropped by other honses |
| Renaming a honse | Not built |

## Waiting on someone

- **Music.** Jacob's cousin is making it. The game has no sound code yet, so once there are tracks, playing them is a new step.

## To decide

- Where does the music play: the big screen, the phones, or both?
- Which moments get their own track (waiting for a race, the race, results)?
- Should there be sound effects? None are planned yet.
- Should the 37 honses that died under the old rules come back for free? Their owners can already pay to revive them. The save doesn't say which were only knocked out.

## How to check a change

1. On the laptop: `node server.js`. If it was already running, stop it first with `Ctrl+C`, or it keeps using the old code.
2. On the laptop: open the big screen address the server prints.
3. On a phone on the same Wi-Fi: scan the QR code on the big screen.
4. Start a race from the big screen and watch it through to the results.
