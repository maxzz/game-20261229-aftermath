/** The arena: background, five actors, their health plates, the boss intent and the top bar. */

import gsap from "gsap";
import { Container, Graphics, Rectangle, Sprite, type Ticker } from "pixi.js";
import { HERO_IDS } from "../game/data";
import { burdenOf, forecast, preyOf, type Forecast } from "../game/rules";
import type { GameState, HeroId, HeroState } from "../game/types";
import { describeIntent, S, ui } from "../i18n";
import { Actor } from "./actor";
import { art } from "./assets";
import { DieView } from "./die";
import { Fx } from "./fx";
import { clear, COLORS, dispose, fitWidth, HERO_COLORS, label, mixColor, panel, stopTweens, view } from "./theme";
import { Button, CardView, HealthBar, StatusRow, type StatusEntry, type Tooltip } from "./widgets";
import { fitText } from "./abilityCard";

/** Height of each figure on stage. Raised staffs and droplets count as part of the figure. */
const HERO_HEIGHTS: Record<HeroId, number> = { knight: 216, witch: 228, rogue: 178, cleric: 262 };
const BOSS_HEIGHT = 420;
/** Braziers in the arena painting, as shares of its width and height. */
const BRAZIERS: [number, number, number][] = [
    [0.077, 0.45, 1], [0.257, 0.44, 0.6], [0.423, 0.435, 0.5], [0.576, 0.435, 0.5], [0.741, 0.435, 0.6], [0.923, 0.45, 1],
];

export function heroStatusEntries(hero: HeroState): StatusEntry[] {
    const entries: StatusEntry[] = [];
    if (hero.bleed > 0) {
        entries.push({ id: "bleed", value: hero.bleed });
    }
    if (hero.impaired) {
        entries.push({ id: "impaired" });
    }
    if (hero.exposed) {
        entries.push({ id: "exposed" });
    }
    if (hero.regen > 0) {
        entries.push({ id: "regen", value: hero.regen });
    }
    if (hero.focus) {
        entries.push({ id: "focus" });
    }
    if (hero.poised > 0) {
        entries.push({ id: "poised", value: hero.poised });
    }
    if (burdenOf(hero) > 0) {
        entries.push({ id: "burden", value: burdenOf(hero) });
    }
    return entries;
}

/** One hero on the stage together with everything attached to them. */
export class HeroStand {
    readonly actor: Actor;
    readonly below = new Container();
    readonly above = new Container();
    readonly bar: HealthBar;
    readonly statuses: StatusRow;
    readonly dice = new Map<number, DieView>();
    card: CardView | null = null;
    private cardKey = "";
    readonly ring = new Graphics();
    readonly targetRing = new Graphics();
    readonly hit = new Container();

    constructor(readonly id: HeroId, readonly x: number, readonly y: number, readonly scale: number, tooltip: Tooltip) {
        this.actor = new Actor(id, HERO_HEIGHTS[id] * scale);
        this.actor.place(x, y);
        const color = HERO_COLORS[id];
        const barWidth = 132;
        this.bar = new HealthBar(barWidth, view.compact ? 19 : 16, mixColor(color, 0xffffff, 0.08));
        this.bar.x = -barWidth / 2;
        this.statuses = new StatusRow(view.compact ? 30 : 27, tooltip);
        this.statuses.y = view.compact ? 24 : 21;
        this.below.addChild(this.bar, this.statuses);
        this.below.position.set(x, y + 14);
        this.above.position.set(x, y - 250 * scale);

        this.ring.ellipse(0, 0, 78 * scale, 18 * scale).stroke({ width: 5, color, alpha: 0.95 })
            .ellipse(0, 0, 78 * scale, 18 * scale).fill({ color, alpha: 0.22 });
        this.targetRing.ellipse(0, 0, 84 * scale, 20 * scale).stroke({ width: 6, color: COLORS.gold })
            .poly([-13, -236 * scale, 13, -236 * scale, 0, -218 * scale]).fill(COLORS.gold);
        for (const ring of [this.ring, this.targetRing]) {
            ring.position.set(x, y);
            ring.visible = false;
        }
        this.hit.position.set(x, y);
        this.hit.hitArea = new Rectangle(-76, -232 * scale, 152, 232 * scale);
        this.hit.eventMode = "static";
        this.hit.cursor = "pointer";
    }

    /** Centre of the body, where hits and effects land. */
    get chest(): { x: number; y: number; } {
        return { x: this.actor.x, y: this.actor.y - 105 * this.scale };
    }

