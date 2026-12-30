/** Full-screen layers: menu, help, decks, card removal, hero sheet, camp, results. Each builder returns a fresh view. */

import { Container, Graphics, Rectangle, Sprite } from "pixi.js";
import { BOSS_ACTIONS, CARD_KINDS, CARD_TONE, HERO_IDS } from "../game/data";
import { abilitiesOf, discardedCards, tiersOf, upgradeChoices } from "../game/rules";
import type { CardKind, Difficulty, GameState, HeroId, NegativeStatus } from "../game/types";
import { describeTier, rangeText, S, ui } from "../i18n";
import { abilityCard, fitText, tierRows } from "./abilityCard";
import { art } from "./assets";
import type { Settings } from "./storage";
import { clear, COLORS, fitWidth, HERO_COLORS, label, mixColor, panel, view } from "./theme";
import { backdrop, Button, CardView, plate, TONE_COLORS, type Tooltip } from "./widgets";

/** A framed window centred on the screen. Children are placed in window coordinates. */
function windowBox(width: number, height: number, title: string, onClose?: () => void): { root: Container; box: Container; w: number; h: number; } {
    const root = new Container();
    const w = Math.min(width, view.w - 24);
    const h = Math.min(height, view.h - 16);
    const box = new Container();
    box.position.set((view.w - w) / 2, (view.h - h) / 2);
    const heading = label(title, 34, { font: "head", color: COLORS.gold });
    heading.position.set(34, 22);
    box.addChild(panel(w, h, { border: 0.42, alpha: 0.98 }), heading);
    root.addChild(backdrop(), box);
    if (onClose) {
        const closeText = ui("close");
        box.addChild(new Button({ width: 130, height: 46, text: closeText, size: 20, onTap: onClose }).at(w - 100, 46));
    }
    return { root, box, w, h };
}

/** Four portraits; tapping two of them swaps their places. */
function orderPicker(order: HeroId[], size: number, onChange: (order: HeroId[]) => void): Container {
    const row = new Container();
    let chosen: HeroId | null = null;
    const draw = () => {
        clear(row);
        order.forEach(
            (id, index) => {
                const item = new Container();
                item.x = index * (size + 16);
                const portrait = new Sprite(art.portraits[id]);
                portrait.setSize(size);
                const lit = chosen === id;
                const frame = new Graphics().rect(0, 0, size, size).stroke({ width: lit ? 5 : 3, color: lit ? COLORS.gold : HERO_COLORS[id] });
                const badge = new Graphics().circle(13, 13, 14).fill(0x0c0e12);
                const number = label(String(index + 1), 20, { weight: "800" });
                number.anchor.set(0.5);
                number.position.set(13, 13);
                const name = label(S().heroes[id].name, 19, { font: "head" });
                fitWidth(name, size + 10);
                name.anchor.set(0.5, 0);
                name.position.set(size / 2, size + 4);
                item.addChild(portrait, frame, badge, number, name);
                item.eventMode = "static";
                item.cursor = "pointer";
                item.on("pointertap", () => {
                    if (chosen === null || chosen === id) {
                        chosen = chosen === id ? null : id;
                    } else {
                        const other = chosen;
                        order = order.map(
                            (h) => (h === id ? other : h === other ? id : h)
                        );
                        chosen = null;
                        onChange(order);
                    }
                    draw();
                });
                row.addChild(item);
            }
        );
    };
    draw();
    return row;
}

export interface MenuCallbacks {
    onNew(): void;
    onContinue: (() => void) | null;
    onHelp(): void;
    onSettings(change: Partial<Settings>, rebuild: boolean): void;
}

