/** The secret key sequence: Ctrl+Alt+H three times in a row within 10 seconds. Pure, so the timing can be tested. */

export const CHORD_PRESSES = 3;
export const CHORD_WINDOW_MS = 10_000;

export type KeyLike = Pick<KeyboardEvent, "code" | "key" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey" | "repeat">;

const MODIFIERS = ["Control", "Alt", "AltGraph", "Shift", "Meta"];

/** Compares the physical key, like the rest of the game, so any keyboard layout works. */
export function isChordPress(event: KeyLike): boolean {
    return event.code === "KeyH" && event.ctrlKey && event.altKey && !event.shiftKey && !event.metaKey && !event.repeat;
}

export class ChordDetector {
    private times: number[] = [];

    /** Takes every key press of the page. Returns true when a press completes the sequence. */
    press(event: KeyLike, now: number): boolean {
        if (!isChordPress(event)) {
            // Letting go of Ctrl and Alt between the presses is fine; any other key breaks the sequence.
            if (!event.repeat && !MODIFIERS.includes(event.key)) {
                this.times = [];
            }
            return false;
        }
        this.times = [...this.times, now].slice(-CHORD_PRESSES);
        if (this.times.length < CHORD_PRESSES || now - this.times[0]! > CHORD_WINDOW_MS) {
            return false;
        }
        this.times = [];
        return true;
    }
}
