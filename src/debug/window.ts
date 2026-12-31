/**
 * The Debug button and its window. Plain DOM above the canvas, so number fields and lists work as usual.
 * The elements are built once; `sync` copies the current game state into them.
 */

import { BOSS_ACTIONS, HERO_IDS, RULES } from "../game/data";
import type { BossActionId, GameState, HeroId } from "../game/types";
import { en } from "../i18n/en";
import {
    liveDice, MAX_STATUS, setBossHealth, setBossStatus, setDie, setEnraged, setHeroCondition, setHeroHealth, setHeroStatus,
    setIntent, setIntentBroken, setRound, setSupplies, type Edit,
} from "./edits";
import type { DebugHost } from "./install";
import { inBattle, SCREEN_GROUPS, type ScreenId } from "./screens";

const CSS = `
.debug-tool { position: fixed; z-index: 10; box-sizing: border-box; font: 500 13px/1.3 system-ui, sans-serif; color: #f1e6cf; }
.debug-tool[hidden], .debug-tool [hidden] { display: none; }
.debug-tool button, .debug-tool input, .debug-tool select { font: inherit; color: inherit; background: #0c0e12; border: 1px solid #6d5636; border-radius: 3px; padding: 2px 5px; box-sizing: border-box; }
.debug-tool button, .debug-tool select, .debug-tool input[type=checkbox] { cursor: pointer; }
.debug-tool :disabled { opacity: 0.4; cursor: default; }
.debug-tool :focus-visible { outline: 2px solid #f3bf4a; outline-offset: 1px; }
button.debug-tool { top: 18vh; right: 8px; padding: 3px 10px; font-weight: 700; color: #20120a; background: #f3bf4a; border: 1px solid #6d5636; border-radius: 4px; cursor: pointer; }
section.debug-tool { width: max-content; max-width: calc(100vw - 16px); max-height: calc(100vh - 16px); overflow: auto; padding: 0 12px 12px; background: #1b2028; border: 1px solid #c39252; border-radius: 6px; box-shadow: 0 8px 28px rgb(0 0 0 / 0.6); }
.debug-tool header { display: flex; align-items: center; margin: 0 -12px 8px; padding: 6px 12px; background: #2b323d; }
.debug-tool header b { flex: 1; cursor: move; touch-action: none; user-select: none; color: #f3bf4a; }
.debug-tool h2 { margin: 12px 0 4px; font-size: 13px; color: #f3bf4a; }
.debug-tool table { border-collapse: collapse; }
.debug-tool th { padding: 0 8px 2px 0; font-weight: 500; font-size: 11px; text-align: left; color: #b3ab99; }
.debug-tool td { padding: 2px 8px 2px 0; white-space: nowrap; }
.debug-tool input[type=number] { width: 50px; }
.debug-tool input[type=checkbox] { width: 15px; height: 15px; margin: 0; vertical-align: middle; accent-color: #f3bf4a; }
.debug-tool .row { display: flex; align-items: center; gap: 8px; }
.debug-tool .row select { flex: 1; min-width: 0; }
.debug-tool .dice { display: flex; gap: 4px; min-width: 158px; }
`;

type Child = Node | string;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, ...children: Child[]): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    node.append(...children);
    return node;
}

function tableRow(tag: "td" | "th", cells: Child[]): HTMLTableRowElement {
    return element("tr", ...cells.map(
        (cell) => element(tag, cell)
    ));
}

interface NumberField {
    label: string;
    min: number;
    max: number | ((state: GameState) => number);
    /** Null when there is nothing to show, such as a third die. */
    read: (state: GameState) => number | null;
    edit: (value: number) => Edit;
    enabled: (state: GameState) => boolean;
}

export class DebugWindow {
    private readonly button = element("button", "Debug");
    private readonly box = element("section");
    private readonly updates: ((state: GameState | null) => void)[] = [];
    private isOpen = false;
    private at: { x: number; y: number; } | null = null;

    constructor(private readonly host: () => DebugHost) {
        this.button.type = "button";
        this.button.className = this.box.className = "debug-tool";
        this.button.hidden = this.box.hidden = true;
        this.box.setAttribute("aria-label", "Debug");
        this.button.addEventListener("click", () => {
            this.button.blur();
            this.setOpen(!this.isOpen);
        });
        // The game listens on the window: digits typed here must not use abilities.
        this.box.addEventListener("keydown", (event) => event.stopPropagation());
        window.addEventListener("resize", () => this.sync());

        this.box.append(this.buildHeader(), this.buildScreens(), ...this.buildHeroes(), ...this.buildBeast(), ...this.buildRound());
        document.head.append(element("style", CSS));
        document.body.append(this.button, this.box);
    }