export function menuOverlay(settings: Settings, callbacks: MenuCallbacks): Container {
    const root = new Container();
    const k = view.compact ? 0.8 : 1;
    const shade = new Sprite(art.fadeRight);
    shade.tint = 0x07090d;
    shade.alpha = 0.92;
    shade.setSize(1040, view.h);
    root.addChild(shade);

    const column = new Container();
    column.position.set(64, view.compact ? 18 : 60);
    root.addChild(column);
    let y = 0;
    const add = (node: Container, height: number, x = 0) => {
        node.position.set(x, y);
        column.addChild(node);
        y += height;
    };

    const [first, second = ""] = S().title.split(": ");
    add(label(first!, 58 * k, { font: "head", color: COLORS.parchment, shadow: true }), 54 * k);
    add(label(second, 104 * k, { font: "head", weight: "800", color: COLORS.ember, shadow: true }), 116 * k);
    const subtitle = label(S().subtitle, 24 * k, { width: 540, color: COLORS.parchment, shadow: true });
    add(subtitle, subtitle.height + 26 * k);

    add(label(ui("difficulty"), 21, { weight: "700", color: COLORS.gold, shadow: true }), 34);
    const difficulties: Difficulty[] = ["accessible", "standard", "severe"];
    difficulties.forEach(
        (id, index) => {
            const button = new Button({
                width: 168, height: 50, text: ui(id), size: 21, selected: settings.difficulty === id,
                onTap: () => callbacks.onSettings({ difficulty: id }, true),
            });
            button.position.set(84 + index * 178, y + 25);
            column.addChild(button);
        }
    );
    y += 58;
    add(label(ui(`${settings.difficulty}Hint`), 19, { color: COLORS.muted, shadow: true }), 44 * k);

    add(label(`${ui("order")}. ${ui("orderHint")}`, 19, { color: COLORS.gold, weight: "700", shadow: true }), 32);
    const size = view.compact ? 78 : 104;
    add(orderPicker(settings.order, size, (order) => callbacks.onSettings({ order }, false)), size + (view.compact ? 40 : 64));

    const start = new Button({ width: 330, height: 70, text: ui("newRun"), size: 29, primary: !callbacks.onContinue, onTap: callbacks.onNew });
    if (callbacks.onContinue) {
        const resume = new Button({ width: 240, height: 70, text: ui("continueRun"), size: 27, primary: true, onTap: callbacks.onContinue });
        column.addChild(resume.at(120, y + 35), start.at(420, y + 35));
    } else {
        column.addChild(start.at(165, y + 35));
    }

    const corner = [
        new Button({ width: 170, height: 48, text: ui("help"), size: 20, onTap: callbacks.onHelp }),
        new Button({
            width: 130, height: 48, text: ui("language"), size: 20,
            onTap: () => callbacks.onSettings({ lang: settings.lang === "ru" ? "en" : "ru" }, true),
        }),
        new Button({
            width: 130, height: 48, text: ui("sound"), size: 20, selected: settings.sound,
            onTap: () => callbacks.onSettings({ sound: !settings.sound }, true),
        }),
    ];
    let x = view.w - 24;
    for (const button of corner.reverse()) {
        x -= button.width;
        button.position.set(x + button.width / 2, 44);
        x -= 10;
        root.addChild(button);
    }
    return root;
}

export function helpOverlay(onClose: () => void): Container {
    const { root, box, w, h } = windowBox(1280, 700, ui("help"), onClose);
    const top = 86;
    const columnWidth = (w - 34 * 3) / 2;
    const rowHeight = (h - top - 24) / 3;
    // The last entry lists keyboard shortcuts, which a touch screen does not have.
    const touchOnly = window.matchMedia("(hover: none)").matches;
    S().help.slice(0, touchOnly ? -1 : undefined).forEach(
        (entry, index) => {
            const x = 34 + (index % 2) * (columnWidth + 34);
            const y = top + Math.floor(index / 2) * rowHeight;
            const title = label(entry.title, 25, { font: "head", color: COLORS.parchment });
            title.position.set(x, y);
            const text = fitText(entry.text, columnWidth, rowHeight - 44, 22, 14, COLORS.muted);
            text.position.set(x, y + 33);
            box.addChild(title, text);
        }
    );
    return root;
}

export function pauseOverlay(settings: Settings, callbacks: {
    onClose(): void; onHelp(): void; onAbandon(): void; onSettings(change: Partial<Settings>, rebuild: boolean): void;
}): Container {
    const { root, box, w } = windowBox(520, 540, ui("menu"));
    const rows: Button[] = [
        new Button({ width: 400, height: 62, text: ui("resume"), size: 25, primary: true, onTap: callbacks.onClose }),
        new Button({ width: 400, height: 56, text: ui("help"), onTap: callbacks.onHelp }),
        new Button({ width: 400, height: 56, text: ui("sound"), selected: settings.sound, onTap: () => callbacks.onSettings({ sound: !settings.sound }, true) }),
        new Button({ width: 400, height: 56, text: `${ui("speed")} ×${settings.speed}`, onTap: () => callbacks.onSettings({ speed: settings.speed === 1 ? 2 : 1 }, true) }),
        new Button({ width: 400, height: 56, text: ui("language"), onTap: () => callbacks.onSettings({ lang: settings.lang === "ru" ? "en" : "ru" }, true) }),
        new Button({ width: 400, height: 56, text: ui("restart"), onTap: callbacks.onAbandon }),
    ];
    rows.forEach(
        (button, index) => box.addChild(button.at(w / 2, 118 + index * 68))
    );
    return root;
}

