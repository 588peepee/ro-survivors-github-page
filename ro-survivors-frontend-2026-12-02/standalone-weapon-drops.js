// Knuckles (Monk) and katars (Assassin) had no monster drop besides Eddga's
// 1258, so those jobs could only get them from the Collection shop. Each one
// now drops in a stage whose tier fits it; the rare pieces come from MVPs,
// like the other rare weapons (Eddga, Orc Hero).
// A drop's tier follows the earliest stage it drops in, so the placement here
// also sets how strong the weapon rolls.
export const MONK_ASSASSIN_WEAPON_DROPS = Object.freeze({
  // Knuckles
  drainliar: [{ id: 1803, rate: 50 }], // Prontera Sewers, tier 1
  merman: [{ id: 1805, rate: 50 }], // Byalan Island, tier 2
  munak: [{ id: 1809, rate: 50 }], // Payon Cave, tier 2
  moonlight: [{ id: 1812, rate: 100 }], // Payon Cave MVP, rare
  goblin_king: [{ id: 1813, rate: 100 }], // Goblin Camp MVP, rare
  // Katars (1258 already drops from Eddga)
  thief_bug_female: [{ id: 1252, rate: 50 }], // Prontera Sewers, tier 1
  marse: [{ id: 1256, rate: 50 }], // Byalan Island, tier 2
  wolf: [{ id: 1254, rate: 50 }], // Payon Forest, tier 2
  osiris: [{ id: 1262, rate: 100 }], // Morroc Pyramid MVP, rare
});

// Runs before the game builds its cosmetic registry from the drop table, so a
// dropped knuckle or katar also unlocks its look in the wardrobe.
export function registerMonkAssassinWeaponDrops(table) {
  for (const [monster, entries] of Object.entries(MONK_ASSASSIN_WEAPON_DROPS)) {
    if (!Array.isArray(table[monster])) throw new TypeError(`Missing weapon drop source: ${monster}`);
    for (const entry of entries) {
      if (!table[monster].some(existing => existing.id === entry.id)) table[monster].push({ ...entry });
    }
  }
}