    /** What has to survive a reload. */
    get placement(): { open: boolean; at: { x: number; y: number; } | null; } {
        return { open: this.isOpen, at: this.at };
    }

    show(open: boolean, at: { x: number; y: number; } | null): void {
        this.button.hidden = false;
        this.at = at;
        this.setOpen(open);
    }

    hide(): void {
        this.button.hidden = true;
        this.setOpen(false);
    }

    sync(): void {
        if (!this.isOpen) {
            return;
        }
        const { settled } = this.host();
        for (const update of this.updates) {
            update(settled);
        }
        // The values decide how wide the window is.
        this.place();
    }

    private setOpen(open: boolean): void {
        this.isOpen = open;
        this.box.hidden = !open;
        this.sync();
    }

    /** Under the button at first, then wherever it was dragged, but never out of reach. */
    private place(): void {
        const { offsetWidth: width, offsetHeight: height } = this.box;
        const x = this.at?.x ?? window.innerWidth - width - 8;
        const y = this.at?.y ?? this.button.getBoundingClientRect().bottom + 6;
        this.box.style.left = `${Math.max(8, Math.min(window.innerWidth - width - 8, x))}px`;
        this.box.style.top = `${Math.max(8, Math.min(window.innerHeight - height - 8, y))}px`;
    }

    // ── Sections ─────────────────────────────────────────────────────────────

    private buildHeader(): HTMLElement {
        const title = element("b", "Debug");
        title.addEventListener("pointerdown", (event) => {
            const { left, top } = this.box.getBoundingClientRect();
            const grip = { x: event.clientX - left, y: event.clientY - top };
            title.setPointerCapture(event.pointerId);
            title.onpointermove = (move) => {
                this.at = { x: move.clientX - grip.x, y: move.clientY - grip.y };
                this.place();
            };
        });
        title.addEventListener("lostpointercapture", () => (title.onpointermove = null));
        return element("header", title, this.action("Close", () => this.setOpen(false)));
    }

    private buildScreens(): HTMLElement {
        const select = element("select", ...SCREEN_GROUPS.map(
            ({ title, screens }) => {
                const group = element("optgroup", ...screens.map(
                    ([id, name]) => new Option(name, id)
                ));
                group.label = title;
                return group;
            }
        ));
        select.addEventListener("change", () => {
            select.blur();
            this.host().goTo(select.value as ScreenId);
            this.sync();
        });
        this.updates.push(() => (select.value = this.host().screen));
        const restart = this.action("Restart", () => this.host().goTo(this.host().screen, true));
        restart.title = "Start the current screen again";
        const row = element("div", element("label", "Screen "), select, restart);
        row.className = "row";
        select.ariaLabel = "Screen";
        return row;
    }

    private buildHeroes(): HTMLElement[] {
        const { bleed, poised, impaired, exposed, focus } = en.statuses;
        const table = element("table", tableRow("th", [
            "", "Health", bleed.name, "Regen", poised.name, impaired.name, exposed.name, focus.name, "Dice",
        ]));
        for (const id of HERO_IDS) {
            table.append(tableRow("td", this.heroCells(id)));
        }
        return [element("h2", "Heroes"), table];
    }

    private heroCells(id: HeroId): Child[] {
        const { name } = en.heroes[id];
        const playing = (state: GameState) => (inBattle(state) || state.phase === "upgrades") && state.order.includes(id);
        const standing = (state: GameState) => playing(state) && !state.heroes[id].fallen;
        const status = (key: "bleed" | "regen" | "poised") => this.number({
            label: `${name}: ${en.statuses[key].name}`, min: 0, max: MAX_STATUS, enabled: standing,
            read: (state) => state.heroes[id][key], edit: (value) => setHeroStatus(id, key, value),
        });
        const condition = (key: "impaired" | "exposed" | "focus") => this.checkbox(
            `${name}: ${en.statuses[key].name}`, standing,
            (state) => state.heroes[id][key], (on) => setHeroCondition(id, key, on),
        );
        const dice = element("div", ...[0, 1, 2].map(
            (index) => this.number({
                label: `${name}: die ${index + 1}`, min: 1, max: 12,
                read: (state) => liveDice(state.heroes[id])[index]?.value ?? null, edit: (value) => setDie(id, index, value),
                enabled: (state) => inBattle(state) && standing(state) && liveDice(state.heroes[id])[index]?.state === "ready",
            })
        ));
        dice.className = "dice";
        const health = this.health(
            name, playing, (state) => state.heroes[id], (value) => setHeroHealth(id, value),
        );
        return [
            name, health, status("bleed"), status("regen"), status("poised"),
            condition("impaired"), condition("exposed"), condition("focus"), dice,
        ];
    }