export function decksOverlay(state: GameState, onClose: () => void): Container {
    const { root, box, w, h } = windowBox(1500, 760, ui("decks"), onClose);
    const note = label(`${ui("deckNote")} ${ui("dealtNote")}`, 18, { color: COLORS.muted });
    fitWidth(note, w - 420);
    note.position.set(210, 35);
    box.addChild(note);
    const gap = 18;
    const columnWidth = (w - 68 - gap * 2) / 3;
    BOSS_ACTIONS.forEach(
        (action, index) => {
            const x = 34 + index * (columnWidth + gap);
            const deck = state.decks[action];
            const current = state.intent.action === action && state.fates.length > 0;
            const title = label(S().actions[action].name, 25, { font: "head", color: current ? COLORS.ember : COLORS.parchment });
            title.position.set(x, 84);
            box.addChild(title);
            const hidden = current ? state.fates.flatMap(
                (f) => (f.card && !f.revealed ? [f.card] : [])
            ) : [];
            const unseen = [...deck.draw, ...hidden];
            const kinds = CARD_KINDS.filter(
                (kind) => [...unseen, ...deck.discard, ...deck.removed].some(
                    (c) => c.kind === kind
                )
                    || state.fates.some(
                        (f) => current && f.card?.kind === kind
                    )
            );
            const rowHeight = Math.min(92, (h - 150) / Math.max(6, kinds.length));
            kinds.forEach(
                (kind, row) => {
                    const y = 124 + row * rowHeight;
                    const count = (cards: { kind: CardKind; }[]) => cards.filter(
                        (c) => c.kind === kind
                    ).length;
                    const size = rowHeight - 8;
                    const picture = new Sprite(art.cards[kind]);
                    picture.setSize(size);
                    picture.position.set(x, y);
                    const frame = new Graphics().rect(x, y, size, size).stroke({ width: 3, color: TONE_COLORS[CARD_TONE[kind]] });
                    const name = label(S().cards[kind].name, 20, { font: "head" });
                    fitWidth(name, columnWidth - size - 14);
                    name.position.set(x + size + 12, y);
                    const text = fitText(S().cards[kind].text, columnWidth - size - 14, rowHeight - 50, 17, 12, COLORS.muted);
                    text.position.set(x + size + 12, y + 23);
                    const parts = [`${ui("draw")}: ${count(unseen)}`];
                    if (count(deck.discard)) {
                        parts.push(`${ui("discard")}: ${count(deck.discard)}`);
                    }
                    if (count(deck.removed)) {
                        parts.push(`${ui("removed")}: ${count(deck.removed)}`);
                    }
                    const numbers = label(parts.join("   "), 17, { weight: "700", color: count(unseen) ? COLORS.parchment : COLORS.muted });
                    fitWidth(numbers, columnWidth - size - 14);
                    numbers.position.set(x + size + 12, y + size - 21);
                    box.addChild(picture, frame, name, text, numbers);
                }
            );
        }
    );
    return root;
}

export function removeCardsOverlay(state: GameState, count: number, onDone: (cards: number[]) => void, onClose: () => void): Container {
    const cards = discardedCards(state);
    const { root, box, w, h } = windowBox(1240, 660, ui("chooseCards", { n: count }), onClose);
    const chosen: number[] = [];
    const perRow = Math.max(8, Math.ceil(cards.length / 2));
    const cardWidth = Math.min(165, (w - 80) / Math.min(perRow, cards.length) - 14, (h - 210) / (cards.length > perRow ? 3.1 : 1.5));
    const confirm = new Button({ width: 260, height: 60, text: ui("confirm"), size: 25, primary: true, onTap: () => onDone(chosen) });
    confirm.at(w / 2, h - 58).setEnabled(false);
    box.addChild(confirm);
    cards.forEach(
        ({ card }, index) => {
            const row = Math.floor(index / perRow);
            const inRow = Math.min(perRow, cards.length - row * perRow);
            const item = new CardView(cardWidth, card.kind, true);
            item.position.set(w / 2 + ((index % perRow) - (inRow - 1) / 2) * (cardWidth + 14), 96 + cardWidth * 0.75 + row * (cardWidth * 1.5 + 14));
            item.eventMode = "static";
            item.cursor = "pointer";
            item.on("pointertap", () => {
                const at = chosen.indexOf(card.uid);
                if (at >= 0) {
                    chosen.splice(at, 1);
                } else if (chosen.length < count) {
                    chosen.push(card.uid);
                }
                item.scale.set(chosen.includes(card.uid) ? 1.07 : 1);
                item.tint = chosen.includes(card.uid) ? 0xffb27a : 0xffffff;
                confirm.setEnabled(chosen.length === count);
            });
            box.addChild(item);
        }
    );
    return root;
}

