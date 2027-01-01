/**
 * Plays whole runs through the real rules, at several skill levels, to measure how hard the game is.
 *
 * The bot knows only what a player sees: a card that has not been revealed is never looked at, and neither
 * are the next intent and the next dice, although the simulated end of the round produces them.
 */

import { HERO_IDS, RULES } from "../../src/game/data";
import {
    abilitiesOf, activeHeroId, discardedCards, legalTargets, mustDiscard, negativeStatuses, newRun, outcome, readyDice,
    tierIndexFor, tiersOf, upgradeChoices, validate,
} from "../../src/game/rules";
import type { Action, CardKind, Difficulty, GameState, HeroId, HeroState } from "../../src/game/types";

export interface Skill {
    /** How many lines of play are compared at each step. */
    width: number;
    /** Plans the turns of all heroes together instead of one hero at a time. */
    wholeRound: boolean;
    /** How far a position is misjudged, in points of health (standard deviation). */
    noise: number;
}

export type SkillId = "beginner" | "average" | "expert";

export const SKILLS: Record<SkillId, Skill> = {
    beginner: { width: 4, wholeRound: false, noise: 14 },
    average: { width: 6, wholeRound: false, noise: 5 },
    expert: { width: 10, wholeRound: true, noise: 0 },
};

/** What a position is worth, in points of health. */
export const WEIGHTS = {
    boss: 0.7, alive: 98.7, dangerAt: 19.8, danger: 1.2, bleed: 2.08, witchBleed: 0.56, impaired: 1.94, exposed: 2.88, regen: 0.14,
    focus: 1.47, poised: 0.39, fury: 3.64, bossBleed: 0.51, openings: 1.79, supplies: 10.56, card: 0.36,
};
export type Weights = typeof WEIGHTS;

/** How much a player wants a card gone. */
const CARD_HARM: Record<CardKind, number> = {
    narrowEscape: -4, sureFooting: 0, trip: 2.5, wall: 3, hemorrhage: 5, crushed: 6,
    adrenaline: -5, tornFang: -5, tornArmor: 2.5, openArtery: 6, infected: 3,
    steelNerves: -5, shaken: 2.5, panic: 5.5, heartpound: 0, echo: 5,
};

export interface RunResult {
    won: boolean;
    /** The hunt the run ended in. */
    hunt: 1 | 2 | 3;
    /** Rounds spent in each hunt that was reached. */
    rounds: number[];
    /** Heroes still standing at the end. */
    alive: number;
    /** Hunts completed, with the share of the last beast's health that was taken off: 3 for a won run. */
    progress: number;
}

