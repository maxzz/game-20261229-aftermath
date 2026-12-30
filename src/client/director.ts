/** Turns the ordered list of rule events into animation, sound and effects. */

import gsap from "gsap";
import { Container, Graphics } from "pixi.js";
import { ABILITY_BY_ID } from "../game/data";
import type { CardKind, GameEvent, HeroId } from "../game/types";
import { S, ui } from "../i18n";
import { audio } from "./audio";
import { COLORS, fitWidth, HERO_COLORS, label, view } from "./theme";
import type { HeroStand, Stage } from "./stage";
import { CardView } from "./widgets";

const wait = (seconds: number): Promise<void> => new Promise((resolve) => gsap.delayedCall(seconds, resolve));

const STATUS_COLORS: Record<string, number> = {
    bleed: COLORS.blood, regen: COLORS.tide, impaired: 0xa77bd8, exposed: 0xff9a52, focus: COLORS.gold, poised: COLORS.steel,
    stagger: 0x9cc7ff, openings: COLORS.ember, fury: 0xff5a2c,
};

export class Director {
    /** Finishes once every actor is back home; checked before the next actor moves. */
    private returning: Promise<unknown> = Promise.resolve();

    constructor(private readonly stage: () => Stage, private readonly bannerLayer: Container) { }

    async play(events: GameEvent[]): Promise<void> {
        // Known losses are drawn in the health bars only while the player is planning.
        let planning = events[0]?.state.phase !== "bossReady" && !events.some(
            (e) => e.type === "bossAct"
        );
        for (const event of events) {
            if (event.type === "roll") {
                planning = true;
            }
            await this.playOne(event, planning);
            if (this.stage().destroyed) {
                return;
            }
            this.stage().sync(event.state, planning && event.state.fates.length > 0);
        }
        await this.returning;
    }

