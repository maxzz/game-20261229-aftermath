import type { AbilityId, BossActionId, CardKind, Effect, HeroId } from "../game/types";

export type StatusId =
    | "bleed" | "regen" | "impaired" | "exposed" | "focus" | "poised" | "burden"
    | "stagger" | "openings" | "fury" | "disabled";

export type UiKey =
    | "newRun" | "continueRun" | "rotate" | "loading" | "difficulty" | "order" | "orderHint" | "partyHint" | "needHero" | "beastFits" | "aloneHint"
    | "accessible" | "standard" | "severe" | "accessibleHint" | "standardHint" | "severeHint"
    | "hunt" | "round" | "intent" | "followThrough" | "disabled" | "decks" | "supplies" | "help" | "menu" | "sound"
    | "language" | "speed" | "faceBoss" | "faceBossHint" | "chooseDie" | "chooseAbility" | "chooseTarget" | "chooseTreat"
    | "chooseStatus" | "chooseCards" | "discardDie" | "cancel" | "confirm" | "close" | "noEffect" | "used"
    | "draw" | "discard" | "removed" | "deckNote" | "dealtNote" | "empty" | "unknownCard" | "sword" | "dagger" | "prey"
    | "campTitle" | "campText" | "campRest" | "before" | "after" | "nextHunt" | "chooseCubes"
    | "victory" | "victoryText" | "defeat" | "defeatText" | "damageDone" | "healingDone" | "again" | "toMenu"
    | "restart" | "resume" | "enraged" | "fallen" | "you";

export type ErrorKey =
    | "wrongPhase" | "badDie" | "discardFirst" | "badAbility" | "alreadyUsed" | "badTarget" | "badCards" | "chooseCards"
    | "treatedAlready" | "noSupplies" | "nothingToTreat" | "badUpgrade" | "chooseAll" | "badOrder";

type Numbers = Record<string, number>;

export interface Strings {
    title: string;
    subtitle: string;
    ui: Record<UiKey, string>;
    errors: Record<ErrorKey, string>;
    heroes: Record<HeroId, { name: string; role: string; passive: string; }>;
    specs: Record<HeroId, [string, string]>;
    abilities: Record<AbilityId, string>;
    /** `forms` lists inflected spellings of the name that appear in descriptions. */
    statuses: Record<StatusId, { name: string; text: string; forms?: string[]; }>;
    bossName: string;
    actions: Record<BossActionId, { name: string; rider: string; }>;
    actionText: Record<BossActionId, (n: Numbers) => string>;
    riderText: Record<BossActionId, (n: Numbers) => string>;
    cards: Record<CardKind, { name: string; text: string; }>;
    effect(effect: Effect): string;
    help: { title: string; text: string; }[];
}
