# Contributing to Snowbattle

Thanks for helping! New features, fixes, maps, sounds and better looks are all welcome.

## Before you start

- **Small change or fix:** open a pull request right away.
- **Big feature or a change to the rules:** [open an issue](https://github.com/bek-shoyatbek/snowbattle/issues) first, so you don't build something that won't fit. "Decided" and "Not decided yet" in [CLAUDE.md](CLAUDE.md) show what is settled.

## Set it up

1. Fork the repository on GitHub and clone your fork.
2. Follow [Run it](README.md#run-it) in the README.
3. Make a branch: `git switch -c my-feature`

The game reloads by itself when you change the code. Everything runs on your computer, so nothing you do there affects the online game.

## Find your way around

| Folder | What is in it |
| --- | --- |
| `client/` | What players see and hear: React for the menus, three.js for the 3D world |
| `server/` | The rooms and the running game, which decides movement, hits and points |
| `shared/` | Rules, maps and messages that both sides use |

[CLAUDE.md](CLAUDE.md) explains each part in detail, such as how to add a map, a snowball or a message. It is written for people and for AI coding tools.

## Test your change

Play it first. Make a room and open its link in a second window to get a second player. On-screen changes also need a look on a phone, and the README says how to connect one.

Then run the same checks that GitHub runs:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Add or update a test when you change rules, movement, maps or messages. Tests are next to the code, in files ending in `.spec.ts`.

Please don't run load tests or bots against the online game, because its free hosting has a daily limit.

## Open a pull request

1. Keep it to one feature or fix.
2. Push your branch to your fork and open a pull request to `main`.
3. Fill in the form: what changed, why, and how to try it.
4. **Add a video or images** that show the change in the game. Drag the file into the description. GitHub takes MP4, MOV and WebM videos up to 10 MB, so 10 to 30 seconds is plenty.

GitHub then runs the checks on Linux and Windows. They may wait for approval first. Bek reviews every pull request and decides what gets merged and goes online.

## Rules

- Don't add a dependency without asking in an issue or in the pull request.
- Only add sounds, images, models or code that you made or that may be shared freely, and link the source.
- By opening a pull request you agree that your work is shared under the game's [MIT license](LICENSE).
- Never commit passwords, keys or `.env` files.
- The server decides what happens in the game. Check everything a client sends in `server/src/game/parse-message.ts`.
