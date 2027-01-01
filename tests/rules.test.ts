/** Rules tests. Every balance number is read from data.ts, so tuning does not break them. */

import { describe, expect, it } from "vitest";
import { ABILITIES, BOSS, HERO_IDS, RULES, UPGRADES } from "../src/game/data";
import {
    abilitiesOf, activeHeroId, apply, burdenOf, discardedCards, forecast, legalTargets, mustDiscard, newRun,
    outcome, readyDice, tierIndexFor, tiersOf, upgradeChoices, validate,
} from "../src/game/rules";
import type { AbilityId, Action, GameState, HeroId } from "../src/game/types";

/** A fresh fight in which the given hero acts now with the given dice. */
function scene(hero: HeroId, values: [number, number], change: (state: GameState) => void = () => { }): GameState {
    const { state } = newRun(5, "standard", [hero, ...HERO_IDS.filter(
        (h) => h !== hero
    )]);
    state.heroes[hero].dice.forEach(
        (die, i) => (die.value = values[i]!)
    );
    change(state);
    return state;
}

function use(state: GameState, index: number, ability: AbilityId, extra: { target?: HeroId; cards?: number[]; } = {}): GameState {
    const hero = state.heroes[activeHeroId(state)!];
    return apply(state, { type: "useAbility", dieId: hero.dice[index]!.id, ability, ...extra }).state;
}

/** Skips the remaining heroes and lets the boss act with harmless cards. */
function bossTurn(state: GameState, action: GameState["intent"]["action"]): GameState {
    const ready = structuredClone(state);
    ready.phase = "bossReady";
    ready.intent.action = action;
    ready.fates = [];
    return apply(ready, { type: "faceBoss" }).state;
}

describe("ability data", () => {
    it("covers 1 to 12 exactly once, with at most three tiers", () => {
        for (const { tiers } of [...ABILITIES, ...UPGRADES]) {
            expect(tiers.length).toBeLessThanOrEqual(3);
            for (let value = 1; value <= 12; value++) {
                expect(tiers.filter(
                    (t) => value >= t.min && value <= t.max
                )).toHaveLength(1);
            }
        }
    });

    it("gives every hero five abilities and two specializations", () => {
        for (const hero of HERO_IDS) {
            expect(abilitiesOf(hero)).toHaveLength(5);
            for (const stage of [1, 2] as const) {
                expect(upgradeChoices(stage, hero).map(
                    (u) => u.spec
                )).toEqual([0, 1]);
            }
        }
    });
});

describe("dice", () => {
    it("rolls two dice in descending order for every hero", () => {
        const { state } = newRun(11, "standard", HERO_IDS);
        for (const id of HERO_IDS) {
            const dice = state.heroes[id].dice;
            expect(dice).toHaveLength(2);
            expect(dice[0]!.value).toBeGreaterThanOrEqual(dice[1]!.value);
        }
    });

    it("refuses to use one ability twice in a turn", () => {
        const state = use(scene("knight", [9, 3]), 0, "shieldBash");
        const die = state.heroes.knight.dice[1]!;
        expect(validate(state, { type: "useAbility", dieId: die.id, ability: "shieldBash" })).toBe("alreadyUsed");
    });

    it("makes a focused hero keep two of three dice", () => {
        const state = bossTurn(scene("rogue", [9, 3], (s) => (s.heroes.rogue.focus = true)), "roar");
        const rogue = state.heroes.rogue;
        expect(rogue.dice).toHaveLength(3);
        expect(mustDiscard(rogue)).toBe(true);
        expect(validate(state, { type: "useAbility", dieId: rogue.dice[0]!.id, ability: "expose" })).toBe("discardFirst");
        const after = apply(state, { type: "discardDie", dieId: rogue.dice[1]!.id }).state;
        expect(readyDice(after.heroes.rogue).map(
            (d) => d.weapon
        )).toEqual(["sword", "dagger"]);
    });
});

