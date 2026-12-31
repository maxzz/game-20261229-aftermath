/** Loads every image once and slices the sheets into named textures. */

import { Assets, Rectangle, Texture } from "pixi.js";
import { ABILITIES, CARD_KINDS } from "../game/data";
import type { AbilityId, CardKind, HeroId } from "../game/types";
import type { StatusId } from "../i18n/strings";
import { assetUrl } from "./assetUrl";

export type ActorId = HeroId | "boss";
export type ClipName = "idle" | "attack" | "cast" | "roar";

export interface Clip {
    frames: Texture[];
    fps: number;
    /** Frame at which the blow lands or the spell fires. */
    impact: number;
}

export interface ActorArt {
    clips: Partial<Record<ClipName, Clip>>;
    /** Where the feet are inside one frame, in pixels. */
    footX: number;
    footY: number;
    /** Height of the standing figure in pixels, used to scale the sprite. */
    bodyHeight: number;
}

/** Written by the sprite packing step next to each actor sheet. */
interface ActorSheet {
    /** Side of the untrimmed square frame. */
    size: number;
    footX: number;
    footY: number;
    bodyHeight: number;
    clips: Record<string, { start: number; count: number; fps: number; impact: number; }>;
    /**
     * Per frame: x, y, width, height in the atlas, then the offset inside the untrimmed frame.
     * Not called `frames`, because PixiJS would then parse the file as its own spritesheet format.
     */
    cells: [number, number, number, number, number, number][];
}

const STATUS_ORDER = [
    "bleed", "regen", "impaired", "exposed", "focus", "stagger", "openings", "fury", "burden", "poised", "disabled", "supplies",
] as const;

export const art = {
    arena: Texture.EMPTY,
    frame: Texture.EMPTY,
    glow: Texture.EMPTY,
    spark: Texture.EMPTY,
    smoke: Texture.EMPTY,
    /** Opaque at one end, clear at the other. */
    fadeRight: Texture.EMPTY,
    fadeDown: Texture.EMPTY,
    abilities: {} as Record<AbilityId, Texture>,
    cards: {} as Record<CardKind, Texture>,
    statuses: {} as Record<StatusId | "supplies", Texture>,
    portraits: {} as Record<ActorId, Texture>,
    actors: {} as Record<ActorId, ActorArt>,
    digits: [] as Texture[],
};

const ACTORS: ActorId[] = ["knight", "witch", "rogue", "cleric", "boss"];

function slice(sheet: Texture, columns: number, size: number, index: number): Texture {
    const frame = new Rectangle((index % columns) * size, Math.floor(index / columns) * size, size, size);
    return new Texture({ source: sheet.source, frame });
}

/** Soft round textures for particles are drawn once on a canvas instead of being downloaded. */
function radialTexture(size: number, stops: [number, number][]): Texture {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const context = canvas.getContext("2d")!;
    const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (const [at, alpha] of stops) {
        gradient.addColorStop(at, `rgba(255,255,255,${alpha})`);
    }
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
    return Texture.from(canvas);
}

/** A white strip that fades out along its length. */
function fadeTexture(width: number, height: number): Texture {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d")!;
    const gradient = context.createLinearGradient(0, 0, width > height ? width : 0, height > width ? height : 0);
    for (const [at, alpha] of [[0, 1], [0.45, 0.82], [0.75, 0.3], [1, 0]] as const) {
        gradient.addColorStop(at, `rgba(255,255,255,${alpha})`);
    }
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
    return Texture.from(canvas);
}

/** The numbers 1 to 12 as textures, so die faces can be skewed in 3D without redrawing text. */
function digitTexture(value: number): Texture {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const context = canvas.getContext("2d")!;
    context.font = "800 92px 'Alegreya Sans'";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = "#fff";
    context.fillText(String(value), 64, 70);
    if (value === 6 || value === 9) {
        context.fillRect(44, 106, 40, 7);
    }
    return Texture.from(canvas);
}

export async function loadFonts(): Promise<void> {
    const sample = "Aa0 Яя";
    await Promise.all([
        document.fonts.load("700 32px 'Alegreya SC'", sample),
        document.fonts.load("800 32px 'Alegreya SC'", sample),
        document.fonts.load("500 32px 'Alegreya Sans'", sample),
        document.fonts.load("700 32px 'Alegreya Sans'", sample),
        document.fonts.load("800 32px 'Alegreya Sans'", sample),
    ]);
}

export async function loadArt(onProgress: (share: number) => void): Promise<void> {
    const images = ["arena", "frame", "abilities", "aftermath", "status", "portraits", ...ACTORS];
    let done = 0;
    const load = async <T>(url: string): Promise<T> => {
        const result = await Assets.load<T>(url);
        onProgress(++done / (images.length + ACTORS.length));
        return result;
    };
    const textures = Object.fromEntries(
        await Promise.all(images.map(
            async (name) => [name, await load<Texture>(assetUrl(`assets/${name}.webp`))] as const
        )),
    ) as Record<string, Texture>;
    const sheets = await Promise.all(ACTORS.map(
        (id) => load<ActorSheet>(assetUrl(`assets/${id}.json`))
    ));

    art.arena = textures.arena!;
    art.frame = textures.frame!;
    art.glow = radialTexture(128, [[0, 1], [0.35, 0.45], [1, 0]]);
    art.spark = radialTexture(32, [[0, 1], [0.4, 0.9], [1, 0]]);
    art.smoke = radialTexture(128, [[0, 0.5], [0.6, 0.28], [1, 0]]);
    art.fadeRight = fadeTexture(256, 4);
    art.fadeDown = fadeTexture(4, 256);
    ABILITIES.forEach(
        (a, i) => (art.abilities[a.id] = slice(textures.abilities!, 5, 192, i))
    );
    CARD_KINDS.forEach(
        (kind, i) => (art.cards[kind] = slice(textures.aftermath!, 4, 256, i))
    );
    STATUS_ORDER.forEach(
        (id, i) => (art.statuses[id] = slice(textures.status!, 4, 96, i))
    );
    ACTORS.forEach(
        (id, i) => (art.portraits[id] = slice(textures.portraits!, 5, 160, i))
    );
    art.digits = Array.from(
        { length: 13 },
        (_, i) => (i === 0 ? Texture.EMPTY : digitTexture(i))
    );

    ACTORS.forEach(
        (id, actorIndex) => {
            const sheet = sheets[actorIndex]!;
            const source = textures[id]!.source;
            const clips: ActorArt["clips"] = {};
            for (const [name, clip] of Object.entries(sheet.clips)) {
                clips[name as ClipName] = {
                    fps: clip.fps,
                    impact: clip.impact,
                    frames: Array.from(
                        { length: clip.count },
                        (_, i) => {
                            const [x, y, width, height, offsetX, offsetY] = sheet.cells[clip.start + i]!;
                            return new Texture({
                                source,
                                frame: new Rectangle(x, y, width, height),
                                orig: new Rectangle(0, 0, sheet.size, sheet.size),
                                trim: new Rectangle(offsetX, offsetY, width, height),
                            });
                        }
                    ),
                };
            }
            art.actors[id] = { clips, footX: sheet.footX, footY: sheet.footY, bodyHeight: sheet.bodyHeight };
        }
    );
}