export function statusOverlay(statuses: NegativeStatus[], onPick: (status: NegativeStatus) => void, onClose: () => void): Container {
    const { root, box, w } = windowBox(720, 300, ui("chooseStatus"), onClose);
    statuses.forEach(
        (status, index) => {
            const button = new Button({
                width: 206, height: 90, text: S().statuses[status].name, icon: art.statuses[status], onTap: () => onPick(status),
            });
            box.addChild(button.at(w / 2 + (index - (statuses.length - 1) / 2) * 220, 175));
        }
    );
    return root;
}

export function heroOverlay(state: GameState, id: HeroId, onClose: () => void): Container {
    const text = S().heroes[id];
    const { root, box, w, h } = windowBox(1560, 560, text.name, onClose);
    const passive = label(`${text.role}. ${text.passive}`, 20, { color: COLORS.muted });
    fitWidth(passive, w - 240);
    passive.position.set(36, 68);
    box.addChild(passive);
    const abilities = abilitiesOf(id);
    const gap = 12;
    const width = (w - 68 - gap * (abilities.length - 1)) / abilities.length;
    abilities.forEach(
        (ability, index) => {
            const card = abilityCard({
                state, hero: id, ability: ability.id, width, height: h - 136, die: null, preview: null, used: false, condensed: false,
            });
            card.position.set(34 + index * (width + gap), 104);
            box.addChild(card);
        }
    );
    return root;
}

export function campOverlay(
    state: GameState, tooltip: Tooltip, choice: { upgrades: Partial<Record<HeroId, string>>; order: HeroId[]; },
    onChange: () => void, onDone: () => void,
): Container {
    const root = new Container();
    root.addChild(backdrop(0.86));
    const k = view.compact ? 0.8 : 1;
    const title = label(ui("campTitle"), 44 * k, { font: "head", color: COLORS.gold });
    title.position.set(34, 14 * k);
    const text = label(`${ui("campText")} ${ui("campRest")}`, 20, { width: view.w * 0.62, color: COLORS.parchment });
    text.position.set(36, 68 * k);
    root.addChild(title, text);

    const gap = 14;
    const columnWidth = (view.w - 60 - gap * 3) / 4;
    const top = (view.compact ? 116 : 142);
    const bottom = view.compact ? 128 : 170;
    const cardHeight = (view.h - top - bottom - 48) / 2 - 8;
    HERO_IDS.forEach(
        (id, column) => {
            const x = 30 + column * (columnWidth + gap);
            const portrait = new Sprite(art.portraits[id]);
            portrait.setSize(42);
            portrait.position.set(x, top);
            const name = label(S().heroes[id].name, 25, { font: "head", color: mixColor(HERO_COLORS[id], 0xffffff, 0.4) });
            name.position.set(x + 52, top + 7);
            root.addChild(portrait, name);
            upgradeChoices(state.hunt as 1 | 2, id).forEach(
                (upgrade, row) => {
                    const selected = choice.upgrades[id] === upgrade.id;
                    const card = new Container();
                    card.position.set(x, top + 48 + row * (cardHeight + 10));
                    const bg = new Graphics();
                    plate(bg, columnWidth, cardHeight, 10, mixColor(COLORS.slate, HERO_COLORS[id], selected ? 0.3 : 0.12), selected ? COLORS.gold : COLORS.slateLight, selected ? 5 : 2);
                    const cube = new Graphics().poly([0, -13, 13, -6, 13, 8, 0, 15, -13, 8, -13, -6]).fill(selected ? COLORS.gold : COLORS.bronze)
                        .poly([0, -13, 13, -6, 0, 1, -13, -6]).fill({ color: 0xffffff, alpha: 0.35 });
                    cube.position.set(28, 30);
                    const spec = label(S().specs[id][upgrade.spec], 23, { font: "head" });
                    fitWidth(spec, columnWidth - 64);
                    spec.position.set(50, 7);
                    const ability = label(S().abilities[upgrade.ability], 18, { color: COLORS.gold, weight: "700" });
                    ability.position.set(50, 32);
                    const rows = tierRows(upgrade.tiers, columnWidth - 24, cardHeight - 72, null, 18);
                    rows.position.set(12, 60);
                    card.addChild(bg, cube, spec, ability, rows);
                    card.hitArea = new Rectangle(0, 0, columnWidth, cardHeight);
                    card.cursor = "pointer";
                    tooltip.bind(card, () => ({
                        title: `${ui("before")}: ${S().abilities[upgrade.ability]}`,
                        text: tiersOf(state, upgrade.ability).map(
                            (t) => `${rangeText(t)}: ${describeTier(t)}`
                        ).join("\n"),
                    }));
                    card.on("pointertap", () => {
                        choice.upgrades[id] = upgrade.id;
                        tooltip.hide();
                        onChange();
                    });
                    root.addChild(card);
                }
            );
        }
    );

    const size = view.compact ? 72 : 98;
    const picker = orderPicker(choice.order, size, (order) => (choice.order = order));
    picker.position.set(30, view.h - bottom + 18);
    const hint = label(`${ui("order")}.\n${ui("orderHint")}`, 20, { color: COLORS.muted, width: 300 });
    hint.position.set(30 + 4 * (size + 16) + 12, view.h - bottom + 34);
    const ready = HERO_IDS.every(
        (id) => choice.upgrades[id]
    );
    const next = new Button({
        width: 380, height: 76, text: ready ? ui("nextHunt") : ui("chooseCubes"), size: ready ? 29 : 21, primary: ready, onTap: onDone,
    }).setEnabled(ready);
    root.addChild(picker, hint, next.at(view.w - 224, view.h - bottom + 74));
    return root;
}

