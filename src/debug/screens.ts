/** Every screen the debug window can open, and the game state each of them needs. Pure: no views, no DOM. */

import { HERO_IDS, UPGRADE_BY_ID } from "../game/data";
import { apply, newRun, upgradeChoices } from "../game/rules";
import type { Difficulty, GameState, HeroId } from "../game/types";
import { en } from "../i18n/en";

type Hunt = GameState["hunt"];

/** Layers that open on top of another screen. */
export type WindowId = "help" | "pause" | "decks" | "removeCards" | "status" | `hero:${HeroId}`;
export type ScreenId = "menu" | `battle:${Hunt}` | `beast:${Hunt}` | "camp:1" | "camp:2" | "victory" | "defeat" | WindowId;

const SCREENS: [ScreenId, string][] = [
    ["menu", "Start screen"],
    ["battle:1", "Hunt 1: battle"], ["beast:1", "Hunt 1: before the beast acts"], ["camp:1", "Hunt 1: camp"],
    ["battle:2", "Hunt 2: battle"], ["beast:2", "Hunt 2: before the beast acts"], ["camp:2", "Hunt 2: camp"],
    ["battle:3", "Hunt 3: battle"], ["beast:3", "Hunt 3: before the beast acts"],
    ["victory", "End screen: victory"], ["defeat", "End screen: defeat"],
];

const WINDOWS: [WindowId, string][] = [
    ["help", "How to play"], ["pause", "Pause menu"], ["decks", "Decks"],
    ...HERO_IDS.map(
        (id): [WindowId, string] => [`hero:${id}`, `Hero sheet: ${en.heroes[id].name}`]
    ),
    ["removeCards", "Card removal (preview)"], ["status", "Affliction choice (preview)"],
];

export const SCREEN_GROUPS: { title: string; screens: [ScreenId, string][]; }[] = [
    { title: "Screens", screens: SCREENS },
    { title: "Windows", screens: WINDOWS },
];

export function isWindow(screen: ScreenId): screen is WindowId {
    return WINDOWS.some(
        ([id]) => id === screen
    );
}

/** Windows that can be reopened after a reload. The two pickers belong to an ability in progress, which is not saved. */
export function restorableWindow(screen: ScreenId): WindowId | null {
    return isWindow(screen) && screen !== "removeCards" && screen !== "status" ? screen : null;
}

export function inBattle(state: GameState): boolean {
    return state.phase === "heroes" || state.phase === "bossReady";
}

export function screenOf(state: GameState | null): ScreenId {
    if (!state) {
        return "menu";
    }
    switch (state.phase) {
        case "heroes": {
            return `battle:${state.hunt}`;
        }
        case "bossReady": {
            return `beast:${state.hunt}`;
        }
        case "upgrades": {
            return state.hunt === 1 ? "camp:1" : "camp:2";
        }
        default: {
            return state.phase;
        }
    }
}

/** What a new run starts with when a screen needs one and none is going on. */
export interface RunStart {
    seed: number;
    difficulty: Difficulty;
    order: HeroId[];
}

/** The first round of a hunt. Hunt 1 is a new run; later hunts continue the current party as if it had just left the camp. */
function startOfHunt(current: GameState | null, hunt: Hunt, start: RunStart): GameState {
    const state = current && hunt > 1
        ? structuredClone(current)
        : newRun(start.seed, current?.difficulty ?? start.difficulty, current?.order ?? start.order).state;
    if (hunt === 1) {
        return state;
    }
    // Cubes already placed are kept. A camp that was skipped places the first cube on offer.
    const placed = state.upgrades;
    const cubes = (stage: 1 | 2) => state.order.map(
        (hero) => placed.find(
            (id) => UPGRADE_BY_ID[id]?.stage === stage && UPGRADE_BY_ID[id].hero === hero
        ) ?? upgradeChoices(stage, hero)[0]!.id
    );
    const camp = hunt === 3 ? 2 : 1;
    state.hunt = camp;
    state.phase = "upgrades";
    state.upgrades = camp === 2 ? cubes(1) : [];
    return apply(state, { type: "nextHunt", upgrades: cubes(camp), order: state.order }).state;
}

/**
 * The state a screen is shown with; null is the start screen. The current state is returned untouched when
 * it already fits, so opening a window never disturbs the fight. `restart` begins the screen anew.
 */
export function stateFor(screen: ScreenId, current: GameState | null, start: RunStart, restart = false): GameState | null {
    if (screen === "menu") {
        return null;
    }
    if (screen === "help") {
        return current;
    }
    if (isWindow(screen)) {
        return current && inBattle(current) ? current : startOfHunt(current, current?.hunt ?? 1, start);
    }
    if (current && !restart && screenOf(current) === screen) {
        return current;
    }

    const [kind, number] = screen.split(":");
    const hunt = number ? Number(number) as Hunt : kind === "victory" ? 3 : current?.hunt ?? 1;
    const continues = !restart && kind !== "battle" && current?.hunt === hunt && inBattle(current);
    const state = continues ? structuredClone(current) : startOfHunt(current, hunt, start);
    switch (kind) {
        case "beast": {
            state.phase = "bossReady";
            state.turn = state.order.length;
            break;
        }
        case "camp":
        case "victory": {
            state.phase = kind === "camp" ? "upgrades" : "victory";
            state.boss.hp = 0;
            state.fates = [];
            break;
        }
        case "defeat": {
            state.phase = "defeat";
            state.fates = [];
            for (const id of state.order) {
                Object.assign(state.heroes[id], FALLEN);
            }
            break;
        }
    }
    return state;
}

/** What the rules leave of a hero who has fallen. */
export const FALLEN = {
    hp: 0, fallen: true, bleed: 0, regen: 0, impaired: false, exposed: false, focus: false, poised: 0,
};

/** For the preview of the card removal window: a copy with something to choose from in the discard piles. */
export function withDiscards(state: GameState): GameState {
    const copy = structuredClone(state);
    for (const deck of Object.values(copy.decks)) {
        if (deck.discard.length === 0) {
            deck.discard = deck.draw.splice(0, 3);
        }
    }
    return copy;
}
