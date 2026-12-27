# Snowbattle

Online multiplayer action game in the web browser. Think Counter-Strike, but the only weapon is snowballs.

## Status

Players can join, look around in first person, run, jump, climb stairs, throw snowballs and knock each other out. Everyone plays against everyone for points, and the best player wins the match. All playing happens in rooms. The main page makes them and lists the public ones. Players log in with only a name. There are no teams yet, and players can walk through each other.

## Commands

Run these from the root of the project.

- `pnpm install`: install everything
- `pnpm dev`: run client and server together, then open http://localhost:5173
- To play on a map that the main page doesn't offer, change the end of a room link to `&map=<id>`, such as `practice`, before anyone is in the room.
- `PHONE=1 pnpm dev`: the same, and phones on the same Wi-Fi can open the "Network" address it prints
- `pnpm test`: all tests
- `pnpm typecheck`, `pnpm lint`, `pnpm build`
- `pnpm start`: run the built server only. It does not serve the client.

## Layout

A pnpm workspace with three packages:

- `client/`: the web app, built with Vite. `src/game/game.ts` ties the game together, `src/game/maps` decides how maps look, and `src/net` holds the WebSocket connection.
- `server/`: the NestJS app. `src/game/game.gateway.ts` handles connections and messages, and `src/game/world.ts` is one running game.
- `shared/`: message types, maps and movement, used by both sides. The others import its built `dist/`, so it is built first. The root scripts do that.

To add a message, define it in `shared/src/messages.ts`, check it in `server/src/game/parse-message.ts` if clients send it, then handle it in the gateway and in the client.

## Movement

- `shared/src/movement.ts` moves a player by one step of 1/60 second. It must stay free of randomness, clocks and map-specific rules, because the server and the client both run it and have to get the same result.
- The client moves its own player at once and sends the keys it used (`client/src/game/local-player.ts`). The server runs the same steps, limited to real time, and its answer wins.
- The server sends positions 30 times a second. Other players are drawn 100 ms in the past so they move smoothly.
- Speeds and body size are in `shared/src/player.ts`. Changing them affects which gaps, crates and stairs work on every map.

## Snowballs

- The rules are numbers in `SNOWBALL` (`shared/src/snowball.ts`): snowballs carried, reload time, hits to knock out, speed and so on.
- `flySnowball` moves a snowball and finds what it hits. The server uses it to decide hits, and the client uses it only to draw between snapshots.
- Throwing and reloading are part of each input step, so the server limits them the same way as movement. `server/src/game/world.ts` keeps hits, knockouts and the return to a spawn.
- A thrower sees their own snowball only after the server answers, and hits use where players are on the server. Aiming over a slow connection therefore needs some lead.

## Modes

- A room plays one of `ROOM.modes`: `simple`, or `gun`, where hits upgrade a player's snowballs. A gun room's link has `&mode=gun`. As with the map, the first player's link decides.
- `SNOWBALL_KINDS` (`shared/src/snowball.ts`) lists the kinds in order, with the hits each one needs and what it does: hearts taken at once, hearts burnt afterwards and how far it explodes. Change the balance there. Simple mode uses only the first.
- All kinds fly the same way, so aiming never changes. Walls and crates protect from a bomb, and it never hurts its thrower.
- To add a kind, also give it an icon with the same name in `Icon.tsx`, a `--fill` colour in `index.css` and a look in `LOOKS` (`client/src/game/snowballs.ts`).

## Players

- `client/src/game/figure.ts` draws the other players as children in snowsuits. It is all code, with no model files.
- Snowballs hit the box from `bodyAt` (`shared/src/movement.ts`), not the drawing. `figure.spec.ts` checks that the figure fills that box and never leaves it, so run it after changing the shape.
- The server gives everyone in a room a different `number`, which decides their colours in `OUTFITS`, and is their name ("Player 2") when they have not chosen one. Keep at least as many outfits as a room has players.

## Points and matches

