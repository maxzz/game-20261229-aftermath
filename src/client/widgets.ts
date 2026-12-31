/** Reusable interface pieces: buttons, health bars, status icons, tooltips, small cards. */

import gsap from "gsap";
import { Container, Graphics, Rectangle, Sprite, type FederatedPointerEvent, type Text, type Texture } from "pixi.js";
import { CARD_TONE } from "../game/data";
import type { CardKind } from "../game/types";
import { S } from "../i18n";
import type { StatusId } from "../i18n/strings";
import { art } from "./assets";
import { audio } from "./audio";
import { clear, COLORS, fitWidth, label, mixColor, panel, view } from "./theme";

/** A plate with cut corners, the basic shape of buttons and cards. */
export function plate(g: Graphics, w: number, h: number, cut: number, fill: number, stroke: number, strokeWidth = 2, alpha = 1): Graphics {
    return g.poly([cut, 0, w - cut, 0, w, cut, w, h - cut, w - cut, h, cut, h, 0, h - cut, 0, cut])
        .fill({ color: fill, alpha }).stroke({ width: strokeWidth, color: stroke, alignment: 1 });
}

export interface ButtonOptions {
    width: number;
    height?: number;
    text?: string;
    size?: number;
    icon?: Texture;
    primary?: boolean;
    selected?: boolean;
    onTap: () => void;
}

export class Button extends Container {
    private readonly bg = new Graphics();
    private readonly content = new Container();
    private isEnabled = true;

    constructor(private readonly options: ButtonOptions) {
        super();
        const { width, height = 52, text, icon, size = 22 } = options;
        // The origin is the centre, so press and hover scaling look right.
        this.content.position.set(-width / 2, -height / 2);
        this.content.addChild(this.bg);
        this.addChild(this.content);
        this.draw();

        const parts: Container[] = [];
        if (icon) {
            const sprite = new Sprite(icon);
            sprite.setSize(height * 0.7);
            this.content.addChild(sprite);
            parts.push(sprite);
        }
        if (text) {
            const title = label(text, size, { weight: "700", color: options.primary ? 0x20120a : COLORS.parchment });
            fitWidth(title, width - 24 - (icon ? height * 0.7 + 8 : 0));
            this.content.addChild(title);
            parts.push(title);
        }
        const total = parts.reduce(
            (sum, p) => sum + p.width,
            0
        ) + (parts.length - 1) * 8;
        let x = (width - total) / 2;
        for (const part of parts) {
            part.position.set(x, (height - part.height) / 2);
            x += part.width + 8;
        }

        this.eventMode = "static";
        this.cursor = "pointer";
        this.hitArea = new Rectangle(-width / 2, -height / 2, width, height);
        this.on("pointerover", () => this.isEnabled && this.pop(1.04));
        this.on("pointerout", () => this.pop(1));
        this.on("pointerdown", () => this.isEnabled && this.pop(0.95));
        this.on("pointertap", () => {
            if (!this.isEnabled) {
                return;
            }
            audio.play("click");
            this.pop(1);
            options.onTap();
        });
    }

    private pop(scale: number): void {
        if (!this.destroyed) {
            gsap.to(this.scale, { x: scale, y: scale, duration: 0.12, overwrite: true });
        }
    }

    private draw(): void {
        const { width, height = 52, primary, selected } = this.options;
        const fill = primary ? 0xe08a3a : selected ? 0x4a3a22 : COLORS.slateLight;
        const stroke = primary ? 0xffd08a : selected ? COLORS.gold : COLORS.bronze;
        this.bg.clear();
        plate(this.bg, width, height, 9, fill, stroke, selected ? 3 : 2);
        this.bg.rect(10, 3, width - 20, height * 0.42).fill({ color: 0xffffff, alpha: primary ? 0.16 : 0.05 });
    }

    setEnabled(enabled: boolean): this {
        this.isEnabled = enabled;
        this.alpha = enabled ? 1 : 0.45;
        this.cursor = enabled ? "pointer" : "default";
        return this;
    }

