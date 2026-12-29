# Snowbattle

Online multiplayer action game in the web browser. Think Counter-Strike, but the only weapon is snowballs.

## Status

Players can join, look around in first person, run, jump, sit down, climb stairs, throw snowballs and knock each other out. Everyone plays against everyone for points, and the best player wins the match. All playing happens in rooms, where players wait in a lobby until the manager starts the match. The main page makes rooms and lists the public ones. Players log in with only a name. The manager can add bots, which the computer plays. Players can chat in the lobby and during a match. There are no teams yet, and players can walk through each other.

## Commands

Run these from the root of the project.

- `pnpm install`: install everything
- `pnpm dev`: run client and server together, then open http://localhost:5173
- To play on a map that the main page doesn't offer, change the end of a room link to `&map=<id>`, such as `practice`, before anyone is in the room.
- `PHONE=1 pnpm dev`: the same, and phones on the same Wi-Fi can open the "Network" address it prints
- `pnpm test`: all tests
- `pnpm paths`: work out the bots' paths again, after moving anything on a map
- `pnpm typecheck`, `pnpm lint`, `pnpm build`

## Layout

A pnpm workspace with three packages:

- `client/`: the web app and the admin panel, built with Vite. `src/game/game.ts` ties the game together, `src/game/maps` decides how maps look, and `src/net` holds the WebSocket connection.
- `server/`: a Cloudflare Worker with Durable Objects. `src/game/game-room.ts` handles the connections and messages of one room, `src/game/lobby.ts` the list of public rooms and the daily numbers, and `src/game/world.ts` is one running game.
- `shared/`: message types, maps and movement, used by both sides. The others import its built `dist/`, so it is built first. The root scripts do that.

To add a message, define it in `shared/src/messages.ts`, check it in `server/src/game/parse-message.ts` if clients send it, then handle it in `game-room.ts` and in the client.

## Movement

- `shared/src/movement.ts` moves a player by one step of 1/60 second. It must stay free of randomness, clocks and map-specific rules, because the server and the client both run it and have to get the same result.
- The client moves its own player at once and sends the keys it used (`client/src/game/local-player.ts`). The server runs the same steps, limited to real time, and its answer wins.
- The server sends positions 30 times a second. Other players are drawn 100 ms in the past so they move smoothly.
- `sprint` only works forwards, and `crouch` wins over it. Sitting down lowers the body from the top while the feet stay, so it never makes a jump reach higher. Whoever lets go under a low ceiling stays down until there is room (`canStand`).
- `bodyAt` and `throwSnowball` need to know whether the player sits, so pass them the whole `MoveState` or `OtherPlayer`.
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
- Snowballs hit the box from `bodyAt` (`shared/src/movement.ts`), not the drawing. `figure.spec.ts` checks that the figure fills that box and never leaves it, both standing and sitting, so run it after changing the shape.
- Players choose a coat, a hat, the colour of hat and scarf, and a skin tone, from the lists in `LOOKS` (`shared/src/character.ts`). To add one, add it there, and for a hat also in `HATS` in `figure.ts` and in `CharacterPicker.tsx`.
- "Surprise me" picks all of them at random (`randomCharacter`). The browser remembers the choice, a random one the first time, and sends `character` after every `welcome` and change. Everyone gets it with the players in `lobby` and the scores in `match`, not in every snapshot.
- No two players in a room wear the same coat, so that they are easy to tell apart. The server gives the next free one when the coat is taken (`dress` in `game-room.ts`). Keep at least as many coats as a room has players.

## Points and matches

- Points, match length and the break are numbers in `MATCH` (`shared/src/match.ts`). `world.ts` runs the match and keeps the points.
- The server sends `match` with the time and scores only when something in it changes, so at least once a second. `client/src/Scoreboard.tsx` shows it.
- Snowballs are harmless in the break. After it everyone is back in the lobby, and the next match gets a new `World`.
- Points are lost when a player disconnects.

## Lobby

- A room is either in the lobby or in a match (`world` in `game-room.ts`). Whoever joins during a match plays at once.
- The manager starts the match, or sets a timer from `ROOM.timers`. The server refuses `start` from anyone else.
- The creator is the manager whenever they are in the room. While they are away it is whoever is there longest. The room knows its creator by `key` in the `name` message, a random secret in the browser's `localStorage`. Never send it to other players.
- The server sends `lobby` only when something in it changes. Browsers count the timer down by themselves.
- `client/src/game/lineup.ts` draws the waiting players with `createFigure`, and their names as HTML. `client/src/Lobby.tsx` has the buttons. Where they stand on a map is in `STAGES` (`client/src/game/maps/index.ts`), and a map without one uses its first spawn.
- Screens held upright show three players next to each other, and the others on steps behind them.
- A match starts without a click only where the browser allows it. Everyone else gets the Play button first.

