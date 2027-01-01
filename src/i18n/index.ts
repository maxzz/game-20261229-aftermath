import { bossActions, bossHitDamage } from "../game/rules";
import type { BossActionId, GameState, Tier } from "../game/types";
import { en } from "./en";
import { ru } from "./ru";
import type { ErrorKey, StatusId, Strings, UiKey } from "./strings";

// ── Language ──────────────────────────────────────────────────────────────────

export type Lang = "en" | "ru";
const TABLES: Record<Lang, Strings> = { en, ru };

let current: Lang = "en";

export function setLang(lang: Lang): void {
    current = lang;
    if (typeof document !== "undefined") {
        document.documentElement.lang = lang;
    }
}
export const getLang = (): Lang => current;

// ── Strings ──────────────────────────────────────────────────────────────────

/** The active string table. */
export const S = (): Strings => TABLES[current];

/** A UI string with `{name}` placeholders filled in. */
export function ui(key: UiKey, params: Record<string, string | number> = {}): string {
    return S().ui[key].replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? ""));
}

export function errorText(code: string): string {
    return S().errors[code as ErrorKey] ?? code;
}

// ── Descriptions ─────────────────────────────────────────────────────────────

export function describeTier(tier: Tier): string {
    return tier.effects.map(
        (e) => S().effect(e)
    ).join(" ");
}

export interface StatusMention {
    id: StatusId;
    start: number;
    end: number;
}

/** Every status named in a text of the active language, as whole words, in reading order. */
export function findStatuses(text: string): StatusMention[] {
    const ids = new Map<string, StatusId>();
    for (const [id, { name, forms = [] }] of Object.entries(S().statuses)) {
        for (const word of [name, ...forms]) {
            ids.set(word, id as StatusId);
        }
    }
    // \b only knows Latin letters, so the word edges are spelled out.
    const pattern = new RegExp(`(?<!\\p{L})(?:${[...ids.keys()].join("|")})(?!\\p{L})`, "gu");
    return [...text.matchAll(pattern)].map(
        (match) => ({ id: ids.get(match[0])!, start: match.index, end: match.index + match[0].length })
    );
}

export const rangeText = (tier: Tier): string => `${tier.min}–${tier.max}`;

/** Boss action text with the real numbers: for this party, after Fury and Stagger. */
export function describeIntent(state: GameState, action: BossActionId): { main: string; rider: string; } {
    const hit = (base: number) => bossHitDamage(state, base);
    const { charge, rend, roar } = bossActions(state);

    const numbers = {
        charge: { all: hit(charge.damageAll), bleed: charge.bleedAll, trample: hit(charge.trample) },
        rend: { prey: hit(rend.damagePrey), bleed: rend.bleedPrey, others: hit(rend.damageOthers) },
        roar: { all: hit(roar.damageAll), frenzy: roar.frenzy },
    }[action] as Record<string, number>;

    return { main: S().actionText[action](numbers), rider: S().riderText[action](numbers) };
}
