# Snowbattle

An online multiplayer snowball fight in the browser. Like Counter-Strike, but only with snowballs.

## Stack

- **Client:** React, TypeScript, three.js
- **Server:** Cloudflare Workers with Durable Objects
- **Realtime:** WebSocket

## Status

Early, but playable. Run around a snowy forest or a house in first person, throw snowballs and score the most points before the match ends.

To play with friends, make a room, with a password if you like, and send them its link. Everyone who joins lines up in the lobby until you start the match or a timer does. You can also join a public room from the main page, or make one. When there are few of you, add bots in the lobby.

Rooms have two modes. Simple is a plain snowball fight. In gun mode your snowballs turn into rocks, fire and bombs as you hit more people.

Play it at https://snowbattle.webplay.uz.

## Run it

It runs on Windows, macOS and Linux. You need Git and [Node.js](https://nodejs.org) 22.12 or newer. No accounts or keys are needed.

```sh
npm install -g pnpm
git clone https://github.com/bek-shoyatbek/snowbattle.git
cd snowbattle
pnpm install
pnpm dev
```

Then open the address it prints, normally http://localhost:5173, make a room and press Start. Click if the mouse isn't captured yet, then use WASD to move, Shift to run, Space to jump, C to sit down, left click to throw, R to make new snowballs, Enter to chat and Esc to let go. Open the room link in a second window to see another player.

To play on a phone, connect it to the same Wi-Fi, start the game with `PHONE=1 pnpm dev` (in PowerShell: `$env:PHONE=1; pnpm dev`) and open the "Network" address on the phone. Make a room, tap Start, move with the left thumb and look around with the right one. Push the left thumb far forwards to run.

## Contribute

New features and fixes are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to test a change and open a pull request.

See [CLAUDE.md](CLAUDE.md) for how the code works, suggested defaults and open decisions.

## License

[MIT](LICENSE)