    sync(state: GameState, prediction: Forecast | null, animate: boolean): void {
        const hero = state.heroes[this.id];
        this.bar.set(hero.hp, hero.maxHp, prediction ? prediction.hp : hero.hp, animate);
        const width = this.statuses.set(hero.fallen ? [] : heroStatusEntries(hero));
        this.statuses.x = -width / 2;
        this.syncDice(hero);
        this.syncCard(state);
        if (this.actor.down !== hero.fallen && !animate) {
            this.actor.snap(hero.fallen, -1);
        }
    }

    private syncDice(hero: HeroState): void {
        const shown = hero.fallen ? [] : hero.dice.filter(
            (d) => d.state !== "discarded"
        );
        for (const [id, die] of this.dice) {
            if (shown.some(
                (d) => d.id === id
            )) {
                continue;
            }
            this.dice.delete(id);
            dispose(die);
        }
        const cardSpace = this.cardKey ? 50 : 0;
        const step = 40;
        const start = -(shown.length * step + cardSpace) / 2 + cardSpace + step / 2;
        shown.forEach(
            (data, index) => {
                let die = this.dice.get(data.id);
                if (!die) {
                    die = new DieView(data.value, 19, { color: HERO_COLORS[this.id], digit: 0xffffff });
                    this.dice.set(data.id, die);
                    this.above.addChild(die);
                } else if (die.value !== data.value) {
                    // Only the debug window changes a die that already lies on the table.
                    void die.roll(data.value, 0.4);
                }
                die.x = start + index * step;
                die.alpha = data.state === "spent" ? 0.28 : 1;
            }
        );
    }

    private syncCard(state: GameState): void {
        const fate = state.fates.find(
            (f) => f.hero === this.id
        );
        const key = !fate?.card || state.heroes[this.id].fallen ? "" : fate.revealed ? fate.card.kind : "back";
        if (key !== this.cardKey) {
            if (this.card) {
                dispose(this.card);
            }
            this.card = null;
            this.cardKey = key;
            if (key && fate?.card) {
                this.card = new CardView(44, fate.revealed ? fate.card.kind : null, false);
                this.above.addChild(this.card);
            }
        }
        if (!this.card) {
            return;
        }
        const dice = [...this.dice.values()];
        this.card.x = dice.length ? Math.min(...dice.map(
            (d) => d.x
        )) - 45 : 0;
    }
}

export interface StageCallbacks {
    onHero(hero: HeroId): void;
    onSupplies(): void;
    onDecks(): void;
    onHelp(): void;
    onMenu(): void;
}

export class Stage extends Container {
    readonly world = new Container();
    readonly fx: Fx;
    readonly boss: Actor;
    readonly stands = new Map<HeroId, HeroStand>();
    readonly hud = new Container();
    private readonly intentBox = new Container();
    private readonly bossBox = new Container();
    private readonly bossBar: HealthBar;
    private readonly bossStatuses: StatusRow;
    private readonly bossTitle = new Container();
    private readonly corner = new Container();
    private readonly preyMark = new Sprite(art.statuses.openings);
    private readonly bossWidth: number;
    private intentKey = "";
    readonly floor: number;
    private targets: { ids: HeroId[]; onPick: (hero: HeroId) => void; } | null = null;

