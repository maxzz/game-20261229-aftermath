/** Connects input, rules, views and saving. The rules decide what is legal; this file only asks. */

import gsap from "gsap";
import { Container, type Application } from "pixi.js";
import { applyEdit, type Edit } from "../debug/edits";
import type { DebugHost } from "../debug/install";
import { inBattle, screenOf, stateFor, withDiscards, type ScreenId, type WindowId } from "../debug/screens";
import { abilitiesOf, activeHeroId, apply, discardedCards, legalTargets, mustDiscard, negativeStatuses, newRun, readyDice, tierIndexFor, tiersOf, validate } from "../game/rules";
import type { AbilityId, Action, GameState, HeroId, Tier } from "../game/types";
import { errorText, setLang, ui } from "../i18n";
import { audio } from "./audio";
import { CommandPanel } from "./commandPanel";
import { Director } from "./director";
import * as overlays from "./overlays";
import { Stage } from "./stage";
import { clearRun, loadRun, loadSettings, saveRun, saveSettings, type Settings } from "./storage";
import { clear, COLORS, dispose, label, panel, updateView, view } from "./theme";
import { Button, Tooltip } from "./widgets";

type Targeting = { legal: HeroId[]; pick: (hero: HeroId) => void; prompt: string; };

const newSeed = (): number => crypto.getRandomValues(new Int32Array(1))[0]!;

export class Game {
    private readonly settings: Settings = loadSettings();
    private state: GameState | null = null;
    /** Where the running animation will end. */
    private nextState: GameState | null = null;
    private busy = false;
    /** Debug changes waiting for the running animation. */
    private readonly waiting: (() => void)[] = [];
    private selectedDie: number | null = null;
    private targeting: Targeting | null = null;
    private relayoutPending = false;
    private overlayBuilder: (() => Container) | null = null;
    private overlayClosable = false;
    private overlayWindow: WindowId | null = null;

    private readonly root = new Container();
    private readonly stageLayer = new Container();
    private readonly panelLayer = new Container();
    private readonly promptLayer = new Container();
    private readonly bannerLayer = new Container();
    private readonly overlayLayer = new Container();
    private readonly tooltip = new Tooltip();
    private stage!: Stage;
    private panel: CommandPanel | null = null;
    private readonly director = new Director(() => this.stage, this.bannerLayer);

    constructor(private readonly app: Application) {
        setLang(this.settings.lang);
        this.root.addChild(
            this.stageLayer, this.panelLayer, this.promptLayer, this.bannerLayer, this.overlayLayer, this.tooltip,
        );
        app.stage.addChild(this.root);
        app.ticker.add((ticker) => this.stage && !this.stage.destroyed && this.stage.update(ticker));
        app.renderer.on("resize", () => this.requestLayout());
        window.addEventListener("keydown", (event) => this.onKey(event));
        window.addEventListener("pointerdown", () => audio.unlock());
        audio.setEnabled(this.settings.sound);
        this.layout();
        this.showMenu();
    }

    /** For the browser console, automated play and the debug window. */
    get debug(): DebugHost & { state: GameState | null; busy: boolean; act: (action: Action) => Promise<void>; } {
        const settled = this.nextState ?? this.state;
        return {
            state: this.state, busy: this.busy, act: (action) => this.act(action),
            settled, screen: this.overlayWindow ?? screenOf(settled),
            edit: (change) => this.whenIdle(() => this.edit(change)),
            goTo: (screen, restart) => this.whenIdle(() => {
                const { difficulty, order } = this.settings;
                this.openScreen(stateFor(screen, this.state, { seed: newSeed(), difficulty, order }, restart), screen);
            }),
            restore: (state, screen) => this.openScreen(state, screen),
        };
    }

    // ── Layout ───────────────────────────────────────────────────────────────

    private requestLayout(): void {
        if (this.busy) {
            this.relayoutPending = true;
        } else {
            this.layout();
        }
    }

    /** Rebuilds every view for the current window size and language. */
    private layout(): void {
        this.relayoutPending = false;
        const { width, height } = this.app.screen;
        updateView(width, height, this.app.renderer.resolution);
        this.root.scale.set(view.scale);
        this.buildStage();
        if (this.panel) {
            dispose(this.panel);
        }
        this.panel = null;
        if (this.state) {
            this.buildPanel();
        }
        this.setTargeting(null);
        if (this.overlayBuilder) {
            this.showOverlay(this.overlayBuilder, this.overlayClosable, this.overlayWindow);
        }
        this.refresh();
    }