function randomSource(seed: number): () => number {
    let s = seed | 0;
    return () => {
        s = (s + 0x6d2b79f5) | 0;
        let t = Math.imul(s ^ (s >>> 15), s | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// ── Judging a position ──────────────────────────────────────────────────────

function heroValue(hero: HeroState, w: Weights): number {
    if (hero.fallen) {
        return 0;
    }
    // Focus and Impaired have already turned into dice by the time the next round has begun.
    const focused = hero.focus || hero.dice.length === 3;
    const impaired = hero.impaired || hero.dice.some(
        (d) => d.value !== d.rolled
    );
    return w.alive + hero.hp - Math.max(0, w.dangerAt - hero.hp) * w.danger
        - hero.bleed * (hero.id === "witch" ? w.witchBleed : w.bleed)
        - (impaired ? w.impaired : 0) - (hero.exposed ? w.exposed : 0)
        + (hero.regen * (hero.regen + 1) / 2) * w.regen + (focused ? w.focus : 0) + hero.poised * w.poised;
}

/** Plays the round to its end with the cards the player knows, then counts. */
function evaluate(state: GameState, w: Weights): number {
    let end = state;
    if (state.phase === "heroes" || state.phase === "bossReady") {
        end = outcome({
            ...state, phase: "bossReady", fates: state.fates.map(
                (f) => (f.revealed ? f : { ...f, card: null })
            ),
        }, { type: "faceBoss" });
    }
    if (end.phase === "victory") {
        return 2000;
    }
    if (end.phase === "defeat") {
        return -2000 - end.boss.hp;
    }
    let value = end.supplies * w.supplies;
    let alive = 0;
    for (const id of end.order) {
        value += heroValue(end.heroes[id], w);
        alive += end.heroes[id].fallen ? 0 : 1;
    }
    if (end.phase === "upgrades") {
        return 1000 + value;
    }
    const { boss } = end;
    let harm = 0;
    for (const deck of Object.values(end.decks)) {
        for (const card of deck.removed) {
            harm += CARD_HARM[card.kind];
        }
    }
    const fury = boss.fury - (boss.enraged ? RULES.enrageFury : 0);
    return value - boss.hp * w.boss + boss.bleed * w.bossBleed + boss.openings * w.openings - fury * alive * w.fury + harm * w.card;
}

// ── Choosing moves ──────────────────────────────────────────────────────────

/** Everything the active hero may do now. Card removal always takes the worst cards. */
function movesOf(state: GameState, heroId: HeroId): Action[] {
    const hero = state.heroes[heroId];
    if (mustDiscard(hero)) {
        return hero.dice.map(
            (d) => ({ type: "discardDie", dieId: d.id })
        );
    }
    const moves: Action[] = [];
    for (const die of readyDice(hero)) {
        for (const { id: ability } of abilitiesOf(heroId)) {
            if (hero.usedAbilities.includes(ability)) {
                continue;
            }
            const tiers = tiersOf(state, ability);
            const tier = tiers[tierIndexFor(tiers, die.value)]!;
            const base = { type: "useAbility" as const, dieId: die.id, ability };
            if (tier.target !== "none") {
                const one = tier.effects.some(
                    (e) => e.op === "absorb" && e.mode === "one"
                );
                for (const target of legalTargets(state, heroId, tier)) {
                    const statuses = one ? negativeStatuses(state.heroes[target]) : [];
                    if (statuses.length > 1) {
                        for (const status of statuses) {
                            moves.push({ ...base, target, status });
                        }
                    } else {
                        moves.push({ ...base, target });
                    }
                }
                continue;
            }
            const removal = tier.effects.find(
                (e) => e.op === "removeCards"
            );
            if (removal?.op === "removeCards") {
                const cards = discardedCards(state).sort(
                    (a, b) => CARD_HARM[b.card.kind] - CARD_HARM[a.card.kind]
                );
                moves.push({
                    ...base, cards: cards.slice(0, removal.n).map(
                        (c) => c.card.uid
                    ),
                });
            } else {
                moves.push(base);
            }
        }
    }
    return moves;
}

interface Line {
    state: GameState;
    moves: Action[];
    value: number;
}

const revealed = (state: GameState): number => state.fates.filter(
    (f) => f.revealed
).length;

export class Bot {
    private readonly random: () => number;

    constructor(private readonly skill: Skill, seed: number, private readonly weights: Weights = WEIGHTS) {
        this.random = randomSource(seed ^ 0x5bd1e995);
    }

    private error(): number {
        const { noise } = this.skill;
        return noise && Math.sqrt(-2 * Math.log(1 - this.random())) * Math.cos(2 * Math.PI * this.random()) * noise;
    }

    private judge(state: GameState): number {
        return evaluate(state, this.weights) + this.error();
    }

    /** A beam search to the end of the active hero's turn, or of everyone's. */
    private plan(start: GameState): Action[] {
        const first = activeHeroId(start)!;
        let lines: Line[] = [{ state: start, moves: [], value: 0 }];
        const finished: Line[] = [];
        while (lines.length > 0) {
            const next: Line[] = [];
            // Moves that lead to the same position in another order would only crowd out other lines.
            const seen = new Set<number>();
            for (const line of lines) {
                for (const move of movesOf(line.state, activeHeroId(line.state)!)) {
                    const state = outcome(line.state, move);
                    const value = evaluate(state, this.weights);
                    if (!seen.has(value)) {
                        seen.add(value);
                        next.push({ state, moves: [...line.moves, move], value: value + this.error() });
                    }
                }
            }
            next.sort(
                (a, b) => b.value - a.value
            );
            lines = [];
            for (const line of next.slice(0, this.skill.width)) {
                const hero = activeHeroId(line.state);
                (hero && (this.skill.wholeRound || hero === first) ? lines : finished).push(line);
            }
        }
        return finished.reduce(
            (best, line) => (line.value > best.value ? line : best)
        ).moves;
    }

    /** Whether to spend supplies before the beast acts, and on whom. */
    private treatment(state: GameState): Action | null {
        let best: Action | null = null;
        let bestValue = this.judge(state);
        for (const target of state.order) {
            const action: Action = { type: "treat", target };
            if (validate(state, action) === null) {
                const value = this.judge(outcome(state, action));
                if (value > bestValue) {
                    best = action;
                    bestValue = value;
                }
            }
        }
        return best;
    }

    decide(state: GameState): Action[] {
        if (state.phase === "upgrades") {
            const upgrades = state.order.map(
                (hero) => upgradeChoices(state.hunt as 1 | 2, hero)[this.random() < 0.5 ? 0 : 1]!.id
            );
            return [{ type: "nextHunt", upgrades, order: state.order }];
        }
        if (state.phase === "bossReady") {
            const treat = this.treatment(state);
            return treat ? [treat, { type: "faceBoss" }] : [{ type: "faceBoss" }];
        }
        return this.plan(state);
    }
}

export function playRun(seed: number, difficulty: Difficulty, order: HeroId[], skill: Skill, weights: Weights = WEIGHTS): RunResult {
    const bot = new Bot(skill, seed, weights);
    let { state } = newRun(seed, difficulty, order);
    const rounds: number[] = [];
    while (state.phase !== "victory" && state.phase !== "defeat") {
        for (const action of bot.decide(state)) {
            const known = revealed(state);
            state = outcome(state, action);
            // A card the bot has just seen may change the rest of the plan.
            if (action.type === "useAbility" && revealed(state) > known) {
                break;
            }
        }
        rounds[state.hunt - 1] = state.round;
    }
    return {
        won: state.phase === "victory", hunt: state.hunt, rounds, alive: state.order.filter(
            (id) => !state.heroes[id].fallen
        ).length,
        progress: state.hunt - state.boss.hp / state.boss.maxHp,
    };
}

/** For `pnpm balance fit`, which tries other values. */
export { PARTY_HEALTH } from "../../src/game/data";

/** Every party the start screen can produce, smallest first, each in the default order. */
export const PARTIES: HeroId[][] = Array.from(
    { length: 15 },
    (_, i) => HERO_IDS.filter(
        (_, hero) => (i + 1) & (1 << hero)
    )
).sort(
    (a, b) => a.length - b.length
);
