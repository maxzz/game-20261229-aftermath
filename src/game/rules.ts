/**
 * The combat rules: pure functions over a JSON-serializable GameState.
 *
 *   newRun(seed, difficulty, order)  → first state and its opening events; heroes missing from `order` stay behind
 *   validate(state, action)          → null when legal, otherwise a reason
 *   apply(state, action)             → a NEW state and the ordered events to animate
 *   forecast(state)                  → what each hero is known to lose this round
 *   previewAbility(state, ...)       → what an ability would do right now
 *
 * All randomness comes from `state.rng`, so a seed plus a list of actions always replays the same run.
 */

import {
    ABILITIES, ABILITY_BY_ID, BASE_DECKS, BOSS, BOSS_ACTIONS, CARD_NUMBERS, DIFFICULTY_CHANGES, DIFFICULTY_HEALTH, ENRAGE_CARDS,
    HERO_IDS, HERO_MAX_HP, HUNTS, INTENT_BAG, PARTY_HEALTH, PARTY_SCALE, RULES, UPGRADE_BY_ID, UPGRADES,
} from "./data";
import type {
    AbilityDef, AbilityId, Action, BossActionId, Card, CardKind, Deck, Die, Difficulty, Effect, GameEvent,
    GameEventBody, GameState, HeroId, HeroState, NegativeStatus, PartySize, ScaleSource, Tier,
} from "./types";

export interface Step {
    state: GameState;
    events: GameEvent[];
}

/** A working copy of the state plus the event log. Only this module mutates `state`, and only its own copy. */
class Turn {
    readonly events: GameEvent[] = [];
    constructor(readonly state: GameState, private readonly silent = false) {
    }

    emit(event: GameEventBody): void {
        if (this.silent) {
            return;
        }
        this.events.push({ ...event, state: structuredClone(this.state) });
    }
}

// ── Randomness ──────────────────────────────────────────────────────────────

/** mulberry32: returns a float in [0, 1) and advances the seed stored in the state. */
function random(state: GameState): number {
    state.rng = (state.rng + 0x6d2b79f5) | 0;
    let t = state.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function rollD12(state: GameState): number {
    return 1 + Math.floor(random(state) * 12);
}

function shuffle<T>(state: GameState, items: T[]): T[] {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(random(state) * (i + 1));
        [result[i], result[j]] = [result[j]!, result[i]!];
    }
    return result;
}

// ── Queries ─────────────────────────────────────────────────────────────────

export function activeHeroId(state: GameState): HeroId | null {
    return state.phase === "heroes" ? (state.order[state.turn] ?? null) : null;
}

export function negativeStatuses(hero: HeroState): NegativeStatus[] {
    const result: NegativeStatus[] = [];
    if (hero.bleed > 0) {
        result.push("bleed");
    }
    if (hero.impaired) {
        result.push("impaired");
    }
    if (hero.exposed) {
        result.push("exposed");
    }
    return result;
}

/** Suffering the Cleric is carrying. Other heroes have no Burden. */
export function burdenOf(hero: HeroState): number {
    if (hero.id !== "cleric") {
        return 0;
    }
    const raw = Math.ceil(hero.bleed / RULES.bleedPerBurden) + (hero.impaired ? 1 : 0) + (hero.exposed ? 1 : 0);
    return Math.min(RULES.maxBurden, raw);
}

/** The tiers currently in force for an ability, including any upgrade cube placed on it. */
export function tiersOf(state: Pick<GameState, "upgrades">, ability: AbilityId): Tier[] {
    for (const id of state.upgrades) {
        const upgrade = UPGRADE_BY_ID[id];
        if (upgrade?.ability === ability) {
            return upgrade.tiers;
        }
    }
    return ABILITY_BY_ID[ability].tiers;
}

export function tierIndexFor(tiers: Tier[], value: number): number {
    return tiers.findIndex(
        (t) => value >= t.min && value <= t.max
    );
}

export function abilitiesOf(hero: HeroId): AbilityDef[] {
    return ABILITIES.filter(
        (a) => a.hero === hero
    );
}

export function readyDice(hero: HeroState): Die[] {
    return hero.dice.filter(
        (d) => d.state === "ready"
    );
}

/** Focus rolled three dice, and one of them still has to be put aside. */
export function mustDiscard(hero: HeroState): boolean {
    return hero.dice.length === 3 && hero.dice.every(
        (d) => d.state === "ready"
    );
}

/** Distinct conditions the Rogue can exploit. */
export function bossAfflictions(state: GameState): number {
    const { boss, intent } = state;
    return [boss.bleed > 0, boss.stagger > 0, boss.openings > 0, intent.disabled].filter(
        Boolean
    ).length;
}

/** The claws hunt the hero with the most Bleed; ties go to the lowest health. */
export function preyOf(state: GameState): HeroId | null {
    const alive = state.order
        .map(
            (id) => state.heroes[id]
        )
        .filter(
            (h) => !h.fallen
        );
    alive.sort(
        (a, b) => b.bleed - a.bleed || a.hp - b.hp
    );
    return alive[0]?.id ?? null;
}