    private buildBeast(): HTMLElement[] {
        const { bleed, stagger, openings, fury } = en.statuses;
        const status = (key: "bleed" | "stagger" | "openings" | "fury") => this.number({
            label: `Beast: ${en.statuses[key].name}`, min: 0, max: MAX_STATUS, enabled: inBattle,
            read: (state) => state.boss[key], edit: (value) => setBossStatus(key, value),
        });
        const intent = element("select", ...BOSS_ACTIONS.map(
            (action) => new Option(en.actions[action].name, action)
        ));
        intent.ariaLabel = "Beast: intent";
        intent.addEventListener("change", () => {
            intent.blur();
            this.change(setIntent(intent.value as BossActionId));
        });
        this.updates.push((state) => {
            intent.disabled = !state || !inBattle(state);
            intent.value = state?.intent.action ?? "";
        });
        const table = element(
            "table",
            tableRow("th", ["Health", bleed.name, stagger.name, openings.name, fury.name, "Enraged", "Intent", "Broken"]),
            tableRow("td", [
                this.health("Beast", inBattle, (state) => state.boss, setBossHealth),
                status("bleed"), status("stagger"), status("openings"), status("fury"),
                this.checkbox("Beast: Enraged", inBattle, (state) => state.boss.enraged, setEnraged),
                intent,
                this.checkbox("Beast: follow-through broken", inBattle, (state) => state.intent.disabled, setIntentBroken),
            ]),
        );
        return [element("h2", en.bossName), table];
    }

    private buildRound(): HTMLElement[] {
        const row = element(
            "div",
            "Round", this.number({
                label: "Round", min: 1, max: MAX_STATUS, enabled: inBattle, read: (state) => state.round, edit: setRound,
            }),
            "Supplies", this.number({
                label: "Supplies", min: 0, max: RULES.maxSupplies, enabled: inBattle, read: (state) => state.supplies, edit: setSupplies,
            }),
        );
        row.className = "row";
        return [element("h2", "Round"), row];
    }

    // ── Controls ─────────────────────────────────────────────────────────────

    private change(edit: Edit): void {
        this.host().edit(edit);
        this.sync();
    }

    private action(text: string, onClick: () => void): HTMLButtonElement {
        const button = element("button", text);
        button.type = "button";
        button.addEventListener("click", () => {
            button.blur();
            onClick();
            this.sync();
        });
        return button;
    }

    private health(
        name: string, enabled: (state: GameState) => boolean,
        read: (state: GameState) => { hp: number; maxHp: number; }, edit: (value: number) => Edit,
    ): HTMLElement {
        const limit = element("span");
        this.updates.push((state) => (limit.textContent = state ? ` / ${read(state).maxHp}` : ""));
        return element("span", this.number({
            label: `${name}: Health`, min: 0, max: (state) => read(state).maxHp, enabled, read: (state) => read(state).hp, edit,
        }), limit);
    }

    /** Applies on Enter, on leaving the field and on every arrow step, not on each typed digit. */
    private number({ label, min, max, read, edit, enabled }: NumberField): HTMLInputElement {
        const input = element("input");
        input.type = "number";
        input.ariaLabel = label;
        input.min = String(min);
        let typing = false;
        input.addEventListener("input", () => (typing = true));
        input.addEventListener("change", () => {
            typing = false;
            if (Number.isFinite(input.valueAsNumber)) {
                this.change(edit(input.valueAsNumber));
            } else {
                this.sync();
            }
        });
        input.addEventListener("blur", () => (typing = false));
        this.updates.push((state) => {
            const value = state && read(state);
            input.hidden = state !== null && value === null;
            input.disabled = !state || !enabled(state);
            if (state) {
                input.max = String(typeof max === "number" ? max : max(state));
            }
            if (!typing && input.value !== String(value ?? "")) {
                input.value = String(value ?? "");
            }
        });
        return input;
    }

    private checkbox(
        label: string, enabled: (state: GameState) => boolean, read: (state: GameState) => boolean, edit: (on: boolean) => Edit,
    ): HTMLInputElement {
        const input = element("input");
        input.type = "checkbox";
        input.ariaLabel = label;
        input.addEventListener("change", () => {
            // Hands the keyboard back to the game.
            input.blur();
            this.change(edit(input.checked));
        });
        this.updates.push((state) => {
            input.disabled = !state || !enabled(state);
            input.checked = state !== null && read(state);
        });
        return input;
    }
}