    at(x: number, y: number): this {
        this.position.set(x, y);
        return this;
    }
}

export class HealthBar extends Container {
    private readonly fill = new Graphics();
    private readonly text: Text;
    private shown = { hp: 0, predicted: 0 };
    private max = 1;

    constructor(private readonly barWidth: number, private readonly barHeight: number, private readonly color: number) {
        super();
        const back = new Graphics().rect(-2, -2, barWidth + 4, barHeight + 4).fill(0x07090c)
            .rect(-2, -2, barWidth + 4, barHeight + 4).stroke({ width: 1.5, color: COLORS.bronze, alpha: 0.8 });
        this.text = label("", barHeight * 1.05, { weight: "800", outline: true });
        this.text.anchor.set(0.5);
        this.text.position.set(barWidth / 2, barHeight / 2);
        this.addChild(back, this.fill, this.text);
    }

    /** `predicted` is the health that is already known to remain after this round. */
    set(hp: number, max: number, predicted: number, animate = true): void {
        this.max = max;
        this.text.text = predicted < hp ? `${hp} → ${Math.max(0, predicted)}` : `${hp} / ${max}`;
        this.text.scale.set(1);
        fitWidth(this.text, this.barWidth - 4);
        gsap.killTweensOf(this.shown);
        if (!animate) {
            this.shown = { hp, predicted };
            this.draw();
            return;
        }
        gsap.to(this.shown, { hp, predicted, duration: 0.4, ease: "power2.out", onUpdate: () => !this.destroyed && this.draw() });
    }

    private draw(): void {
        const { hp, predicted } = this.shown;
        const width = (value: number) => Math.max(0, Math.min(1, value / this.max)) * this.barWidth;
        const safe = width(Math.min(hp, predicted));
        this.fill.clear();
        if (hp > 0) {
            this.fill.rect(0, 0, width(hp), this.barHeight).fill(mixColor(this.color, 0x000000, 0.6));
        }
        if (safe > 0) {
            this.fill.rect(0, 0, safe, this.barHeight).fill(this.color)
                .rect(0, 1, safe, this.barHeight * 0.35).fill({ color: 0xffffff, alpha: 0.22 });
        }
    }
}

export interface StatusEntry {
    id: StatusId;
    /** Shown next to the icon; omit for statuses without a number. */
    value?: number;
}

export class StatusRow extends Container {
    constructor(private readonly size: number, private readonly tooltip: Tooltip) {
        super();
    }

    /** Lays the icons out from x = 0; returns the row width. */
    set(entries: StatusEntry[]): number {
        clear(this);
        let x = 0;
        for (const { id, value } of entries) {
            const item = new Container();
            const icon = new Sprite(art.statuses[id]);
            icon.setSize(this.size);
            item.addChild(icon);
            if (value !== undefined) {
                const number = label(String(value), this.size * 0.72, { weight: "800", outline: true });
                number.anchor.set(0.5, 0.5);
                number.position.set(this.size * 0.86, this.size * 0.78);
                item.addChild(number);
            }
            item.position.set(x, 0);
            this.addChild(item);
            this.tooltip.bind(item, () => {
                const text = S().statuses[id];
                return { title: value === undefined ? text.name : `${text.name} ${value}`, text: text.text };
            });
            x += this.size * (value === undefined ? 1.08 : 1.3);
        }
        return x;
    }
}

/** One floating explanation box. Hover shows it with a mouse; press shows it on touch screens. */
export class Tooltip extends Container {
    constructor() {
        super();
        this.eventMode = "none";
    }

