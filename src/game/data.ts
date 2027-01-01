import type { AbilityDef, AbilityId, BossActionId, CardKind, Difficulty, HeroId, PartySize, Tier, UpgradeDef, } from "./types";

/** Every balance number in the game lives in this file. */

export const HERO_IDS: HeroId[] = ["knight", "witch", "rogue", "cleric"];
export const BOSS_ACTIONS: BossActionId[] = ["charge", "rend", "roar"];

export const HERO_MAX_HP: Record<HeroId, number> = { knight: 46, witch: 34, rogue: 32, cleric: 36 };

export const RULES = {
    impairedPenalty: 4,
    exposedDamage: 3,
    openingDamage: 3,
    maxStaggerReduction: 6,
    /** "Staggered" as a condition means at least this much Stagger. */
    staggeredAt: 3,
    maxBurden: 4,
    bleedPerBurden: 3,
    swordDamage: 2,
    daggerBleed: 1,
    startingSupplies: 3,
    suppliesPerRest: 2,
    maxSupplies: 5,
    treatmentBleed: 5,
    reviveCost: 2,
    reviveHealth: 12,
    restHealShare: 0.5,
    restReviveShare: 0.4,
    enrageFury: 2,
    /** From this round on the boss gains 1 Fury every round. */
    escalationRound: 9,
};

export const HUNTS: Record<1 | 2 | 3, { bossHp: number; fury: number; }> = {
    1: { bossHp: 220, fury: 0 },
    2: { bossHp: 290, fury: 1 },
    3: { bossHp: 360, fury: 2 },
};

// ── Boss ───────────────────────────────────────────────────────────────────────

export const BOSS = {
    charge: { damageAll: 7, bleedAll: 2, trample: 6 },
    rend: { damagePrey: 15, bleedPrey: 4, damageOthers: 5 },
    roar: { damageAll: 5, frenzy: 2 },
};

/** Fewer heroes meet a beast that hits less hard. A hero who goes alone is also tougher, or the fight would be over in two rounds. */
export const PARTY_SCALE: Record<PartySize, { hits: number; heroHp: number; }> = {
    1: { hits: 0.5, heroHp: 2 },
    2: { hits: 0.7, heroHp: 1 },
    3: { hits: 0.9, heroHp: 1 },
    4: { hits: 1, heroHp: 1 },
};

/**
 * The health of the beast for every party, as a share of `HUNTS`. Measured, not derived: what a hero is worth depends
 * on who stands beside them. `pnpm balance fit` finds these numbers again after any other number has changed.
 */
export const PARTY_HEALTH: Record<string, number> = {
    "knight": 0.167, "witch": 0.135, "rogue": 0.191, "cleric": 0.09,
    "knight witch": 0.268, "knight rogue": 0.329, "knight cleric": 0.325,
    "witch rogue": 0.229, "witch cleric": 0.178, "rogue cleric": 0.255,
    "knight witch rogue": 0.451, "knight witch cleric": 0.597, "knight rogue cleric": 0.59, "witch rogue cleric": 0.344,
    "knight witch rogue cleric": 1,
};

/** The boss draws its next intent from this bag; the bag is refilled when empty. */
export const INTENT_BAG: BossActionId[] = ["charge", "rend", "charge", "roar", "rend"];

type DeckList = Partial<Record<CardKind, number>>;

export const BASE_DECKS: Record<BossActionId, DeckList> = {
    charge: { narrowEscape: 1, sureFooting: 1, trip: 2, wall: 2, hemorrhage: 2, crushed: 2 },
    rend: { adrenaline: 1, tornFang: 1, tornArmor: 2, openArtery: 2, infected: 2 },
    roar: { steelNerves: 1, heartpound: 1, shaken: 2, panic: 2, echo: 2 },
};

// ── Difficulty ──────────────────────────────────────────────────────────────────

/** The health of the beast, compared with the standard difficulty. */
export const DIFFICULTY_HEALTH: Record<Difficulty, number> = { accessible: 0.9, standard: 1, severe: 1.1 };