- Points, match length and the break are numbers in `MATCH` (`shared/src/match.ts`). `world.ts` runs the match and keeps the points.
- The server sends `match` with the time and scores only when something in it changes, so at least once a second. `client/src/Scoreboard.tsx` shows it.
- Snowballs are harmless in the break. A new match resets points, hits and snowballs, and everyone stays where they are.
- The match starts over when someone joins an empty game. Points are lost when a player disconnects.

## Rooms

- A room is only its link, `/?room=<code>&map=<id>` (`shared/src/room.ts`). The server starts the room when the first player connects and forgets it when the last one leaves, so a link keeps working later and after a deploy.
- Anyone with the link can join, unless the room has a password. The first player's link decides the map.
- A password is optional and chosen when making the room. The link then ends in `&locked=1` but never holds the password. The server answers `locked`, and the client sends the password in `join`, one try for each connection.
- The server keeps passwords only in memory, for 24 hours after the last player leaves (`KEEP_PASSWORD_MS` in the gateway). After that or a restart, the first player to come back sets it again.
- The browser tab remembers the password it entered (`client/src/net/room.ts`), so reconnecting doesn't ask again.
- Whoever makes a room chooses private (the default) or public. A public room's link ends in `&public=1`, and it never has a password. As with the map, the first player's link decides, so a running private room can't be made public.
- Without a room in the address, the main page lists the public rooms and makes new ones, in front of a map nobody plays on. The server keeps such connections in `lobby` and sends them `rooms` at every change.
- Players type a name before anything else, and the browser remembers it (`client/src/net/room.ts`). There are no accounts or passwords for players, and two can have the same name. The client sends `name` after every `welcome`, and `cleanName` in `shared` makes it safe to show on both sides.
- Players leave with "Exit" in the menu. The exit button shown while playing, or Esc on computers, only opens that menu, so nobody leaves by accident.
- `ROOM` has the player limit and the maps that the main page offers. Every map there needs a spawn for each player.
- The gateway keeps one `World` for each game. When a room is full it sends `full` and disconnects, and the client keeps trying until there is a place.
- The gateway drops players whose browser stops answering within 20 seconds, so sleeping phones don't keep a place.
- The screens use icons and short words, not instructions. Icons are in `client/src/Icon.tsx`. Every icon without a word next to it needs an `aria-label` around it.
- `client/src/RoomMenu.tsx` has the buttons, the link and the password form. On phones the link goes to the share sheet, without a text, because on iPhones Copy would then take the text and drop the link.

## Phones

- `client/src/game/touch.ts` draws the stick and buttons. They press the same keys as the keyboard and mouse in `controls.ts`, so a new action needs a key there and a button in `BUTTONS`.
- The stick has eight directions, because the server only accepts -1, 0 and 1.
- Playing starts with a tap. Where the browser allows it, the game then goes full screen and sideways, and leaving full screen stops it.
- Phone styles are in the `(pointer: coarse)` block of `client/src/index.css`. Keep the bottom corners free for the thumbs.
- Phones start with a lower resolution and smaller shadows, and `game.ts` lowers the resolution further when the game runs below 45 frames a second.

## Sound

- The server sends no sound events. `client/src/game/battle-sounds.ts` works out what to play by comparing each snapshot with the one before, and `walker.ts` finds steps, jumps and landings from positions.
- `speaker.ts` lists the sounds with their volumes and plays them, with direction and distance when they get a position. To replace one, swap its file in `client/public/sounds`.
- Browsers keep sound off until the first tap, click or key press.
- What is wooden to walk on is in `WOODEN` in `walker.ts`. Everything else sounds like snow.
- The files were generated with the earshot tool, which allows use in any product.

## Maps

