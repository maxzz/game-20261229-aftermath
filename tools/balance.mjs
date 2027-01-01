/**
 * Measures how often the bot in tests/balance/bot.ts wins, for every party and difficulty of the start screen.
 *
 *   pnpm balance [runs per cell, default 200] [skill, default all]
 *   pnpm balance fit    finds the health that makes every party as hard as the full one; copy it to PARTY_HEALTH
 */

import { availableParallelism } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { build } from "vite";

const root = resolve(import.meta.dirname, "..");
const outDir = resolve(root, "node_modules/.cache/balance");
const DIFFICULTIES = ["accessible", "standard", "severe"];

async function work() {
    const { PARTY_HEALTH, playRun, SKILLS } = await import(workerData);
    parentPort.on("message", ({ id, party, difficulty, skill, health, seeds }) => {
        if (health) {
            PARTY_HEALTH[party.join(" ")] = health;
        }
        const results = seeds.map(
            (seed) => playRun(seed, difficulty, party, SKILLS[skill])
        );
        parentPort.postMessage({ id, results });
    });
}

async function main() {
    await build({
        root, configFile: false, publicDir: false, logLevel: "warn",
        build: { ssr: "tests/balance/bot.ts", outDir, emptyOutDir: true, rollupOptions: { output: { entryFileNames: "bot.mjs" } } },
    });
    const bot = pathToFileURL(resolve(outDir, "bot.mjs")).href;
    const { PARTIES, SKILLS } = await import(bot);
    const pool = openPool(bot);
    const started = performance.now();
    if (process.argv[2] === "fit") {
        await fit(pool, PARTIES);
    } else {
        await report(pool, PARTIES, process.argv[3]?.split(",") ?? Object.keys(SKILLS), Number(process.argv[2] ?? 200));
    }
    console.log(`\n${((performance.now() - started) / 1000).toFixed(1)} s`);
    pool.close();
}

async function report(pool, parties, skills, runs) {
    for (const skill of skills) {
        const cells = await Promise.all(parties.flatMap(
            (party) => DIFFICULTIES.map(
                async (difficulty) => ({ party, difficulty, results: await pool.play({ party, difficulty, skill }, runs) })
            )
        ));
        print(skill, parties, cells);
    }
}

/** Bisects the health at which the average player wins as often as with four heroes, over all difficulties together. */
async function fit(pool, parties) {
    const runs = 400;
    const wins = async (party, health, from) => winShare((await Promise.all(DIFFICULTIES.map(
        (difficulty) => pool.play({ party, difficulty, skill: "average", health }, runs, from)
    ))).flat());
    const goal = await wins(parties.at(-1), 1, 1);
    console.log(`four heroes win ${percent(goal)} over all difficulties\n`);
    const lines = await Promise.all(parties.slice(0, -1).map(
        async (party) => {
            let low = 0.05;
            let high = 1.2;
            for (let step = 0; step < 9; step++) {
                const health = Math.sqrt(low * high);
                if (await wins(party, health, 1 + step * runs) > goal) {
                    low = health;
                } else {
                    high = health;
                }
            }
            return `"${party.join(" ")}": ${Math.sqrt(low * high).toFixed(3)},`;
        }
    ));
    console.log(lines.join("\n"));
}

/** Worker threads that play runs in small batches. */
function openPool(bot) {
    const batch = 10;
    const queue = [];
    const waiting = new Map();
    let nextId = 0;
    const workers = Array.from(
        { length: availableParallelism() },
        () => new Worker(new URL(import.meta.url), { workerData: bot })
    );
    const idle = [...workers];
    const pump = () => {
        while (idle.length > 0 && queue.length > 0) {
            idle.pop().postMessage(queue.shift());
        }
    };
    for (const worker of workers) {
        worker.on("error", (error) => {
            throw error;
        });
        worker.on("message", ({ id, results }) => {
            idle.push(worker);
            const cell = waiting.get(id);
            cell.results.push(...results);
            if (cell.results.length === cell.runs) {
                waiting.delete(id);
                cell.done(cell.results);
            }
            pump();
        });
    }
    return {
        play: (cell, runs, from = 1) => new Promise((done) => {
            const id = nextId++;
            waiting.set(id, { runs, results: [], done });
            for (let start = 0; start < runs; start += batch) {
                const seeds = Array.from(
                    { length: Math.min(batch, runs - start) },
                    (_, i) => from + start + i
                );
                queue.push({ ...cell, id, seeds });
            }
            pump();
        }),
        close: () => workers.forEach(
            (worker) => worker.terminate()
        ),
    };
}

const percent = (share) => `${Math.round(share * 100)}%`.padStart(5);
const mean = (values) => values.length ? values.reduce(
    (sum, v) => sum + v,
    0
) / values.length : NaN;
const winShare = (results) => mean(results.map(
    (r) => (r.won ? 1 : 0)
));

function describe(results) {
    const lengths = [0, 1, 2].map(
        (hunt) => mean(results.flatMap(
            (r) => r.rounds[hunt] ?? []
        )).toFixed(1)
    );
    return `${percent(winShare(results))} (${lengths.join(" ")})`.padEnd(24);
}

function print(skill, parties, cells) {
    console.log(`\n${skill}: runs won (rounds in hunt 1, 2, 3)`);
    console.log("".padEnd(32) + DIFFICULTIES.map(
        (d) => d.padEnd(24)
    ).join(""));
    const row = (name, belongs) => console.log(name.padEnd(32) + DIFFICULTIES.map(
        (difficulty) => describe(cells.filter(
            (cell) => cell.difficulty === difficulty && belongs(cell.party)
        ).flatMap(
            (cell) => cell.results
        ))
    ).join(""));
    for (const size of [1, 2, 3, 4]) {
        for (const party of parties.filter(
            (p) => p.length === size
        )) {
            row(`  ${party.join(" ")}`, (p) => p === party || p.join() === party.join());
        }
        row(`${size} hero${size > 1 ? "es" : ""}`, (p) => p.length === size);
    }
}

await (isMainThread ? main() : work());