/** All discarded cards the Knight may remove. */
export function discardedCards(state: GameState): { deck: BossActionId; card: Card; }[] {
    return BOSS_ACTIONS.flatMap(
        (deck) => state.decks[deck].discard.map(
            (card) => ({ deck, card })
        )
    );
}

export function legalTargets(state: GameState, hero: HeroId, tier: Tier): HeroId[] {
    if (tier.target === "none") {
        return [];
    }
    return state.order.filter(
        (id) => !state.heroes[id].fallen && (tier.target === "hero" || id !== hero)
    );
}

export function bossHitDamage(state: GameState, base: number): number {
    return Math.max(0, base + state.boss.fury - Math.min(state.boss.stagger, RULES.maxStaggerReduction));
}

/** The numbers of the boss actions against a party of this size, before Fury and Stagger. */
export function bossActions({ order }: Pick<GameState, "order">): typeof BOSS {
    const { hits } = PARTY_SCALE[order.length as PartySize];
    const { charge, rend, roar } = BOSS;
    const scale = (n: number) => Math.round(n * hits);
    return {
        charge: { damageAll: scale(charge.damageAll), bleedAll: scale(charge.bleedAll), trample: scale(charge.trample) },
        rend: { damagePrey: scale(rend.damagePrey), bleedPrey: scale(rend.bleedPrey), damageOthers: scale(rend.damageOthers) },
        roar: { damageAll: scale(roar.damageAll), frenzy: roar.frenzy },
    };
}

/** The health of the beast in a hunt: made for this party and this difficulty. */
export function bossMaxHp({ order, difficulty }: Pick<GameState, "order" | "difficulty">, hunt: 1 | 2 | 3): number {
    const party = HERO_IDS.filter(
        (id) => order.includes(id)
    ).join(" ");
    return Math.round(HUNTS[hunt].bossHp * PARTY_HEALTH[party]! * DIFFICULTY_HEALTH[difficulty]);
}

export function upgradeChoices(stage: 1 | 2, hero: HeroId) {
    return UPGRADES.filter(
        (u) => u.stage === stage && u.hero === hero
    );
}

// ── Starting a run and a hunt ───────────────────────────────────────────────

function newHero(id: HeroId, partySize: PartySize): HeroState {
    const maxHp = Math.round(HERO_MAX_HP[id] * PARTY_SCALE[partySize].heroHp);
    return {
        id, hp: maxHp, maxHp, bleed: 0, regen: 0, impaired: false, exposed: false,
        focus: false, poised: 0, fallen: false, dice: [], usedAbilities: [], damageDealt: 0, healingDone: 0,
    };
}

function buildDeck(state: GameState, action: BossActionId): Deck {
    const list = { ...BASE_DECKS[action], ...DIFFICULTY_CHANGES[state.difficulty][action] };
    const cards: Card[] = [];
    for (const [kind, copies] of Object.entries(list) as [CardKind, number][]) {
        for (let i = 0; i < copies; i++) {
            cards.push({ uid: state.nextUid++, kind });
        }
    }
    return { draw: shuffle(state, cards), discard: [], removed: [] };
}

function startHunt(turn: Turn, hunt: 1 | 2 | 3): void {
    const { state } = turn;
    state.hunt = hunt;
    state.round = 0;
    state.bag = [];
    const maxHp = bossMaxHp(state, hunt);
    state.boss = {
        hp: maxHp, maxHp, bleed: 0, stagger: 0, openings: 0,
        fury: HUNTS[hunt].fury, enraged: false,
    };
    for (const action of BOSS_ACTIONS) {
        state.decks[action] = buildDeck(state, action);
    }
    turn.emit({ type: "huntStart", hunt });
    startRound(turn);
}

export function newRun(seed: number, difficulty: Difficulty, order: HeroId[]): Step {
    const emptyDeck = (): Deck => ({ draw: [], discard: [], removed: [] });
    const hero = (id: HeroId) => newHero(id, order.length as PartySize);
    const state: GameState = {
        version: 1, rng: seed | 0, nextUid: 1, difficulty, hunt: 1, round: 0, totalRounds: 0, phase: "heroes",
        order: [...order], turn: 0,
        heroes: { knight: hero("knight"), witch: hero("witch"), rogue: hero("rogue"), cleric: hero("cleric") },
        boss: { hp: 1, maxHp: 1, bleed: 0, stagger: 0, openings: 0, fury: 0, enraged: false },
        decks: { charge: emptyDeck(), rend: emptyDeck(), roar: emptyDeck() },
        bag: [], intent: { action: "charge", disabled: false }, fates: [], hitsThisRound: 0,
        supplies: RULES.startingSupplies, treatedThisRound: false, upgrades: [],
    };
    const turn = new Turn(state);
    startHunt(turn, 1);
    return { state, events: turn.events };
}

