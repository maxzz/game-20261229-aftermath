/** Who goes on a run and in which order. Pure functions, no views and no storage. */

import { HERO_IDS } from "./data";
import type { HeroId } from "./types";

export interface PartyChoice {
    /** Always all four heroes, so a hero who stays behind keeps their place. */
    order: HeroId[];
    /** Heroes who stay behind; never all of them. */
    benched: HeroId[];
}

/** The heroes who take part, in acting order. */
export function partyOf({ order, benched }: PartyChoice): HeroId[] {
    return order.filter(
        (id) => !benched.includes(id)
    );
}

/** Puts a hero at a new place; the heroes in between shift by one. */
export function moveHero(order: HeroId[], id: HeroId, index: number): HeroId[] {
    const result = order.filter(
        (h) => h !== id
    );
    result.splice(index, 0, id);
    return result;
}

export function swapHeroes(order: HeroId[], a: HeroId, b: HeroId): HeroId[] {
    return order.map(
        (h) => (h === a ? b : h === b ? a : h)
    );
}

/** Makes a usable choice out of whatever was stored: every hero exactly once and at least one of them taking part. */
export function repairParty(stored: { order?: unknown; benched?: unknown; }): PartyChoice {
    const heroesIn = (list: unknown): HeroId[] => Array.isArray(list) ? [...new Set(list)].filter(
        (id) => HERO_IDS.includes(id)
    ) : [];
    const order = heroesIn(stored.order);
    const missing = HERO_IDS.filter(
        (id) => !order.includes(id)
    );
    const benched = heroesIn(stored.benched);
    return { order: [...order, ...missing], benched: benched.length < HERO_IDS.length ? benched : [] };
}
