/** Particles, slashes, shockwaves and floating numbers. All of it is decoration; none of it touches the rules. */

import gsap from "gsap";
import { Container, Graphics, Sprite, type Texture, type Ticker } from "pixi.js";
import { art } from "./assets";
import { COLORS, label } from "./theme";

interface Particle {
    sprite: Sprite;
    vx: number;
    vy: number;
    gravity: number;
    drag: number;
    life: number;
    maxLife: number;
    size: number;
    grow: number;
    active: boolean;
}

export interface BurstOptions {
    color: number;
    count?: number;
    speed?: number;
    gravity?: number;
    size?: number;
    life?: number;
    /** Direction in radians and spread around it. Omit for a full circle. */
    angle?: number;
    spread?: number;
    texture?: Texture;
    additive?: boolean;
    grow?: number;
}

const POOL_SIZE = 260;

export class Fx extends Container {
    private readonly pool: Particle[] = [];
    private readonly glowLayer = new Container();
    private readonly shapeLayer = new Container();
    private readonly textLayer = new Container();
    private emberTimer = 0;
    /** Area where ambient embers rise, in local units. */
    emberArea = { x: 0, y: 0, width: 1600, height: 600 };

    constructor(private readonly camera: Container) {
        super();
        this.addChild(this.glowLayer, this.shapeLayer, this.textLayer);
        for (let i = 0; i < POOL_SIZE; i++) {
            const sprite = new Sprite(art.spark);
            sprite.anchor.set(0.5);
            sprite.visible = false;
            this.glowLayer.addChild(sprite);
            this.pool.push({ sprite, vx: 0, vy: 0, gravity: 0, drag: 0, life: 0, maxLife: 1, size: 1, grow: 0, active: false });
        }
    }

    private spawn(x: number, y: number, vx: number, vy: number, o: BurstOptions): void {
        const particle = this.pool.find(
            (p) => !p.active
        );
        if (!particle) {
            return;
        }
        particle.active = true;
        particle.vx = vx;
        particle.vy = vy;
        particle.gravity = o.gravity ?? 0;
        particle.drag = 1.6;
        particle.maxLife = particle.life = (o.life ?? 0.7) * (0.6 + Math.random() * 0.7);
        particle.size = (o.size ?? 10) * (0.6 + Math.random() * 0.8);
        particle.grow = o.grow ?? 0;
        const { sprite } = particle;
        sprite.texture = o.texture ?? art.spark;
        sprite.tint = o.color;
        sprite.blendMode = o.additive === false ? "normal" : "add";
        sprite.position.set(x, y);
        sprite.visible = true;
    }

    burst(x: number, y: number, o: BurstOptions): void {
        const count = o.count ?? 24;
        for (let i = 0; i < count; i++) {
            const angle = (o.angle ?? 0) + (Math.random() - 0.5) * (o.spread ?? Math.PI * 2);
            const speed = (o.speed ?? 320) * (0.3 + Math.random());
            this.spawn(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, o);
        }
    }

    update(ticker: Ticker): void {
        const dt = Math.min(0.05, ticker.deltaMS / 1000);
        for (const p of this.pool) {
            if (!p.active) {
                continue;
            }
            p.life -= dt;
            if (p.life <= 0) {
                p.active = false;
                p.sprite.visible = false;
                continue;
            }
            const slow = Math.exp(-p.drag * dt);
            p.vx *= slow;
            p.vy = p.vy * slow + p.gravity * dt;
            p.sprite.x += p.vx * dt;
            p.sprite.y += p.vy * dt;
            p.size += p.grow * dt;
            const t = p.life / p.maxLife;
            p.sprite.alpha = Math.min(1, t * 1.6);
            p.sprite.setSize(p.size * 2, p.size * 2);
        }
        this.emberTimer -= dt;
        if (this.emberTimer <= 0) {
            this.emberTimer = 0.16;
            const a = this.emberArea;
            this.spawn(a.x + Math.random() * a.width, a.y + a.height * (0.55 + Math.random() * 0.45), (Math.random() - 0.3) * 40,
                -40 - Math.random() * 50, { color: COLORS.ember, size: 3, life: 3, gravity: -14 });
        }
    }

    /** A curved blade trail that sweeps open and fades. */
    slash(x: number, y: number, color: number, angle: number, size = 170): void {
        const trail = new Graphics();
        trail.position.set(x, y);
        trail.rotation = angle;
        trail.blendMode = "add";
        this.shapeLayer.addChild(trail);
        const sweep = { from: -1.25, to: -1.25, width: 1 };
        const draw = () => {
            if (trail.destroyed) {
                return;
            }
            trail.clear();
            const steps = 16;
            for (const [grow, alpha] of [[1.7, 0.25], [1, 0.9]] as const) {
                const outer: number[] = [];
                const inner: number[] = [];
                for (let i = 0; i <= steps; i++) {
                    const t = i / steps;
                    const a = sweep.from + (sweep.to - sweep.from) * t;
                    const thickness = Math.sin(t * Math.PI) * size * 0.13 * grow * sweep.width;
                    outer.push(Math.cos(a) * (size + thickness), Math.sin(a) * (size + thickness) * 0.8);
                    inner.unshift(Math.cos(a) * (size - thickness), Math.sin(a) * (size - thickness) * 0.8);
                }
                const points = [...outer];
                for (let i = 0; i < inner.length; i += 2) {
                    points.push(inner[i]!, inner[i + 1]!);
                }
                trail.poly(points).fill({ color: grow > 1 ? color : 0xffffff, alpha });
            }
        };
        gsap.timeline({ onUpdate: draw, onComplete: () => !trail.destroyed && trail.destroy() })
            .to(sweep, { to: 1.25, duration: 0.14, ease: "power2.out" })
            .to(sweep, { from: 0.9, width: 0, duration: 0.26, ease: "power2.in" })
            .to(trail, { alpha: 0, duration: 0.26 }, "<");
    }