function restBetweenHunts(state: GameState): void {
    for (const id of state.order) {
        const hero = state.heroes[id];
        if (hero.fallen) {
            hero.fallen = false;
            hero.hp = Math.ceil(hero.maxHp * RULES.restReviveShare);
        } else {
            hero.hp += Math.ceil((hero.maxHp - hero.hp) * RULES.restHealShare);
        }
        Object.assign(hero, { bleed: 0, regen: 0, impaired: false, exposed: false, focus: false, poised: 0 });
    }
    state.supplies = Math.min(RULES.maxSupplies, state.supplies + RULES.suppliesPerRest);
}

// ── Round flow ──────────────────────────────────────────────────────────────

function reshuffle(turn: Turn, action: BossActionId): void {
    const deck = turn.state.decks[action];
    deck.draw = shuffle(turn.state, [...deck.draw, ...deck.discard]);
    deck.discard = [];
    turn.emit({ type: "reshuffle", deck: action });
}

function drawCard(turn: Turn, action: BossActionId): Card | null {
    const deck = turn.state.decks[action];
    if (deck.draw.length === 0 && deck.discard.length > 0) {
        reshuffle(turn, action);
    }
    return deck.draw.shift() ?? null;
}

function chooseIntent(state: GameState): BossActionId {
    // The very first intent is always the charge, so a new player meets the core attack first.
    if (state.round === 1 && state.hunt === 1) {
        return "charge";
    }
    if (state.bag.length === 0) {
        state.bag = shuffle(state, INTENT_BAG);
    }
    const differentIndex = state.bag.findIndex(
        (a) => a !== state.intent.action
    );
    const [next] = state.bag.splice(Math.max(0, differentIndex), 1);
    return next!;
}

function rollHero(state: GameState, hero: HeroState): void {
    const count = hero.focus ? 3 : 2;
    hero.focus = false;
    const dice: Die[] = Array.from(
        { length: count },
        () => {
            const value = rollD12(state);
            return { id: state.nextUid++, value, rolled: value, weapon: null, state: "ready" };
        }
    );
    dice.sort(
        (a, b) => b.value - a.value
    );
    if (hero.impaired) {
        dice[0]!.value = Math.max(1, dice[0]!.value - RULES.impairedPenalty);
        hero.impaired = false;
        dice.sort(
            (a, b) => b.value - a.value
        );
    }
    hero.dice = dice;
    hero.usedAbilities = [];
    if (count === 2) {
        assignWeapons(hero);
    }
}

/** The Rogue's higher die is the Sword and the lower one the Dagger. */
function assignWeapons(hero: HeroState): void {
    if (hero.id !== "rogue") {
        return;
    }
    const [high, low] = hero.dice.filter(
        (d) => d.state !== "discarded"
    );
    if (high) {
        high.weapon = "sword";
    }
    if (low) {
        low.weapon = "dagger";
    }
}

function startRound(turn: Turn): void {
    const { state } = turn;
    state.round += 1;
    state.totalRounds += 1;
    state.hitsThisRound = 0;
    state.treatedThisRound = false;
    state.phase = "heroes";
    turn.emit({ type: "roundStart", round: state.round });

    if (!state.boss.enraged && state.boss.hp * 2 <= state.boss.maxHp) {
        state.boss.enraged = true;
        state.boss.fury += RULES.enrageFury;
        turn.emit({ type: "enrage" });
        for (const action of BOSS_ACTIONS) {
            state.decks[action].discard.push({ uid: state.nextUid++, kind: ENRAGE_CARDS[action] });
            reshuffle(turn, action);
        }
    }
    if (state.round >= RULES.escalationRound) {
        state.boss.fury += 1;
        turn.emit({ type: "bossStatus", status: "fury", delta: 1 });
    }

    state.intent = { action: chooseIntent(state), disabled: false };
    turn.emit({ type: "intent", action: state.intent.action });

    const alive = state.order.filter(
        (id) => !state.heroes[id].fallen
    );
    state.fates = [];
    for (const hero of alive) {
        state.fates.push({ hero, card: drawCard(turn, state.intent.action), revealed: false });
    }
    turn.emit({ type: "dealFates" });

    for (const id of HERO_IDS) {
        state.heroes[id].dice = [];
    }
    for (const id of alive) {
        rollHero(state, state.heroes[id]);
    }
    turn.emit({ type: "roll" });

    state.turn = -1;
    advanceTurn(turn);
}

function advanceTurn(turn: Turn): void {
    const { state } = turn;
    do {
        state.turn += 1;
    } while (state.turn < state.order.length && state.heroes[state.order[state.turn]!].fallen);

    if (state.turn >= state.order.length) {
        state.phase = "bossReady";
        return;
    }
    turn.emit({ type: "heroTurn", hero: state.order[state.turn]! });
}

// ── Health and statuses ─────────────────────────────────────────────────────

type HeroDamageCause = "boss" | "rider" | "fate" | "bleed" | "cost";