## Chat

- Everyone in a room can write to everyone else in it, in the lobby and during a match (`client/src/Chat.tsx`). Enter or Y opens the field on computers, and the button with the bubble on phones.
- During a match, sending closes the field and lines fade after 8 seconds. In the lobby both stay. When a match starts or ends the field closes, and keeps what was typed.
- While someone types, the keys don't move them, but the mouse still aims and throws (`controls.ts`).
- On phones the open field is at the top of the screen, because the keyboard covers the bottom.
- `cleanChat` and `ChatLimit` in `shared/src/chat.ts` decide what may be sent: 100 characters, and 5 messages in 10 seconds. The server drops the rest.
- The server passes messages on and keeps none, so whoever joins later doesn't see them. Keep it so, also for the admin panel.

## Bots

- `server/src/game/bot.ts` plays one bot. It gets the same snapshots as people and answers with the same input steps, so movement, reloading, hits and gun mode need nothing extra. It runs inside `World` and sends no messages.
- The manager picks one level for all bots, from `ROOM.botLevels`. What each means is in `SKILLS` there: how far they see, how fast they react and turn, how much they miss and how long they wait between throws.
- Bots walk along `server/src/game/paths.json`, which `build-paths.ts` works out from the solid boxes of every map by trying the real movement. A test fails when it no longer fits the maps. `pnpm paths` makes it again. Never edit it by hand.
- The manager picks how many there are in the lobby (`bots` message). The room keeps that number, and `botsFor` in `bots.ts` gives as many as people leave places for. So they go when a room fills up, also during a match, and come back when people leave.
- People choose coats first, and a bot whose coat is taken changes its own.
- Everywhere that shows players marks bots with an icon (`bot` in `RoomPlayer`). They don't count in `online` or on the main page.
- A match ends when the last person leaves, so bots never use up the daily limits on their own.
- Bots decide 7 times a second and only walk, turn and throw in between, because the free plan stops rooms that compute too much. Check the time a match takes before making them cleverer.

## Rooms

- A room is only its link, `/?room=<code>&map=<id>` (`shared/src/room.ts`). The server remembers a room until 24 hours after the last player leaves (`KEEP_ROOM_MS` in `game-room.ts`), with its map, mode, password and creator. After that the link still works, and the first player to come back decides them again.
- Anyone with the link can join, unless the room has a password. The first player's link decides the map.
- A password is optional and chosen when making the room. The link then ends in `&locked=1` but never holds the password. The server answers `locked`, and the client sends the password in `join`, one try for each connection.
- The browser tab remembers the password it entered (`client/src/net/room.ts`), so reconnecting doesn't ask again.
- Whoever makes a room chooses private (the default), password or public. A public room's link ends in `&public=1`, and it never has a password. As with the map, the first player's link decides, so a running private room can't be made public.
- Without a room in the address, the main page lists the public rooms and makes new ones, in front of a map nobody plays on. The server's `Lobby` keeps such connections and sends them `rooms` at every change.
- "New room" opens a dialog with one `Choice` each for the map, the mode and who can join. Its lists come from `ROOM.mapIds` and `ROOM.modes`, so a new map only needs an icon with its id in `Icon.tsx`.
- Players type a name before anything else, and the browser remembers it (`client/src/net/room.ts`). On the main page they change it together with their character. There are no accounts or passwords for players, and two can have the same name. The client sends `name` after every `welcome`, and `cleanName` in `shared` makes it safe to show on both sides.
- The creator, and nobody else, can delete the room with the bin button in the lobby and in the menu, also when it is public. The right doesn't move on with the manager role. The server sends `creator` to them alone, and checks `close` itself.
- `close()` in `game-room.ts` is the one way to delete a room. Everyone in it sees "Room closed", and the link answers `closed` for 24 hours, so that nobody brings the room back by opening it.
- Players leave with "Exit" in the menu. The exit button shown while playing, or Esc on computers, only opens that menu, so nobody leaves by accident.
- `ROOM` has the player limit and the maps that the main page offers. Every map there needs a spawn for each player.
- When a room is full it sends `full` and disconnects, and the client keeps trying until there is a place.
- A room drops players whose browser sends nothing for 20 to 30 seconds in a match, or about 75 to 105 seconds in the lobby, so sleeping phones don't keep a place. Browsers also slow down a tab that was in the background for minutes, so it can lose its place too.
- The screens use icons and short words, not instructions. Icons are in `client/src/Icon.tsx`. Every icon without a word next to it needs an `aria-label` around it.
- `client/src/RoomMenu.tsx` has the buttons, the link and the password form. On phones the link goes to the share sheet, without a text, because on iPhones Copy would then take the text and drop the link.

