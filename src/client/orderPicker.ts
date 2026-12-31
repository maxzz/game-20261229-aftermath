/** The acting order as a row of portraits: drag one to a new place, or tap two to swap them. */

import gsap from "gsap";
import { Container, Graphics, Rectangle, Sprite, type FederatedPointerEvent, type Text } from "pixi.js";
import { moveHero, partyOf, swapHeroes } from "../game/party";
import type { HeroId } from "../game/types";
import { S } from "../i18n";
import { art } from "./assets";
import { audio } from "./audio";
import { COLORS, fitWidth, HERO_COLORS, label } from "./theme";

const GAP = 16;
/** How far a press may wander, in screen pixels, and still be a tap. */
const TAP_SLOP = 8;
const CHECK_SIZE = 28;

export interface OrderPickerOptions {
    order: HeroId[];
    size: number;
    onOrder(order: HeroId[]): void;
    /** Adds a checkbox to every portrait. A hero without a tick stays behind. */
    bench?: {
        ids: HeroId[];
        onChange(ids: HeroId[]): void;
        /** The last hero with a tick was asked to stay behind too. */
        onRefuse(): void;
    };
}

interface Tile {
    /** Its origin is the centre of the portrait. */
    item: Container;
    portrait: Sprite;
    frame: Graphics;
    badge: Container;
    number: Text;
    name: Text;
    check: Graphics;
}

interface Press {
    id: HeroId;
    pointer: number;
    startX: number;
    startY: number;
    onCheck: boolean;
    /** Set once the press has become a drag: where the portrait is held, and the order to compare with at the end. */
    drag: { grip: number; before: HeroId[]; } | null;
}

export class OrderPicker extends Container {
    private readonly tiles = new Map<HeroId, Tile>();
    private order: HeroId[];
    private benched: HeroId[];
    private chosen: HeroId | null = null;
    private press: Press | null = null;

    /** Width of a row of `count` portraits. */
    static rowWidth(count: number, size: number): number {
        return count * (size + GAP) - GAP;
    }

    constructor(private readonly options: OrderPickerOptions) {
        super();
        this.order = [...options.order];
        this.benched = [...(options.bench?.ids ?? [])];
        this.order.forEach(
            (id, index) => {
                const tile = this.buildTile(id);
                tile.item.position.set(this.placeX(index), options.size / 2);
                this.tiles.set(id, tile);
                this.addChild(tile.item);
            }
        );
        this.eventMode = "static";
        this.on("globalpointermove", (event) => this.onMove(event));
        this.on("pointerup", (event) => this.onRelease(event));
        this.on("pointerupoutside", (event) => this.onRelease(event));
        this.redraw();
    }

    // ── Drawing ──────────────────────────────────────────────────────────────

    private buildTile(id: HeroId): Tile {
        const { size, bench } = this.options;
        const item = new Container();
        item.pivot.set(size / 2);
        // Opaque, so a portrait that is faded or dragged over another one stays readable.
        const back = new Graphics().rect(0, 0, size, size).fill(0x0c0e12);
        const portrait = new Sprite(art.portraits[id]);
        portrait.setSize(size);
        const frame = new Graphics();

        const badge = new Container();
        const number = label("", 20, { weight: "800" });
        number.anchor.set(0.5);
        badge.addChild(new Graphics().circle(0, 0, 14).fill(0x0c0e12), number);
        badge.position.set(13, 13);

        const name = label(S().heroes[id].name, 19, { font: "head" });
        fitWidth(name, size + 10);
        name.anchor.set(0.5, 0);
        name.position.set(size / 2, size + 4);

        const check = new Graphics();
        check.position.set(size - CHECK_SIZE + 4, -4);
        check.visible = bench !== undefined;
        check.eventMode = "static";
        check.cursor = "pointer";
        // Larger than the drawn box, for fingers.
        check.hitArea = new Rectangle(-10, -4, CHECK_SIZE + 14, CHECK_SIZE + 14);

        item.addChild(back, portrait, frame, badge, name, check);
        item.eventMode = "static";
        item.cursor = "grab";
        item.hitArea = new Rectangle(-GAP / 2, -GAP / 2, size + GAP, size + GAP / 2 + 28);
        // Presses on the checkbox arrive here too, so a drag may start anywhere on the portrait.
        item.on("pointerdown", (event) => this.onPress(id, event.target === check, event));
        return { item, portrait, frame, badge, number, name, check };
    }

    private placeX(index: number): number {
        return index * (this.options.size + GAP) + this.options.size / 2;
    }