function hurtHero(turn: Turn, hero: HeroState, amount: number, cause: HeroDamageCause): void {
    if (hero.fallen || amount <= 0) {
        return;
    }
    // A price a hero chooses to pay never brings them down.
    const floor = cause === "cost" ? 1 : 0;
    const lost = Math.min(amount, Math.max(0, hero.hp - floor));
    hero.hp -= lost;
    turn.emit({ type: "heroDamaged", hero: hero.id, amount: lost, cause });
    if (hero.hp <= 0) {
        Object.assign(hero, {
            fallen: true, bleed: 0, regen: 0, impaired: false, exposed: false, focus: false, poised: 0,
        });
        turn.emit({ type: "fallen", hero: hero.id });
    }
}

function healHero(turn: Turn, hero: HeroState, amount: number, by: HeroState | null): void {
    if (hero.fallen || amount <= 0) {
        return;
    }
    const healed = Math.min(amount, hero.maxHp - hero.hp);
    if (healed <= 0) {
        return;
    }
    hero.hp += healed;
    if (by) {
        by.healingDone += healed;
    }
    turn.emit({ type: "heroHealed", hero: hero.id, amount: healed });
}

function addHeroStatus(
    turn: Turn, hero: HeroState, status: NegativeStatus | "regen" | "focus" | "poised", amount: number,
): void {
    if (hero.fallen || amount === 0) {
        return;
    }
    if (status === "impaired" || status === "exposed" || status === "focus") {
        const next = amount > 0;
        if (hero[status] === next) {
            return;
        }
        hero[status] = next;
    } else {
        hero[status] = Math.max(0, hero[status] + amount);
    }
    turn.emit({ type: "heroStatus", hero: hero.id, status, delta: amount });
}

function addBossStatus(turn: Turn, status: "bleed" | "stagger" | "openings" | "fury", amount: number): void {
    if (amount === 0) {
        return;
    }
    turn.state.boss[status] = Math.max(0, turn.state.boss[status] + amount);
    turn.emit({ type: "bossStatus", status, delta: amount });
}

function hurtBoss(turn: Turn, amount: number, by: HeroState | null, opening: boolean): void {
    const { boss } = turn.state;
    const lost = Math.min(amount, boss.hp);
    boss.hp -= lost;
    if (by) {
        by.damageDealt += lost;
    }
    turn.emit({ type: "bossDamaged", amount, by: by ? by.id : "bleed", opening });
}

// ── Ability effects ─────────────────────────────────────────────────────────

interface AbilityContext {
    hero: HeroState;
    die: Die;
    target: HeroState | null;
    status: NegativeStatus | null;
    cards: number[];
}

function scaleCount(state: GameState, hero: HeroState, source: ScaleSource): number {
    switch (source) {
        case "stagger": {
            return state.boss.stagger;
        }
        case "ownBleed": {
            return hero.bleed;
        }
        case "burden": {
            return burdenOf(hero);
        }
        case "bossBleed": {
            return state.boss.bleed;
        }
        case "afflictions": {
            return bossAfflictions(state);
        }
        case "hitsThisRound": {
            return state.hitsThisRound;
        }
    }
}

function scaled(state: GameState, hero: HeroState, e: { n: number; per?: ScaleSource; x?: number; max?: number; }): number {
    const total = e.n + (e.per ? (e.x ?? 1) * scaleCount(state, hero, e.per) : 0);
    return Math.min(total, e.max ?? Infinity);
}

function strike(turn: Turn, ctx: AbilityContext, effect: Extract<Effect, { op: "damage"; }>): void {
    const { state } = turn;
    const { hero, die } = ctx;
    let amount = scaled(state, hero, effect);
    if (effect.when === "staggered" && state.boss.stagger >= RULES.staggeredAt) {
        amount += effect.bonus ?? 0;
    }
    if (effect.when === "bossBelowHalf" && state.boss.hp * 2 <= state.boss.maxHp) {
        amount += effect.bonus ?? 0;
    }
    if (amount <= 0) {
        return;
    }

    amount += burdenOf(hero);
    if (die.weapon === "sword") {
        amount += RULES.swordDamage;
    }
    if (hero.poised > 0) {
        amount += hero.poised;
        addHeroStatus(turn, hero, "poised", -hero.poised);
    }
    const opening = state.boss.openings > 0;
    if (opening) {
        amount += RULES.openingDamage;
    }

    state.hitsThisRound += 1;
    hurtBoss(turn, amount, hero, opening);
    if (opening) {
        addBossStatus(turn, "openings", -1);
    }
    if (die.weapon === "dagger") {
        addBossStatus(turn, "bleed", RULES.daggerBleed);
    }
}

function recipients(state: GameState, ctx: AbilityContext, who: "self" | "target" | "all" | "others"): HeroState[] {
    if (who === "self") {
        return [ctx.hero];
    }
    if (who === "target") {
        return ctx.target ? [ctx.target] : [];
    }
    return state.order
        .map(
            (id) => state.heroes[id]
        )
        .filter(
            (h) => !h.fallen && (who === "all" || h !== ctx.hero)
        );
}

