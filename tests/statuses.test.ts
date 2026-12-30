/** Status names are found in descriptions of both languages, including inflected Russian forms. */

import { afterEach, describe, expect, it } from "vitest";
import { ABILITIES, UPGRADES } from "../src/game/data";
import { describeTier, findStatuses, S, setLang, type Lang } from "../src/i18n";

const found = (text: string) => findStatuses(text).map(
    ({ id, start, end }) => [id, text.slice(start, end)]
);

describe("findStatuses", () => {
    afterEach(() => setLang("en"));

    it("finds every whole-word mention in order", () => {
        expect(found("Gain 2 Bleed and Focus. Bleed.")).toEqual([["bleed", "Bleed"], ["focus", "Focus"], ["bleed", "Bleed"]]);
        expect(found("Bleeding, Unfocused, bleed")).toEqual([]);
    });

    it("finds inflected Russian names", () => {
        setLang("ru");
        expect(found("3 Кровотечения, при Ошеломлении от 3, снятого Бремени"))
            .toEqual([["bleed", "Кровотечения"], ["stagger", "Ошеломлении"], ["burden", "Бремени"]]);
    });

    it.each<Lang>(["en", "ru"])("misses no form used by ability texts: %s", (lang) => {
        setLang(lang);
        const stems = Object.values(S().statuses).map(
            ({ name }) => name.slice(0, -1)
        );
        const word = new RegExp(`(?<!\\p{L})(?:${stems.join("|")})\\p{L}*`, "gu");
        for (const tier of [...ABILITIES, ...UPGRADES].flatMap(
            (source) => source.tiers
        )) {
            const text = describeTier(tier);
            const expected = [...text.matchAll(word)].map(
                (match) => match[0]
            );
            expect(found(text).map(
                ([, name]) => name
            ), text).toEqual(expected);
        }
    });
});
