/** Ability cards: used in the command panel, on the hero sheet and in the camp. */

import { CanvasTextMetrics, Container, Graphics, Rectangle, Sprite, type Text } from "pixi.js";
import { UPGRADE_BY_ID } from "../game/data";
import { tierIndexFor, tiersOf, type AbilityPreview } from "../game/rules";
import type { AbilityId, GameState, HeroId, Tier } from "../game/types";
import { describeTier, findStatuses, rangeText, S, ui } from "../i18n";
import { art } from "./assets";
import { COLORS, fitWidth, HERO_COLORS, label, mixColor } from "./theme";
import { plate, type Tooltip } from "./widgets";

/** The largest text size between `max` and `min` that fits the box. */
export function fitText(text: string, width: number, height: number, max: number, min: number, color: number): Text {
    for (let size = max; ; size--) {
        const candidate = label(text, size, { width, color });
        if (candidate.height <= height || size <= min) {
            return candidate;
        }
        candidate.destroy();
    }
}

/** Underlines every status named in a placed, unscaled, left-aligned text and explains it on mouse hover. */
function statusMarks(text: Text, color: number, tooltip: Tooltip): Container {
    const marks = new Container();
    marks.position.copyFrom(text.position);
    const { lines, lineHeight, fontProperties } = CanvasTextMetrics.measureText(text.text, text.style);
    const widthOf = (part: string) => part ? CanvasTextMetrics.measureText(part, text.style, undefined, false).width : 0;
    const baseline = fontProperties.ascent + Math.max(0, (lineHeight - fontProperties.fontSize) / 2);
    // Status names are single words, so wrapping never splits one between lines.
    lines.forEach(
        (line, row) => {
            for (const { id, start, end } of findStatuses(line)) {
                const x = widthOf(line.slice(0, start));
                const width = widthOf(line.slice(0, end)) - x;
                const height = Math.max(lineHeight, baseline + 3.5);
                // The invisible box makes the bounds cover the word, so the tooltip opens beside it and not on top.
                const mark = new Graphics().rect(0, 0, width, height).fill({ color, alpha: 0 })
                    .rect(0, baseline + 2, width, 1.5).fill(color);
                mark.position.set(x, row * lineHeight);
                mark.hitArea = new Rectangle(0, 0, width, height);
                mark.cursor = "help";
                tooltip.bind(mark, () => {
                    const status = S().statuses[id];
                    return { title: status.name, text: status.text };
                }, true);
                marks.addChild(mark);
            }
        }
    );
    return marks;
}

/** Rows "1–6  effect text", with the row matching the chosen die highlighted. */
export function tierRows(
    tiers: Tier[], width: number, height: number, active: number | null, maxSize: number, tooltip?: Tooltip,
): Container {
    const rows = new Container();
    const gap = 5;
    const rowHeight = (height - gap * (tiers.length - 1)) / tiers.length;
    const rangeWidth = Math.max(46, maxSize * 2.9);
    tiers.forEach(
        (tier, index) => {
            const row = new Container();
            row.y = index * (rowHeight + gap);
            const lit = active === index;
            const dim = active !== null && !lit;
            row.addChild(new Graphics().rect(0, 0, width, rowHeight).fill({ color: lit ? COLORS.gold : 0x000000, alpha: lit ? 0.2 : 0.25 }));
            if (lit) {
                row.addChild(new Graphics().rect(0, 0, 4, rowHeight).fill(COLORS.gold));
            }
            const range = label(rangeText(tier), maxSize + 1, { weight: "800", color: lit ? COLORS.gold : COLORS.steel });
            fitWidth(range, rangeWidth - 10);
            range.anchor.set(0, 0.5);
            range.position.set(9, rowHeight / 2);
            const text = fitText(describeTier(tier), width - rangeWidth - 8, rowHeight - 4, maxSize, 11, COLORS.parchment);
            text.position.set(rangeWidth, (rowHeight - text.height) / 2);
            row.addChild(range, text);
            if (tooltip) {
                row.addChild(statusMarks(text, COLORS.parchment, tooltip));
            }
            row.alpha = dim ? 0.42 : 1;
            rows.addChild(row);
        }
    );
    return rows;
}