function runEffect(turn: Turn, ctx: AbilityContext, effect: Effect): void {
    const { state } = turn;
    const { hero } = ctx;
    switch (effect.op) {
        case "damage": {
            return strike(turn, ctx, effect);
        }
        case "stagger": {
            return addBossStatus(turn, "stagger", effect.n);
        }
        case "consumeStagger": {
            return addBossStatus(turn, "stagger", -state.boss.stagger);
        }
        case "openings": {
            return addBossStatus(turn, "openings", effect.n);
        }
        case "bossBleed": {
            return addBossStatus(turn, "bleed", effect.n);
        }
        case "disable": {
            if (state.intent.disabled) {
                return;
            }
            state.intent.disabled = true;
            return turn.emit({ type: "disable" });
        }
        case "removeCards": {
            for (const uid of ctx.cards.slice(0, effect.n)) {
                for (const action of BOSS_ACTIONS) {
                    const deck = state.decks[action];
                    const index = deck.discard.findIndex(
                        (c) => c.uid === uid
                    );
                    if (index < 0) {
                        continue;
                    }
                    const [card] = deck.discard.splice(index, 1);
                    deck.removed.push(card!);
                    turn.emit({ type: "removeCard", kind: card!.kind });
                }
            }
            return;
        }
        case "reveal": {
            const shown = state.fates.filter(
                (f) => !f.revealed && (effect.who === "all" || f.hero === ctx.target?.id)
            );
            if (shown.length === 0) {
                return;
            }
            for (const fate of shown) {
                fate.revealed = true;
            }
            return turn.emit({
                type: "reveal", heroes: shown.map(
                    (f) => f.hero
                )
            });
        }
        case "selfBleed": {
            return addHeroStatus(turn, hero, "bleed", effect.n);
        }
        case "loseHealth": {
            return hurtHero(turn, hero, effect.n, "cost");
        }
        case "heal": {
            const amount = scaled(state, hero, effect) + burdenOf(hero);
            for (const h of recipients(state, ctx, effect.who)) {
                healHero(turn, h, amount, hero);
            }
            return;
        }
        case "regen": {
            for (const h of recipients(state, ctx, effect.who)) {
                addHeroStatus(turn, h, "regen", effect.n);
            }
            return;
        }
        case "focus": {
            for (const h of recipients(state, ctx, effect.who)) {
                addHeroStatus(turn, h, "focus", 1);
            }
            return;
        }
        case "poised": {
            return addHeroStatus(turn, hero, "poised", effect.n - hero.poised);
        }
        case "transferBleed": {
            const amount = effect.part === "all" ? hero.bleed : Math.ceil(hero.bleed / 2);
            if (amount === 0) {
                return;
            }
            hero.bleed -= amount;
            state.boss.bleed += amount;
            return turn.emit({ type: "transferBleed", hero: hero.id, amount });
        }
        case "cleanseSelf": {
            const before = burdenOf(hero);
            const amount = effect.bleed === "all" ? hero.bleed
                : effect.bleed === "half" ? Math.ceil(hero.bleed / 2)
                    : Math.min(effect.bleed, hero.bleed);
            addHeroStatus(turn, hero, "bleed", -amount);
            if (effect.conditions) {
                addHeroStatus(turn, hero, "impaired", -1);
                addHeroStatus(turn, hero, "exposed", -1);
            }
            if (effect.healPerBurden) {
                healHero(turn, hero, effect.healPerBurden * before, hero);
            }
            return;
        }
        case "absorb": {
            const from = ctx.target;
            if (!from) {
                return;
            }
            const available = negativeStatuses(from);
            const taken = effect.mode === "all" ? available : available.filter(
                (s) => s === (ctx.status ?? available[0])
            );
            if (taken.length === 0) {
                return;
            }
            for (const status of taken) {
                if (status === "bleed") {
                    hero.bleed += from.bleed;
                    from.bleed = 0;
                } else {
                    hero[status] = true;
                    from[status] = false;
                }
            }
            return turn.emit({ type: "absorb", from: from.id, statuses: taken });
        }
        case "exposeSelf": {
            return addHeroStatus(turn, hero, "exposed", 1);
        }
    }
}

// ── Boss phase ──────────────────────────────────────────────────────────────

function aliveHeroes(state: GameState): HeroState[] {
    return state.order
        .map(
            (id) => state.heroes[id]
        )
        .filter(
            (h) => !h.fallen
        );
}

function bossHits(turn: Turn, hero: HeroState, base: number, cause: "boss" | "rider"): void {
    const extra = cause === "boss" && hero.exposed ? RULES.exposedDamage : 0;
    hurtHero(turn, hero, bossHitDamage(turn.state, base) + extra, cause);
    if (extra) {
        addHeroStatus(turn, hero, "exposed", -1);
    }
}

