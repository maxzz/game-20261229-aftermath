import type { Strings } from "./strings";

export const en: Strings = {
    title: "Dice: Aftermath",
    subtitle: "You know the roll. You know the threat. Not what comes after.",
    ui: {
        newRun: "Begin the hunt", continueRun: "Continue", rotate: "Turn your device sideways to play",
        loading: "Lighting the braziers", difficulty: "Difficulty", order: "Acting order", orderHint: "Drag a hero to move them, or tap two to swap",
        partyHint: "Drag to move, tap two to swap, untick to leave behind", needHero: "At least one hero has to go",
        accessible: "Merciful", standard: "Standard", severe: "Severe",
        accessibleHint: "Kinder cards, and the beast has less health", standardHint: "A few cards will help you",
        severeHint: "Harmful cards replace helpful ones, and the beast has more health",
        beastFits: "The beast's strength is matched to your party", aloneHint: "A lone hero has twice the health and faces a weaker beast",
        hunt: "Hunt {n} of 3", round: "Round {n}", intent: "Intent", followThrough: "Follow-through", disabled: "Broken this round",
        decks: "Decks", supplies: "Supplies", help: "How to play", menu: "Menu", sound: "Sound", language: "Русский", speed: "Speed",
        faceBoss: "Face the beast", faceBossHint: "Treat a wound now if you need to",
        chooseDie: "Choose a die", chooseAbility: "Choose an ability", chooseTarget: "Choose a hero", chooseTreat: "Who gets the supplies?",
        chooseStatus: "Which burden do you take?", chooseCards: "Choose cards to remove for good: {n}", discardDie: "Focus: put one die aside",
        cancel: "Cancel", confirm: "Confirm", close: "Close", noEffect: "No effect", used: "Used this turn",
        draw: "Still in deck", discard: "Discarded", removed: "Removed", deckNote: "Decks reshuffle when empty and when the beast is enraged.",
        dealtNote: "Dealt cards are counted as still in deck until revealed.",
        empty: "None", unknownCard: "Unseen", sword: "Sword", dagger: "Dagger", prey: "Prey",
        campTitle: "The beast fled wounded", campText: "Each hero places one cube. It stays until the end of the run.",
        campRest: "The party rests: half of lost health returns, fallen heroes stand up, supplies +2.",
        before: "Before", after: "After", nextHunt: "Follow the trail", chooseCubes: "Choose a cube for every hero",
        victory: "The beast is dead", victoryText: "The abbey is quiet. {rounds} rounds, {alive} of {party} heroes standing.",
        defeat: "The hunt is over", defeatText: "The beast walks on. You reached hunt {hunt}, round {round}.",
        damageDone: "Damage", healingDone: "Healing", again: "Hunt again", toMenu: "To the menu",
        restart: "Abandon this run", resume: "Back to the fight", enraged: "Enraged", fallen: "Fallen", you: "you",
    },
    errors: {
        wrongPhase: "Not now", badDie: "That die is spent", discardFirst: "Put one die aside first", badAbility: "Not this hero's ability",
        alreadyUsed: "Each ability works once per turn", badTarget: "That hero cannot be chosen", badCards: "Those cards are gone",
        chooseCards: "Choose more cards", treatedAlready: "Supplies can be used once per round", noSupplies: "Not enough supplies",
        nothingToTreat: "Nothing to treat", badUpgrade: "That cube is not available", chooseAll: "Choose a cube for every hero", badOrder: "Set the order of the whole party",
    },
    heroes: {
        knight: { name: "Knight", role: "Breaks what could happen", passive: "Highest health in the party." },
        witch: { name: "Witch", role: "Turns wounds into a weapon", passive: "Bleed never fades on its own. Hand it to the beast." },
        rogue: { name: "Rogue", role: "Exploits every weakness", passive: "Higher die is the Sword: +2 damage. Lower die is the Dagger: hits add 1 Bleed." },
        cleric: { name: "Cleric", role: "Carries the party's pain", passive: "Burden: +1 damage and healing for every 3 Bleed and every other affliction she carries, up to 4." },
    },
    specs: {
        knight: ["Veteran", "Breaker"], witch: ["Hemomancer", "Seer"], rogue: ["Assassin", "Opportunist"], cleric: ["Martyr", "Tidekeeper"],
    },
    abilities: {
        shieldBash: "Shield Bash", battleExperience: "Battle Experience", disarm: "Disarm", crushingBlow: "Crushing Blow", holdFast: "Hold Fast",
        bloodletting: "Bloodletting", transfusion: "Transfusion", divination: "Divination", crimsonRite: "Crimson Rite", coagulation: "Coagulation",
        expose: "Expose", twistTheKnife: "Twist the Knife", offHandStrike: "Off-Hand Strike", execution: "Execution", calculatedApproach: "Calculated Approach",
        undertow: "Undertow", restoringTide: "Restoring Tide", benediction: "Saltwater Benediction", crushingDepths: "Crushing Depths", absolution: "Absolution",
    },
    statuses: {
        bleed: { name: "Bleed", text: "Lose this much health at the end of each round. On a hero it never fades; on the beast it halves." },
        regen: { name: "Regeneration", text: "Restore this much health at the end of the round, before Bleed. Then it drops by 1." },
        impaired: { name: "Impaired", text: "The higher die of the next roll is reduced by 4." },
        exposed: { name: "Exposed", text: "The next hit of the beast deals 3 more damage." },
        focus: { name: "Focus", text: "Roll three dice next time and keep two." },
        poised: { name: "Poised", text: "The next hit deals this much more damage." },
        burden: { name: "Burden", text: "Adds this much to the Cleric's damage and healing." },
        stagger: { name: "Stagger", text: "Every hit of the next boss action is weaker by this much, up to 6. Then it ends." },
        openings: { name: "Openings", text: "Each of the next hits on the beast deals 3 more damage." },
        fury: { name: "Fury", text: "Every hit of the beast is stronger by this much." },
        disabled: { name: "Broken", text: "The follow-through will not happen this round." },
    },
    bossName: "Gorehorn, the Ruin That Walks",
    actions: {
        charge: { name: "Rampaging Charge", rider: "Trample" },
        rend: { name: "Rending Horns", rider: "Feast" },
        roar: { name: "Dread Roar", rider: "Frenzy" },
    },
    actionText: {
        charge: (n) => `${n.all} damage and ${n.bleed} Bleed to every hero`,
        rend: (n) => `${n.prey} damage and ${n.bleed} Bleed to the hero with the most Bleed, ${n.others} to the rest`,
        roar: (n) => `${n.all} damage to every hero, all become Exposed`,
    },
    riderText: {
        charge: (n) => `${n.trample} more to the weakest hero`,
        rend: () => "the beast heals by the prey's Bleed",
        roar: (n) => `the beast gains ${n.frenzy} Fury`,
    },
    cards: {
        narrowEscape: { name: "Narrow Escape", text: "Gain Focus." },
        sureFooting: { name: "Sure Footing", text: "Nothing more happens." },
        trip: { name: "Trip and Fall", text: "Become Impaired." },
        wall: { name: "Against the Wall", text: "Take 3 damage." },
        hemorrhage: { name: "Hemorrhage", text: "Double your Bleed." },
        crushed: { name: "Crushed", text: "Take 6 damage." },
        adrenaline: { name: "Adrenaline", text: "Gain 3 Regeneration." },
        tornFang: { name: "Broken Fang", text: "The beast gets 2 Openings." },
        tornArmor: { name: "Torn Armor", text: "Become Exposed." },
        openArtery: { name: "Open Artery", text: "Gain 3 Bleed." },
        infected: { name: "Infected Wound", text: "Take damage equal to half your Bleed." },
        steelNerves: { name: "Nerves of Steel", text: "Lose Impaired and Exposed. Gain Focus." },
        shaken: { name: "Shaken", text: "Become Impaired." },
        panic: { name: "Panic", text: "Become Impaired. Take 3 damage." },
        heartpound: { name: "Pounding Heart", text: "Gain 2 Bleed and Focus." },
        echo: { name: "Echo of the Roar", text: "Take 5 damage." },
    },
    effect(e) {
        const per = {
            stagger: "Stagger",
            ownBleed: "Bleed you carry",
            burden: "Burden",
            bossBleed: "Bleed on the beast",
            afflictions: "condition on the beast",
            hitsThisRound: "hit landed this round",
        };
        switch (e.op) {
            case "damage": {
                const scale = e.per ? (e.n ? `, +${e.x} per ${per[e.per]}` : ` per ${per[e.per]}`) : "";
                const base = `${e.n || e.x} damage${scale}`;
                const bonus = e.when === "staggered" ? `, +${e.bonus} at 3 Stagger or more` : e.when ? `, +${e.bonus} if the beast is below half health` : "";
                return `${base}${bonus}${e.max ? ` (max ${e.max})` : ""}.`;
            }
            case "stagger": return `Apply ${e.n} Stagger.`;
            case "consumeStagger": return "Uses up all Stagger.";
            case "openings": return `Create ${e.n} Openings.`;
            case "bossBleed": return `Apply ${e.n} Bleed.`;
            case "disable": return "Break the follow-through.";
            case "removeCards": return e.n === 1 ? "Remove a discarded card for good." : `Remove ${e.n} discarded cards for good.`;
            case "reveal": return e.who === "all" ? "Reveal every Aftermath card." : "Reveal a hero's Aftermath card.";
            case "selfBleed": return `Gain ${e.n} Bleed.`;
            case "loseHealth": return `Lose ${e.n} health.`;
            case "heal": {
                const who = { self: "yourself", target: "a hero", all: "every hero", others: "every ally" }[e.who];
                return `Heal ${who} for ${e.n}${e.per ? `, +${e.x} per ${per[e.per]}` : ""}${e.max ? ` (max ${e.max})` : ""}.`;
            }
            case "regen": {
                const who = { self: "Gain", target: "A hero gains", all: "Every hero gains", others: "Every ally gains" }[e.who];
                return `${who} ${e.n} Regeneration.`;
            }
            case "focus": return e.who === "self" ? "Gain Focus." : "That hero gains Focus.";
            case "poised": return `Become Poised ${e.n}.`;
            case "transferBleed": return e.part === "all" ? "Move all your Bleed to the beast." : "Move half your Bleed to the beast.";
            case "cleanseSelf": {
                const parts: string[] = [];
                if (e.bleed === "all") parts.push("all your Bleed");
                else if (e.bleed === "half") parts.push("half your Bleed");
                else if (e.bleed > 0) parts.push(`${e.bleed} of your Bleed`);
                if (e.conditions) parts.push("Impaired and Exposed");
                return `Remove ${parts.join(", ")}.${e.healPerBurden ? ` Heal ${e.healPerBurden} per Burden lost.` : ""}`;
            }
            case "absorb": return e.mode === "all" ? "Take every affliction from an ally." : "Take one affliction from an ally.";
            case "exposeSelf": return "Become Exposed.";
        }
    },
    help: [
        { title: "Every die is an action", text: "All heroes roll at once. Each hero spends two dice on two different abilities. The number picks the version of the ability, and a low version is different, not worse." },
        { title: "Read the intent", text: "The beast shows its next action. The dark part of a health bar is what you already know you will lose: the hit, Bleed and any revealed cards." },
        { title: "Then comes the Aftermath", text: "After the attack every hero turns over a card. The Witch can look at them early. The Knight can remove used cards so they never return." },
        { title: "Bleed is a weapon", text: "It never fades on a hero. The Witch can push hers into the beast, the Cleric can take it from an ally and grow stronger, the Rogue hits harder because of it. The horns hunt whoever bleeds most." },
        { title: "Order matters", text: "Stagger weakens the next attack. Openings add damage to the following hits. Set up first, strike after." },
        { title: "Keys", text: "Q W E choose a die. 1 to 5 choose an ability, then 1 to 4 a hero. Space faces the beast. T uses supplies, D shows decks, Esc cancels." },
    ],
};
