# Dice: Aftermath — build plan (mode S)

Source of truth for intent: Combat Design Document v0.2. This file records how its open questions
were settled for the prototype, so any decision can be found and changed.

## Profile
- Time: turn-based. Space: abstract side-view stage. Agency: a squad of four. Conflict: versus the system.
- Content: authored rules, emergent rounds. Outcome: win or lose. Players: solo. Session: 20-30 minutes.
- Engagement source: calculation, then discovery of party combinations.
- Platforms: desktop and mobile web in landscape. Input: mouse, touch, keyboard (physical key codes).
- Languages: English, Russian. Every player-visible string lives in `src/i18n`.
- Budgets: draw_call_budget 80, entity_count_estimate 200 (particles, one shared atlas),
  worst_case_scene: Rampaging Charge hitting four heroes while eight dice are visible.

## Experience formula
The player feels like a commander making the best of what fate dealt, because the game constantly
gives a known roll and asks for an answer to a partially known threat.

## Patterns to learn
1. A die picks a version of an ability; low is different, not worse.
2. Bleed is a weapon you carry until you hand it over.
3. The claws hunt whoever bleeds most, so moving Bleed moves the target.
4. Cards the Knight removes never come back, and decks are small enough for that to matter.
5. Acting order creates combinations: Stagger, then Bleed, then the Rogue.

## Uncertainty by horizon
| Horizon | Source | Carrier |
|---|---|---|
| Action | analytic complexity | 40 ordered assignments per hero |
| Round | randomness before the decision, hidden information | 2d12, face-down Aftermath cards |
| Fight | hidden information that can be shaped | deck composition, removal, phase change |
| Run | one's own design | upgrade cubes |

## Decisions on the open questions
| Question | Decision |
|---|---|
| Dice timing | All eight dice are rolled together at the start of the round. |
| Descending order | Visual only. Either die may be used first. |
| Assignment | Picking a die shows the exact tier. Choosing an ability resolves it at once; target choice can be cancelled. |
| Hero order | Fixed during a fight. Chosen by the player before each hunt. |
| Ability with nothing to do | Allowed, and labelled "no effect" beforehand. |
| Focus | Roll three, keep two. The player discards one. Does not stack, persists until used. Can be granted by several heroes. |
| Fight length | 5-9 rounds. |
| End-of-round order | Boss Bleed, then for each hero Regeneration, then Bleed. |
| Bleed on heroes | Never fades by itself. |
| Bleed on the boss | Deals its value, then halves (rounded down). A transfer of N is worth about 2N damage. |
| Transfer | Moves the status itself; it does no instant damage. |
| Regeneration | Heals its value, then drops by 1. |
| Impaired | The higher die of the next roll is reduced by 4 (minimum 1), then the status ends. |
| Exposed | The next boss action deals 3 more damage to that hero, then the status ends. |
| Burden | 1 per 3 Bleed (rounded up) plus 1 per other negative status, maximum 4. +1 healing and damage each. |
| Rogue weapons | Higher die is the Sword (+2 damage). Lower die is the Dagger (also applies 1 Bleed). Both can use every ability. |
| Exploitation | Reads conditions without consuming them, except where the text says so. |
| Stagger | Each point removes 1 damage from every hit of the next boss action (maximum 6). Cleared after the boss acts. |
| Disable | Suppresses the follow-through of the current intent, never the core hit or its statuses. |
| Aftermath decks | One per boss action: 10, 8 and 8 cards. Composition, discard and removed cards are public. |
| Recipients | Cards are dealt face down to each hero when the intent is revealed, so foresight is exact. |
| Dodge | Beneficial cards never undo the action; they add a benefit. |
| Reshuffle | When a deck runs out, and for every deck when the boss becomes enraged at half health. |
| Treatment | Shared supplies, once per round, no die. One supply: remove 5 Bleed, Impaired and Exposed. Two supplies: raise a fallen hero with 12 health. |
| Fallen heroes | Do not act or draw. The run is lost when all four have fallen. |
| Between hunts | Statuses clear, half of missing health returns, fallen heroes return at 40%, +2 supplies. |
| Upgrades | After hunts one and two each hero commits one of two cubes (one per specialization). Permanent for the run. |
| Difficulty | Changes deck composition only. |
| Equipment | Deferred; it is not in the prototype table of section 11. |

## Balance check
Automated runs of the rules, standard difficulty, 8 runs per policy, after the last tuning:
| Policy | Result |
|---|---|
| Plans two actions ahead and weighs health, statuses and decks | wins every run; 5, 6 and 7 rounds per hunt |
| Takes the most damage every time | loses every run, in hunt 1 or 2 |
Random play lost every run in an earlier tuning pass. These are scripted policies, not players: human difficulty still needs playtesting.

## Verbs
Assign (strong: every ability answers differently), transfer, exploit, disrupt, reveal, remove, treat, order.

## Loops
- Positive: Openings and Bleed on the boss make the next hits better. Counterweight: both run out.
- Negative: Rising Fury and the enraged phase pressure a party that stalls.

## Art direction — STYLE FORMULA (byte-identical in every visual prompt)
Premium stylized 3D render, like a hand-sculpted medieval tabletop miniature brought to life, with physically based worn steel, leather, cloth and bone; chunky exaggerated silhouettes with softly beveled edges and no outlines; environment in cold slate stone and moss-dark shadow, heroes in saturated heraldic colors contrasting the surroundings, danger marked with ember-orange glow; warm torchlight key with cool moonlit rim, grave but adventurous mood; high contrast between game elements and backgrounds, clean readable silhouettes, consistent side-view perspective across all assets