function bossActs(turn: Turn): void {
    const { state } = turn;
    const { action, disabled } = state.intent;
    const prey = action === "rend" ? preyOf(state) : null;
    const { charge, rend, roar } = bossActions(state);
    turn.emit({ type: "bossAct", action, prey });

    if (action === "charge") {
        for (const hero of aliveHeroes(state)) {
            bossHits(turn, hero, charge.damageAll, "boss");
        }
        for (const hero of aliveHeroes(state)) {
            addHeroStatus(turn, hero, "bleed", charge.bleedAll);
        }
        const weakest = aliveHeroes(state).sort(
            (a, b) => a.hp - b.hp
        )[0] ?? null;
        turn.emit({ type: "rider", action, hero: weakest?.id ?? null, disabled });
        if (!disabled && weakest) {
            bossHits(turn, weakest, charge.trample, "rider");
        }
    }

    if (action === "rend" && prey) {
        const hunted = state.heroes[prey];
        bossHits(turn, hunted, rend.damagePrey, "boss");
        addHeroStatus(turn, hunted, "bleed", rend.bleedPrey);
        for (const hero of aliveHeroes(state)) {
            if (hero !== hunted) {
                bossHits(turn, hero, rend.damageOthers, "boss");
            }
        }
        turn.emit({ type: "rider", action, hero: prey, disabled });
        if (!disabled && hunted.bleed > 0) {
            const healed = Math.min(hunted.bleed, state.boss.maxHp - state.boss.hp);
            state.boss.hp += healed;
            if (healed > 0) {
                turn.emit({ type: "bossHealed", amount: healed });
            }
        }
    }

    if (action === "roar") {
        for (const hero of aliveHeroes(state)) {
            bossHits(turn, hero, roar.damageAll, "boss");
        }
        for (const hero of aliveHeroes(state)) {
            addHeroStatus(turn, hero, "exposed", 1);
        }
        turn.emit({ type: "rider", action, hero: null, disabled });
        if (!disabled) {
            addBossStatus(turn, "fury", roar.frenzy);
        }
    }

    addBossStatus(turn, "stagger", -state.boss.stagger);
}

function resolveCard(turn: Turn, hero: HeroState, kind: CardKind): void {
    const n = CARD_NUMBERS;
    switch (kind) {
        case "narrowEscape": {
            return addHeroStatus(turn, hero, "focus", 1);
        }
        case "sureFooting": {
            return;
        }
        case "trip":
        case "shaken": {
            return addHeroStatus(turn, hero, "impaired", 1);
        }
        case "wall": {
            return hurtHero(turn, hero, n.wall, "fate");
        }
        case "hemorrhage": {
            return addHeroStatus(turn, hero, "bleed", hero.bleed);
        }
        case "crushed": {
            return hurtHero(turn, hero, n.crushed, "fate");
        }
        case "adrenaline": {
            return addHeroStatus(turn, hero, "regen", n.adrenalineRegen);
        }
        case "tornFang": {
            return addBossStatus(turn, "openings", n.tornFangOpenings);
        }
        case "tornArmor": {
            return addHeroStatus(turn, hero, "exposed", 1);
        }
        case "openArtery": {
            return addHeroStatus(turn, hero, "bleed", n.openArtery);
        }
        case "infected": {
            return hurtHero(turn, hero, Math.ceil(hero.bleed / 2), "fate");
        }
        case "steelNerves": {
            addHeroStatus(turn, hero, "impaired", -1);
            addHeroStatus(turn, hero, "exposed", -1);
            return addHeroStatus(turn, hero, "focus", 1);
        }
        case "panic": {
            addHeroStatus(turn, hero, "impaired", 1);
            return hurtHero(turn, hero, n.panicDamage, "fate");
        }
        case "heartpound": {
            addHeroStatus(turn, hero, "bleed", n.heartpoundBleed);
            return addHeroStatus(turn, hero, "focus", 1);
        }
        case "echo": {
            return hurtHero(turn, hero, n.echo, "fate");
        }
    }
}

function resolveFates(turn: Turn): void {
    const { state } = turn;
    const deck = state.decks[state.intent.action];
    for (const fate of [...state.fates]) {
        if (fate.card) {
            deck.discard.push(fate.card);
            const hero = state.heroes[fate.hero];
            if (!hero.fallen) {
                fate.revealed = true;
                turn.emit({ type: "fate", hero: fate.hero, kind: fate.card.kind });
                resolveCard(turn, hero, fate.card.kind);
            }
        }
        state.fates = state.fates.filter(
            (f) => f !== fate
        );
    }
}

/** Boss Bleed first, then each hero: Regeneration, then Bleed. */
function endOfRound(turn: Turn): void {
    const { state } = turn;
    if (state.boss.bleed > 0) {
        hurtBoss(turn, state.boss.bleed, null, false);
        addBossStatus(turn, "bleed", -Math.ceil(state.boss.bleed / 2));
    }
    if (state.boss.hp <= 0) {
        return;
    }
    for (const hero of aliveHeroes(state)) {
        if (hero.regen > 0) {
            healHero(turn, hero, hero.regen, null);
            addHeroStatus(turn, hero, "regen", -1);
        }
        if (hero.bleed > 0) {
            hurtHero(turn, hero, hero.bleed, "bleed");
        }
    }
}

