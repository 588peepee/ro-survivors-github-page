import assert from "node:assert/strict";

// Exercise the same kills, pickups, settlement and sockets a player uses.
export async function verifyLabyrinthCards(page) {
  const result = await page.evaluate(async () => {
    const t = window.__roTest, language = t.settings.lang;
    const hero = t.make("knight", "labyrinth-card-test");
    await t.start(hero, undefined, t.An, "labyrinth");
    const game = t.getWorld();
    await game.world3d.whenReady();
    const spawn = id => game.spawnEnemy(id, 1, false, { x: game.player.x + 70, y: game.player.y });
    const monsters = [...new Set(game.script.waves.flatMap(wave => wave.pool))];
    function kill(id) {
      const start = game.pickups.length;
      game.forceKill(spawn(id));
      return game.pickups.slice(start);
    }
    function dropsAt(easy, roll, collect = false) {
      game.setDifficulty({ ...t.An, easy });
      window.__roCardDropRoll = roll;
      return monsters.flatMap(id => kill(id).filter(drop => drop.kind === "card").map(drop => {
        if (collect) {
          game.collect(drop, undefined, true);
          drop.dead = true;
        }
        return [id, drop.ref];
      }));
    }
    try {
      t.settings.lang = "zh-TW";
      const easy = dropsAt(1, .00049), easyMisses = dropsAt(1, .0005);
      const misses = dropsAt(0, .001), drops = dropsAt(0, .00099, true);
      const picked = game.snapshot().runCards;
      const cards = await Promise.all(drops.map(async ([monster, id]) => {
        const image = new Image();
        image.src = t.cardImage(id);
        await image.decode();
        const card = t.Zt[id];
        if (card.monster !== monster || card.tier !== 3 || image.naturalWidth !== 300 || image.naturalHeight !== 400)
          throw Error("Invalid Labyrinth card " + id);
        return [id, t.cardName(id), card.compound];
      }));
      t.Rw(hero, { stage: "labyrinth", time: 60, kills: game.kills, level: 1, win: false, mvps: [],
        cards: picked, loot: [], eggs: [], baseExp: 0, jobExp: 0, killsBy: Object.fromEntries(game.killsBy) });
      const c = t.st(hero.id);
      const gear = { weapon: 1105, armor: 2303, garment: 2503, acc1: 2609, acc2: 2608 };
      const slots = { weapon: [4115, 4117], armor: [4301], garment: [4129], acc1: [4079], acc2: [4224] };
      for (const [slot, id] of Object.entries(gear)) {
        const item = { ...t.Lh(id, t.ig(id, 4)), quality: 4, tier: 3, refine: 0, affixes: [] };
        c.inventory.push(item);
        c.equipped[slot] = item.uid;
      }
      game.loadout = t.yg(c);
      game.recomputeStats();
      const before = game.stats;
      if (!t.socketCard(c, c.equipped.weapon, 0, 4079)) throw Error("Weapon accepted Mantis Card");
      for (const [slot, ids] of Object.entries(slots)) {
        ids.forEach((id, index) => {
          const error = t.socketCard(c, c.equipped[slot], index, id);
          if (error) throw Error(id + ": " + error);
        });
      }
      t.io(c);
      game.loadout = t.yg(t.st(c.id));
      game.recomputeStats();
      const stats = game.stats;
      const effects = [stats.str - before.str, stats.agi - before.agi, stats.critChance - before.critChance,
        stats.doubleChance - before.doubleChance, stats.ext.stemWormChance, stats.ext.hunterFlyChance,
        stats.ext.killerMantisChance].map(n => Number(n.toFixed(5)));

      // After checking the actual chances, make each proc deterministic.
      stats.ext.stemWormChance = 1;
      const gems = id => kill(id).filter(p => p.kind.startsWith("gem_")).length;
      const gemCounts = [gems("side_winder"), gems("mantis")];
      const target = spawn("mantis");
      target.hp = target.maxHp = 10000;
      stats.ext.hunterFlyChance = 1;
      game.hp = 50;
      const hit = amount => game.damageEnemy(target, amount, { final: true, src: game.basicAttack });
      hit(20);
      const healed = game.hp - 50;
      hit(1000);
      const totalHeal = game.hp - 50, cap = stats.maxHp * .03;

      stats.ext.killerMantisChance = 1;
      stats.flee = 0;
      game.pickShieldUntil = 0;
      game.god = true;
      game.hurtPlayer(10, target);
      const immune = !target.bleedDps;
      game.god = false;
      const hp = game.hp;
      game.hurtPlayer(10, target);
      const lost = hp - game.hp, duration = target.bleedUntil - game.time;
      const dps = target.bleedDps, enemyHp = target.hp, maxHp = stats.maxHp;
      game.updateEnemies(.5, 500);
      const tick = enemyHp - target.hp;
      // A different hit at lower HP must still scale from the player's full HP.
      stats.dotDmg = .25;
      game.hurtPlayer(18, target);
      const boostedDps = target.bleedDps;
      return { easy, easyMisses, misses, drops, cards, picked, effects, gemCounts, healed, totalHeal,
        cap, immune, lost, maxHp, dps, duration, tick, boostedDps };
    } finally {
      t.settings.lang = language;
      delete window.__roCardDropRoll;
      t.close();
    }
  });
  assert.deepEqual(Object.fromEntries(result.drops), {
    stem_worm: 4224, side_winder: 4117, hunter_fly: 4115, mantis: 4079, killer_mantis: 4301, baphomet_jr: 4129,
  });
  assert.deepEqual(result.easy, result.drops);
  assert.deepEqual([...result.easyMisses, ...result.misses], []);
  assert.deepEqual(result.picked, result.drops.map(([, id]) => id));
  assert.deepEqual(result.cards.sort(([a], [b]) => a - b), [
    [4079, "螳螂卡片", "accessory"], [4115, "赤蒼蠅卡片", "weapon"], [4117, "黑蛇卡片", "weapon"],
    [4129, "小巴風特卡片", "garment"], [4224, "灰森靈卡片", "accessory"], [4301, "狂暴螳螂卡片", "armor"],
  ]);
  assert.deepEqual(result.effects, [3, 3, .01, .03, .1, .02, .1]);
  assert.deepEqual(result.gemCounts, [2, 1]);
  assert.equal(result.healed, 2);
  assert.ok(Math.abs(result.totalHeal - result.cap) < 1e-6);
  assert.ok(result.immune && result.lost > 0);
  assert.equal(result.dps, result.maxHp);
  assert.equal(result.boostedDps, result.maxHp * 1.25);
  assert.equal(result.duration, 3);
  assert.equal(result.tick, Math.round(result.dps / 2));
  return result;
}
