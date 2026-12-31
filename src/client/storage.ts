/** Settings and the current run, kept in the browser. */

import type { ScreenId } from "../debug/screens";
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
const DEBUG_KEY = "dice-aftermath.debug";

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

function remove(key: string): void {
    try {
        localStorage.removeItem(key);
    } catch {
        // Nothing was stored.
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
export const clearRun = (): void => remove(RUN_KEY);

/** Debug mode is on for as long as this is stored. */
export interface DebugSave {
    version: 1;
    /** Whether the debug window is open, and where it was dragged to. */
    open: boolean;
    at: { x: number; y: number; } | null;
    /** What was on screen; `state` is null on the start screen. */
    screen: ScreenId;
    state: GameState | null;
}

export function loadDebug(): DebugSave | null {
    const save = read<DebugSave>(DEBUG_KEY);
    return save?.version === 1 && (save.state === null || save.state?.version === 1) ? save : null;
}

export const saveDebug = (save: DebugSave): void => write(DEBUG_KEY, save);
export const clearDebug = (): void => remove(DEBUG_KEY);