    private buildStage(): void {
        this.stage?.destroy();
        const state = this.state ?? newRun(1, "standard", this.settings.order).state;
        this.stage = new Stage(state, this.tooltip, {
            onHero: (hero) => !this.busy && this.showHero(hero),
            onSupplies: () => this.startTreatment(),
            onDecks: () => this.toggleDecks(),
            onHelp: () => this.showHelp(),
            onMenu: () => this.showPause(),
        });
        this.stageLayer.addChild(this.stage);
        if (!this.state) {
            this.stage.showAsMenuBackdrop();
        }
    }

    private buildPanel(): void {
        this.panel = new CommandPanel(this.tooltip, {
            onDie: (id) => this.chooseDie(id),
            onAbility: (ability) => this.chooseAbility(ability),
            onFaceBoss: () => void this.act({ type: "faceBoss" }),
            onTreat: () => this.startTreatment(),
            onPortrait: () => {
                const hero = this.state && activeHeroId(this.state);
                if (hero) {
                    this.showHero(hero);
                }
            },
        });
        this.panelLayer.addChild(this.panel);
    }

    /** Redraws everything that depends on the state and the current selection. */
    private refresh(): void {
        if (!this.state || !this.panel) {
            return;
        }
        const hero = activeHeroId(this.state);
        if (hero) {
            const ready = readyDice(this.state.heroes[hero]);
            if (!ready.some(
                (d) => d.id === this.selectedDie
            )) {
                this.selectedDie = ready[0]?.id ?? null;
            }
        }
        this.stage.sync(this.state, this.state.phase === "heroes" || this.state.phase === "bossReady");
        this.stage.setActive(this.busy ? null : hero);
        this.panel.sync(this.state, this.selectedDie, this.busy);
        this.drawPrompt();
    }

    private drawPrompt(): void {
        clear(this.promptLayer);
        if (this.busy || !this.state) {
            return;
        }
        const hero = activeHeroId(this.state);
        const text = this.targeting?.prompt ?? (hero && mustDiscard(this.state.heroes[hero]) ? ui("discardDie") : null);
        if (!text) {
            return;
        }
        const message = label(text, 25, { weight: "700", color: COLORS.gold });
        const width = message.width + (this.targeting ? 200 : 56);
        const box = panel(width, 62, { border: 0.24, alpha: 0.96 });
        message.position.set(28, 17);
        const prompt = new Container();
        prompt.addChild(box, message);
        if (this.targeting) {
            prompt.addChild(new Button({ width: 130, height: 42, text: ui("cancel"), size: 19, onTap: () => this.setTargeting(null) }).at(width - 82, 31));
        }
        prompt.position.set(Math.max(20, view.w * 0.72 - width / 2), view.h - view.panelHeight - 70);
        this.promptLayer.addChild(prompt);
        gsap.from(prompt, { y: prompt.y + 16, alpha: 0, duration: 0.18 });
    }

    private toast(text: string): void {
        const box = new Container();
        const message = label(text, 24, { weight: "700", outline: true, color: 0xffc49a });
        message.anchor.set(0.5);
        box.addChild(message);
        box.position.set(view.w * 0.72, view.h - view.panelHeight - 36);
        this.bannerLayer.addChild(box);
        gsap.timeline({ onComplete: () => box.destroy({ children: true }) })
            .from(box, { y: box.y + 14, alpha: 0, duration: 0.15 })
            .to(box, { alpha: 0, duration: 0.3 }, 1.5);
    }

    // ── Overlays ─────────────────────────────────────────────────────────────

    private showOverlay(build: () => Container, closable = true, window: WindowId | null = null): void {
        this.tooltip.hide();
        clear(this.overlayLayer);
        this.overlayBuilder = build;
        this.overlayClosable = closable;
        this.overlayWindow = window;
        this.overlayLayer.addChild(build());
        this.showBattleUi(closable);
    }

    private closeOverlay(): void {
        this.tooltip.hide();
        clear(this.overlayLayer);
        this.overlayBuilder = null;
        this.overlayWindow = null;
        this.showBattleUi(true);
    }

    /** The camp and the results replace the fight, so its bars and buttons step aside. */
    private showBattleUi(visible: boolean): void {
        this.stage.hud.visible = visible && this.state !== null;
        if (this.panel) {
            this.panel.visible = visible;
        }
    }