function winHunt(turn: Turn): void {
    const { state } = turn;
    state.fates = [];
    if (state.hunt === 3) {
        state.phase = "victory";
        turn.emit({ type: "victory" });
    } else {
        state.phase = "upgrades";
        turn.emit({ type: "huntWon", hunt: state.hunt });
    }
}

/** Ends the fight when a side has fallen. Returns true when it did. */
function checkEnd(turn: Turn): boolean {
    if (turn.state.boss.hp <= 0) {
        winHunt(turn);
        return true;
    }
    if (aliveHeroes(turn.state).length === 0) {
        turn.state.phase = "defeat";
        turn.emit({ type: "defeat" });
        return true;
    }
    return false;
}

// ── Public entry points ─────────────────────────────────────────────────────

/** Returns null when the action is legal, otherwise a machine-readable reason. */
export function validate(state: GameState, action: Action): string | null {
    if (action.type === "nextHunt") {
        if (state.phase !== "upgrades") {
            return "wrongPhase";
        }
        const stage = state.hunt as 1 | 2;
        const heroes = new Set<HeroId>();
        for (const id of action.upgrades) {
            const upgrade = UPGRADE_BY_ID[id];
            if (!upgrade || upgrade.stage !== stage || heroes.has(upgrade.hero) || !state.order.includes(upgrade.hero)) {
                return "badUpgrade";
            }
            heroes.add(upgrade.hero);
        }
        if (heroes.size !== state.order.length) {
            return "chooseAll";
        }
        const sameParty = action.order.length === state.order.length && state.order.every(
            (h) => action.order.includes(h)
        );
        return sameParty ? null : "badOrder";
    }

    if (state.phase !== "heroes" && state.phase !== "bossReady") {
        return "wrongPhase";
    }

    if (action.type === "faceBoss") {
        return state.phase === "bossReady" ? null : "wrongPhase";
    }

    if (action.type === "treat") {
        if (state.treatedThisRound) {
            return "treatedAlready";
        }
        const hero = state.heroes[action.target];
        if (!hero || !state.order.includes(action.target)) {
            return "badTarget";
        }
        if (hero.fallen) {
            return state.supplies >= RULES.reviveCost ? null : "noSupplies";
        }
        if (state.supplies < 1) {
            return "noSupplies";
        }
        return negativeStatuses(hero).length > 0 ? null : "nothingToTreat";
    }

    const heroId = activeHeroId(state);
    if (!heroId) {
        return "wrongPhase";
    }
    const hero = state.heroes[heroId];
    const die = hero.dice.find(
        (d) => d.id === action.dieId
    );
    if (!die || die.state !== "ready") {
        return "badDie";
    }
    if (action.type === "discardDie") {
        return mustDiscard(hero) ? null : "wrongPhase";
    }

    if (mustDiscard(hero)) {
        return "discardFirst";
    }
    if (ABILITY_BY_ID[action.ability]?.hero !== heroId) {
        return "badAbility";
    }
    if (hero.usedAbilities.includes(action.ability)) {
        return "alreadyUsed";
    }
    const tiers = tiersOf(state, action.ability);
    const tier = tiers[tierIndexFor(tiers, die.value)]!;
    if (tier.target !== "none" && !(action.target && legalTargets(state, heroId, tier).includes(action.target))) {
        return "badTarget";
    }
    const removal = tier.effects.find(
        (e) => e.op === "removeCards"
    );
    if (removal?.op === "removeCards") {
        const available = new Set(discardedCards(state).map(
            (c) => c.card.uid
        ));
        const chosen = action.cards ?? [];
        if (new Set(chosen).size !== chosen.length || chosen.some(
            (uid) => !available.has(uid)
        )) {
            return "badCards";
        }
        if (chosen.length !== Math.min(removal.n, available.size)) {
            return "chooseCards";
        }
    }
    return null;
}

function useAbility(turn: Turn, action: Extract<Action, { type: "useAbility"; }>): void {
    const { state } = turn;
    const hero = state.heroes[activeHeroId(state)!];
    const die = hero.dice.find(
        (d) => d.id === action.dieId
    )!;
    const tiers = tiersOf(state, action.ability);
    const index = tierIndexFor(tiers, die.value);
    const target = tiers[index]!.target === "none" ? null : state.heroes[action.target!];

    die.state = "spent";
    hero.usedAbilities.push(action.ability);
    turn.emit({
        type: "ability", hero: hero.id, ability: action.ability, tier: index, dieId: die.id, target: target?.id ?? null,
    });
    const ctx: AbilityContext = { hero, die, target, status: action.status ?? null, cards: action.cards ?? [] };
    for (const effect of tiers[index]!.effects) {
        if (state.boss.hp <= 0) {
            break;
        }
        runEffect(turn, ctx, effect);
    }
}

