/** Debug mode: the secret key sequence that switches it on and off, and what is kept in the browser while it is on. */

import { clearDebug, loadDebug, saveDebug } from "../client/storage";
import type { GameState } from "../game/types";
import { ChordDetector } from "./chord";
import type { Edit } from "./edits";
import { restorableWindow, screenOf, type ScreenId } from "./screens";
import { DebugWindow } from "./window";

/** What debug mode needs from the game. */
export interface DebugHost {
    /** The state on screen, or the one the running animation will end in. */
    readonly settled: GameState | null;
    readonly screen: ScreenId;
    edit(change: Edit): void;
    goTo(screen: ScreenId, restart?: boolean): void;
    /** Shows a saved screen exactly as it was. */
    restore(state: GameState | null, screen: ScreenId): void;
}

const REFRESH_MS = 500;

export function installDebug(game: { readonly debug: DebugHost; }): void {
    const view = new DebugWindow(() => game.debug);
    const saved = loadDebug();
    let enabled = saved !== null;
    let lastSave = "";

    const save = () => {
        if (!enabled) {
            return;
        }
        const { settled, screen } = game.debug;
        const next = { version: 1 as const, ...view.placement, screen: restorableWindow(screen) ?? screenOf(settled), state: settled };
        const text = JSON.stringify(next);
        if (text !== lastSave) {
            lastSave = text;
            saveDebug(next);
        }
    };

    if (saved) {
        try {
            game.debug.restore(saved.state, saved.screen);
        } catch (error) {
            // A state saved by an older version of the game must not keep the game from starting.
            console.warn("The saved debug state could not be restored", error);
            game.debug.goTo("menu");
        }
        view.show(saved.open, saved.at);
    }

    const chord = new ChordDetector();
    // The capture phase also sees keys pressed inside the debug window, which keeps them from the game.
    window.addEventListener("keydown", (event) => {
        if (!chord.press(event, performance.now())) {
            return;
        }
        enabled = !enabled;
        if (enabled) {
            view.show(false, null);
            lastSave = "";
            save();
        } else {
            view.hide();
            clearDebug();
        }
    }, true);

    window.setInterval(() => {
        if (enabled) {
            view.sync();
            save();
        }
    }, REFRESH_MS);
    window.addEventListener("pagehide", save);
}