    private changeSettings(change: Partial<Settings>, rebuild: boolean): void {
        Object.assign(this.settings, change);
        saveSettings(this.settings);
        if (change.sound !== undefined) {
            audio.setEnabled(change.sound);
        }
        if (change.speed) {
            gsap.globalTimeline.timeScale(change.speed);
        }
        if (change.lang) {
            setLang(change.lang);
            this.requestLayout();
        } else if (change.order && !this.state) {
            this.buildStage();
        }
        if (rebuild && this.overlayBuilder) {
            this.showOverlay(this.overlayBuilder, this.overlayClosable, this.overlayWindow);
        }
    }

    private showMenu(): void {
        this.state = null;
        if (this.panel) {
            dispose(this.panel);
        }
        this.panel = null;
        clear(this.promptLayer);
        this.buildStage();
        this.showOverlay(() => overlays.menuOverlay(this.settings, {
            onNew: () => void this.startRun(),
            onContinue: loadRun() ? () => this.continueRun() : null,
            onHelp: () => this.showHelp(),
            onSettings: (change, rebuild) => this.changeSettings(change, rebuild),
        }), false);
    }

    /** Help returns to whatever was open before it. */
    private showHelp(): void {
        const previous = this.overlayBuilder;
        const closable = this.overlayClosable;
        const window = this.overlayWindow;
        this.showOverlay(() => overlays.helpOverlay(() => (previous ? this.showOverlay(previous, closable, window) : this.closeOverlay())), true, "help");
    }

    private showPause(): void {
        this.showOverlay(() => overlays.pauseOverlay(this.settings, {
            onClose: () => this.closeOverlay(),
            onHelp: () => this.showHelp(),
            onSettings: (change, rebuild) => this.changeSettings(change, rebuild),
            onAbandon: () => {
                if (this.busy) {
                    return;
                }
                clearRun();
                this.showMenu();
            },
        }), true, "pause");
    }

    private toggleDecks(): void {
        if (this.state) {
            this.showOverlay(() => overlays.decksOverlay(this.state!, () => this.closeOverlay()), true, "decks");
        }
    }

    private showHero(hero: HeroId): void {
        this.showOverlay(() => overlays.heroOverlay(this.state!, hero, () => this.closeOverlay()), true, `hero:${hero}`);
    }

    // ── Run flow ─────────────────────────────────────────────────────────────

    private async startRun(): Promise<void> {
        this.closeOverlay();
        const { state, events } = newRun(newSeed(), this.settings.difficulty, this.settings.order);
        this.state = events[0]!.state;
        this.layout();
        await this.playStep(state, events);
        if (!this.settings.seenHelp) {
            this.changeSettings({ seenHelp: true }, false);
            this.showHelp();
        }
    }

    private continueRun(): void {
        this.closeOverlay();
        this.state = loadRun();
        this.layout();
        this.afterStep();
    }

    private async act(action: Action): Promise<void> {
        if (!this.state || this.busy) {
            return;
        }
        const problem = validate(this.state, action);
        if (problem) {
            this.toast(errorText(problem));
            return;
        }
        this.setTargeting(null);
        const { state, events } = apply(this.state, action);
        if (action.type === "nextHunt") {
            this.closeOverlay();
            this.state = events[0]!.state;
            this.layout();
        }
        await this.playStep(state, events);
    }

    private async playStep(state: GameState, events: ReturnType<typeof apply>["events"]): Promise<void> {
        // Saved before the animation: closing the tab cannot undo a decision.
        if (state.phase === "victory" || state.phase === "defeat") {
            clearRun();
        } else {
            saveRun(state);
        }
        gsap.globalTimeline.timeScale(this.settings.speed);
        this.busy = true;
        this.nextState = state;
        this.panel?.sync(this.state!, this.selectedDie, true);
        clear(this.promptLayer);
        try {
            await this.director.play(events);
        } finally {
            this.state = state;
            this.nextState = null;
            this.busy = false;
        }
        if (this.relayoutPending) {
            this.layout();
        }
        this.afterStep();
        this.runWaiting();
    }

