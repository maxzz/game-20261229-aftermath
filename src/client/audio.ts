/** Sound effects are synthesized with Web Audio; only the music is a file. */

import { assetUrl } from "./assetUrl";

export type Sound =
    | "click" | "die" | "slash" | "hit" | "heavy" | "cast" | "heal" | "card" | "reveal" | "burn"
    | "bleed" | "roar" | "stagger" | "fall" | "win" | "lose" | "turn";

interface Tone {
    type: OscillatorType;
    from: number;
    to?: number;
    at?: number;
    length: number;
    gain: number;
}

interface Noise {
    filter: BiquadFilterType;
    from: number;
    to?: number;
    q?: number;
    at?: number;
    length: number;
    gain: number;
}

const RECIPES: Record<Sound, { tones?: Tone[]; noises?: Noise[]; }> = {
    click: { tones: [{ type: "triangle", from: 620, to: 380, length: 0.06, gain: 0.12 }] },
    turn: { tones: [{ type: "sine", from: 294, length: 0.3, gain: 0.1 }, { type: "sine", from: 440, at: 0.08, length: 0.4, gain: 0.1 }] },
    die: {
        noises: [0, 0.09, 0.17, 0.24, 0.3].map(
            (at, i) => ({
                filter: "bandpass" as const, from: 2600 - i * 260, q: 5, at, length: 0.05, gain: 0.5 - i * 0.07,
            })
        ),
    },
    slash: { noises: [{ filter: "bandpass", from: 900, to: 5200, q: 1.4, length: 0.2, gain: 0.4 }] },
    hit: {
        tones: [{ type: "triangle", from: 190, to: 60, length: 0.18, gain: 0.5 }],
        noises: [{ filter: "lowpass", from: 2600, to: 300, length: 0.14, gain: 0.5 }],
    },
    heavy: {
        tones: [{ type: "sine", from: 120, to: 32, length: 0.5, gain: 0.9 }, { type: "square", from: 72, to: 30, length: 0.22, gain: 0.12 }],
        noises: [{ filter: "lowpass", from: 1600, to: 90, length: 0.45, gain: 0.7 }],
    },
    cast: {
        tones: [{ type: "sine", from: 220, to: 660, length: 0.5, gain: 0.14 }, { type: "sine", from: 331, to: 990, length: 0.5, gain: 0.08 }],
        noises: [{ filter: "bandpass", from: 500, to: 2600, q: 2, length: 0.45, gain: 0.14 }],
    },
    heal: {
        tones: [
            { type: "sine", from: 523, length: 0.45, gain: 0.13 }, { type: "sine", from: 659, at: 0.07, length: 0.45, gain: 0.11 },
            { type: "sine", from: 784, at: 0.14, length: 0.6, gain: 0.1 },
        ],
    },
    card: { noises: [{ filter: "highpass", from: 1800, to: 4200, length: 0.09, gain: 0.24 }] },
    reveal: {
        tones: [{ type: "sine", from: 880, to: 1320, length: 0.5, gain: 0.08 }, { type: "sine", from: 587, length: 0.6, gain: 0.08 }],
        noises: [{ filter: "highpass", from: 2600, length: 0.12, gain: 0.14 }],
    },
    burn: { noises: [{ filter: "bandpass", from: 700, to: 2400, q: 0.8, length: 0.6, gain: 0.3 }] },
    bleed: { tones: [{ type: "sine", from: 310, to: 92, length: 0.2, gain: 0.22 }] },
    roar: {
        tones: [
            { type: "sawtooth", from: 64, to: 108, length: 0.45, gain: 0.3 }, { type: "sawtooth", from: 108, to: 42, at: 0.4, length: 0.9, gain: 0.32 },
            { type: "square", from: 51, to: 36, at: 0.1, length: 1.2, gain: 0.1 },
        ],
        noises: [{ filter: "lowpass", from: 500, to: 1400, q: 3, length: 1.2, gain: 0.45 }],
    },
    stagger: { tones: [{ type: "square", from: 860, to: 830, length: 0.35, gain: 0.05 }, { type: "triangle", from: 1290, to: 1240, length: 0.4, gain: 0.1 }] },
    fall: { tones: [{ type: "sine", from: 150, to: 38, length: 0.8, gain: 0.5 }], noises: [{ filter: "lowpass", from: 700, to: 80, at: 0.2, length: 0.4, gain: 0.4 }] },
    win: {
        tones: [294, 370, 440, 587].map(
            (from, i) => ({ type: "triangle" as const, from, at: i * 0.14, length: 0.9, gain: 0.16 })
        ),
    },
    lose: {
        tones: [220, 208, 147].map(
            (from, i) => ({ type: "triangle" as const, from, to: from * 0.96, at: i * 0.32, length: 1.1, gain: 0.18 })
        ),
    },
};