describe("bleed", () => {
    it("moves from the Witch to the boss without instant damage", () => {
        const before = scene("witch", [12, 2], (s) => (s.heroes.witch.bleed = 9));
        const after = use(before, 0, "transfusion");
        expect(after.heroes.witch.bleed).toBe(0);
        expect(after.boss.bleed).toBe(9);
        expect(after.boss.hp).toBe(before.boss.hp);
    });

    it("stays on heroes and halves on the boss", () => {
        const before = scene("witch", [12, 2], (s) => {
            s.heroes.witch.bleed = 4;
            s.boss.bleed = 9;
        });
        const after = bossTurn(before, "roar");
        expect(after.heroes.witch.bleed).toBe(4);
        expect(after.boss.bleed).toBe(4);
        expect(before.boss.hp - after.boss.hp).toBe(9);
    });

    it("draws the horns to the hero who bleeds most", () => {
        const before = scene("witch", [12, 2], (s) => (s.heroes.rogue.bleed = 3));
        const after = bossTurn(before, "rend");
        expect(after.heroes.rogue.bleed).toBe(3 + BOSS.rend.bleedPrey);
    });
});

describe("hero mechanics", () => {
    it("moves every affliction to the Cleric and raises her Burden", () => {
        const before = scene("cleric", [9, 2], (s) => Object.assign(s.heroes.witch, { bleed: 6, impaired: true }));
        const after = use(before, 1, "undertow", { target: "witch" });
        expect(after.heroes.witch).toMatchObject({ bleed: 0, impaired: false });
        expect(after.heroes.cleric).toMatchObject({ bleed: 6, impaired: true });
        expect(burdenOf(after.heroes.cleric)).toBe(3);
    });

    it("removes a discarded card for the rest of the fight", () => {
        const before = scene("knight", [9, 2], (s) => s.decks.charge.discard.push({ uid: 999, kind: "crushed" }));
        const after = use(before, 1, "battleExperience", { cards: [999] });
        expect(discardedCards(after)).toHaveLength(0);
        expect(after.decks.charge.removed.map(
            (c) => c.uid
        )).toEqual([999]);
    });

    it("weakens the boss with Stagger, then clears it", () => {
        const plain = scene("knight", [9, 2]);
        const staggered = structuredClone(plain);
        staggered.boss.stagger = 3;
        const loss = (s: GameState) => s.heroes.cleric.hp - bossTurn(s, "roar").heroes.cleric.hp;
        expect(loss(plain) - loss(staggered)).toBe(3);
        expect(bossTurn(staggered, "roar").boss.stagger).toBe(0);
    });

    it("breaks only the follow-through", () => {
        const before = scene("knight", [9, 2], (s) => (s.intent.action = "roar"));
        const after = bossTurn(use(before, 0, "disarm"), "roar");
        expect(after.boss.fury).toBe(0);
        expect(after.heroes.cleric.hp).toBeLessThan(before.heroes.cleric.hp);
    });

    it("makes the Sword stronger and lets the Dagger draw blood", () => {
        const before = scene("rogue", [3, 3]);
        const sword = use(before, 0, "offHandStrike");
        const dagger = use(before, 1, "offHandStrike");
        expect(dagger.boss.hp - sword.boss.hp).toBe(RULES.swordDamage);
        expect(dagger.boss.bleed).toBe(RULES.daggerBleed);
    });
});

describe("information", () => {
    it("never lets the forecast use a hidden card", () => {
        const before = scene("knight", [9, 2]);
        before.fates = [{ hero: "witch", card: { uid: 1, kind: "crushed" }, revealed: false }];
        const hidden = forecast(before).witch.hp;
        before.fates[0]!.revealed = true;
        expect(hidden - forecast(before).witch.hp).toBe(6);
    });
});

