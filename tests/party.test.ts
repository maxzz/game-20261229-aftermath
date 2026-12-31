/** The party chosen on the start screen: order, who stays behind, and what survives a reload. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadSettings, saveSettings } from "../src/client/storage";
import { HERO_IDS } from "../src/game/data";
import { moveHero, partyOf, repairParty, swapHeroes } from "../src/game/party";

describe("party", () => {
    it("moves a hero and shifts the ones in between", () => {
        expect(moveHero(HERO_IDS, "knight", 2)).toEqual(["witch", "rogue", "knight", "cleric"]);
        expect(moveHero(HERO_IDS, "cleric", 0)).toEqual(["cleric", "knight", "witch", "rogue"]);
        expect(moveHero(HERO_IDS, "witch", 1)).toEqual(HERO_IDS);
    });

    it("swaps two heroes and leaves the others in place", () => {
        expect(swapHeroes(HERO_IDS, "cleric", "knight")).toEqual(["cleric", "witch", "rogue", "knight"]);
    });

    it("leaves benched heroes out and keeps the order of the rest", () => {
        expect(partyOf({ order: ["cleric", "rogue", "witch", "knight"], benched: ["witch", "cleric"] })).toEqual(["rogue", "knight"]);
    });

    it("repairs a stored choice that cannot be used", () => {
        expect(repairParty({})).toEqual({ order: HERO_IDS, benched: [] });
        expect(repairParty({ order: ["rogue", "rogue", "bard"], benched: ["bard", "witch"] })).toEqual({
            order: ["rogue", "knight", "witch", "cleric"], benched: ["witch"],
        });
        expect(repairParty({ order: "rogue", benched: HERO_IDS })).toEqual({ order: HERO_IDS, benched: [] });
    });
});

describe("saved settings", () => {
    const stored = new Map<string, string>();

    beforeEach(() => {
        stored.clear();
        vi.stubGlobal("localStorage", {
            getItem: (key: string) => stored.get(key) ?? null,
            setItem: (key: string, value: string) => stored.set(key, value),
        });
    });
    afterEach(() => vi.unstubAllGlobals());

    it("brings the order and the benched heroes back", () => {
        const first = loadSettings();
        expect(first).toMatchObject({ order: HERO_IDS, benched: [] });
        saveSettings({ ...first, order: ["cleric", "witch", "knight", "rogue"], benched: ["witch"] });
        expect(loadSettings()).toEqual({ ...first, order: ["cleric", "witch", "knight", "rogue"], benched: ["witch"] });
    });

    it("reads settings saved before heroes could stay behind", () => {
        stored.set("dice-aftermath.settings", JSON.stringify({ difficulty: "severe", order: ["witch", "knight", "rogue", "cleric"] }));
        expect(loadSettings()).toMatchObject({ difficulty: "severe", order: ["witch", "knight", "rogue", "cleric"], benched: [] });
    });
});