    private async playOne(event: GameEvent, planning: boolean): Promise<void> {
        const stage = this.stage();
        const { fx, boss } = stage;
        const { state } = event;
        const sync = () => stage.sync(state, planning && state.fates.length > 0);

        switch (event.type) {
            case "huntStart": {
                boss.alpha = 1;
                gsap.fromTo(boss, { x: boss.homeX + 420 }, { x: boss.homeX, duration: 0.9, ease: "power2.out" });
                audio.play("roar");
                void boss.play("roar", 1.2);
                fx.shake(16);
                await this.banner(ui("hunt", { n: event.hunt }), S().bossName, COLORS.ember);
                return;
            }
            case "roundStart": {
                stage.setActive(null);
                if (event.round > 1) {
                    await wait(0.25);
                }
                return;
            }
            case "enrage": {
                audio.play("roar");
                const roar = boss.play("roar");
                await roar.impact;
                const at = stage.bossChest;
                fx.shake(26);
                fx.ring(at.x, boss.y, COLORS.ember, 460);
                fx.burst(at.x, at.y, { color: COLORS.ember, count: 60, speed: 520, size: 12, life: 1.1 });
                boss.flash(COLORS.ember, 1);
                await this.banner(ui("enraged"), S().statuses.fury.text, COLORS.ember);
                return;
            }
            case "reshuffle": {
                audio.play("card");
                return;
            }
            case "intent": {
                return;
            }
            case "dealFates": {
                sync();
                for (const stand of stage.stands.values()) {
                    if (!stand.card) {
                        continue;
                    }
                    gsap.from(stand.card, { x: stand.card.x + 400, y: -160, rotation: 2.4, alpha: 0, duration: 0.42, ease: "power3.out" });
                    audio.play("card");
                    await wait(0.09);
                }
                await wait(0.25);
                return;
            }
            case "roll": {
                sync();
                audio.play("die");
                const rolls: Promise<void>[] = [];
                for (const stand of stage.stands.values()) {
                    for (const die of stand.dice.values()) {
                        const value = die.value;
                        gsap.from(die, { y: 300, x: die.x + 160 + Math.random() * 120, duration: 0.85, ease: "back.out(1.1)" });
                        gsap.from(die.scale, { x: 2.8, y: 2.8, duration: 0.85, ease: "power2.in" });
                        rolls.push(die.roll(value, 0.95 + Math.random() * 0.25));
                    }
                }
                await Promise.all(rolls);
                return;
            }
            case "heroTurn": {
                await this.returning;
                stage.setActive(event.hero);
                audio.play("turn");
                return;
            }
            case "discardDie": {
                audio.play("die");
                return;
            }
            case "ability": {
                await this.heroActs(event.hero, event);
                return;
            }
            case "bossDamaged": {
                const at = stage.bossChest;
                const heavy = event.amount >= 14;
                const color = event.by === "bleed" ? COLORS.blood : HERO_COLORS[event.by];
                if (event.by === "bleed") {
                    audio.play("bleed");
                    fx.burst(at.x, at.y, { color, count: 36, speed: 260, gravity: 700, size: 9 });
                } else {
                    audio.play("slash");
                    audio.play(heavy ? "heavy" : "hit");
                    fx.slash(at.x + 10, at.y, color, -0.35 + Math.random() * 0.7, heavy ? 210 : 160);
                    fx.burst(at.x, at.y, { color, count: heavy ? 46 : 26, speed: heavy ? 560 : 380, gravity: 500, angle: -0.4, spread: 2.4 });
                    if (event.opening) {
                        fx.burst(at.x, at.y, { color: COLORS.ember, count: 26, speed: 460, size: 12 });
                    }
                }
                boss.recoil(1, Math.min(1.6, 0.4 + event.amount / 18));
                fx.shake(Math.min(26, 5 + event.amount));
                fx.floatText(at.x, at.y - 90, `−${event.amount}`, event.opening ? 0xffc27a : 0xffffff, Math.min(70, 40 + event.amount));
                sync();
                await wait(event.by === "bleed" ? 0.5 : 0.24);
                return;
            }
            case "bossHealed": {
                const at = stage.bossChest;
                audio.play("heal");
                boss.uplift(COLORS.heal);
                fx.floatText(at.x, at.y - 90, `+${event.amount}`, COLORS.heal, 48);
                sync();
                await wait(0.5);
                return;
            }
            case "bossStatus": {
                const at = stage.bossChest;
                sync();
                if (event.delta <= 0) {
                    return;
                }
                if (event.status === "stagger") {
                    audio.play("stagger");
                }
                const color = STATUS_COLORS[event.status]!;
                fx.floatText(at.x, at.y - 150, `${S().statuses[event.status].name} +${event.delta}`, color, 30);
                fx.burst(at.x, at.y - 60, { color, count: 18, speed: 240, size: 9 });
                if (event.status === "stagger") {
                    fx.ring(at.x - 30, at.y - 90, color, 130, 0.5);
                }
                await wait(0.26);
                return;
            }
            case "transferBleed": {
                audio.play("bleed");
                await fx.stream(stage.stand(event.hero).chest, stage.bossChest, COLORS.blood, Math.min(40, 14 + event.amount * 2));
                boss.recoil(1, 0.6);
                fx.floatText(stage.bossChest.x, stage.bossChest.y - 150, `${S().statuses.bleed.name} +${event.amount}`, COLORS.blood, 34);
                audio.play("cast");
                sync();
                await wait(0.3);
                return;
            }
            case "disable": {
                const at = stage.bossChest;
                audio.play("stagger");
                fx.floatText(at.x, at.y - 170, S().statuses.disabled.name, COLORS.steel, 40);
                fx.ring(at.x, at.y, COLORS.steel, 180, 0.8);
                boss.recoil(1, 0.8);
                sync();
                await wait(0.4);
                return;
            }
            case "removeCard": {
                await this.burnCard(event.kind);
                return;
            }
            case "reveal": {
                audio.play("reveal");
                for (const id of event.heroes) {
                    const stand = stage.stand(id);
                    if (stand.card) {
                        gsap.to(stand.card.scale, { x: 0, duration: 0.14 });
                    }
                }
                await wait(0.15);
                sync();
                for (const id of event.heroes) {
                    const stand = stage.stand(id);
                    if (!stand.card) {
                        continue;
                    }
                    gsap.fromTo(stand.card.scale, { x: 0, y: 1.5 }, { x: 1, y: 1, duration: 0.32, ease: "back.out(2)" });
                    fx.burst(stand.x, stand.above.y, { color: COLORS.gold, count: 12, speed: 160, size: 7 });
                }
                await wait(0.4);
                return;
            }
            case "heroDamaged": {
                const stand = stage.stand(event.hero);
                const { x, y } = stand.chest;
                const bleeding = event.cause === "bleed" || event.cause === "cost";
                audio.play(bleeding ? "bleed" : event.amount >= 10 ? "heavy" : "hit");
                stand.actor.recoil(-1, bleeding ? 0.35 : 1);
                fx.burst(x, y, {
                    color: bleeding ? COLORS.blood : 0xffb070, count: bleeding ? 14 : 24, speed: bleeding ? 170 : 380, gravity: 600,
                    ...(bleeding ? {} : { angle: Math.PI, spread: 2 }),
                });
                fx.floatText(x, y - 50, `−${event.amount}`, bleeding ? 0xff6a70 : 0xffffff, 44);
                if (!bleeding) {
                    fx.shake(10);
                }
                sync();
                await wait(bleeding ? 0.2 : 0.12);
                return;
            }
            case "heroHealed": {
                const stand = stage.stand(event.hero);
                audio.play("heal");
                stand.actor.uplift(COLORS.heal);
                fx.beam(stand.x, stand.y, COLORS.heal, 250);
                fx.floatText(stand.x, stand.chest.y - 50, `+${event.amount}`, COLORS.heal, 42);
                sync();
                await wait(0.2);
                return;
            }
            case "heroStatus": {
                const stand = stage.stand(event.hero);
                sync();
                if (event.delta <= 0) {
                    return;
                }
                const color = STATUS_COLORS[event.status]!;
                const withNumber = event.status === "bleed" || event.status === "regen" || event.status === "poised";
                const name = S().statuses[event.status].name;
                fx.floatText(stand.x, stand.chest.y - 96, withNumber ? `${name} +${event.delta}` : name, color, 26);
                if (event.status === "focus" || event.status === "regen") {
                    fx.beam(stand.x, stand.y, color, 220);
                } else {
                    fx.burst(stand.x, stand.chest.y, { color, count: 14, speed: 190, gravity: event.status === "bleed" ? 600 : 0, size: 8 });
                }
                await wait(0.17);
                return;
            }
            case "absorb": {
                const from = stage.stand(event.from);
                audio.play("cast");
                await fx.stream(from.chest, stage.stand("cleric").chest, event.statuses.includes("bleed") ? COLORS.blood : 0xa77bd8, 26);
                stage.stand("cleric").actor.uplift(COLORS.tide);
                sync();
                await wait(0.3);
                return;
            }
            case "treat": {
                const stand = stage.stand(event.hero);
                audio.play("heal");
                if (event.revived) {
                    stand.actor.rise();
                }
                fx.beam(stand.x, stand.y, COLORS.good, 280);
                fx.floatText(stand.x, stand.chest.y - 60, ui("supplies"), COLORS.good, 28);
                sync();
                await wait(0.5);
                return;
            }
            case "bossAct": {
                await this.bossActs(event.action, event.prey);
                return;
            }
            case "rider": {
                await wait(0.25);
                if (event.disabled) {
                    fx.floatText(stage.bossChest.x, stage.bossChest.y - 150, S().statuses.disabled.name, COLORS.steel, 38);
                    await wait(0.45);
                    return;
                }
                fx.floatText(stage.bossChest.x, stage.bossChest.y - 150, S().actions[event.action].rider, COLORS.ember, 38);
                if (event.action === "charge" && event.hero) {
                    const stand = stage.stand(event.hero);
                    fx.dust(stand.x, stand.y, 20);
                    fx.shake(18);
                }
                if (event.action === "rend" && event.hero) {
                    await fx.stream(stage.stand(event.hero).chest, stage.bossChest, COLORS.blood, 24);
                }
                await wait(0.25);
                return;
            }
            case "fate": {
                await this.returning;
                await this.showFate(stage.stand(event.hero), event.kind);
                return;
            }
            case "fallen": {
                const stand = stage.stand(event.hero);
                audio.play("fall");
                sync();
                fx.dust(stand.x, stand.y, 18);
                await stand.actor.fall(-1);
                return;
            }
            case "huntWon": {
                await this.returning;
                audio.play("roar");
                fx.dust(boss.x, boss.y, 30);
                await gsap.to(boss, { x: view.w + 520, duration: 1.1, ease: "power2.in" });
                audio.play("win");
                return;
            }
            case "victory": {
                await this.returning;
                audio.play("roar");
                const roar = boss.play("roar", 0.8);
                await roar.impact;
                fx.shake(34);
                for (let i = 0; i < 4; i++) {
                    const at = stage.bossChest;
                    fx.burst(at.x + (Math.random() - 0.5) * 220, at.y + (Math.random() - 0.5) * 140, { color: COLORS.ember, count: 44, speed: 480, size: 14, life: 1.2 });
                    audio.play("heavy");
                    await wait(0.2);
                }
                fx.dust(boss.x, boss.y, 40);
                await gsap.to(boss, { alpha: 0, y: boss.y + 50, duration: 1.1, ease: "power2.in" });
                audio.play("win");
                return;
            }
            case "defeat": {
                audio.play("lose");
                await wait(1.1);
                return;
            }
        }
    }