    constructor(state: GameState, private readonly tooltip: Tooltip, private readonly callbacks: StageCallbacks) {
        super();
        this.floor = view.h - view.panelHeight;
        const k = view.compact ? 0.68 : 1;
        const feet = this.floor - (view.compact ? 80 : 84);

        this.addChild(this.world, this.hud);
        this.world.addChild(this.buildBackground(feet));
        const rings = new Container();
        const actors = new Container();
        this.world.addChild(rings, actors);
        this.fx = new Fx(this.world);
        this.fx.emberArea = { x: 0, y: 0, width: view.w, height: this.floor };

        const step = Math.min(172, (view.w * 0.5 - 110) / 3);
        state.order.forEach(
            (id, index) => {
                const stand = new HeroStand(id, 112 + index * step, feet + (index % 2 ? 16 : -14), k, tooltip);
                this.stands.set(id, stand);
                rings.addChild(stand.ring, stand.targetRing);
                actors.addChild(stand.actor);
                this.hud.addChild(stand.hit, stand.above, stand.below);
                stand.hit.on("pointertap", () => {
                    if (!this.targets) {
                        this.callbacks.onHero(id);
                    } else if (this.targets.ids.includes(id)) {
                        this.targets.onPick(id);
                    }
                });
                gsap.to(stand.targetRing, { alpha: 0.45, duration: 0.45, yoyo: true, repeat: -1 });
                gsap.to(stand.ring.scale, { x: 1.07, y: 1.07, duration: 0.8, yoyo: true, repeat: -1, ease: "sine.inOut" });
            }
        );
        this.boss = new Actor("boss", BOSS_HEIGHT * (view.compact ? 0.72 : 1));
        this.boss.place(view.w - (view.compact ? 250 : 320), feet + 24);
        actors.addChildAt(this.boss, 0);
        this.world.addChild(this.fx);

        this.preyMark.anchor.set(0.5);
        this.preyMark.setSize(36);
        tooltip.bind(this.preyMark, () => ({ title: ui("prey"), text: S().actionText.rend({ prey: 0, bleed: 0, others: 0 }).split(",")[0]! }));
        gsap.to(this.preyMark, { alpha: 0.55, duration: 0.6, yoyo: true, repeat: -1 });

        this.bossWidth = Math.min(600, view.w * 0.37);
        this.bossBar = new HealthBar(this.bossWidth, 24, 0xc2442f);
        this.bossStatuses = new StatusRow(34, tooltip);
        this.bossBar.y = 34;
        this.bossStatuses.y = 66;
        this.bossBox.position.set(view.w - this.bossWidth - 20, 12);
        this.bossBox.addChild(this.bossTitle, this.bossBar, this.bossStatuses);
        this.hud.addChild(this.preyMark, this.corner, this.intentBox, this.bossBox);
        this.sync(state, false, false);
    }

    private buildBackground(feet: number): Container {
        const back = new Container();
        const picture = new Sprite(art.arena);
        const width = view.w * 1.08;
        const height = width * (art.arena.height / art.arena.width);
        picture.setSize(width, height);
        back.addChild(picture);
        for (const [x, y, size] of BRAZIERS) {
            const glow = new Sprite(art.glow);
            glow.anchor.set(0.5);
            glow.tint = COLORS.ember;
            glow.blendMode = "add";
            glow.setSize(360 * size);
            glow.position.set(x * width, y * height);
            glow.alpha = 0.3;
            back.addChild(glow);
            const flicker = () => {
                if (glow.destroyed) {
                    return;
                }
                gsap.to(glow, { alpha: 0.2 + Math.random() * 0.28, duration: 0.08 + Math.random() * 0.22, onComplete: flicker });
            };
            flicker();
        }
        back.position.set(-view.w * 0.04, Math.min(0, feet - height * 0.68));
        gsap.fromTo(back, { x: -view.w * 0.055 }, { x: -view.w * 0.025, duration: 14, yoyo: true, repeat: -1, ease: "sine.inOut" });
        // Darkens the sky so the top of the interface stays readable.
        const shade = new Sprite(art.fadeDown);
        shade.tint = 0x05070b;
        shade.alpha = 0.6;
        shade.position.y = -back.y;
        shade.setSize(width, 300);
        back.addChild(shade);
        return back;
    }

    stand(id: HeroId): HeroStand {
        return this.stands.get(id)!;
    }

    get bossChest(): { x: number; y: number; } {
        const k = view.compact ? 0.72 : 1;
        return { x: this.boss.x - 70 * k, y: this.boss.y - 170 * k };
    }

    update(ticker: Ticker): void {
        for (const stand of this.stands.values()) {
            stand.actor.update(ticker);
        }
        this.boss.update(ticker);
        this.fx.update(ticker);
    }

    /** Behind the main menu only the beast is shown, a little closer. */
    showAsMenuBackdrop(): void {
        this.hud.visible = false;
        for (const stand of this.stands.values()) {
            stand.actor.visible = false;
        }
        this.world.pivot.set(view.w, this.floor);
        this.world.position.set(view.w + 30, this.floor + (view.compact ? 150 : 170));
        this.world.scale.set(1.3);
    }

    setActive(hero: HeroId | null): void {
        for (const stand of this.stands.values()) {
            stand.ring.visible = stand.id === hero;
        }
    }

    setTargets(ids: HeroId[] | null, onPick: (hero: HeroId) => void = () => { }): void {
        this.targets = ids ? { ids, onPick } : null;
        for (const stand of this.stands.values()) {
            const legal = ids?.includes(stand.id) ?? false;
            stand.targetRing.visible = legal;
            stand.actor.alpha = ids && !legal ? 0.45 : 1;
        }
    }