    /** Everything that depends on the order, the ticks and the selection; places are left to `settle`. */
    private redraw(): void {
        const { size } = this.options;
        const party = partyOf({ order: this.order, benched: this.benched });
        for (const [id, { portrait, frame, badge, number, name, check }] of this.tiles) {
            const goes = party.includes(id);
            const lit = this.chosen === id || (this.press?.id === id && this.press.drag !== null);
            portrait.alpha = goes ? 1 : 0.3;
            name.alpha = goes ? 1 : 0.55;
            frame.clear().rect(0, 0, size, size).stroke({
                width: lit ? 5 : 3, color: lit ? COLORS.gold : HERO_COLORS[id], alpha: lit || goes ? 1 : 0.4,
            });
            // Numbers count only the heroes who will act.
            badge.visible = goes;
            number.text = String(party.indexOf(id) + 1);

            const color = goes ? COLORS.gold : COLORS.muted;
            check.clear().rect(0, 0, CHECK_SIZE, CHECK_SIZE).fill(0x0c0e12).stroke({ width: 2.5, color });
            if (goes) {
                check.moveTo(6, 14).lineTo(12, 20).lineTo(22, 8).stroke({ width: 4, color, cap: "round", join: "round" });
            }
        }
    }

    /** Slides every portrait to its place, except the one being dragged. */
    private settle(): void {
        this.order.forEach(
            (id, index) => {
                if (this.press?.id === id && this.press.drag) {
                    return;
                }
                const { item } = this.tiles.get(id)!;
                gsap.to(item, {
                    x: this.placeX(index), y: this.options.size / 2, rotation: 0, duration: 0.2, ease: "power2.out", overwrite: true,
                });
                gsap.to(item.scale, { x: 1, y: 1, duration: 0.2, ease: "power2.out", overwrite: true });
            }
        );
    }

    // ── Pointer ──────────────────────────────────────────────────────────────

    private onPress(id: HeroId, onCheck: boolean, event: FederatedPointerEvent): void {
        if (event.button !== 0) {
            return;
        }
        // A second finger, or a touch the browser cancelled without telling: the portrait lands where it is.
        if (this.press?.drag) {
            this.drop(this.press.drag.before);
        }
        this.press = { id, pointer: event.pointerId, startX: event.globalX, startY: event.globalY, onCheck, drag: null };
    }

    private onMove(event: FederatedPointerEvent): void {
        const { press } = this;
        if (!press || event.pointerId !== press.pointer) {
            return;
        }
        const { item } = this.tiles.get(press.id)!;
        const { x } = this.toLocal(event.global);
        if (!press.drag) {
            if (Math.hypot(event.globalX - press.startX, event.globalY - press.startY) < TAP_SLOP) {
                return;
            }
            gsap.killTweensOf(item);
            item.rotation = 0;
            press.drag = { grip: x - item.x, before: this.order };
            this.chosen = null;
            this.setChildIndex(item, this.children.length - 1);
            item.cursor = "grabbing";
            gsap.to(item, { y: this.options.size / 2 - 8, duration: 0.12 });
            gsap.to(item.scale, { x: 1.08, y: 1.08, duration: 0.12, overwrite: true });
            this.redraw();
        }
        const last = this.order.length - 1;
        item.x = Math.max(this.placeX(0) - GAP, Math.min(this.placeX(last) + GAP, x - press.drag.grip));
        const index = Math.round((item.x - this.placeX(0)) / (this.options.size + GAP));
        if (this.order[index] !== press.id) {
            this.order = moveHero(this.order, press.id, index);
            this.settle();
            this.redraw();
        }
    }

    private onRelease(event: FederatedPointerEvent): void {
        const { press } = this;
        if (!press || event.pointerId !== press.pointer) {
            return;
        }
        if (press.drag) {
            this.drop(press.drag.before);
            return;
        }
        this.press = null;
        if (press.onCheck) {
            this.toggle(press.id);
        } else {
            this.tap(press.id);
        }
    }

    private drop(before: HeroId[]): void {
        this.tiles.get(this.press!.id)!.item.cursor = "grab";
        this.press = null;
        this.settle();
        this.redraw();
        if (this.order.some(
            (id, index) => id !== before[index]
        )) {
            this.commitOrder();
        }
    }

    private tap(id: HeroId): void {
        const other = this.chosen;
        if (other === null || other === id) {
            this.chosen = other === id ? null : id;
            this.redraw();
            return;
        }
        this.chosen = null;
        this.order = swapHeroes(this.order, id, other);
        this.settle();
        this.redraw();
        this.commitOrder();
    }

    private toggle(id: HeroId): void {
        const { bench } = this.options;
        const benched = this.benched.includes(id) ? this.benched.filter(
            (h) => h !== id
        ) : [...this.benched, id];
        if (benched.length === this.order.length) {
            gsap.fromTo(this.tiles.get(id)!.item, { rotation: -0.07 }, { rotation: 0, duration: 0.5, ease: "elastic.out(1, 0.3)" });
            bench?.onRefuse();
            return;
        }
        audio.play("click");
        this.benched = benched;
        this.redraw();
        bench?.onChange([...benched]);
    }

    private commitOrder(): void {
        audio.play("click");
        this.options.onOrder([...this.order]);
    }
}