// ── Audio Engine ────────────────────────────────────────────────────────────────

class AudioEngine {
    private context: AudioContext | null = null;
    private master: GainNode | null = null;
    private noise: AudioBuffer | null = null;
    private readonly music = new Audio();
    private enabled = true;

    constructor() {
        this.music.loop = true;
        this.music.volume = 0.32;
        this.music.preload = "none";
        this.music.src = assetUrl("assets/music.mp3");
        document.addEventListener("visibilitychange", () => this.refresh());
    }

    /** Browsers only allow sound after a gesture, so this runs on the first tap or key press. */
    unlock(): void {
        if (!this.context) {
            this.context = new AudioContext();
            this.master = this.context.createGain();
            this.master.gain.value = 0.7;
            this.master.connect(this.context.destination);
            this.noise = this.context.createBuffer(1, this.context.sampleRate * 2, this.context.sampleRate);
            const data = this.noise.getChannelData(0);
            for (let i = 0; i < data.length; i++) {
                data[i] = Math.random() * 2 - 1;
            }
        }
        this.refresh();
    }

    setEnabled(enabled: boolean): void {
        this.enabled = enabled;
        this.refresh();
    }

    private refresh(): void {
        if (!this.context) {
            return;
        }
        if (this.enabled && !document.hidden) {
            void this.context.resume();
            this.music.play().catch(() => { /* playback stays off until the next gesture */ });
        } else {
            this.music.pause();
        }
    }

    play(sound: Sound): void {
        const { context, master, noise } = this;
        if (!context || !master || !noise || !this.enabled || document.hidden) {
            return;
        }
        const start = context.currentTime;
        const envelope = (at: number, length: number, gain: number): GainNode => {
            const node = context.createGain();
            node.gain.setValueAtTime(0.0001, at);
            node.gain.exponentialRampToValueAtTime(gain, at + 0.008);
            node.gain.exponentialRampToValueAtTime(0.0001, at + length);
            node.connect(master);
            return node;
        };
        const { tones = [], noises = [] } = RECIPES[sound];
        for (const tone of tones) {
            const at = start + (tone.at ?? 0);
            const oscillator = context.createOscillator();
            oscillator.type = tone.type;
            oscillator.frequency.setValueAtTime(tone.from, at);
            oscillator.frequency.exponentialRampToValueAtTime(tone.to ?? tone.from, at + tone.length);
            oscillator.connect(envelope(at, tone.length, tone.gain));
            oscillator.start(at);
            oscillator.stop(at + tone.length + 0.02);
        }
        for (const burst of noises) {
            const at = start + (burst.at ?? 0);
            const source = context.createBufferSource();
            source.buffer = noise;
            const filter = context.createBiquadFilter();
            filter.type = burst.filter;
            filter.Q.value = burst.q ?? 0.7;
            filter.frequency.setValueAtTime(burst.from, at);
            filter.frequency.exponentialRampToValueAtTime(burst.to ?? burst.from, at + burst.length);
            source.connect(filter);
            filter.connect(envelope(at, burst.length, burst.gain));
            source.start(at, Math.random());
            source.stop(at + burst.length + 0.02);
        }
    }
}

export const audio = new AudioEngine();