## Admin

- `/admin` is the owner's panel: open rooms with their players, closing a room, removing a player, and the numbers of the last 30 days. It is a page of its own (`client/admin.html`, `client/src/admin`), so players never load it.
- `server/src/admin.ts` answers it and checks the key at every request. The key is the secret `ADMIN_KEY`, at least 20 characters. Without one the panel is off. It never belongs in the repo: on a computer it goes in `.env` (see `.env.example`), and online each Worker has its own, set with `wrangler secret put ADMIN_KEY` (with `--env staging` for staging).
- `close()` and `remove()` in `game-room.ts` check nothing themselves, so never call them for anyone unchecked.
- A removed player can't come back to that room. The room knows them by the `key` of their browser, so another browser gets in again.
- `Lobby` keeps one row of sums for each day. Rooms count and send what they have at every change, and at least once a minute while someone is there, which is about 1% of what a player's own messages cost.
- To count each player once a day, `Lobby` keeps a hash of the browser's `key` that differs every day, and deletes it when someone comes on a later day. Keep no names, addresses or anything else about players.
- Private rooms report to `Lobby` too, but only for the panel. `message()` there must never send them to the main page.
- The used part of the free limits is an estimate from the rooms' own counts. Cloudflare's dashboard has the exact numbers for the whole account.

## Phones

- `client/src/game/touch.ts` draws the stick and buttons. They press the same keys as the keyboard and mouse in `controls.ts`, so a new action needs a key there and a button in `BUTTONS`.
- The stick has eight directions, because the server only accepts -1, 0 and 1. Pushing it forwards past its ring runs, and the ring turns yellow.
- A button with `toggle`, such as sitting down, stays pressed until the next tap, so the thumb is free to aim and throw.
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
- `castle` is a snow castle in a 46 x 46 m clearing. It has a gate and stairs on each side, a walkway on the walls and a tower on each corner. `village` has four chalets with roofs to walk on, joined by bridges, in 48 x 44 m.
- `client/src/game/maps/drawings.ts` paints the walls listed in `PAINTED` (`client/src/game/maps/index.ts`). It finds free places by itself, so drawings follow when a wall moves. Add one to `DRAWINGS` as SVG paths, not shaped like a player and in soft colours, so that it never hides or looks like one.
- `client/src/game/animals.ts` has the birds above every map and the rabbits just outside the fence. They exist only in the browser, where no player can go, so the server knows nothing about them.
- Both ends of a map are the same layout turned around, so neither side has an advantage. In the house only the furniture differs. The castle is the same from all four sides (`fourSides`).
- Each map groups its boxes by what they are (`forestParts`, `houseParts`, `castleParts`, `villageParts`), and the client gives each group a material. Move a box there and both collision and looks follow.
- Players can jump out of every house window and off the terraces, the forest tower, the castle walls and towers, and the village roofs and bridges. A jump reaches about 1.08 m, so whatever they jump over is at most 1 m high, with at least 2.9 m from the floor to what is above it. Falling does no damage.
- Sitting hides a player behind the 1.35 m snow walls and the 1.2 m crates. Over a 1 m window sill they just see out, with the top of the head showing, and have to stand up to throw straight.
- `shared/src/maps/maps.spec.ts` checks that players can walk to every spawn and floor, jump out everywhere they should, walking or running, and cannot leave the map, get onto the roof or get stuck whatever keys they press. Run it after moving anything.

## Online