describe("whole runs", () => {
    function randomPlay(seed: number, party = HERO_IDS): GameState {
        let { state } = newRun(seed, "severe", party);
        let noise = seed;
        const pick = <T>(items: T[]): T => {
            noise = (Math.imul(noise, 1103515245) + 12345) & 0x7fffffff;
            return items[noise % items.length]!;
        };
        for (let step = 0; step < 2000 && state.phase !== "victory" && state.phase !== "defeat"; step++) {
            let action: Action;
            const active = activeHeroId(state);
            if (state.phase === "upgrades") {
                const stage = state.hunt as 1 | 2;
                action = {
                    type: "nextHunt", upgrades: party.map(
                        (h) => pick(upgradeChoices(stage, h)).id
                    ), order: party
                };
            } else if (!active) {
                action = { type: "faceBoss" };
            } else {
                const hero = state.heroes[active];
                const die = pick(readyDice(hero));
                if (mustDiscard(hero)) {
                    action = { type: "discardDie", dieId: die.id };
                } else {
                    const ability = pick(abilitiesOf(active).filter(
                        (a) => !hero.usedAbilities.includes(a.id)
                    )).id;
                    const tiers = tiersOf(state, ability);
                    const tier = tiers[tierIndexFor(tiers, die.value)]!;
                    const removal = tier.effects.find(
                        (e) => e.op === "removeCards"
                    );
                    action = {
                        type: "useAbility", dieId: die.id, ability,
                        target: tier.target === "none" ? undefined : pick(legalTargets(state, active, tier)),
                        cards: removal?.op === "removeCards" ? discardedCards(state).slice(0, removal.n).map(
                            (c) => c.card.uid
                        ) : undefined,
                    };
                    // The last hero standing cannot aim an ability that needs an ally.
                    if (validate(state, action) === "badTarget") {
                        continue;
                    }
                }
            }
            expect(validate(state, action)).toBeNull();
            state = apply(state, action).state;
            for (const id of HERO_IDS) {
                const hero = state.heroes[id];
                expect(hero.hp).toBeGreaterThanOrEqual(0);
                expect(hero.hp).toBeLessThanOrEqual(hero.maxHp);
                expect(hero.fallen).toBe(hero.hp === 0);
            }
        }
        return state;
    }

    it("always ends, never breaks an invariant and replays identically", () => {
        for (let seed = 1; seed <= 40; seed++) {
            const end = randomPlay(seed);
            expect(["victory", "defeat"]).toContain(end.phase);
            if (seed <= 5) {
                expect(randomPlay(seed)).toEqual(end);
            }
        }
    });

    it("looks ahead to exactly the state an action leads to", () => {
        let state = newRun(8, "standard", HERO_IDS).state;
        for (const ability of ["shieldBash", "holdFast", "bloodletting", "coagulation", "offHandStrike", "expose"] as const) {
            const die = readyDice(state.heroes[activeHeroId(state)!])[0]!;
            const action: Action = { type: "useAbility", dieId: die.id, ability };
            const before = structuredClone(state);
            const next = apply(state, action).state;
            expect(outcome(state, action), ability).toEqual(next);
            expect(state).toEqual(before);
            state = next;
        }
        state.phase = "bossReady";
        expect(outcome(state, { type: "faceBoss" })).toEqual(apply(state, { type: "faceBoss" }).state);
    });

    it("ends with any smaller party and never touches a hero who stayed behind", () => {
        for (let mask = 1; mask < 15; mask++) {
            const party = HERO_IDS.filter(
                (_, i) => mask & (1 << i)
            );
            const fresh = newRun(1, "severe", party).state.heroes;
            for (let seed = 1; seed <= 5; seed++) {
                const end = randomPlay(seed, party);
                expect(["victory", "defeat"]).toContain(end.phase);
                expect(end.order).toEqual(party);
                for (const id of HERO_IDS) {
                    if (!party.includes(id)) {
                        expect(end.heroes[id]).toEqual(fresh[id]);
                    }
                }
            }
        }
    });

    it("asks for a cube and a place only for heroes in the party", () => {
        const { state } = newRun(3, "standard", ["rogue", "knight"]);
        state.phase = "upgrades";
        const next = (upgrades: string[], order: HeroId[]) => validate(state, { type: "nextHunt", upgrades, order });
        expect(next(["knight-0-1", "rogue-0-1"], ["knight", "rogue"])).toBeNull();
        expect(next(["knight-0-1"], ["knight", "rogue"])).toBe("chooseAll");
        expect(next(["knight-0-1", "witch-0-1"], ["knight", "rogue"])).toBe("badUpgrade");
        expect(next(["knight-0-1", "rogue-0-1"], ["knight", "witch"])).toBe("badOrder");
        expect(next(["knight-0-1", "rogue-0-1"], ["knight", "rogue", "witch"])).toBe("badOrder");
    });

    it("gives no supplies to a hero who stayed behind", () => {
        const { state } = newRun(3, "standard", ["rogue", "knight"]);
        state.heroes.witch.bleed = 3;
        expect(validate(state, { type: "treat", target: "witch" })).toBe("badTarget");
    });

    it("does not change the state it was given", () => {
        const state = scene("witch", [12, 2]);
        const copy = structuredClone(state);
        use(state, 0, "bloodletting");
        expect(state).toEqual(copy);
    });
});