/** Besides health, difficulty changes the composition of the decks and nothing else. */
export const DIFFICULTY_CHANGES: Record<Difficulty, Record<BossActionId, DeckList>> = {
    accessible: {
        charge: { narrowEscape: 2, crushed: 1 },
        rend: { adrenaline: 2, infected: 1 },
        roar: { steelNerves: 2, panic: 1 },
    },
    standard: { charge: {}, rend: {}, roar: {} },
    severe: {
        charge: { narrowEscape: 0, crushed: 3 },
        rend: { adrenaline: 0, openArtery: 3 },
        roar: { steelNerves: 0, panic: 3 },
    },
};

// ── Cards ──────────────────────────────────────────────────────────────────────

/** Added to each deck when the boss becomes enraged. */
export const ENRAGE_CARDS: Record<BossActionId, CardKind> = {
    charge: "crushed", rend: "openArtery", roar: "panic",
};

export const CARD_KINDS: CardKind[] = [
    "narrowEscape", "sureFooting", "trip", "wall", "hemorrhage", "crushed",
    "adrenaline", "tornFang", "tornArmor", "openArtery", "infected",
    "steelNerves", "shaken", "panic", "heartpound", "echo",
];

export const CARD_TONE: Record<CardKind, "good" | "neutral" | "bad"> = {
    narrowEscape: "good", sureFooting: "neutral", trip: "bad", wall: "bad", hemorrhage: "bad", crushed: "bad",
    adrenaline: "good", tornFang: "good", tornArmor: "bad", openArtery: "bad", infected: "bad",
    steelNerves: "good", shaken: "bad", panic: "bad", heartpound: "neutral", echo: "bad",
};

export const CARD_NUMBERS = {
    wall: 3, crushed: 6, adrenalineRegen: 3, tornFangOpenings: 2, openArtery: 3, panicDamage: 3, heartpoundBleed: 2, echo: 5,
};

const tier = (min: number, max: number, effects: Tier["effects"], target: Tier["target"] = "none"): Tier => ({ min, max, target, effects });

// ── Abilities ───────────────────────────────────────────────────────────────