    /** The hero steps in for attacks and resolves when the blow lands. */
    private async heroActs(id: HeroId, event: Extract<GameEvent, { type: "ability"; }>): Promise<void> {
        await this.returning;
        const stage = this.stage();
        const stand = stage.stand(id);
        const { actor } = stand;
        const { pose } = ABILITY_BY_ID[event.ability];
        const color = HERO_COLORS[id];
        
        const die = stand.dice.get(event.dieId);
        if (die) {
            stage.fx.burst(stand.x + die.x, stand.above.y, { color, count: 16, speed: 200, size: 8 });
            gsap.fromTo(die.scale, { x: 1.7, y: 1.7 }, { x: 1, y: 1, duration: 0.35 });
        }
        
        stage.fx.floatText(stand.x, stand.above.y - 58, S().abilities[event.ability], 0xffffff, 27);
        const clip = actor.play(pose, 1.15);
        if (pose === "cast") {
            audio.play("cast");
            stage.fx.ring(stand.x, stand.y, color, 130);
            await clip.impact;
            stage.fx.burst(stand.chest.x + 20, stand.chest.y - 30, { color, count: 26, speed: 260, size: 9 });
            this.returning = clip.finished;
            return;
        }

        actor.parent!.setChildIndex(actor, actor.parent!.children.length - 1);
        const reach = stage.boss.homeX - (view.compact ? 235 : 330);
        gsap.to(actor, { x: reach, y: stage.boss.homeY + 6, duration: 0.42, ease: "power3.inOut" });
        stage.fx.dust(stand.x, stand.y, 8);
        stand.ring.visible = false;
        await clip.impact;
        
        this.returning = (async () => {
            await wait(0.22);
            if (actor.destroyed) {
                return;
            }
            await gsap.to(actor, { x: actor.homeX, y: actor.homeY, duration: 0.42, ease: "power2.inOut" });
        })();
    }