export function apply(previous: GameState, action: Action): Step {
    const turn = new Turn(structuredClone(previous));
    perform(turn, action);
    return { state: turn.state, events: turn.events };
}

/** The state `apply` would return, without the events. Fast enough to look ahead over thousands of moves. */
export function outcome(previous: GameState, action: Action): GameState {
    const turn = new Turn(copy(previous), true);
    perform(turn, action);
    return turn.state;
}

/** A deep copy of plain JSON data; on a state this small it is much faster than structuredClone. */
function copy<T>(value: T): T {
    if (Array.isArray(value)) {
        return value.map(
            (item) => copy(item)
        ) as T;
    }
    if (typeof value !== "object" || value === null) {
        return value;
    }
    const result: Record<string, unknown> = {};
    for (const key in value) {
        result[key] = copy(value[key]);
    }
    return result as T;
}

function perform(turn: Turn, action: Action): void {
    const { state } = turn;
    const problem = validate(state, action);
    if (problem) {
        throw new Error(`illegal action: ${problem}`);
    }

    switch (action.type) {
        case "discardDie": {
            const hero = state.heroes[activeHeroId(state)!];
            hero.dice.find(
                (d) => d.id === action.dieId
            )!.state = "discarded";
            assignWeapons(hero);
            turn.emit({ type: "discardDie", hero: hero.id, dieId: action.dieId });
            break;
        }
        case "useAbility": {
            useAbility(turn, action);
            if (checkEnd(turn)) {
                break;
            }
            if (readyDice(state.heroes[activeHeroId(state)!]).length === 0) {
                advanceTurn(turn);
            }
            break;
        }
        case "treat": {
            const hero = state.heroes[action.target];
            const revived = hero.fallen;
            state.treatedThisRound = true;
            state.supplies -= revived ? RULES.reviveCost : 1;
            if (revived) {
                hero.fallen = false;
                hero.hp = RULES.reviveHealth;
                hero.dice = [];
            } else {
                hero.bleed = Math.max(0, hero.bleed - RULES.treatmentBleed);
                hero.impaired = false;
                hero.exposed = false;
            }
            turn.emit({ type: "treat", hero: hero.id, revived });
            break;
        }
        case "faceBoss": {
            bossActs(turn);
            resolveFates(turn);
            endOfRound(turn);
            if (!checkEnd(turn)) {
                startRound(turn);
            }
            break;
        }
        case "nextHunt": {
            state.upgrades.push(...action.upgrades);
            state.order = [...action.order];
            restBetweenHunts(state);
            startHunt(turn, (state.hunt + 1) as 2 | 3);
            break;
        }
    }
}

export interface Forecast {
    /** Net health after the known part of this round. */
    hp: number;
    bleed: number;
    falls: boolean;
}

/** Simulates the boss action and end-of-round effects, using only cards the player has already seen. */
export function forecast(previous: GameState): Record<HeroId, Forecast> {
    const state = structuredClone(previous);
    const turn = new Turn(state, true);
    for (const fate of state.fates) {
        if (!fate.revealed) {
            fate.card = null;
        }
    }
    bossActs(turn);
    resolveFates(turn);
    endOfRound(turn);
    const result = {} as Record<HeroId, Forecast>;
    for (const id of HERO_IDS) {
        const hero = state.heroes[id];
        result[id] = { hp: hero.hp, bleed: hero.bleed, falls: hero.fallen && !previous.heroes[id].fallen };
    }
    return result;
}

export interface AbilityPreview {
    tier: number;
    /** Total damage to the boss, including every bonus. */
    damage: number;
    /** True when nothing at all would change. */
    noEffect: boolean;
}

/** Runs an ability on a copy of the state. For targeted tiers the best legal target decides `noEffect`. */
export function previewAbility(previous: GameState, dieId: number, ability: AbilityId): AbilityPreview | null {
    const heroId = activeHeroId(previous);
    if (!heroId) {
        return null;
    }
    const die = previous.heroes[heroId].dice.find(
        (d) => d.id === dieId
    );
    if (!die) {
        return null;
    }
    const tiers = tiersOf(previous, ability);
    const index = tierIndexFor(tiers, die.value);
    const tier = tiers[index]!;
    const cards = discardedCards(previous).map(
        (c) => c.card.uid
    );
    const targets: (HeroId | undefined)[] = tier.target === "none" ? [undefined] : legalTargets(previous, heroId, tier);

    let damage = 0;
    let noEffect = true;
    for (const target of targets) {
        const state = structuredClone(previous);
        const before = structuredClone(state);
        useAbility(new Turn(state, true), { type: "useAbility", dieId, ability, target, cards });
        damage = Math.max(damage, before.boss.hp - state.boss.hp);
        for (const s of [before, state]) {
            const hero = s.heroes[heroId];
            hero.dice = [];
            hero.usedAbilities = [];
        }
        if (JSON.stringify(before) !== JSON.stringify(state)) {
            noEffect = false;
        }
    }
    return { tier: index, damage, noEffect };
}