export const ABILITIES: AbilityDef[] = [
    // ── Knight: decides which consequences remain possible ─────────────────
    {
        id: "shieldBash", hero: "knight", pose: "attack",
        tiers: [
            tier(1, 6, [{ op: "damage", n: 2 }, { op: "stagger", n: 3 }]),
            tier(7, 12, [{ op: "damage", n: 7 }, { op: "stagger", n: 1 }]),
        ],
    },
    {
        id: "battleExperience", hero: "knight", pose: "cast",
        tiers: [
            tier(1, 6, [{ op: "removeCards", n: 1 }, { op: "focus", who: "self" }]),
            tier(7, 12, [{ op: "removeCards", n: 2 }, { op: "damage", n: 4 }]),
        ],
    },
    {
        id: "disarm", hero: "knight", pose: "attack",
        tiers: [
            tier(1, 6, [{ op: "disable" }, { op: "stagger", n: 3 }, { op: "exposeSelf" }]),
            tier(7, 12, [{ op: "damage", n: 3 }, { op: "disable" }]),
        ],
    },
    {
        id: "crushingBlow", hero: "knight", pose: "attack",
        tiers: [
            tier(1, 6, [{ op: "damage", n: 0, per: "stagger", x: 3 }, { op: "consumeStagger" }]),
            tier(7, 12, [{ op: "damage", n: 8, when: "staggered", bonus: 5 }]),
        ],
    },
    {
        id: "holdFast", hero: "knight", pose: "cast",
        tiers: [
            tier(1, 6, [{ op: "loseHealth", n: 4 }, { op: "regen", who: "others", n: 2 }]),
            tier(7, 12, [{ op: "cleanseSelf", bleed: 0, conditions: true }, { op: "regen", who: "self", n: 4 }]),
        ],
    },

    // ── Witch: decides when consequences become advantageous ───────────────
    {
        id: "bloodletting", hero: "witch", pose: "attack",
        tiers: [
            tier(1, 4, [{ op: "damage", n: 8 }, { op: "selfBleed", n: 5 }]),
            tier(5, 8, [{ op: "damage", n: 8 }, { op: "selfBleed", n: 3 }]),
            tier(9, 12, [{ op: "damage", n: 10 }, { op: "selfBleed", n: 1 }]),
        ],
    },
    {
        id: "transfusion", hero: "witch", pose: "cast",
        tiers: [
            tier(1, 6, [{ op: "transferBleed", part: "half" }, { op: "regen", who: "self", n: 3 }]),
            tier(7, 12, [{ op: "transferBleed", part: "all" }]),
        ],
    },
    {
        id: "divination", hero: "witch", pose: "cast",
        tiers: [
            tier(1, 6, [{ op: "loseHealth", n: 3 }, { op: "reveal", who: "all" }]),
            tier(7, 12, [{ op: "reveal", who: "target" }, { op: "focus", who: "target" }, { op: "heal", who: "target", n: 4 }], "hero"),
        ],
    },
    {
        id: "crimsonRite", hero: "witch", pose: "cast",
        tiers: [
            tier(1, 6, [{ op: "damage", n: 2, per: "ownBleed", x: 1, max: 16 }]),
            tier(7, 12, [{ op: "heal", who: "target", n: 3, per: "ownBleed", x: 1, max: 12 }], "ally"),
        ],
    },
    {
        id: "coagulation", hero: "witch", pose: "cast",
        tiers: [
            tier(1, 6, [{ op: "cleanseSelf", bleed: 4, conditions: false }, { op: "heal", who: "self", n: 7 }]),
            tier(7, 12, [{ op: "cleanseSelf", bleed: "all", conditions: true }, { op: "heal", who: "self", n: 3 }]),
        ],
    },

    // ── Rogue: decides who benefits from circumstances ─────────────────────
    {
        id: "expose", hero: "rogue", pose: "attack",
        tiers: [
            tier(1, 6, [{ op: "openings", n: 4 }]),
            tier(7, 12, [{ op: "damage", n: 4 }, { op: "openings", n: 2 }]),
        ],
    },
    {
        id: "twistTheKnife", hero: "rogue", pose: "attack",
        tiers: [
            tier(1, 6, [{ op: "damage", n: 2, per: "afflictions", x: 3 }]),
            tier(7, 12, [{ op: "damage", n: 4, per: "bossBleed", x: 1, max: 16 }]),
        ],
    },
    {
        id: "offHandStrike", hero: "rogue", pose: "attack",
        tiers: [
            tier(1, 4, [{ op: "damage", n: 10 }]),
            tier(5, 8, [{ op: "damage", n: 6 }, { op: "bossBleed", n: 2 }]),
            tier(9, 12, [{ op: "damage", n: 5 }, { op: "focus", who: "self" }]),
        ],
    },
    {
        id: "execution", hero: "rogue", pose: "attack",
        tiers: [
            tier(1, 6, [{ op: "damage", n: 5, when: "staggered", bonus: 9 }, { op: "consumeStagger" }]),
            tier(7, 12, [{ op: "damage", n: 8, when: "bossBelowHalf", bonus: 5 }]),
        ],
    },
    {
        id: "calculatedApproach", hero: "rogue", pose: "cast",
        tiers: [
            tier(1, 6, [{ op: "focus", who: "self" }, { op: "poised", n: 7 }]),
            tier(7, 12, [{ op: "damage", n: 3, per: "hitsThisRound", x: 2, max: 13 }]),
        ],
    },

    // ── Cleric: decides who suffers consequences ───────────────────────────
    {
        id: "undertow", hero: "cleric", pose: "cast",
        tiers: [
            tier(1, 6, [{ op: "absorb", mode: "all" }, { op: "regen", who: "self", n: 2 }], "ally"),
            tier(7, 12, [{ op: "absorb", mode: "one" }, { op: "heal", who: "target", n: 3 }], "ally"),
        ],
    },
    {
        id: "restoringTide", hero: "cleric", pose: "cast",
        tiers: [
            tier(1, 4, [{ op: "loseHealth", n: 2 }, { op: "heal", who: "target", n: 10 }], "ally"),
            tier(5, 8, [{ op: "heal", who: "target", n: 8 }], "hero"),
            tier(9, 12, [{ op: "heal", who: "all", n: 3 }]),
        ],
    },
    {
        id: "benediction", hero: "cleric", pose: "cast",
        tiers: [
            tier(1, 6, [{ op: "regen", who: "target", n: 4 }], "hero"),
            tier(7, 12, [{ op: "regen", who: "all", n: 2 }]),
        ],
    },
    {
        id: "crushingDepths", hero: "cleric", pose: "attack",
        tiers: [
            tier(1, 6, [{ op: "damage", n: 4, per: "burden", x: 2 }]),
            tier(7, 12, [{ op: "damage", n: 8 }]),
        ],
    },
    {
        id: "absolution", hero: "cleric", pose: "cast",
        tiers: [
            tier(1, 6, [{ op: "cleanseSelf", bleed: "all", conditions: true, healPerBurden: 2 }]),
            tier(7, 12, [{ op: "cleanseSelf", bleed: "half", conditions: false }, { op: "heal", who: "others", n: 3 }]),
        ],
    },
];