    /** An expanding ring on the ground, flattened by the camera angle. */
    ring(x: number, y: number, color: number, size = 220, flat = 0.35): void {
        const ring = new Graphics().circle(0, 0, 100).stroke({ width: 14, color, alpha: 0.9 })
            .circle(0, 0, 100).stroke({ width: 4, color: 0xffffff, alpha: 0.8 });
        ring.position.set(x, y);
        ring.blendMode = "add";
        ring.scale.set(0.1, 0.1 * flat);
        this.shapeLayer.addChild(ring);
        gsap.to(ring.scale, { x: size / 100, y: (size / 100) * flat, duration: 0.55, ease: "power3.out" });
        gsap.to(ring, { alpha: 0, duration: 0.55, ease: "power2.in", onComplete: () => ring.destroy() });
    }

    /** A pillar of light, used for blessings and Focus. */
    beam(x: number, y: number, color: number, height = 340): void {
        const beam = new Sprite(art.glow);
        beam.anchor.set(0.5, 0.85);
        beam.tint = color;
        beam.blendMode = "add";
        beam.position.set(x, y + 20);
        beam.setSize(150, height * 1.4);
        this.shapeLayer.addChild(beam);
        gsap.fromTo(beam, { alpha: 0 }, { alpha: 0.85, duration: 0.14, yoyo: true, repeat: 1, repeatDelay: 0.18, onComplete: () => beam.destroy() });
        this.burst(x, y - 20, { color, count: 14, speed: 130, gravity: -260, size: 6, life: 0.9, angle: -Math.PI / 2, spread: 2.4 });
    }

    /** Droplets that travel along an arc, for moving Bleed or other statuses between characters. */
    stream(from: { x: number; y: number; }, to: { x: number; y: number; }, color: number, count = 22): Promise<void> {
        const lift = Math.min(200, Math.abs(to.x - from.x) * 0.35 + 60);
        const flights = Array.from(
            { length: count },
            (_, i) => {
                const drop = new Sprite(art.spark);
                drop.anchor.set(0.5);
                drop.tint = color;
                drop.setSize(16 + Math.random() * 22);
                drop.position.set(from.x, from.y);
                drop.alpha = 0;
                this.shapeLayer.addChild(drop);
                const spread = (Math.random() - 0.5) * 70;
                const flight = { t: 0 };
                return gsap.to(flight, {
                    t: 1, duration: 0.5, delay: i * 0.018, ease: "power1.inOut",
                    onUpdate: () => {
                        if (drop.destroyed) {
                            return;
                        }
                        const t = flight.t;
                        drop.alpha = Math.min(1, t * 8);
                        drop.x = from.x + (to.x - from.x) * t;
                        drop.y = from.y + (to.y - from.y) * t - Math.sin(t * Math.PI) * (lift + spread);
                    },
                    onComplete: () => !drop.destroyed && drop.destroy(),
                }).then(() => undefined);
            }
        );
        return Promise.all(flights).then(() => this.burst(to.x, to.y, { color, count: 18, speed: 220, gravity: 500 }));
    }

    /** Three parallel gashes. */
    gashes(x: number, y: number): void {
        for (let i = -1; i <= 1; i++) {
            const gash = new Graphics().poly([-70, -6, 0, -10, 78, 4, 0, 10]).fill({ color: 0xffffff, alpha: 0.95 })
                .poly([-78, 0, 0, -18, 86, 6, 0, 18]).fill({ color: COLORS.blood, alpha: 0.6 });
            gash.position.set(x + i * 12, y + i * 30);
            gash.rotation = 0.5;
            gash.blendMode = "add";
            gash.scale.set(0.1, 1);
            this.shapeLayer.addChild(gash);
            gsap.timeline({ delay: (i + 1) * 0.04, onComplete: () => gash.destroy() })
                .to(gash.scale, { x: 1.2, duration: 0.09, ease: "power3.out" })
                .to(gash, { alpha: 0, duration: 0.35 });
        }
    }

    floatText(x: number, y: number, text: string, color: number, size = 40): void {
        const number = label(text, size, { color, font: "body", weight: "800", outline: true });
        number.anchor.set(0.5);
        number.position.set(x + (Math.random() - 0.5) * 24, y);
        number.scale.set(0.3);
        this.textLayer.addChild(number);
        gsap.timeline({ onComplete: () => number.destroy() })
            .to(number.scale, { x: 1, y: 1, duration: 0.28, ease: "back.out(2.6)" })
            .to(number, { y: y - 74, duration: 1.05, ease: "power2.out" }, 0)
            .to(number, { alpha: 0, duration: 0.35 }, 0.75);
    }

    shake(power: number): void {
        gsap.killTweensOf(this.camera, "x,y");
        const timeline = gsap.timeline();
        for (let i = 0; i < 6; i++) {
            const fade = 1 - i / 6;
            timeline.to(this.camera, { x: (Math.random() - 0.5) * power * fade, y: (Math.random() - 0.5) * power * 0.7 * fade, duration: 0.045 });
        }
        timeline.to(this.camera, { x: 0, y: 0, duration: 0.08 });
    }

    dust(x: number, y: number, count = 14): void {
        this.burst(x, y, {
            color: 0x9a917f, count, speed: 190, gravity: -30, size: 34, life: 0.9, angle: -Math.PI / 2, spread: 2.8,
            texture: art.smoke, additive: false, grow: 40,
        });
    }
}