interface AbilityCardOptions {
    state: GameState;
    hero: HeroId;
    ability: AbilityId;
    width: number;
    height: number;
    /** Value of the selected die, or null to show every tier equally. */
    die: number | null;
    preview: AbilityPreview | null;
    used: boolean;
    /** Small screens: show only the tier the die activates, in large type. */
    condensed: boolean;
    /** When given, statuses named in the text are underlined and explained on hover. */
    tooltip?: Tooltip;
}

export function abilityCard(o: AbilityCardOptions): Container {
    const card = new Container();
    const { width: w, height: h } = o;
    const color = HERO_COLORS[o.hero];
    const ready = o.die !== null && !o.used;
    const bg = new Graphics();
    plate(bg, w, h, 10, mixColor(COLORS.slate, color, 0.13), ready ? mixColor(color, 0xffffff, 0.25) : COLORS.slateLight, ready ? 3 : 2);
    card.addChild(bg);

    const pad = 9;
    const iconSize = o.condensed ? 58 : 50;
    const icon = new Sprite(art.abilities[o.ability]);
    icon.setSize(iconSize);
    icon.position.set(pad, pad);
    card.addChild(icon, new Graphics().rect(pad, pad, iconSize, iconSize).stroke({ width: 2, color: COLORS.bronze }));

    const damage = o.preview?.damage ?? 0;
    const badgeWidth = damage > 0 ? 50 : 0;
    const name = label(S().abilities[o.ability], o.condensed ? 23 : 20, {
        font: "head", width: w - iconSize - pad * 3 - badgeWidth, lineHeight: o.condensed ? 23 : 20,
    });
    fitWidth(name, w - iconSize - pad * 3 - badgeWidth);
    name.position.set(pad * 2 + iconSize, pad + (iconSize - name.height) / 2);
    card.addChild(name);

    if (damage > 0) {
        const sword = new Sprite(art.statuses.poised);
        sword.setSize(24);
        sword.position.set(w - pad - 24, pad);
        const number = label(String(damage), 24, { weight: "800", color: 0xffd9a0 });
        number.anchor.set(1, 0);
        number.position.set(w - pad, pad + 23);
        card.addChild(sword, number);
    }

    const upgraded = o.state.upgrades.some(
        (id) => UPGRADE_BY_ID[id]?.ability === o.ability
    );
    if (upgraded) {
        card.addChild(
            new Graphics().poly([0, -9, 9, 0, 0, 9, -9, 0]).fill(COLORS.gold).stroke({ width: 2, color: 0x5a3a10 }),
        );
        card.children[card.children.length - 1]!.position.set(pad + iconSize, pad + iconSize);
    }

    const tiers = tiersOf(o.state, o.ability);
    const active = o.die === null ? null : tierIndexFor(tiers, o.die);
    const top = pad + iconSize + 8;
    const note = o.used ? ui("used") : o.preview?.noEffect ? ui("noEffect") : "";
    const bodyHeight = h - top - pad - (note ? 24 : 0);
    if (o.condensed && active !== null) {
        let x = 0;
        const chips = new Container();
        tiers.forEach(
            (tier, i) => {
                const chip = label(rangeText(tier), 19, { weight: "800", color: i === active ? COLORS.gold : COLORS.muted });
                chip.alpha = i === active ? 1 : 0.6;
                chip.x = x;
                x += chip.width + 14;
                chips.addChild(chip);
            }
        );
        chips.position.set(pad, top - 2);
        const text = fitText(describeTier(tiers[active]!), w - pad * 2, bodyHeight - 24, 23, 15, COLORS.parchment);
        text.position.set(pad, top + 22);
        card.addChild(chips, text);
        if (o.tooltip) {
            card.addChild(statusMarks(text, COLORS.parchment, o.tooltip));
        }
    } else {
        const rows = tierRows(tiers, w - pad * 2, bodyHeight, active, 17, o.tooltip);
        rows.position.set(pad, top);
        card.addChild(rows);
    }
    if (note) {
        const text = label(note, 17, { weight: "700", color: o.used ? COLORS.muted : 0xffb38a });
        text.anchor.set(0.5, 1);
        text.position.set(w / 2, h - 7);
        card.addChild(text);
    }
    card.alpha = o.used ? 0.42 : 1;
    return card;
}
