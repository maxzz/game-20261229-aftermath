/** Settings and the current run, kept in the browser. */

import { HERO_IDS } from "../game/data";
import type { Difficulty, GameState, HeroId } from "../game/types";
import type { Lang } from "../i18n";

export interface Settings {
    lang: Lang;
    sound: boolean;
    speed: 1 | 2;
    difficulty: Difficulty;
    order: HeroId[];
    seenHelp: boolean;
}

const SETTINGS_KEY = "dice-aftermath.settings";
const RUN_KEY = "dice-aftermath.run";

function read<T>(key: string): T | null {
    try {
        const raw = localStorage.getItem(key);
        return raw ? (JSON.parse(raw) as T) : null;
    } catch {
        return null;
    }
}

function write(key: string, value: unknown): void {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Private windows may refuse storage; the game still works without saving.
    }
}

export function loadSettings(): Settings {
    const defaults: Settings = {
        lang: navigator.language.toLowerCase().startsWith("ru") ? "ru" : "en",
        sound: true, speed: 1, difficulty: "standard", order: [...HERO_IDS], seenHelp: false,
    };
    return { ...defaults, ...read<Partial<Settings>>(SETTINGS_KEY) };
}

export const saveSettings = (settings: Settings): void => write(SETTINGS_KEY, settings);

export function loadRun(): GameState | null {
    const run = read<GameState>(RUN_KEY);
    return run?.version === 1 && run.phase !== "victory" && run.phase !== "defeat" ? run : null;
}

export const saveRun = (state: GameState): void => write(RUN_KEY, state);

export function clearRun(): void {
    try {
        localStorage.removeItem(RUN_KEY);
    } catch {
        // Nothing was stored.
    }
}
