/** Colours, fonts, screen metrics and small drawing helpers shared by every view. */

import gsap from "gsap";
import { Container, Graphics, NineSliceSprite, Text, type TextStyleOptions } from "pixi.js";
import type { HeroId } from "../game/types";
import { art } from "./assets";

export const COLORS = {
    ink: 0x101318,
    slate: 0x1b2028,
    slateLight: 0x2b323d,
    parchment: 0xf1e6cf,
    muted: 0xb3ab99,
    bronze: 0xc39252,
    ember: 0xff7b2e,
    blood: 0xd8323c,
    tide: 0x45c9c4,
    gold: 0xf3bf4a,
    steel: 0xbfcbd8,
    heal: 0x6fd98a,
    good: 0x4fb58a,
    bad: 0xc4473c,
    neutral: 0x8d8a80,
};

export const HERO_COLORS: Record<HeroId, number> = {
    knight: 0x4f82dc, witch: 0xcf3a48, rogue: 0xe2a42c, cleric: 0x34aea7,
};

export const FONT_HEAD = "Alegreya SC";
export const FONT_BODY = "Alegreya Sans";

/**
 * Screen metrics. The UI is laid out in virtual units and scaled to the window.
 * Short screens (phones held sideways) use a smaller virtual height, which makes everything bigger.
 */
export const view = {
    w: 1600, h: 900, scale: 1, textResolution: 1, compact: false, portrait: false,
    panelHeight: 288,
};

export function updateView(cssWidth: number, cssHeight: number, pixelRatio: number): void {
    const aspect = cssWidth / cssHeight;
    view.portrait = aspect < 1.1;
    view.compact = cssHeight < 560;
    view.h = view.compact ? 640 : 900;
    view.w = view.h * aspect;
    const minWidth = view.compact ? 1300 : 1400;
    if (view.w < minWidth) {
        view.w = minWidth;
        view.h = minWidth / aspect;
    }
    view.scale = cssWidth / view.w;
    view.panelHeight = view.compact ? 262 : 288;
    view.textResolution = Math.min(3, Math.max(1, view.scale * pixelRatio));
}

interface LabelOptions {
    color?: number;
    font?: "head" | "body";
    weight?: "500" | "700" | "800";
    width?: number;
    align?: "left" | "center" | "right";
    shadow?: boolean;
    outline?: boolean;
    lineHeight?: number;
}

export function label(text: string, size: number, options: LabelOptions = {}): Text {
    const style: TextStyleOptions = {
        fontFamily: [options.font === "head" ? FONT_HEAD : FONT_BODY, "Georgia", "serif"],
        fontSize: size,
        fontWeight: options.weight ?? (options.font === "head" ? "700" : "500"),
        fill: options.color ?? COLORS.parchment,
        align: options.align ?? "left",
        lineHeight: options.lineHeight ?? Math.round(size * 1.12),
        padding: 4,
    };
    if (options.width) {
        Object.assign(style, { wordWrap: true, wordWrapWidth: options.width });
    }
    if (options.shadow) {
        style.dropShadow = { color: 0x000000, alpha: 0.75, blur: 4, distance: 2, angle: Math.PI / 2 };
    }
    if (options.outline) {
        style.stroke = { color: 0x0c0e12, width: Math.max(3, size * 0.16), join: "round" };
    }
    return new Text({ text, style, resolution: view.textResolution });
}

/** Shrinks a label horizontally and vertically until it fits the width. */
export function fitWidth(text: Text, width: number): Text {
    if (text.width > width) {
        text.scale.set(text.scale.x * (width / text.width));
    }
    return text;
}

interface PanelOptions {
    fill?: number;
    alpha?: number;
    /** Thickness of the wood-and-iron border relative to its source art. */
    border?: number;
}

/** Oak and iron frame around a slate fill. The origin is the top-left corner. */
export function panel(width: number, height: number, options: PanelOptions = {}): Container {
    const box = new Container();
    const k = options.border ?? 0.42;
    const inset = 20 * k;
    box.addChild(
        new Graphics().rect(inset, inset, width - inset * 2, height - inset * 2)
            .fill({ color: options.fill ?? COLORS.slate, alpha: options.alpha ?? 0.94 }),
    );
    const frame = new NineSliceSprite({
        texture: art.frame, leftWidth: 64, rightWidth: 64, topHeight: 64, bottomHeight: 64,
        width: width / k, height: height / k,
    });
    frame.scale.set(k);
    box.addChild(frame);
    return box;
}

/** Stops every animation running on a view and its children. A tween on a destroyed view would throw. */
export function stopTweens(node: Container): void {
    // Two calls on purpose: given an array, GSAP leaves tweens alive that have not rendered yet.
    gsap.killTweensOf(node);
    gsap.killTweensOf(node.scale);
    for (const child of node.children) {
        stopTweens(child as Container);
    }
}

/** Removes and frees all children of a container. */
export function clear(container: Container): void {
    for (const child of container.removeChildren()) {
        dispose(child as Container);
    }
}

export function dispose(node: Container): void {
    stopTweens(node);
    node.destroy({ children: true });
}

export function mixColor(a: number, b: number, t: number): number {
    const channel = (shift: number) => {
        const from = (a >> shift) & 255;
        const to = (b >> shift) & 255;
        return Math.max(0, Math.min(255, Math.round(from + (to - from) * t))) << shift;
    };
    return channel(16) | channel(8) | channel(0);
}
