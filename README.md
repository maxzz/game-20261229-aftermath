# Dice: Aftermath

![](./public/assets/arena.webp)

A single-player tactical dice game in the browser. TypeScript, PixiJS 8, GSAP 3.

| Folder | What lives there |
|---|---|
| `src/game/data.ts` | Every balance number: health, abilities, tiers, upgrades, decks, difficulty, party size |
| `src/game/rules.ts` | The rules as pure functions. No PixiJS, no GSAP, no DOM |
| `src/game/party.ts` | Who goes on a run and in which order |
| `src/i18n/` | All visible text, English and Russian. Ability text is generated from the same data the rules use |
| `src/client/stage.ts` | The arena, characters, health plates and boss intent |
| `src/client/commandPanel.ts` | Dice and abilities at the bottom of the screen |
| `src/client/overlays.ts` | Menu, help, decks, camp, results |
| `src/client/orderPicker.ts` | The row of hero portraits: dragging, swapping and the checkboxes |
| `src/client/director.ts` | How each event is animated |
| `src/client/fx.ts`, `actor.ts`, `die.ts` | Effects, character animation, 3D dice |
| `src/client/audio.ts` | Synthesized sound effects and music playback |
| `tests/balance/bot.ts`, `tools/balance.mjs` | A bot that plays whole runs, and the tool that measures how often it wins |
| `src/debug/` | Debug mode: the secret keys, the window, the screens it opens and the edits it makes |
| `src/prompts/` | Prompts, models and settings behind the generated images, animations, music and cover |
| `public/assets/` | Finished sprite sheets, icons, background and music |
| `design/start-frames/` | First and last frame given to the animation prompts |
| `design/plan.md` | Design decisions, including every open question of the design document |

## Run it locally

You need [Bun](https://bun.sh) 1.3 or newer. No accounts or keys.

    bun install
    bun run dev      # serves http://localhost:5173
    bun run test     # rules tests
    bun run balance  # win rate of every party on every difficulty, about a minute
    bun run build    # type check, then an unminified bundle in dist/

`dist` is a plain static site and can be hosted anywhere. `bun run preview` serves that build locally.

In the browser console `dice.debug.state` shows the current game state.

## Debug mode

Press Ctrl+Alt+H three times within 10 seconds. A Debug button appears; it opens a window that shows and changes the heroes, the beast and the round, and opens any screen of the game. The same keys switch debug mode off.

While it is on, the current screen and state are kept in local storage under `dice-aftermath.debug` and come back after a reload. A change made during an animation rushes the animation to its end first.
