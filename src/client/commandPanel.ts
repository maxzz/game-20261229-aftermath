/** The bottom panel: the active hero, their dice and five abilities, or the round summary before the boss acts. */

import gsap from "gsap";
import { Container, Graphics, Rectangle, Sprite, type FederatedPointerEvent } from "pixi.js";
import { HERO_IDS } from "../game/data";
import { abilitiesOf, activeHeroId, forecast, mustDiscard, previewAbility } from "../game/rules";
import type { AbilityId, GameState, HeroState } from "../game/types";
import { S, ui } from "../i18n";
import { abilityCard, fitText } from "./abilityCard";
import { art } from "./assets";
import { DieView } from "./die";
import { clear, COLORS, fitWidth, HERO_COLORS, label, mixColor, panel, view } from "./theme";
import { Button, type Tooltip } from "./widgets";

export interface PanelCallbacks {
    onDie(id: number): void;
    onAbility(ability: AbilityId): void;
    onFaceBoss(): void;
    onTreat(): void;
    onPortrait(): void;
}

const LEFT_WIDTH = 318;

export class CommandPanel extends Container {
    private readonly content = new Container();
    private dice: { id: number; view: DieView; x: number; y: number; }[] = [];
    private cards: { ability: AbilityId; box: Container; area: Rectangle; }[] = [];
    private drag: { id: number; startX: number; startY: number; moved: boolean; } | null = null;

    constructor(private readonly tooltip: Tooltip, private readonly callbacks: PanelCallbacks) {
        super();
        this.y = view.h - view.panelHeight;
        this.addChild(panel(view.w, view.panelHeight, { border: 0.4, alpha: 0.97 }), this.content);
        this.eventMode = "static";
        this.on("globalpointermove", (event) => this.onMove(event));
        this.on("pointerup", (event) => this.onDrop(event));
        this.on("pointerupoutside", (event) => this.onDrop(event));
    }

    sync(state: GameState, selectedDie: number | null, locked: boolean): void {
        clear(this.content);
        this.dice = [];
        this.cards = [];
        this.content.alpha = locked ? 0.6 : 1;
        this.interactiveChildren = !locked;
        const active = activeHeroId(state);
        if (active) {
            this.buildHero(state, state.heroes[active], selectedDie);
        } else if (state.phase === "bossReady") {
            this.buildSummary(state);
        }
    }

    // ── The active hero ──────────────────────────────────────────────────────

    private buildHero(state: GameState, hero: HeroState, selectedDie: number | null): void {
        this.buildIdentity(hero);
        const discarding = mustDiscard(hero);
        const shown = hero.dice.filter(
            (d) => d.state !== "discarded"
        );
        const radius = shown.length === 3 ? 41 : 47;
        const y = view.panelHeight - (hero.id === "rogue" && !discarding ? 80 : 70);
        shown.forEach(
            (data, index) => {
                const x = 26 + (LEFT_WIDTH - 26) * ((index + 0.5) / shown.length);
                const die = new DieView(data.value, radius, { color: HERO_COLORS[hero.id], digit: 0xffffff });
                die.position.set(x, y);
                const spent = data.state === "spent";
                die.alpha = spent ? 0.25 : 1;
                if (data.id === selectedDie) {
                    die.setGlow(COLORS.gold, 0.9);
                    die.scale.set(1.08);
                }
                if (!spent) {
                    die.eventMode = "static";
                    die.cursor = "grab";
                    die.hitArea = new Rectangle(-radius - 8, -radius - 8, radius * 2 + 16, radius * 2 + 16);
                    die.on("pointerdown", (event) => {
                        this.drag = { id: data.id, startX: event.globalX, startY: event.globalY, moved: false };
                        if (!discarding) {
                            this.callbacks.onDie(data.id);
                        }
                    });
                }
                this.content.addChild(die);
                this.dice.push({ id: data.id, view: die, x, y });
                if (data.weapon) {
                    const weapon = label(ui(data.weapon), 18, { weight: "700", color: COLORS.muted });
                    weapon.anchor.set(0.5, 0);
                    weapon.position.set(x, y + radius - 2);
                    this.content.addChild(weapon);
                }
            }
        );

        const abilities = abilitiesOf(hero.id);
        const gap = 9;
        const left = LEFT_WIDTH + 26;
        const width = (view.w - left - 20 - gap * (abilities.length - 1)) / abilities.length;
        const height = view.panelHeight - 38;
        const die = hero.dice.find(
            (d) => d.id === selectedDie && d.state === "ready"
        ) ?? null;
        abilities.forEach(
            (ability, index) => {
                const used = hero.usedAbilities.includes(ability.id);
                const card = abilityCard({
                    state, hero: hero.id, ability: ability.id, width, height, used, condensed: view.compact, tooltip: this.tooltip,
                    die: die && !discarding ? die.value : null,
                    preview: die && !discarding && !used ? previewAbility(state, die.id, ability.id) : null,
                });
                const box = new Container();
                const x = left + index * (width + gap);
                box.pivot.set(width / 2, height / 2);
                box.position.set(x + width / 2, 19 + height / 2);
                box.addChild(card);
                if (discarding) {
                    box.alpha = 0.55;
                }
                this.content.addChild(box);
                const area = new Rectangle(x, 19, width, height);
                this.cards.push({ ability: ability.id, box, area });
                if (used || discarding) {
                    return;
                }
                box.eventMode = "static";
                box.cursor = "pointer";
                // Enter and leave, not over and out: those also fire when moving between the status words inside the card.
                box.on("pointerenter", () => gsap.to(box, { y: 19 + height / 2 - 7, duration: 0.12, overwrite: true }));
                box.on("pointerleave", () => !box.destroyed && gsap.to(box, { y: 19 + height / 2, duration: 0.12, overwrite: true }));
                box.on("pointertap", () => this.callbacks.onAbility(ability.id));
            }
        );
    }