- A map is a `GameMap` (`shared/src/map.ts`): solid boxes to collide with, and spawns. Add it in `shared/src/maps/` and list it in `index.ts` there.
- Build stairs from boxes that each rise 0.4 m or less.
- A map is drawn as plain boxes until it gets its own look in `client/src/game/maps/index.ts`.
- `forest` is a 52 x 52 m fenced forest with a play tower in the middle. `house` is a three-floor house with terraces in a 44 x 38 m yard. `practice` is for trying out movement.
- Both ends of a map are the same layout turned around, so neither side has an advantage. In the house only the furniture differs.
- `forest.ts` and `house.ts` group their boxes by what they are (`forestParts`, `houseParts`), and the client gives each group a material. Move a box there and both collision and looks follow.
- Players can jump out of every house window and off the terraces and the forest tower. A jump reaches about 1.08 m, so whatever they jump over is at most 1 m high, with at least 2.9 m from the floor to what is above it. Falling does no damage.
- `shared/src/maps/maps.spec.ts` checks that players can walk to every spawn and floor, jump out everywhere they should, and cannot leave the map. Run it after moving anything.

## Online

- Players open https://snowbattle.bekdev.uz, the built client on Cloudflare Workers static assets (`client/wrangler.jsonc`). It connects to https://snowbattle-api.bekdev.uz, a Cloudflare Tunnel to the game server on Bek's Mac, port 3131.
- Every push to `main` goes online by itself within a few minutes, client and server together, if the tests and build pass. Only push finished work. A deploy restarts the server, so it ends every running match. Players get back into their room by themselves.
- `deploy/deploy.sh` does this on the Mac, in a separate checkout at `~/projects/snowbattle-live`. Don't edit files there. The result shows next to the commit on GitHub, and logs are in `~/Library/Logs/snowbattle/`.
- `deploy/install.sh` sets up the background jobs. Run it again from the live checkout after changing it or installing another Node version.
- The game is offline while the Mac is off, asleep or logged out.
- Through the tunnel a round trip took about 205 ms when measured from Bek's Mac on 2026-12-27, much more than on localhost, so check how things feel on the online game too.

## Stack

- Client: React + TypeScript, with three.js for 3D
- Server: Node.js with NestJS, TypeScript
- Realtime: plain WebSocket at `/ws` (Nest's `ws` adapter), with JSON messages shaped like `{ event, data }`
- Package manager: pnpm, with a workspace
- TypeScript stays on 6.0 because the Nest CLI needs it

## Decided

- First person camera, like CS
- Players carry 5 snowballs
- No aiming line. It was tried and removed.
- Hits give points, and the player with the most points wins
- Hosting: client on Cloudflare, server on Bek's Mac behind a Cloudflare Tunnel, deployed from GitHub
- All playing happens in rooms that players make and share with friends, with a password if they like. There is no open game on the main page, but it lists public rooms that everyone can join.
- Two modes: simple, and gun mode, where a player's snowballs get better as they hit more people
- Two maps to start with: a compact forest, and a house with obstacles and several floors

## Suggested defaults (not confirmed, change freely)

- Three hits knock a player out for 3 seconds. Making 5 new snowballs takes 2 seconds, and starts with R or when they run out.
- A room has up to 8 players, and whoever makes it picks the map. Rooms are private unless their maker chooses public.
- In gun mode a rock comes after 3 hits (takes 2 hearts), fire after 6 (takes 1, then burns 2 more in 2 seconds) and a bomb after 10 (takes 2 from everyone within 3 m). A knockout costs one upgrade, and a new match starts everyone from plain snowballs.
- A hit gives 10 points and a knockout 20 more. A match lasts 3 minutes, with a 10 second break.
- The server decides movement, hits, knockouts and points. The client sends player input and draws the result, so a modified client can't cheat by claiming hits.
- The game loop and three.js objects stay outside React state. React handles menus, HUD and lobby, and does not re-render every frame.
- Validate every WebSocket message on the server before using it.

## Not decided yet

- More game modes
- Whether players block each other
- Accounts, so that a name belongs to one player

When one of these is decided, move it out of this list to "Decided".

## Working rules

- TypeScript in strict mode on both sides.
- Never commit secrets. Keep them in `.env`, and list the variable names in `.env.example`.
- Keep this file and `README.md` up to date when the stack, layout or commands change.