    private afterStep(): void {
        this.refresh();
        const state = this.state!;
        if (state.phase === "upgrades") {
            const choice = { upgrades: {} as Partial<Record<HeroId, string>>, order: [...state.order] };
            const build = (): Container => overlays.campOverlay(this.state!, this.tooltip, choice, () => this.showOverlay(build, false),
                () => void this.act({ type: "nextHunt", upgrades: Object.values(choice.upgrades), order: choice.order }));
            this.showOverlay(build, false);
        } else if (state.phase === "victory" || state.phase === "defeat") {
            this.showOverlay(() => overlays.endOverlay(this.state!, () => void this.startRun(), () => this.showMenu()), false);
        }
    }

    // ── Player choices ───────────────────────────────────────────────────────

    private chooseDie(id: number): void {
        if (!this.state || this.busy) {
            return;
        }
        const hero = activeHeroId(this.state);
        if (!hero) {
            return;
        }
        if (mustDiscard(this.state.heroes[hero])) {
            void this.act({ type: "discardDie", dieId: id });
            return;
        }
        if (this.selectedDie === id && !this.targeting) {
            return;
        }
        this.selectedDie = id;
        this.setTargeting(null);
        audio.play("click");
        this.refresh();
    }

    private chooseAbility(ability: AbilityId): void {
        const { state } = this;
        if (!state || this.busy || this.selectedDie === null) {
            return;
        }
        const heroId = activeHeroId(state);
        if (!heroId) {
            return;
        }
        const hero = state.heroes[heroId];
        const die = hero.dice.find(
            (d) => d.id === this.selectedDie && d.state === "ready"
        );
        if (mustDiscard(hero)) {
            return this.toast(errorText("discardFirst"));
        }
        if (!die) {
            return this.toast(errorText("badDie"));
        }
        if (hero.usedAbilities.includes(ability)) {
            return this.toast(errorText("alreadyUsed"));
        }
        const tiers = tiersOf(state, ability);
        const tier = tiers[tierIndexFor(tiers, die.value)]!;
        const base = { type: "useAbility" as const, dieId: die.id, ability };

        const removal = tier.effects.find(
            (e) => e.op === "removeCards"
        );
        if (removal?.op === "removeCards") {
            const available = discardedCards(state).map(
                (c) => c.card.uid
            );
            if (available.length <= removal.n) {
                return void this.act({ ...base, cards: available });
            }
            this.showOverlay(() => overlays.removeCardsOverlay(state, removal.n, (cards) => {
                this.closeOverlay();
                void this.act({ ...base, cards });
            }, () => this.closeOverlay()), true, "removeCards");
            return;
        }
        if (tier.target === "none") {
            return void this.act(base);
        }
        const legal = legalTargets(state, heroId, tier);
        // With no ally left standing the ability can still not be aimed, so say why.
        if (legal.length === 0) {
            return this.toast(errorText("badTarget"));
        }
        this.setTargeting({ legal, prompt: ui("chooseTarget"), pick: (target) => this.pickTarget(base, tier, target) });
    }

    private pickTarget(base: { type: "useAbility"; dieId: number; ability: AbilityId; }, tier: Tier, target: HeroId): void {
        const takesOne = tier.effects.some(
            (e) => e.op === "absorb" && e.mode === "one"
        );
        const statuses = negativeStatuses(this.state!.heroes[target]);
        if (takesOne && statuses.length > 1) {
            this.showOverlay(() => overlays.statusOverlay(statuses, (status) => {
                this.closeOverlay();
                void this.act({ ...base, target, status });
            }, () => this.closeOverlay()), true, "status");
            return;
        }
        void this.act({ ...base, target });
    }

    private startTreatment(): void {
        const { state } = this;
        if (!state || this.busy) {
            return;
        }
        if (state.treatedThisRound) {
            return this.toast(errorText("treatedAlready"));
        }
        const legal = state.order.filter(
            (target) => validate(state, { type: "treat", target }) === null
        );
        if (legal.length === 0) {
            return this.toast(errorText(state.supplies < 1 ? "noSupplies" : "nothingToTreat"));
        }
        this.setTargeting({ legal, prompt: ui("chooseTreat"), pick: (target) => void this.act({ type: "treat", target }) });
    }

    private setTargeting(targeting: Targeting | null): void {
        this.targeting = targeting;
        this.stage.setTargets(targeting?.legal ?? null, targeting?.pick);
        this.drawPrompt();
    }

    // ── Debug mode ───────────────────────────────────────────────────────────

