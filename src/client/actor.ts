/** An animated character: frame clips for poses, GSAP for movement and reactions. */

import gsap from "gsap";
import { Container, Sprite, type Ticker } from "pixi.js";
import { art, type ActorArt, type ActorId, type Clip, type ClipName } from "./assets";

export class Actor extends Container {
    private readonly art: ActorArt;
    private readonly figure = new Container();
    private readonly sprite = new Sprite();
    /** The same frame drawn additively, used for hit and heal flashes. */
    private readonly flashSprite = new Sprite();
    private readonly shadow = new Sprite(art.glow);
    private clip: Clip;
    private clipName: ClipName = "idle";
    private time = Math.random() * 2;
    private speed = 1;
    private onImpact: (() => void) | null = null;
    private onEnd: (() => void) | null = null;
    homeX = 0;
    homeY = 0;
    down = false;

    constructor(readonly id: ActorId, figureHeight: number) {
        super();
        this.art = art.actors[id];
        this.clip = this.art.clips.idle!;
        const scale = figureHeight / this.art.bodyHeight;
        this.shadow.anchor.set(0.5);
        this.shadow.tint = 0x000000;
        this.shadow.alpha = 0.75;
        this.shadow.setSize(figureHeight * (id === "boss" ? 1.75 : 1.0), figureHeight * 0.2);
        for (const sprite of [this.sprite, this.flashSprite]) {
            sprite.scale.set(scale);
            sprite.position.set(-this.art.footX * scale, -this.art.footY * scale);
            this.figure.addChild(sprite);
        }
        this.flashSprite.blendMode = "add";
        this.flashSprite.alpha = 0;
        this.addChild(this.shadow, this.figure);
        this.showFrame();
    }

    place(x: number, y: number): void {
        this.homeX = x;
        this.homeY = y;
        this.position.set(x, y);
    }

    private showFrame(): void {
        const { frames, fps } = this.clip;
        const index = Math.floor(this.time * fps);
        const frame = this.clipName === "idle" ? index % frames.length : Math.min(index, frames.length - 1);
        this.sprite.texture = frames[frame]!;
        this.flashSprite.texture = frames[frame]!;
    }

    update(ticker: Ticker): void {
        if (this.down) {
            return;
        }
        this.time += (ticker.deltaMS / 1000) * this.speed * gsap.globalTimeline.timeScale();
        const frame = this.time * this.clip.fps;
        if (this.onImpact && frame >= this.clip.impact) {
            const callback = this.onImpact;
            this.onImpact = null;
            callback();
        }
        if (this.clipName !== "idle" && frame >= this.clip.frames.length) {
            const callback = this.onEnd;
            this.onEnd = null;
            this.toIdle();
            callback?.();
        }
        this.showFrame();
    }

    private toIdle(): void {
        this.clip = this.art.clips.idle!;
        this.clipName = "idle";
        this.time = 0;
        this.speed = 1;
    }

    /** Starts a clip. Resolves at its impact frame; `finished` resolves at its end. */
    play(name: ClipName, speed = 1): { impact: Promise<void>; finished: Promise<void>; } {
        const clip = this.art.clips[name];
        if (!clip) {
            return { impact: Promise.resolve(), finished: Promise.resolve() };
        }
        this.onImpact?.();
        this.onEnd?.();
        this.clip = clip;
        this.clipName = name;
        this.time = 0;
        this.speed = speed;
        const impact = new Promise<void>((resolve) => (this.onImpact = resolve));
        const finished = new Promise<void>((resolve) => (this.onEnd = resolve));
        return { impact, finished };
    }

    flash(color: number, strength = 0.9): void {
        this.flashSprite.tint = color;
        gsap.fromTo(this.flashSprite, { alpha: strength }, { alpha: 0, duration: 0.45, ease: "power2.out" });
    }

    /** Recoil from a blow. `direction` is -1 when pushed left and 1 when pushed right. */
    recoil(direction: number, power = 1): void {
        this.flash(0xff5a3c);
        gsap.killTweensOf(this.figure);
        gsap.timeline()
            .to(this.figure, { x: 26 * direction * power, rotation: 0.07 * direction * power, duration: 0.07, ease: "power2.out" })
            .to(this.figure, { x: 0, rotation: 0, duration: 0.45, ease: "elastic.out(1, 0.5)" });
    }

    /** A soft lift used when a hero is healed or blessed. */
    uplift(color: number): void {
        this.flash(color, 0.6);
        gsap.killTweensOf(this.figure);
        gsap.timeline()
            .to(this.figure, { y: -10, duration: 0.18, ease: "power2.out" })
            .to(this.figure, { y: 0, x: 0, rotation: 0, duration: 0.35, ease: "bounce.out" });
    }

    fall(direction: number): Promise<void> {
        this.down = true;
        gsap.killTweensOf(this.figure);
        this.sprite.tint = 0x8a8f9c;
        const timeline = gsap.timeline()
            .to(this.figure, { rotation: 1.35 * direction, y: 6, duration: 0.7, ease: "bounce.out" })
            .to(this.figure, { alpha: 0.6, duration: 0.3 }, "<0.3");
        return new Promise((resolve) => timeline.eventCallback("onComplete", resolve));
    }

    rise(): void {
        this.down = false;
        this.sprite.tint = 0xffffff;
        gsap.killTweensOf(this.figure);
        gsap.to(this.figure, { rotation: 0, y: 0, x: 0, alpha: 1, duration: 0.6, ease: "back.out(1.4)" });
    }

    /** Puts the actor straight into the fallen or standing pose without animating. */
    snap(down: boolean, direction: number): void {
        this.down = down;
        this.sprite.tint = down ? 0x8a8f9c : 0xffffff;
        this.figure.rotation = down ? 1.35 * direction : 0;
        this.figure.alpha = down ? 0.6 : 1;
        this.figure.position.set(0, down ? 6 : 0);
    }
}
