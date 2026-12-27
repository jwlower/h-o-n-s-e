# H O N S E - To do

Updated December 27, 2026.

The game can be played from start to finish. This is what's left. What's already built is in `DONE.md`, and the full design is in `SCOPE.md`.

## Next

1. **Test with real phones**, up to 20 players. There is no record of one yet.
2. **Balancing.** Ongoing, and best done after the phone test.

## To build

| What | Where it stands |
|---|---|
| Ready check for each player on the big screen and the race screen. Race can be set to auto-start after 5 seconds when all human players are ready. | Not built |
| Honse graveyard - a place to see all the honses that have died, and which ones were only knocked out | Not built |
| CHECK - knocked out honses are given back to their owners at the end of the race for free. Items can be lost. This way the stats they earn are still included. Show gained stats vs. lost stats.
| Revive honses that were killed for a big price | Not built | Revived honses come back at older ages but more carrots can be spent to make them younger on revive ONLY. 
| Bets on the results screen | Not built. Phones show each player's total for the race |
| Random pickups on the track (carrots, apples, mystery boxes) | Not built. Honses can only pick up items dropped by other honses |
| Renaming a honse | Not built |

## Waiting on someone

- **Music.** Jacob's cousin is making it. The game has no sound code yet, so once there are tracks, playing them is a new step.

## To decide

- Where does the music play: the big screen, the phones, or both?
- Which moments get their own track (waiting for a race, the race, results)?
- Should there be sound effects? None are planned yet.
- Should the honses that died under the old rules come back? The save has 37 dead ones as of December 27, and doesn't say which were only knocked out.

## How to check a change

1. On the laptop: `node server.js`. If it was already running, stop it first with `Ctrl+C`, or it keeps using the old code.
2. On the laptop: open the big screen address the server prints.
3. On a phone on the same Wi-Fi: scan the QR code on the big screen.
4. Start a race from the big screen and watch it through to the results.
