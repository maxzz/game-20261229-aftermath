/** Changes the debug window makes to a game state. Each edit leaves a state the rules can continue from. */

import { RULES } from "../game/data";
import type { Step } from "../game/rules";
import type { BossActionId, Die, GameEvent, GameEventBody, GameState, HeroId, HeroState } from "../game/types";
import { FALLEN, inBattle } from "./screens";

export type Edit = (state: GameState) => void;

export const MAX_STATUS = 99;

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, Math.round(value)));

/** Dice a hero has on the table: Focus rolls three and one is put aside. */
export function liveDice(hero: HeroState): Die[] {
    return hero.dice.filter(
        (d) => d.state !== "discarded"
    );
}

// ── Heroes ──────────────────────────────────────────────────────────────────

/** Zero makes the hero fall; more than zero puts a fallen hero back on their feet. */
export const setHeroHealth = (id: HeroId, value: number): Edit => (state) => {
    const hero = state.heroes[id];
    const hp = clamp(value, 0, hero.maxHp);
    if (hp === 0) {
        Object.assign(hero, FALLEN);
        return;
    }
    hero.hp = hp;
    if (hero.fallen) {
        hero.fallen = false;
        // The rules expect dice from every standing hero whose turn is still to come.
        const willAct = state.phase === "heroes" && state.order.indexOf(id) > state.turn;
        hero.dice = willAct ? [rollDie(state), rollDie(state)] : [];
        hero.usedAbilities = [];
        arrangeDice(hero);
    }
};

export const setHeroStatus = (id: HeroId, status: "bleed" | "regen" | "poised", value: number): Edit => (state) => {
    state.heroes[id][status] = clamp(value, 0, MAX_STATUS);
};

export const setHeroCondition = (id: HeroId, condition: "impaired" | "exposed" | "focus", on: boolean): Edit => (state) => {
    state.heroes[id][condition] = on;
};

/** `index` counts the dice on the table, highest first. */
export const setDie = (id: HeroId, index: number, value: number): Edit => (state) => {
    const hero = state.heroes[id];
    const die = liveDice(hero)[index];
    if (die) {
        die.value = clamp(value, 1, 12);
        die.rolled = die.value;
        arrangeDice(hero);
    }
};

function rollDie(state: GameState): Die {
    const value = 1 + Math.floor(Math.random() * 12);
    return { id: state.nextUid++, value, rolled: value, weapon: null, state: "ready" };
}

/** Dice are kept highest first, and the Rogue's higher die is the Sword until one of the two is spent. */
function arrangeDice(hero: HeroState): void {
    hero.dice.sort(
        (a, b) => b.value - a.value
    );
    const dice = liveDice(hero);
    const untouched = dice.every(
        (d) => d.state === "ready"
    );
    if (hero.id === "rogue" && dice.length === 2 && untouched) {
        dice[0]!.weapon = "sword";
        dice[1]!.weapon = "dagger";
    }
}

// ── The beast and the round ─────────────────────────────────────────────────

/** Zero wins the hunt. */
export const setBossHealth = (value: number): Edit => (state) => {
    state.boss.hp = clamp(value, 0, state.boss.maxHp);
};

export const setBossStatus = (status: "bleed" | "stagger" | "openings" | "fury", value: number): Edit => (state) => {
    state.boss[status] = clamp(value, 0, MAX_STATUS);
};

export const setEnraged = (on: boolean): Edit => (state) => {
    state.boss.enraged = on;
};

/** The dealt cards belong to the deck of the old intent, so they go back and new ones are dealt. */
export const setIntent = (action: BossActionId): Edit => (state) => {
    if (action === state.intent.action) {
        return;
    }
    const dealt = state.fates.flatMap(
        (fate) => (fate.card ? [fate.card] : [])
    );
    state.decks[state.intent.action].draw.unshift(...dealt);
    state.intent.action = action;
    const deck = state.decks[action];
    for (const fate of state.fates) {
        if (deck.draw.length === 0) {
            deck.draw = deck.discard;
            deck.discard = [];
        }
        fate.card = deck.draw.shift() ?? null;
        fate.revealed = false;
    }
};

export const setIntentBroken = (on: boolean): Edit => (state) => {
    state.intent.disabled = on;
};

export const setSupplies = (value: number): Edit => (state) => {
    state.supplies = clamp(value, 0, RULES.maxSupplies);
};

export const setRound = (value: number): Edit => (state) => {
    state.round = clamp(value, 1, MAX_STATUS);
};

// ── Applying ────────────────────────────────────────────────────────────────

/**
 * Runs an edit on a copy of the state and draws the consequences: a hero without health falls and loses the turn,
 * a side without health loses the fight. The events are what the scene has to animate; most edits have none.
 */
export function applyEdit(previous: GameState, edit: Edit): Step {
    const state = structuredClone(previous);
    edit(state);
    const events: GameEvent[] = [];
    if (!inBattle(previous)) {
        return { state, events };
    }

    const { boss, heroes, order } = state;
    const lost = order.every(
        (id) => heroes[id].fallen
    );
    if (boss.hp <= 0 || lost) {
        state.phase = boss.hp > 0 ? "defeat" : state.hunt === 3 ? "victory" : "upgrades";
        state.fates = [];
    } else if (state.phase === "heroes") {
        while (state.turn < order.length && heroes[order[state.turn]!].fallen) {
            state.turn += 1;
        }
        if (state.turn >= order.length) {
            state.phase = "bossReady";
        }
    }

    const emit = (event: GameEventBody) => events.push({ ...event, state });
    for (const id of order) {
        if (heroes[id].fallen && !previous.heroes[id].fallen) {
            emit({ type: "fallen", hero: id });
        }
    }
    if (state.phase === "upgrades") {
        emit({ type: "huntWon", hunt: state.hunt });
    } else if (state.phase === "victory" || state.phase === "defeat") {
        emit({ type: state.phase });
    }
    return { state, events };
}
