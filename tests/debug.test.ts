/** Debug mode: the key sequence, the screens it can open and the edits it makes. */

import { describe, expect, it } from "vitest";
import { ChordDetector, type KeyLike } from "../src/debug/chord";
import {
    applyEdit, setBossHealth, setBossStatus, setDie, setHeroHealth, setHeroStatus, setIntent, setSupplies, type Edit,
} from "../src/debug/edits";
import { isWindow, restorableWindow, SCREEN_GROUPS, screenOf, stateFor, withDiscards, type RunStart } from "../src/debug/screens";
import { HERO_IDS, HUNTS, RULES, UPGRADE_BY_ID } from "../src/game/data";
import { activeHeroId, apply, discardedCards, forecast, newRun, readyDice } from "../src/game/rules";
import type { GameState } from "../src/game/types";

const START: RunStart = { seed: 5, difficulty: "standard", order: HERO_IDS };
const battle = (): GameState => newRun(5, "standard", HERO_IDS).state;
const edited = (state: GameState, ...edits: Edit[]): GameState => edits.reduce(
    (result, edit) => applyEdit(result, edit).state,
    state
);
const eventTypes = (state: GameState, edit: Edit) => applyEdit(state, edit).events.map(
    (e) => e.type
);

describe("key sequence", () => {
    const key = (change: Partial<KeyLike> = {}): KeyLike => ({
        code: "KeyH", key: "h", ctrlKey: true, altKey: true, shiftKey: false, metaKey: false, repeat: false, ...change,
    });
    const results = (presses: [KeyLike, number][]) => {
        const chord = new ChordDetector();
        return presses.map(
            ([event, at]) => chord.press(event, at)
        );
    };

    it("completes on the third press within 10 seconds, then starts over", () => {
        expect(results([[key(), 0], [key(), 5000], [key(), 10_000], [key(), 10_001]])).toEqual([false, false, true, false]);
    });

    it("counts only the last 10 seconds", () => {
        expect(results([[key(), 0], [key(), 6000], [key(), 10_001], [key(), 12_000]])).toEqual([false, false, false, true]);
    });

    it("works on any keyboard layout and lets go of Ctrl and Alt in between", () => {
        const control = key({ code: "ControlLeft", key: "Control", altKey: false });
        expect(results([[key({ key: "р" }), 0], [control, 1], [key({ key: "р" }), 2], [control, 3], [key({ key: "р" }), 4]]).at(-1)).toBe(true);
    });

    it("is broken by another key and ignores a held key, a missing or an extra modifier", () => {
        expect(results([[key(), 0], [key(), 1], [key({ code: "KeyJ", key: "j" }), 2], [key(), 3]]).at(-1)).toBe(false);
        for (const change of [{ repeat: true }, { ctrlKey: false }, { altKey: false }, { shiftKey: true }, { metaKey: true }]) {
            expect(results([[key(), 0], [key(), 1], [key(change), 2]]).at(-1)).toBe(false);
        }
    });
});

describe("screens", () => {
    const all = SCREEN_GROUPS.flatMap(
        (group) => group.screens
    ).map(
        ([id]) => id
    );
    const starts: [string, () => GameState | null][] = [
        ["the start screen", () => null],
        ["a battle", battle],
        ["a camp", () => stateFor("camp:1", null, START)],
        ["a victory", () => stateFor("victory", null, START)],
        ["a defeat", () => stateFor("defeat", null, START)],
    ];

    it.each(starts)("opens every screen from %s", (_, from) => {
        for (const id of all) {
            const current = from();
            const before = structuredClone(current);
            const state = stateFor(id, current, START);
            expect(current, id).toEqual(before);
            if (!isWindow(id)) {
                expect(screenOf(state)).toBe(id);
            } else if (id !== "help") {
                expect(screenOf(state), id).toMatch(/^(battle|beast):/);
            }
        }
    });

    it("starts later hunts with a full set of cubes and a party that can act", () => {
        const state = stateFor("battle:3", stateFor("defeat", null, START), START)!;
        expect(state.boss.hp).toBe(HUNTS[3].bossHp);
        expect(state.upgrades.map(
            (id) => UPGRADE_BY_ID[id]!.stage
        ).sort()).toEqual([1, 1, 1, 1, 2, 2, 2, 2]);
        expect(readyDice(state.heroes[activeHeroId(state)!])).toHaveLength(2);
    });

    it("opens every screen with a smaller party", () => {
        const pair: RunStart = { ...START, order: ["cleric", "rogue"] };
        for (const id of all) {
            const state = stateFor(id, null, pair);
            if (state) {
                expect(state.order, id).toEqual(pair.order);
            }
        }
        expect(stateFor("battle:3", null, pair)!.upgrades).toHaveLength(4);
    });

    it("keeps the fight that is going on unless it is restarted", () => {
        const state = edited(battle(), setBossHealth(50));
        expect(stateFor("battle:1", state, START)).toBe(state);
        expect(stateFor("decks", state, START)).toBe(state);
        expect(stateFor("beast:1", state, START)!.boss.hp).toBe(50);
        expect(stateFor("battle:1", state, START, true)!.boss.hp).toBe(HUNTS[1].bossHp);
    });

    it("can be played on from", () => {
        const beast = stateFor("beast:2", null, START)!;
        expect(apply(beast, { type: "faceBoss" }).events.length).toBeGreaterThan(0);
        const camp = stateFor("camp:2", null, START)!;
        const upgrades = ["knight-0-2", "witch-0-2", "rogue-0-2", "cleric-0-2"];
        expect(apply(camp, { type: "nextHunt", upgrades, order: HERO_IDS }).state.hunt).toBe(3);
    });

    it("does not reopen a picker after a reload", () => {
        expect(restorableWindow("status")).toBeNull();
        expect(restorableWindow("battle:1")).toBeNull();
        expect(restorableWindow("hero:witch")).toBe("hero:witch");
    });

    it("always has cards to show in the removal preview", () => {
        const state = battle();
        expect(discardedCards(withDiscards(state)).length).toBeGreaterThan(1);
        expect(discardedCards(state)).toHaveLength(0);
    });
});

