/**
 * Every difficulty has to live up to its name for every party the start screen offers. The bot of average skill plays
 * a few dozen runs per cell, always the same ones, so the limits are wide; `pnpm balance` measures precisely.
 */

import { describe, expect, it } from "vitest";
import { HERO_IDS, HERO_MAX_HP, HUNTS, PARTY_HEALTH } from "../src/game/data";
import { bossActions, bossMaxHp, newRun } from "../src/game/rules";
import type { Difficulty, GameState } from "../src/game/types";
import { describeIntent, setLang } from "../src/i18n";
import { PARTIES, playRun, SKILLS } from "./balance/bot";

const DIFFICULTIES: Difficulty[] = ["accessible", "standard", "severe"];

describe("the beast is made for the party", () => {
    it("knows all 15 parties, in any acting order", () => {
        expect(PARTIES).toHaveLength(15);
        for (const party of PARTIES) {
            expect(PARTY_HEALTH[party.join(" ")], party.join(" ")).toBeGreaterThan(0);
            const { boss } = newRun(1, "standard", [...party].reverse()).state;
            expect(boss.maxHp).toBe(bossMaxHp({ order: party, difficulty: "standard" }, 1));
        }
        expect(bossMaxHp({ order: HERO_IDS, difficulty: "standard" }, 3)).toBe(HUNTS[3].bossHp);
    });

    it("has more health with every step of difficulty", () => {
        for (const order of PARTIES) {
            const [easy, normal, hard] = DIFFICULTIES.map(
                (difficulty) => bossMaxHp({ order, difficulty }, 1)
            );
            expect(easy).toBeLessThan(normal!);
            expect(normal).toBeLessThan(hard!);
        }
    });

    it("hits a small party less hard, and the intent shows the real numbers", () => {
        setLang("en");
        const pair = newRun(1, "standard", ["knight", "rogue"]).state;
        const full = newRun(1, "standard", HERO_IDS).state;
        const { damageAll, bleedAll } = bossActions(pair).charge;
        expect(damageAll).toBeLessThan(bossActions(full).charge.damageAll);
        expect(describeIntent(pair, "charge").main).toBe(`${damageAll} damage and ${bleedAll} Bleed to every hero`);
    });

    it("doubles the health of a hero who goes alone", () => {
        const health = (state: GameState) => state.heroes.rogue.maxHp;
        expect(health(newRun(1, "standard", ["rogue"]).state)).toBe(2 * HERO_MAX_HP.rogue);
        expect(health(newRun(1, "standard", ["rogue", "knight"]).state)).toBe(HERO_MAX_HP.rogue);
    });
});

describe("win rate of an average player", () => {
    /** The same number of runs for every party size, shared by its parties. */
    const RUNS = 32;
    const LIMITS: Record<Difficulty, [number, number]> = { accessible: [0.8, 1], standard: [0.55, 0.92], severe: [0.15, 0.62] };

    it.each([1, 2, 3, 4])("fits the name of each difficulty with %i heroes", (size) => {
        const parties = PARTIES.filter(
            (p) => p.length === size
        );
        const shares = DIFFICULTIES.map(
            (difficulty) => {
                let won = 0;
                for (let seed = 1; seed <= RUNS; seed++) {
                    won += playRun(seed, difficulty, parties[seed % parties.length]!, SKILLS.average).won ? 1 : 0;
                }
                return won / RUNS;
            }
        );
        DIFFICULTIES.forEach(
            (difficulty, i) => {
                const [least, most] = LIMITS[difficulty];
                expect(shares[i], difficulty).toBeGreaterThanOrEqual(least);
                expect(shares[i], difficulty).toBeLessThanOrEqual(most);
            }
        );
        expect(shares[0]).toBeGreaterThan(shares[1]!);
        expect(shares[1]).toBeGreaterThan(shares[2]!);
    }, 60_000);

    it("can be won by every party on the highest difficulty", () => {
        for (const party of PARTIES) {
            let seed = 1;
            while (seed <= 30 && !playRun(seed, "severe", party, SKILLS.average).won) {
                seed++;
            }
            expect(seed, party.join(" ")).toBeLessThanOrEqual(30);
        }
    }, 60_000);
});
