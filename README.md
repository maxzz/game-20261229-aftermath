# Dice: Aftermath

![](./public/assets/arena.webp)

A single-player tactical dice game in the browser. TypeScript, PixiJS 8, GSAP 3.

| Folder | What lives there |
|---|---|
| `src/game/data.ts` | Every balance number: health, abilities, tiers, upgrades, decks, difficulty |
| `src/game/rules.ts` | The rules as pure functions. No PixiJS, no GSAP, no DOM |
| `src/i18n/` | All visible text, English and Russian. Ability text is generated from the same data the rules use |
| `src/client/stage.ts` | The arena, characters, health plates and boss intent |
| `src/client/commandPanel.ts` | Dice and abilities at the bottom of the screen |
| `src/client/overlays.ts` | Menu, help, decks, camp, results |
| `src/client/director.ts` | How each event is animated |
| `src/client/fx.ts`, `actor.ts`, `die.ts` | Effects, character animation, 3D dice |
| `src/client/audio.ts` | Synthesized sound effects and music playback |
| `src/prompts/` | Prompts, models and settings behind the generated images, animations, music and cover |
| `public/assets/` | Finished sprite sheets, icons, background and music |
| `design/start-frames/` | First and last frame given to the animation prompts |
| `design/plan.md` | Design decisions, including every open question of the design document |

## Run it locally

You need [Bun](https://bun.sh) 1.3 or newer. No accounts or keys.

    bun install
    bun run dev      # builds, then serves http://localhost:8787
    bun run test     # rules tests
    bun run build    # type check, then an unminified bundle in dist/

`dist/client` is a plain static site and can be hosted anywhere. After changing code, run `bun run dev` again.

In the browser console `dice.debug.state` shows the current game state.
