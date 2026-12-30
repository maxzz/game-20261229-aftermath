/** A real twelve-sided die: a dodecahedron rotated, projected and shaded every frame while it tumbles. */

import gsap from "gsap";
import { Container, Graphics, Matrix, Sprite } from "pixi.js";
import { art } from "./assets";
import { mixColor } from "./theme";

type Vec = [number, number, number];

const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [
    a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
];
const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const normalize = (a: Vec): Vec => scale(a, 1 / Math.hypot(...a));

interface Face {
    normal: Vec;
    /** In-plane axes: `right` and `up` of the number printed on the face. */
    right: Vec;
    up: Vec;
    corners: Vec[];
    center: Vec;
}

const FACES: Face[] = buildFaces();

function buildFaces(): Face[] {
    const phi = (1 + Math.sqrt(5)) / 2;
    const vertices: Vec[] = [];
    for (const x of [-1, 1]) {
        for (const y of [-1, 1]) {
            for (const z of [-1, 1]) {
                vertices.push([x, y, z]);
            }
        }
    }
    for (const a of [-1 / phi, 1 / phi]) {
        for (const b of [-phi, phi]) {
            vertices.push([0, a, b], [a, b, 0], [b, 0, a]);
        }
    }
    const unit = vertices.map(
        normalize
    );

    const directions: Vec[] = [];
    for (const a of [-1, 1]) {
        for (const b of [-phi, phi]) {
            directions.push([a, 0, b], [0, b, a], [b, a, 0]);
        }
    }

    return directions.map(
        (direction) => {
            const normal = normalize(direction);
            const corners = [...unit]
                .sort(
                    (p, q) => dot(q, normal) - dot(p, normal)
                )
                .slice(0, 5);
            const center = scale(
                corners.reduce(
                    add
                ),
                1 / 5
            );
            const up = normalize(add(corners[0]!, scale(center, -1)));
            const right = cross(up, normal);
            const angle = (p: Vec) => Math.atan2(dot(p, right), dot(p, up));
            corners.sort(
                (p, q) => angle(p) - angle(q)
            );
            return { normal, right, up, corners, center };
        }
    );
}

const LIGHT = normalize([-0.45, 0.75, 0.6]);

export interface DieLook {
    color: number;
    digit: number;
}

export class DieView extends Container {
    private readonly body = new Graphics();
    private readonly digits: Sprite[] = [];
    private readonly glow: Sprite;
    private spin = 0;
    private axis: Vec = [1, 0, 0];

    constructor(public value: number, private readonly radius: number, private look: DieLook) {
        super();
        this.glow = new Sprite(art.glow);
        this.glow.anchor.set(0.5);
        this.glow.scale.set((radius * 3.6) / 128);
        this.glow.alpha = 0;
        this.glow.blendMode = "add";
        this.addChild(this.glow, this.body);
        for (let i = 0; i < 6; i++) {
            const digit = new Sprite();
            digit.anchor.set(0.5);
            this.digits.push(digit);
            this.addChild(digit);
        }
        this.draw();
    }

    setLook(look: DieLook): void {
        this.look = look;
        this.draw();
    }

    setGlow(color: number, alpha: number): void {
        this.glow.tint = color;
        this.glow.alpha = alpha;
    }

    /** Tumbles for `duration` seconds and lands on `value`. */
    roll(value: number, duration: number): Promise<void> {
        this.value = value;
        this.axis = normalize([Math.random() - 0.5, Math.random() - 0.5, (Math.random() - 0.5) * 0.4]);
        return new Promise((resolve) => {
            gsap.fromTo(this, { spinAngle: 12 + Math.random() * 6 }, {
                spinAngle: 0, duration, ease: "power3.out", onComplete: resolve,
            });
        });
    }

    get spinAngle(): number {
        return this.spin;
    }

    set spinAngle(angle: number) {
        this.spin = angle;
        if (!this.destroyed) {
            this.draw();
        }
    }

    /** Turns a model-space vector so the rolled face looks at the viewer, then applies the remaining tumble. */
    private orient(front: Face, v: Vec): Vec {
        const settled: Vec = [dot(v, front.right), dot(v, front.up), dot(v, front.normal)];
        // A small permanent tilt keeps the neighbouring faces visible.
        const tilt = 0.2;
        const tilted: Vec = [
            settled[0],
            settled[1] * Math.cos(tilt) - settled[2] * Math.sin(tilt),
            settled[1] * Math.sin(tilt) + settled[2] * Math.cos(tilt),
        ];
        const c = Math.cos(this.spin);
        const s = Math.sin(this.spin);
        const k = this.axis;
        return add(add(scale(tilted, c), scale(cross(k, tilted), s)), scale(k, dot(k, tilted) * (1 - c)));
    }

    private draw(): void {
        const front = FACES[this.value - 1]!;
        const r = this.radius;
        this.body.clear();
        let digitIndex = 0;

        FACES.forEach(
            (face, index) => {
                const normal = this.orient(front, face.normal);
                if (normal[2] <= 0.02) {
                    return;
                }
                const points = face.corners.flatMap(
                    (corner) => {
                        const p = this.orient(front, corner);
                        return [p[0] * r, -p[1] * r];
                    }
                );
                const light = Math.max(0, dot(normal, LIGHT));
                const shade = 0.28 + light * 0.85;
                const color = shade < 1 ? mixColor(0x000000, this.look.color, shade) : mixColor(this.look.color, 0xffffff, (shade - 1) * 2);
                this.body.poly(points).fill(color).stroke({ width: r * 0.045, color: mixColor(this.look.color, 0xffffff, 0.35), alpha: 0.75 });

                const sprite = this.digits[digitIndex++];
                if (!sprite) {
                    return;
                }
                const center = this.orient(front, face.center);
                const right = this.orient(front, face.right);
                const up = this.orient(front, face.up);
                const k = (r * 0.92) / 128;
                sprite.visible = normal[2] > 0.25;
                sprite.texture = art.digits[index + 1]!;
                sprite.tint = this.look.digit;
                sprite.alpha = 0.35 + normal[2] * 0.65;
                sprite.setFromMatrix(new Matrix(right[0] * k, -right[1] * k, -up[0] * k, up[1] * k, center[0] * r, -center[1] * r,));
            }
        );

        for (let i = digitIndex; i < this.digits.length; i++) {
            this.digits[i]!.visible = false;
        }
    }
}