    private buildIdentity(hero: HeroState): void {
        const box = new Container();
        const size = 78;
        const portrait = new Sprite(art.portraits[hero.id]);
        portrait.setSize(size);
        portrait.position.set(22, 20);
        const color = HERO_COLORS[hero.id];
        const text = S().heroes[hero.id];
        const name = label(text.name, 29, { font: "head", color: mixColor(color, 0xffffff, 0.45) });
        name.position.set(112, 17);
        const role = fitText(text.role, LEFT_WIDTH - 118, 42, 18, 13, COLORS.muted);
        role.position.set(112, 51);
        const passive = fitText(text.passive, LEFT_WIDTH - 26, 56, view.compact ? 17 : 16, 12, COLORS.parchment);
        passive.position.set(24, 104);
        box.addChild(portrait, new Graphics().rect(22, 20, size, size).stroke({ width: 3, color }), name, role, passive);
        box.eventMode = "static";
        box.cursor = "pointer";
        box.on("pointertap", () => this.callbacks.onPortrait());
        this.content.addChild(box);
    }

    // ── Dragging a die onto an ability ───────────────────────────────────────

    private onMove(event: FederatedPointerEvent): void {
        if (!this.drag) {
            return;
        }
        const dx = event.globalX - this.drag.startX;
        const dy = event.globalY - this.drag.startY;
        if (!this.drag.moved && Math.hypot(dx, dy) < 10) {
            return;
        }
        this.drag.moved = true;
        const die = this.dice.find(
            (d) => d.id === this.drag!.id
        );
        if (!die) {
            return;
        }
        this.content.setChildIndex(die.view, this.content.children.length - 1);
        die.view.position.set(die.x + dx / view.scale, die.y + dy / view.scale);
        const at = this.content.toLocal(event.global);
        for (const card of this.cards) {
            card.box.scale.set(card.area.contains(at.x, at.y) ? 1.04 : 1);
        }
    }

    private onDrop(event: FederatedPointerEvent): void {
        const drag = this.drag;
        this.drag = null;
        if (!drag) {
            return;
        }
        const die = this.dice.find(
            (d) => d.id === drag.id
        );
        if (!drag.moved) {
            // A plain tap: selection already happened on press, except when a Focus die has to be put aside.
            if (die) {
                this.callbacks.onDie(drag.id);
            }
            return;
        }
        const at = this.content.toLocal(event.global);
        const target = this.cards.find(
            (c) => c.area.contains(at.x, at.y)
        );
        if (die) {
            gsap.to(die.view, { x: die.x, y: die.y, duration: 0.25, ease: "back.out(1.6)" });
        }
        for (const card of this.cards) {
            card.box.scale.set(1);
        }
        if (target) {
            this.callbacks.onAbility(target.ability);
        }
    }

    // ── The summary before the boss acts ─────────────────────────────────────

    private buildSummary(state: GameState): void {
        const predictions = forecast(state);
        const columnWidth = Math.min(284, (view.w - 420) / 4);
        HERO_IDS
            .map(
                (_, i) => state.order[i]!
            )
            .forEach(
                (id, index) => {
                    const hero = state.heroes[id];
                    const x = 26 + index * columnWidth;
                    const portrait = new Sprite(art.portraits[id]);
                    portrait.setSize(104);
                    portrait.position.set(x + (columnWidth - 104) / 2, 30);
                    portrait.alpha = hero.fallen ? 0.35 : 1;
                    const name = label(S().heroes[id].name, 22, { font: "head" });
                    name.anchor.set(0.5, 0);
                    name.position.set(x + columnWidth / 2, 142);
                    const next = predictions[id];
                    const text = hero.fallen ? ui("fallen") : `${hero.hp} → ${next.hp}`;
                    const health = label(text, 34, {
                        weight: "800", color: hero.fallen ? COLORS.muted : next.falls ? COLORS.blood : next.hp < hero.hp ? 0xffc49a : COLORS.heal,
                    });
                    health.anchor.set(0.5, 0);
                    health.position.set(x + columnWidth / 2, 170);
                    const frame = new Graphics().rect(portrait.x, portrait.y, 104, 104)
                        .stroke({ width: 3, color: next.falls ? COLORS.blood : HERO_COLORS[id] });
                    this.content.addChild(portrait, frame, name, health);
                }
            );
        const x = view.w - 200;
        const face = new Button({ width: 330, height: 84, text: ui("faceBoss"), size: 31, primary: true, onTap: this.callbacks.onFaceBoss });
        const treat = new Button({
            width: 330, height: 58, text: `${ui("supplies")}: ${state.supplies}`, icon: art.statuses.supplies, onTap: this.callbacks.onTreat,
        }).setEnabled(!state.treatedThisRound && state.supplies > 0);
        const hint = label(ui("faceBossHint"), 18, { color: COLORS.muted });
        fitWidth(hint, 330);
        hint.anchor.set(0.5);
        hint.position.set(x, 240);
        this.content.addChild(face.at(x, 74), treat.at(x, 164), hint);
    }
}