    /** An animation in progress ends in a known state, so it is rushed through before a debug change applies. */
    private whenIdle(change: () => void): void {
        this.waiting.push(change);
        if (this.busy) {
            gsap.globalTimeline.timeScale(20);
        } else {
            this.runWaiting();
        }
    }

    private runWaiting(): void {
        if (this.waiting.length > 0) {
            gsap.globalTimeline.timeScale(this.settings.speed);
        }
        // A change may start an animation of its own; the rest then waits for that one.
        while (!this.busy && this.waiting.length > 0) {
            this.waiting.shift()!();
        }
    }

    private edit(change: Edit): void {
        if (!this.state) {
            return;
        }
        const { state, events } = applyEdit(this.state, change);
        this.setTargeting(null);
        if (events.length > 0) {
            this.closeOverlay();
            void this.playStep(state, events);
            return;
        }
        this.state = state;
        this.keepRun(state);
        for (const { id, actor } of this.stage.stands.values()) {
            if (actor.down && !state.heroes[id].fallen) {
                actor.rise();
            } else if (!actor.down && state.heroes[id].fallen) {
                actor.snap(true, -1);
            }
        }
        this.refresh();
        if (this.overlayBuilder) {
            this.showOverlay(this.overlayBuilder, this.overlayClosable, this.overlayWindow);
        }
    }

    /** Shows a screen without playing its way there. `state` has to fit the screen, see `stateFor`. */
    private openScreen(state: GameState | null, screen: ScreenId): void {
        if (state) {
            this.closeOverlay();
            this.setTargeting(null);
            if (state !== this.state) {
                this.state = state;
                this.layout();
            }
            // A beaten beast has already left the arena.
            this.stage.boss.visible = state.boss.hp > 0;
            this.afterStep();
            // Last, so a state that cannot be shown never replaces the saved run.
            this.keepRun(state);
        } else {
            this.showMenu();
        }

        if (screen === "help") {
            this.showHelp();
        } else if (screen === "pause") {
            this.showPause();
        } else if (screen === "decks") {
            this.toggleDecks();
        } else if (screen === "removeCards") {
            const close = () => this.closeOverlay();
            this.showOverlay(() => overlays.removeCardsOverlay(withDiscards(this.state!), 2, close, close), true, screen);
        } else if (screen === "status") {
            const close = () => this.closeOverlay();
            this.showOverlay(() => overlays.statusOverlay(["bleed", "impaired", "exposed"], close, close), true, screen);
        } else if (screen.startsWith("hero:")) {
            this.showHero(screen.slice(5) as HeroId);
        }
    }

    /** End screens opened from the debug window leave the saved run alone, so it can still be continued. */
    private keepRun(state: GameState): void {
        if (inBattle(state) || state.phase === "upgrades") {
            saveRun(state);
        }
    }

    // ── Keyboard (physical keys, so any layout works) ────────────────────────

    private onKey(event: KeyboardEvent): void {
        audio.unlock();
        if (event.repeat) {
            return;
        }
        if (event.code === "Escape") {
            if (this.overlayBuilder) {
                if (this.overlayClosable) {
                    this.closeOverlay();
                }
            } else if (this.targeting) {
                this.setTargeting(null);
            } else if (this.state) {
                this.showPause();
            }
            return;
        }
        const { state } = this;
        if (!state || this.busy || this.overlayBuilder) {
            return;
        }
        const hero = activeHeroId(state);
        const dieIndex = ["KeyQ", "KeyW", "KeyE"].indexOf(event.code);
        const digit = /^(?:Digit|Numpad)([1-5])$/.exec(event.code);
        if (dieIndex >= 0 && hero) {
            const die = state.heroes[hero].dice.filter(
                (d) => d.state !== "discarded"
            )[dieIndex];
            if (die?.state === "ready") {
                this.chooseDie(die.id);
            }
        } else if (digit) {
            const index = Number(digit[1]) - 1;
            if (this.targeting) {
                const target = state.order[index];
                if (target && this.targeting.legal.includes(target)) {
                    this.targeting.pick(target);
                }
            } else if (hero) {
                this.chooseAbility(abilitiesOf(hero)[index]!.id);
            }
        } else if (event.code === "Space" && state.phase === "bossReady") {
            event.preventDefault();
            void this.act({ type: "faceBoss" });
        } else if (event.code === "KeyT") {
            this.startTreatment();
        } else if (event.code === "KeyD") {
            this.toggleDecks();
        }
    }
}
