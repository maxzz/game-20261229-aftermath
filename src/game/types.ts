/** Shared types for the combat rules. This folder never imports PixiJS, GSAP or the DOM. */

export type HeroId = "knight" | "witch" | "rogue" | "cleric";
export type NegativeStatus = "bleed" | "impaired" | "exposed";
export type BossActionId = "charge" | "rend" | "roar";
export type Difficulty = "accessible" | "standard" | "severe";
/** How many heroes take part in a run. */
export type PartySize = 1 | 2 | 3 | 4;

export type AbilityId =
    | "shieldBash" | "battleExperience" | "disarm" | "crushingBlow" | "holdFast"
    | "bloodletting" | "transfusion" | "divination" | "crimsonRite" | "coagulation"
    | "expose" | "twistTheKnife" | "offHandStrike" | "execution" | "calculatedApproach"
    | "undertow" | "restoringTide" | "benediction" | "crushingDepths" | "absolution";

export type CardKind =
    | "narrowEscape" | "sureFooting" | "trip" | "wall" | "hemorrhage" | "crushed"
    | "adrenaline" | "tornFang" | "tornArmor" | "openArtery" | "infected"
    | "steelNerves" | "shaken" | "panic" | "heartpound" | "echo";

/** What a scaling damage or healing effect counts. */
export type ScaleSource =
    | "stagger" | "ownBleed" | "burden" | "bossBleed" | "afflictions" | "hitsThisRound";

/** Conditions that add a fixed bonus to damage. */
export type DamageCondition = "staggered" | "bossBelowHalf";

/**
 * One atomic instruction of an ability tier. Both the rules engine and the text
 * generator read these, so a description can never disagree with the behaviour.
 */
export type Effect =
    | { op: "damage"; n: number; per?: ScaleSource; x?: number; max?: number; when?: DamageCondition; bonus?: number; }
    | { op: "stagger"; n: number; }
    | { op: "consumeStagger"; }
    | { op: "openings"; n: number; }
    | { op: "bossBleed"; n: number; }
    | { op: "disable"; }
    | { op: "removeCards"; n: number; }
    | { op: "reveal"; who: "all" | "target"; }
    | { op: "selfBleed"; n: number; }
    | { op: "loseHealth"; n: number; }
    | { op: "heal"; who: "self" | "target" | "all" | "others"; n: number; per?: ScaleSource; x?: number; max?: number; }
    | { op: "regen"; who: "self" | "target" | "all" | "others"; n: number; }
    | { op: "focus"; who: "self" | "target"; }
    | { op: "poised"; n: number; }
    | { op: "transferBleed"; part: "half" | "all"; }
    | { op: "cleanseSelf"; bleed: number | "half" | "all"; conditions: boolean; healPerBurden?: number; }
    | { op: "absorb"; mode: "all" | "one"; }
    | { op: "exposeSelf"; };

export type TargetKind = "none" | "ally" | "hero";

export interface Tier {
    min: number;
    max: number;
    target: TargetKind;
    effects: Effect[];
}

export interface AbilityDef {
    id: AbilityId;
    hero: HeroId;
    /** Which sprite animation the hero plays. */
    pose: "attack" | "cast";
    tiers: Tier[];
}

export interface UpgradeDef {
    id: string;
    hero: HeroId;
    /** 0 = first specialization of the hero, 1 = second. */
    spec: 0 | 1;
    /** Offered after hunt 1 or after hunt 2. */
    stage: 1 | 2;
    ability: AbilityId;
    tiers: Tier[];
}

export interface Die {
    id: number;
    value: number;
    /** Value before Impaired reduced it. */
    rolled: number;
    /** Rogue only: which weapon this die represents. */
    weapon: "sword" | "dagger" | null;
    state: "ready" | "spent" | "discarded";
}