export const ABILITY_BY_ID = Object.fromEntries(ABILITIES.map(
    (a) => [a.id, a]
)) as Record<AbilityId, AbilityDef>;

// ── Upgrades ──────────────────────────────────────────────────────────────────

/** Each upgrade replaces the tiers of one ability: ranges shift, so one style gets easier and another rarer. */
export const UPGRADES: UpgradeDef[] = [
    // Knight — Veteran / Breaker
    {
        id: "knight-0-1", hero: "knight", spec: 0, stage: 1, ability: "battleExperience",
        tiers: [
            tier(1, 4, [{ op: "removeCards", n: 1 }, { op: "focus", who: "self" }]),
            tier(5, 12, [{ op: "removeCards", n: 2 }, { op: "damage", n: 6 }]),
        ],
    },
    {
        id: "knight-1-1", hero: "knight", spec: 1, stage: 1, ability: "shieldBash",
        tiers: [
            tier(1, 8, [{ op: "damage", n: 3 }, { op: "stagger", n: 4 }]),
            tier(9, 12, [{ op: "damage", n: 9 }, { op: "stagger", n: 2 }]),
        ],
    },
    {
        id: "knight-0-2", hero: "knight", spec: 0, stage: 2, ability: "holdFast",
        tiers: [
            tier(1, 8, [{ op: "loseHealth", n: 3 }, { op: "regen", who: "others", n: 3 }]),
            tier(9, 12, [{ op: "cleanseSelf", bleed: 5, conditions: true }, { op: "regen", who: "self", n: 5 }]),
        ],
    },
    {
        id: "knight-1-2", hero: "knight", spec: 1, stage: 2, ability: "crushingBlow",
        tiers: [
            tier(1, 4, [{ op: "damage", n: 2, per: "stagger", x: 4 }, { op: "consumeStagger" }]),
            tier(5, 12, [{ op: "damage", n: 8, when: "staggered", bonus: 7 }]),
        ],
    },

    // Witch — Hemomancer / Seer
    {
        id: "witch-0-1", hero: "witch", spec: 0, stage: 1, ability: "transfusion",
        tiers: [
            tier(1, 4, [{ op: "transferBleed", part: "half" }, { op: "regen", who: "self", n: 3 }]),
            tier(5, 12, [{ op: "transferBleed", part: "all" }]),
        ],
    },
    {
        id: "witch-1-1", hero: "witch", spec: 1, stage: 1, ability: "transfusion",
        tiers: [
            tier(1, 8, [{ op: "transferBleed", part: "half" }, { op: "regen", who: "self", n: 4 }]),
            tier(9, 12, [{ op: "transferBleed", part: "all" }]),
        ],
    },
    {
        id: "witch-0-2", hero: "witch", spec: 0, stage: 2, ability: "bloodletting",
        tiers: [
            tier(1, 6, [{ op: "damage", n: 11 }, { op: "selfBleed", n: 7 }]),
            tier(7, 12, [{ op: "damage", n: 11 }, { op: "selfBleed", n: 2 }]),
        ],
    },
    {
        id: "witch-1-2", hero: "witch", spec: 1, stage: 2, ability: "divination",
        tiers: [
            tier(1, 4, [{ op: "reveal", who: "all" }, { op: "regen", who: "self", n: 2 }]),
            tier(5, 12, [{ op: "reveal", who: "all" }, { op: "focus", who: "target" }], "hero"),
        ],
    },

    // Rogue — Assassin / Opportunist
    {
        id: "rogue-0-1", hero: "rogue", spec: 0, stage: 1, ability: "expose",
        tiers: [
            tier(1, 4, [{ op: "openings", n: 5 }]),
            tier(5, 12, [{ op: "damage", n: 5 }, { op: "openings", n: 3 }]),
        ],
    },
    {
        id: "rogue-1-1", hero: "rogue", spec: 1, stage: 1, ability: "twistTheKnife",
        tiers: [
            tier(1, 8, [{ op: "damage", n: 3, per: "afflictions", x: 4 }]),
            tier(9, 12, [{ op: "damage", n: 6, per: "bossBleed", x: 1, max: 22 }]),
        ],
    },
    {
        id: "rogue-0-2", hero: "rogue", spec: 0, stage: 2, ability: "execution",
        tiers: [
            tier(1, 4, [{ op: "damage", n: 6, when: "staggered", bonus: 12 }, { op: "consumeStagger" }]),
            tier(5, 12, [{ op: "damage", n: 9, when: "bossBelowHalf", bonus: 7 }]),
        ],
    },
    {
        id: "rogue-1-2", hero: "rogue", spec: 1, stage: 2, ability: "calculatedApproach",
        tiers: [
            tier(1, 4, [{ op: "focus", who: "self" }, { op: "poised", n: 9 }]),
            tier(5, 12, [{ op: "damage", n: 4, per: "hitsThisRound", x: 3, max: 19 }]),
        ],
    },

    // Cleric — Martyr / Tidekeeper
    {
        id: "cleric-0-1", hero: "cleric", spec: 0, stage: 1, ability: "undertow",
        tiers: [
            tier(1, 8, [{ op: "absorb", mode: "all" }, { op: "regen", who: "self", n: 3 }], "ally"),
            tier(9, 12, [{ op: "absorb", mode: "one" }, { op: "heal", who: "target", n: 5 }], "ally"),
        ],
    },
    {
        id: "cleric-1-1", hero: "cleric", spec: 1, stage: 1, ability: "restoringTide",
        tiers: [
            tier(1, 4, [{ op: "loseHealth", n: 2 }, { op: "heal", who: "target", n: 12 }], "ally"),
            tier(5, 12, [{ op: "heal", who: "all", n: 4 }]),
        ],
    },
    {
        id: "cleric-0-2", hero: "cleric", spec: 0, stage: 2, ability: "crushingDepths",
        tiers: [
            tier(1, 8, [{ op: "damage", n: 5, per: "burden", x: 3 }]),
            tier(9, 12, [{ op: "damage", n: 11 }]),
        ],
    },
    {
        id: "cleric-1-2", hero: "cleric", spec: 1, stage: 2, ability: "absolution",
        tiers: [
            tier(1, 4, [{ op: "cleanseSelf", bleed: "all", conditions: true, healPerBurden: 3 }]),
            tier(5, 12, [{ op: "cleanseSelf", bleed: "half", conditions: true }, { op: "heal", who: "others", n: 4 }]),
        ],
    },
];

export const UPGRADE_BY_ID = Object.fromEntries(UPGRADES.map(
    (u) => [u.id, u]
)) as Record<string, UpgradeDef>;