    private async bossActs(action: string, prey: HeroId | null): Promise<void> {
        await this.returning;
        const stage = this.stage();
        const { boss, fx } = stage;
        stage.setActive(null);
        await this.banner(S().actions[action as "charge"].name, "", COLORS.ember, 0.5);
        if (action === "roar") {
            const clip = boss.play("roar");
            audio.play("roar");
            await clip.impact;
            const at = stage.bossChest;
            for (let i = 0; i < 3; i++) {
                fx.ring(at.x - 120, at.y - 60, COLORS.ember, 420 + i * 260, 0.7);
                fx.shake(16);
                await wait(0.12);
            }
            this.returning = clip.finished;
            return;
        }
        const clip = boss.play("attack", 0.95);
        const targetX = prey ? stage.stand(prey).x + (view.compact ? 210 : 290) : stage.stands.size ? view.w * 0.42 : boss.homeX;
        gsap.timeline()
            .to(boss, { x: boss.homeX + 50, duration: 0.45, ease: "power2.out" })
            .to(boss, { x: targetX, duration: 0.42, ease: "power4.in" });
        fx.dust(boss.x + 60, boss.y, 16);
        audio.play("roar");
        await clip.impact;
        audio.play("heavy");
        fx.shake(30);

        if (prey) {
            const at = stage.stand(prey).chest;
            fx.gashes(at.x, at.y);
        } else {
            for (const stand of stage.stands.values()) {
                fx.dust(stand.x, stand.y, 9);
            }
            fx.ring(view.w * 0.25, boss.y, 0xffc27a, 420);
        }

        this.returning = (async () => {
            await clip.finished;
            if (boss.destroyed) {
                return;
            }
            await gsap.to(boss, { x: boss.homeX, duration: 0.6, ease: "power2.inOut" });
        })();
    }