- Everything runs on Cloudflare's free Workers plan: https://snowbattle.webplay.uz serves the built client, takes the WebSockets at `/ws` and answers the admin panel at `/api/admin`. `wrangler.jsonc` sets it up.
- The game was at snowbattle.bekdev.uz (and staging.snowbattle.bekdev.uz) before. The same Workers still answer there, and `index.html` and `admin.html` send browsers on to the new address with the same room. Keep those addresses in `wrangler.jsonc`.
- `server/src/index.ts` sends each connection to a Durable Object: `GameRoom`, one for each room code, or `Lobby`, a single one with the list of public rooms. Cloudflare starts a room near its first player.
- Every push to `main` goes online by itself in about a minute. The result shows next to the commit on GitHub as "Workers Builds: snowbattle". Only push finished work. `pnpm build && pnpm run deploy` puts the current files online by hand.
- New work goes to the `staging` branch first, which is online at https://staging.snowbattle.webplay.uz. A push there goes online by itself too, shown as "Workers Builds: snowbattle-staging". Merge `staging` into `main` to put it on the real address. By hand it is `pnpm build && pnpm run deploy:staging`.
- Staging is a second Worker, `snowbattle-staging`, with its own rooms (`env.staging` in `wrangler.jsonc`). Bindings are not inherited there, so add a new one in both places. Both share the daily limits below.
- Every deploy restarts the rooms of its own Worker, so it ends every match running there. Players get back into their room by themselves.
- Free Durable Objects allow 100,000 requests and 13,000 GB-s a day, until 00:00 UTC. A room uses 0.125 GB-s each second someone is in it, so all rooms together get about 28 hours a day.
- Each player sends about 30 messages a second. How often clients send decides how long people can play, so think twice before sending more.
- The limits are for the whole Cloudflare account, so other projects there share them.
- A room only runs timers during a match. In the lobby it sleeps between changes, and so does the list of public rooms. Keep it so, because time awake counts.
- What a sleeping room needs again is in storage (`Kept`) or kept with each socket (`Attached`). Cloudflare answers pings without waking it, if the text is exactly the same as in `game-room.ts`.
- A round trip took about 90 ms when measured on 2026-12-27, much more than on localhost, so check how things feel on the online game too.

## Stack

- Client: React + TypeScript, with three.js for 3D
- Server: Cloudflare Workers with Durable Objects, TypeScript
- Realtime: plain WebSocket at `/ws` from Durable Objects, with JSON messages shaped like `{ event, data }`
- Package manager: pnpm, with a workspace

## Decided

- First person camera, like CS
- Players carry 5 snowballs
- No aiming line. It was tried and removed.
- Hits give points, and the player with the most points wins
- Hosting: client and server on Cloudflare's free Workers plan, so that it needs no computer of our own
- All playing happens in rooms that players make and share with friends, with a password if they like. There is no open game on the main page, but it lists public rooms that everyone can join.
- Two modes: simple, and gun mode, where a player's snowballs get better as they hit more people
- Two maps to start with: a compact forest, and a house with obstacles and several floors
- The player who made a room is its manager, who starts the match or sets a timer. Everyone sees the players who joined lined up while they wait.

## Suggested defaults (not confirmed, change freely)

- After the forest and the house come a snow castle and a ski village.
- When the manager leaves, the one who is there longest takes over, and the creator gets the role back on return. Only the creator can delete the room. Timers are 10, 30 and 60 seconds. One player can start alone, others can join a running match, and every match ends in the lobby. Public rooms work the same.
- Three hits knock a player out for 3 seconds. Making 5 new snowballs takes 2 seconds, and starts with R or when they run out.
- A room has up to 8 players, and whoever makes it picks the map. Rooms are private unless their maker chooses public.
- In gun mode a rock comes after 3 hits (takes 2 hearts), fire after 6 (takes 1, then burns 2 more in 2 seconds) and a bomb after 10 (takes 2 from everyone within 3 m). A knockout costs one upgrade, and a new match starts everyone from plain snowballs.
- The admin panel shows private rooms too. Removing a player counts only for that room, and there is no list of banned players.
- A room has up to 7 bots, and new rooms have none. Only the manager changes them, in the lobby. All have the same level: easy, normal (which rooms start with) or hard.
- Chat is for the whole room, and there is no word filter and no way to mute someone. The admin panel can remove a player.
- Running is 7 m/s, normal speed 5.5 and sitting 2.5. There is no stamina. Computers hold Shift to run and C to sit. It is not Ctrl, because Ctrl+W closes the tab.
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
- Keep this file, `README.md` and `CONTRIBUTING.md` up to date when the stack, layout or commands change.
- Commands in `package.json` have to work on Windows too. GitHub runs the checks on Linux and Windows for every pull request (`.github/workflows/checks.yml`).