export function endOverlay(state: GameState, onAgain: () => void, onMenu: () => void): Container {
    const won = state.phase === "victory";
    const root = new Container();
    root.addChild(backdrop(0.74));
    const k = view.compact ? 0.78 : 1;
    const center = view.w / 2;
    const add = (text: string, size: number, y: number, color: number, head = false) => {
        const node = label(text, size, { font: head ? "head" : "body", color, shadow: true, align: "center" });
        fitWidth(node, view.w - 60);
        node.anchor.set(0.5, 0);
        node.position.set(center, y);
        root.addChild(node);
    };
    add(won ? ui("victory") : ui("defeat"), 88 * k, 70 * k, won ? COLORS.gold : COLORS.blood, true);
    const alive = HERO_IDS.filter(
        (id) => !state.heroes[id].fallen
    ).length;
    add(won ? ui("victoryText", { rounds: state.totalRounds, alive }) : ui("defeatText", { hunt: state.hunt, round: state.round }),
        26, 180 * k, COLORS.parchment);

    const size = 150 * k;
    state.order.forEach(
        (id, index) => {
            const hero = state.heroes[id];
            const x = center + (index - 1.5) * (size + 70);
            const y = 260 * k;
            const portrait = new Sprite(art.portraits[id]);
            portrait.anchor.set(0.5, 0);
            portrait.setSize(size);
            portrait.position.set(x, y);
            portrait.alpha = hero.fallen ? 0.4 : 1;
            const frame = new Graphics().rect(x - size / 2, y, size, size).stroke({ width: 4, color: HERO_COLORS[id] });
            root.addChild(portrait, frame);
            const lines: [string, number, number][] = [
                [S().heroes[id].name, 26, COLORS.parchment],
                [`${ui("damageDone")}: ${hero.damageDealt}`, 21, 0xffc49a],
                [`${ui("healingDone")}: ${hero.healingDone}`, 21, COLORS.heal],
            ];
            lines.forEach(
                ([text, fontSize, color], row) => {
                    const node = label(text, fontSize, { font: row ? "body" : "head", color });
                    node.anchor.set(0.5, 0);
                    node.position.set(x, y + size + 12 + row * 32);
                    root.addChild(node);
                }
            );
        }
    );
    const y = view.h - 100 * k;
    root.addChild(
        new Button({ width: 320, height: 74, text: ui("again"), size: 28, primary: true, onTap: onAgain }).at(center - 175, y),
        new Button({ width: 260, height: 74, text: ui("toMenu"), size: 25, onTap: onMenu }).at(center + 150, y),
    );
    return root;
}