describe("edits", () => {
    it("keeps values within the rules and leaves the given state alone", () => {
        const before = battle();
        const copy = structuredClone(before);
        const after = edited(before, setHeroHealth("knight", 999), setHeroStatus("witch", "bleed", -3), setSupplies(50), setBossStatus("fury", 2.4));
        expect(after.heroes.knight.hp).toBe(after.heroes.knight.maxHp);
        expect(after.heroes.witch.bleed).toBe(0);
        expect(after.supplies).toBe(RULES.maxSupplies);
        expect(after.boss.fury).toBe(2);
        expect(before).toEqual(copy);
    });

    it("passes the turn on when the active hero falls", () => {
        expect(eventTypes(battle(), setHeroHealth("knight", 0))).toEqual(["fallen"]);
        const one = edited(battle(), setHeroHealth("knight", 0));
        expect(activeHeroId(one)).toBe("witch");
        const last = edited(one, setHeroHealth("witch", 0), setHeroHealth("rogue", 0));
        expect(activeHeroId(last)).toBe("cleric");
    });

    it("gives a revived hero dice only when the turn is still to come", () => {
        const later = edited(battle(), setHeroHealth("cleric", 0), setHeroHealth("cleric", 5));
        expect(later.heroes.cleric).toMatchObject({ hp: 5, fallen: false });
        expect(readyDice(later.heroes.cleric)).toHaveLength(2);
        const earlier = edited(battle(), setHeroHealth("knight", 0), setHeroHealth("knight", 5));
        expect(earlier.heroes.knight.dice).toHaveLength(0);
        expect(activeHeroId(earlier)).toBe("witch");
    });

    it("ends the fight when a side has no health left", () => {
        expect(eventTypes(battle(), setBossHealth(0))).toEqual(["huntWon"]);
        expect(edited(battle(), setBossHealth(0)).phase).toBe("upgrades");
        expect(edited(stateFor("battle:3", null, START)!, setBossHealth(0)).phase).toBe("victory");
        const almost = edited(battle(), setHeroHealth("knight", 0), setHeroHealth("witch", 0), setHeroHealth("rogue", 0));
        expect(eventTypes(almost, setHeroHealth("cleric", 0))).toEqual(["fallen", "defeat"]);
        expect(edited(almost, setHeroHealth("cleric", 0)).phase).toBe("defeat");
    });

    it("keeps dice in descending order and the Sword on the higher one", () => {
        const { dice } = edited(battle(), setDie("rogue", 0, 4), setDie("rogue", 1, 11)).heroes.rogue;
        expect(dice.map(
            (d) => d.weapon
        )).toEqual(["sword", "dagger"]);
        expect(dice[0]!.value).toBeGreaterThanOrEqual(dice[1]!.value);
        expect(dice[0]!.value).toBe(11);
    });

    it("deals new cards from the deck of a new intent and loses none", () => {
        const count = (state: GameState) => Object.values(state.decks).flatMap(
            (deck) => [...deck.draw, ...deck.discard]
        ).length + state.fates.length;
        const before = battle();
        const after = edited(before, setIntent("roar"));
        const roar = before.decks.roar.draw.slice(0, 4);
        expect(after.fates.map(
            (fate) => fate.card
        )).toEqual(roar);
        expect(count(after)).toBe(count(before));
        expect(() => forecast(after)).not.toThrow();
    });
});