export interface HeroState {
    id: HeroId;
    hp: number;
    maxHp: number;
    bleed: number;
    regen: number;
    impaired: boolean;
    exposed: boolean;
    focus: boolean;
    poised: number;
    fallen: boolean;
    dice: Die[];
    usedAbilities: AbilityId[];
    damageDealt: number;
    healingDone: number;
}

export interface Card {
    uid: number;
    kind: CardKind;
}

export interface Deck {
    draw: Card[];
    discard: Card[];
    removed: Card[];
}

export interface Fate {
    hero: HeroId;
    card: Card | null;
    revealed: boolean;
}

export interface BossState {
    hp: number;
    maxHp: number;
    bleed: number;
    stagger: number;
    openings: number;
    fury: number;
    enraged: boolean;
}

export type Phase = "heroes" | "bossReady" | "upgrades" | "victory" | "defeat";

export interface GameState {
    version: 1;
    rng: number;
    nextUid: number;
    difficulty: Difficulty;
    hunt: 1 | 2 | 3;
    round: number;
    totalRounds: number;
    phase: Phase;
    /** The heroes taking part in this run, in acting order. */
    order: HeroId[];
    turn: number;
    /** All four heroes. One who stayed behind is here too, untouched, but not in `order`. */
    heroes: Record<HeroId, HeroState>;
    boss: BossState;
    decks: Record<BossActionId, Deck>;
    bag: BossActionId[];
    intent: { action: BossActionId; disabled: boolean; };
    fates: Fate[];
    hitsThisRound: number;
    supplies: number;
    treatedThisRound: boolean;
    upgrades: string[];
}

export type Action =
    | { type: "discardDie"; dieId: number; }
    | { type: "useAbility"; dieId: number; ability: AbilityId; target?: HeroId; status?: NegativeStatus; cards?: number[]; }
    | { type: "treat"; target: HeroId; }
    | { type: "faceBoss"; }
    | { type: "nextHunt"; upgrades: string[]; order: HeroId[]; };

/** Something the scene may animate. `state` is the full game state right after it happened. */
export type GameEventBody =
    | { type: "huntStart"; hunt: number; }
    | { type: "roundStart"; round: number; }
    | { type: "enrage"; }
    | { type: "reshuffle"; deck: BossActionId; }
    | { type: "intent"; action: BossActionId; }
    | { type: "dealFates"; }
    | { type: "roll"; }
    | { type: "heroTurn"; hero: HeroId; }
    | { type: "discardDie"; hero: HeroId; dieId: number; }
    | { type: "ability"; hero: HeroId; ability: AbilityId; tier: number; dieId: number; target: HeroId | null; }
    | { type: "bossDamaged"; amount: number; by: HeroId | "bleed"; opening: boolean; }
    | { type: "bossHealed"; amount: number; }
    | { type: "bossStatus"; status: "bleed" | "stagger" | "openings" | "fury"; delta: number; }
    | { type: "transferBleed"; hero: HeroId; amount: number; }
    | { type: "disable"; }
    | { type: "removeCard"; kind: CardKind; }
    | { type: "reveal"; heroes: HeroId[]; }
    | { type: "heroDamaged"; hero: HeroId; amount: number; cause: "boss" | "rider" | "fate" | "bleed" | "cost"; }
    | { type: "heroHealed"; hero: HeroId; amount: number; }
    | { type: "heroStatus"; hero: HeroId; status: NegativeStatus | "regen" | "focus" | "poised"; delta: number; }
    | { type: "absorb"; from: HeroId; statuses: NegativeStatus[]; }
    | { type: "treat"; hero: HeroId; revived: boolean; }
    | { type: "bossAct"; action: BossActionId; prey: HeroId | null; }
    | { type: "rider"; action: BossActionId; hero: HeroId | null; disabled: boolean; }
    | { type: "fate"; hero: HeroId; kind: CardKind; }
    | { type: "fallen"; hero: HeroId; }
    | { type: "huntWon"; hunt: number; }
    | { type: "victory"; }
    | { type: "defeat"; };

export type GameEvent = GameEventBody & { state: GameState; };
