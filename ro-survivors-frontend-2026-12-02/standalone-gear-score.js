// Score stat changes, never card IDs. Conditional effects use an estimated
// coverage, not the particular enemies in the currently selected stage.
const LIMITED_TARGET_SHARE = 0.25;
const REGEN_HALF_SATURATION = 1.5; // HP/s per card at half the limiting score
export const HIT_DRAIN_FRACTION = 0.10;

// Extended combat stats use the same units as the corresponding core stats.
// Only supported numeric effects contribute. State flags and counters do not.
function extendedScore(ext, weights) {
  const {
    orcArcherChance = 0, orcDamage = 0, neutralResist = 0, demonResist = 0,
    physicalBossDamage = 0, meleeReflect = 0, hunterFlyChance = 0,
    killerMantisChance = 0, darkLordMeteorChance = 0,
  } = ext;
  const limited = orcArcherChance * weights.expMult
    + orcDamage * weights.damageMult
    + (neutralResist + demonResist) * weights.damageReduction;
  return limited * LIMITED_TARGET_SHARE
    + physicalBossDamage * weights.bossEliteMult
    + meleeReflect * weights.endureReflect
    + hunterFlyChance * HIT_DRAIN_FRACTION * weights.lifesteal
    + (killerMantisChance + darkLordMeteorChance) * weights.stunChance;
}

export function scoreStatChanges(before, after, weights, relativeWeights, isCard = false) {
  let score = extendedScore(after.ext, weights) - extendedScore(before.ext, weights);
  for (const key of Object.keys(before)) {
    if (key === "ext") continue;
    let amount = after[key] - before[key];
    if (!amount) continue;
    // A bonus EXP gem duplicates a regular gem. A 10% chance is valued
    // like +10% EXP. The combat stat and the chance to drop a card are untouched.
    if (key === "extraGemChance") {
      score += amount * weights.expMult;
      continue;
    }
    if (isCard && key === "regen" && amount > 0) {
      amount /= 1 + amount / REGEN_HALF_SATURATION;
    }
    const relative = relativeWeights[key];
    score += relative === undefined
      ? (weights[key] ?? 0) * amount
      : relative * (amount / before[key]);
  }
  return score;
}