    /** With `mouseOnly`, touching the target never opens the box. */
    bind(target: Container, content: () => { title: string; text: string; }, mouseOnly = false): void {
        target.eventMode = "static";
        const show = (event: FederatedPointerEvent) => {
            if (mouseOnly && event.pointerType !== "mouse") {
                return;
            }
            if (target.destroyed) {
                return;
            }
            const { title, text } = content();
            const bounds = target.getBounds();
            this.show(title, text, this.parent!.toLocal({ x: bounds.x + bounds.width / 2, y: bounds.y }), bounds.height / view.scale);
        };
        target.on("pointerover", show);
        if (!mouseOnly) {
            target.on("pointerdown", show);
        }
        target.on("pointerout", () => this.hide());
        target.on("pointerup", (event) => event.pointerType !== "mouse" && gsap.delayedCall(1.8, () => this.hide()));
        target.on("destroyed", () => this.hide());
    }

    private show(title: string, text: string, at: { x: number; y: number; }, targetHeight: number): void {
        clear(this);
        const heading = label(title, 21, { font: "head", color: COLORS.gold });
        const body = label(text, 18, { width: 300 });
        const width = Math.max(heading.width, body.width) + 36;
        const height = heading.height + body.height + 30;
        heading.position.set(18, 13);
        body.position.set(18, 15 + heading.height);
        this.addChild(panel(width, height, { border: 0.22, alpha: 0.98 }), heading, body);
        const above = at.y - height - 8;
        this.position.set(
            Math.max(8, Math.min(view.w - width - 8, at.x - width / 2)),
            above > 8 ? above : at.y + targetHeight + 8,
        );
        gsap.killTweensOf(this);
        this.alpha = 0;
        gsap.to(this, { alpha: 1, duration: 0.12 });
    }

    hide(): void {
        gsap.killTweensOf(this);
        this.alpha = 0;
    }
}

export const TONE_COLORS = { good: COLORS.good, neutral: COLORS.neutral, bad: COLORS.bad };

/** An Aftermath card face or back. The origin is its centre. */
export class CardView extends Container {
    constructor(readonly cardWidth: number, kind: CardKind | null, withText: boolean) {
        super();
        const w = cardWidth;
        const h = withText ? w * 1.5 : w * 1.32;
        const body = new Container();
        body.position.set(-w / 2, -h / 2);
        this.addChild(body);
        if (kind === null) {
            const back = new Graphics();
            plate(back, w, h, w * 0.09, 0x2a1a1c, COLORS.bronze, Math.max(2, w * 0.035));
            const cx = w / 2;
            const cy = h / 2;
            const pentagon = (r: number, turn: number) => Array.from(
                { length: 5 },
                (_, i) => {
                    const a = -Math.PI / 2 + turn + (i * Math.PI * 2) / 5;
                    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
                }
            ).flat();
            back.poly(pentagon(w * 0.34, 0)).stroke({ width: w * 0.035, color: COLORS.ember, alpha: 0.9 });
            back.poly(pentagon(w * 0.17, Math.PI)).fill({ color: COLORS.ember, alpha: 0.75 });
            body.addChild(back);
            return;
        }
        const tone = TONE_COLORS[CARD_TONE[kind]];
        const bg = new Graphics();
        plate(bg, w, h, w * 0.07, mixColor(COLORS.slate, tone, 0.18), tone, Math.max(2, w * 0.03));
        body.addChild(bg);
        const inset = w * 0.055;
        const picture = new Sprite(art.cards[kind]);
        picture.setSize(w - inset * 2);
        picture.position.set(inset, inset);
        body.addChild(picture);
        if (withText) {
            const text = S().cards[kind];
            const name = label(text.name, w * 0.125, { font: "head", align: "center" });
            fitWidth(name, w - inset * 3);
            name.anchor.set(0.5, 0);
            name.position.set(w / 2, w * 0.97);
            const description = label(text.text, w * 0.098, { width: w - inset * 3, align: "center" });
            description.anchor.set(0.5, 0);
            description.position.set(w / 2, w * 1.13);
            body.addChild(name, description);
        }
    }
}

export function backdrop(alpha = 0.84): Graphics {
    const shade = new Graphics().rect(0, 0, view.w, view.h).fill({ color: 0x07090d, alpha });
    shade.eventMode = "static";
    return shade;
}
