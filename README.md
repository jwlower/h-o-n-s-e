# H O N S E

A party game of square honses. One big screen shows the races, and everyone plays from their phone's browser. Buy honses, fit items into them, race them, bet on them, and win or lose carrots.

## Run the server

You need [Node.js](https://nodejs.org) on the laptop. There is nothing else to install.

1. Open a terminal in this folder (the one with `server.js` in it).
2. Run:

   ```
   node server.js
   ```

3. The server prints the addresses to use. Leave the terminal open: closing it stops the game.

To stop the server, press `Ctrl+C`.

## Open the game

| Where | Address |
|---|---|
| Big screen, on the laptop | `http://localhost/screen` |
| Phones, on the same Wi-Fi | `http://honse.local`, or the IP address the server prints |

The easiest way to join is to scan the QR code on the big screen. It uses the IP address, so it also works on phones that can't open `honse.local`.

The server uses port 80. If port 80 is taken, it uses 3000 instead, and the addresses end in `:3000`. Always go by what the server prints.

The big screen is also the host's control panel. **Start race now** runs one race. **Start auto** runs several races with a timer between them.

## If a phone can't connect

- Check that the phone is on the same Wi-Fi as the laptop, not on mobile data or a guest network.
- The first time, Windows may ask to let Node through the firewall. Allow it on private networks.
- If `honse.local` doesn't open, use the IP address or the QR code.

## Saved data

Players, honses and carrots are saved in `data.json`, so a restart keeps everyone's progress. A race that is running when the server stops is lost, along with entries and bets for the next race.

- **Back up:** stop the server and copy `data.json`.
- **Start over:** stop the server and move `data.json` somewhere else. Phones keep a copy of their own profiles, and opening one puts it back on the server. To really start fresh, also delete the profiles on each phone (the X next to the name).

## Testing without touching the real game

Two optional settings let you run a second copy with its own port and save file. In PowerShell:

```
$env:PORT=8080; $env:HONSE_DATA="test-data.json"; node server.js
```

Both stay set until you close that terminal.

## What's in here

| File | What it is |
|---|---|
| `server.js` | The server: players, shops, deals, betting, and the race itself |
| `effects.js` | Status effects, and what items do during a race |
| `mdns.js` | Makes `http://honse.local` work |
| `public/items.js` | Every item and combo recipe |
| `public/rules.js` | Rules shared by the server and phones: item fitting, stats, aging, bet payouts |
| `public/phone.js`, `public/style.css` | The phone game |
| `public/screen.js`, `public/screen.css` | The big screen |
| `data.json` | Saved game data. Not in git |
| `TODO.md` | What's left to do |
| `DONE.md` | What's built so far |
| `SCOPE.md` | The full design |