    /** `predict` shows the known losses of this round inside the health bars. */
    sync(state: GameState, predict: boolean, animate = true): void {
        const predictions = predict ? forecast(state) : null;
        for (const id of HERO_IDS) {
            this.stand(id).sync(state, predictions?.[id] ?? null, animate);
        }

        const { boss } = state;
        this.bossBar.set(boss.hp, boss.maxHp, boss.hp, animate);
        const entries: StatusEntry[] = [];
        if (boss.fury > 0) {
            entries.push({ id: "fury", value: boss.fury });
        }
        if (boss.bleed > 0) {
            entries.push({ id: "bleed", value: boss.bleed });
        }
        if (boss.stagger > 0) {
            entries.push({ id: "stagger", value: boss.stagger });
        }
        if (boss.openings > 0) {
            entries.push({ id: "openings", value: boss.openings });
        }
        if (state.intent.disabled) {
            entries.push({ id: "disabled" });
        }
        this.bossStatuses.set(entries);
        this.syncTitle(state);
        this.syncCorner(state);
        this.syncIntent(state, predict);

        const prey = predict && state.intent.action === "rend" ? preyOf(state) : null;
        this.preyMark.visible = prey !== null;
        if (prey) {
            this.preyMark.position.set(this.stand(prey).x, this.stand(prey).above.y - 50);
        }
    }

    private syncTitle(state: GameState): void {
        clear(this.bossTitle);
        const name = label(S().bossName, 25, { font: "head", shadow: true });
        fitWidth(name, this.bossWidth - (state.boss.enraged ? 130 : 0));
        this.bossTitle.addChild(name);
        if (state.boss.enraged) {
            const enraged = label(ui("enraged"), 21, { weight: "800", color: COLORS.ember, shadow: true });
            enraged.anchor.set(1, 0);
            enraged.position.set(this.bossWidth, 3);
            this.bossTitle.addChild(enraged);
        }
    }

    private syncCorner(state: GameState): void {
        clear(this.corner);
        const title = label(ui("hunt", { n: state.hunt }), 25, { font: "head", shadow: true });
        title.position.set(20, 10);
        const round = label(ui("round", { n: state.round }), 21, { shadow: true, color: COLORS.muted });
        round.position.set(20 + title.width + 16, 13);
        const y = 72;
        const buttons: [string, () => void, number, "supplies" | null][] = [
            [String(state.supplies), this.callbacks.onSupplies, 84, "supplies"],
            [ui("decks"), this.callbacks.onDecks, 104, null],
            ["?", this.callbacks.onHelp, 48, null],
            [ui("menu"), this.callbacks.onMenu, 84, null],
        ];
        let x = 20;
        this.corner.addChild(title, round);
        for (const [text, onTap, width, icon] of buttons) {
            const button = new Button({ text, width, height: 46, size: 20, onTap, ...(icon ? { icon: art.statuses[icon] } : {}) });
            button.at(x + width / 2, y);
            if (icon) {
                button.setEnabled(!state.treatedThisRound && state.supplies > 0);
            }
            this.corner.addChild(button);
            x += width + 9;
        }
    }

    private syncIntent(state: GameState, visible: boolean): void {
        this.intentBox.visible = visible;
        if (!visible) {
            return;
        }
        const { action, disabled } = state.intent;
        const key = JSON.stringify([action, disabled, state.boss.fury, state.boss.stagger, document.documentElement.lang]);
        if (key === this.intentKey) {
            return;
        }
        this.intentKey = key;
        clear(this.intentBox);
        const left = 384;
        const width = Math.min(560, view.w - this.bossWidth - 40 - left);
        const height = 150;
        const text = describeIntent(state, action);
        const box = panel(width, height, { border: 0.26, alpha: 0.86 });
        const caption = label(ui("intent"), 16, { weight: "700", color: COLORS.ember });
        caption.position.set(20, 13);
        const name = label(S().actions[action].name, 25, { font: "head" });
        fitWidth(name, width - 40);
        name.position.set(20, 28);
        const main = fitText(text.main, width - 40, 40, 18, 13, COLORS.parchment);
        main.position.set(20, 57);
        const riderText = `${S().actions[action].rider}: ${disabled ? ui("disabled").toLowerCase() : text.rider}`;
        const rider = fitText(riderText, width - 40, 38, 18, 13, disabled ? COLORS.good : 0xffb070);
        rider.position.set(20, 101);
        this.intentBox.addChild(box, caption, name, main, rider);
        this.intentBox.position.set(left, 10);
        gsap.fromTo(this.intentBox, { alpha: 0.3 }, { alpha: 1, duration: 0.3 });
    }

    override destroy(): void {
        this.tooltip.hide();
        stopTweens(this);
        super.destroy({ children: true });
    }
}
