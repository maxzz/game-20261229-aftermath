import gsap from "gsap";
import { Application } from "pixi.js";
import { installDebug } from "../debug/install";
import { ui, setLang } from "../i18n";
import { loadArt, loadFonts } from "./assets";
import { Game } from "./game";
import { loadSettings } from "./storage";
import { COLORS } from "./theme";

declare global {
    interface Window {
        /** Console access: `dice.debug.state` shows the full game state. */
        dice?: Game;
    }
}

async function start(): Promise<void> {
    const boot = document.getElementById("boot")!;
    const progress = document.getElementById("progress")!;
    setLang(loadSettings().lang);
    boot.querySelector("p")!.textContent = ui("loading");
    document.getElementById("rotate")!.textContent = ui("rotate");

    const app = new Application();
    await app.init({
        background: COLORS.ink, resizeTo: window, antialias: true, autoDensity: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2), preference: "webgl",
    });
    document.getElementById("game")!.appendChild(app.canvas);
    await Promise.all([loadFonts(), loadArt((share) => (progress.style.transform = `scaleX(${share})`))]);

    // Lazy tweens are written one tick late, which would touch views removed in the meantime.
    gsap.defaults({ lazy: false });
    // Long frames must not make animations jump to their end.
    gsap.ticker.lagSmoothing(200, 33);
    window.dice = new Game(app);
    installDebug(window.dice);
    boot.remove();
}

start().catch((error: unknown) => {
    console.error(error);
    const text = document.querySelector("#boot p");
    if (text) {
        text.textContent = `Dice: Aftermath could not start. ${error instanceof Error ? error.message : String(error)}`;
    }
});