    /** The small face-down card grows, flips and is read before its effect applies. */
    private async showFate(stand: HeroStand, kind: CardKind): Promise<void> {
        const stage = this.stage();
        const width = view.compact ? 176 : 206;
        const holder = new Container();
        const back = new CardView(width, null, false);
        const face = new CardView(width, kind, true);
        face.visible = false;
        holder.addChild(back, face);
        const start = { x: stand.x, y: stand.above.y };
        holder.position.set(start.x, start.y);
        holder.scale.set(44 / width);
        stage.hud.addChild(holder);
        if (stand.card) {
            stand.card.visible = false;
        }
        audio.play("card");
        const x = Math.max(width / 2 + 12, stand.x);
        await gsap.to(holder, { x, y: Math.max(width * 0.78, stand.chest.y - 70), duration: 0.24, ease: "power2.out" }).then(() => undefined);
        await gsap.to(holder.scale, { x: 0, y: 1, duration: 0.13, ease: "power1.in" });
        back.visible = false;
        face.visible = true;
        audio.play("reveal");
        await gsap.to(holder.scale, { x: 1, y: 1, duration: 0.2, ease: "back.out(1.8)" });
        await wait(0.85);
        void gsap.to(holder, { alpha: 0, y: holder.y - 40, duration: 0.22, onComplete: () => holder.destroy({ children: true }) });
        await wait(0.12);
    }

    private async burnCard(kind: CardKind): Promise<void> {
        const stage = this.stage();
        const card = new CardView(170, kind, true);
        card.position.set(view.w * 0.5, stage.floor * 0.55);
        stage.hud.addChild(card);
        await gsap.from(card.scale, { x: 0.3, y: 0.3, duration: 0.25, ease: "back.out(1.6)" });
        audio.play("burn");
        const burning = { t: 0 };
        await gsap.to(burning, {
            t: 1, duration: 0.6,
            onUpdate: () => {
                card.tint = 0xffffff - Math.round(burning.t * 0x99) * 0x000101;
                card.alpha = 1 - burning.t * burning.t;
                stage.fx.burst(card.x + (Math.random() - 0.5) * 160, card.y + 120 - burning.t * 240, {
                    color: COLORS.ember, count: 3, speed: 130, gravity: -260, size: 10, angle: -Math.PI / 2, spread: 1.6,
                });
            },
        });
        card.destroy({ children: true });
    }

    async banner(title: string, subtitle: string, color: number, hold = 0.95): Promise<void> {
        const layer = new Container();
        const y = this.stage().floor * 0.5;
        const height = subtitle ? 150 : 104;
        const band = new Graphics()
            .rect(0, -height / 2, view.w, height)
            .fill({ color: 0x07090d, alpha: 0.82 })
            .rect(0, -height / 2, view.w, 3)
            .fill(color)
            .rect(0, height / 2 - 3, view.w, 3).fill(color);
        band.pivot.x = view.w / 2;
        band.x = view.w / 2;
        const heading = label(title, 64, { font: "head", weight: "800", color, shadow: true });
        heading.anchor.set(0.5);
        fitWidth(heading, view.w - 80);
        heading.position.set(view.w / 2, subtitle ? -22 : 0);
        const small = label(subtitle, 26, { shadow: true });
        small.anchor.set(0.5);
        fitWidth(small, view.w - 80);
        small.position.set(view.w / 2, 38);
        layer.y = y;
        layer.addChild(band, heading, small);
        this.bannerLayer.addChild(layer);
        gsap.from(band.scale, { y: 0, duration: 0.2, ease: "power2.out" });
        gsap.from(heading, { x: view.w / 2 - 200, alpha: 0, duration: 0.32, ease: "power3.out" });
        gsap.from(small, { x: view.w / 2 + 200, alpha: 0, duration: 0.32, ease: "power3.out" });
        await wait(hold + 0.3);
        await gsap.to(layer, { alpha: 0, duration: 0.2 });
        layer.destroy({ children: true });
    }
}
